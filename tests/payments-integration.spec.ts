import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const url = process.env.ALMS_BROWSER_BASE_URL
const password = process.env.ALMS_BROWSER_OWNER_PASSWORD

test('real receipt, later advance application, dated reversal, refund and voucher PDF', async ({
  page,
}, info) => {
  test.setTimeout(100000)
  test.skip(
    !url || !password,
    'Requires the disposable MySQL integration workspace',
  )
  if (!url || !password) return
  await page.goto(url + '/sign-in')
  await page.getByLabel('Email', { exact: true }).fill('ci-owner@example.test')
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Accounts dashboard' }),
  ).toBeVisible()
  const csrf = (await page.context().cookies()).find(
    (cookie) => cookie.name === 'XSRF-TOKEN',
  )?.value
  expect(csrf).toBeTruthy()
  const headers = {
    Origin: url,
    Accept: 'application/json',
    'X-XSRF-TOKEN': decodeURIComponent(csrf!),
  }
  const suffix = randomUUID().slice(0, 8)
  const partyName = 'CI payment party ' + suffix
  const accountName = 'CI payment cash ' + suffix
  const party = await page.request.post(url + '/api/v1/parties', {
    headers,
    data: {
      name: partyName,
      customer: true,
      supplier: false,
      due_terms_days: 0,
      idempotency_key: randomUUID(),
    },
  })
  expect(party.status()).toBe(201)
  const partyId = (await party.json()).data.id
  const cash = await page.request.post(url + '/api/v1/accounts', {
    headers,
    data: {
      name: accountName,
      code: 'cash-' + suffix,
      kind: 'cash',
      idempotency_key: randomUUID(),
    },
  })
  expect(cash.status()).toBe(201)
  const accountId = (await cash.json()).data.id
  async function invoice(amount: string, date: string) {
    const created = await page.request.post(url + '/api/v1/invoices', {
      headers,
      data: {
        kind: 'invoice',
        direction: 'ar',
        party_id: partyId,
        business_date: date,
        idempotency_key: randomUUID(),
        items: [
          {
            description: 'Fictional services',
            quantity: '1',
            unit_price: amount,
          },
        ],
      },
    })
    expect(created.status()).toBe(201)
    const doc = (await created.json()).data
    const posted = await page.request.post(
      url + '/api/v1/invoices/' + doc.id + '/post',
      {
        headers,
        data: { idempotency_key: randomUUID(), revision: doc.revision },
      },
    )
    expect(posted.status()).toBe(200)
    return (await posted.json()).data as { id: number; number: string }
  }
  async function due(id: number, date: string, expected: string) {
    const result = await page.request.get(
      url + '/api/v1/obligations/' + id + '?as_of=' + date,
      { headers },
    )
    expect(result.status()).toBe(200)
    expect((await result.json()).data.due).toBe(expected)
  }
  async function cashBalance(expected: string) {
    const result = await page.request.get(
      url + '/api/v1/accounts/' + accountId,
      { headers },
    )
    expect(result.status()).toBe(200)
    expect((await result.json()).data.balances.cash).toBe(expected)
  }
  const first = await invoice('100000', '2020-01-01')
  const second = await invoice('50000', '2020-01-03')
  await page.goto(url + '/payments')
  await page
    .getByRole('button', { name: 'Receive payment', exact: true })
    .click()
  await page.getByLabel('Find party', { exact: true }).fill(partyName)
  await page.getByRole('button', { name: 'Find party', exact: true }).click()
  await page.locator('#payment-party').selectOption(String(partyId))
  await page.getByLabel('Find account', { exact: true }).fill(accountName)
  await page.getByRole('button', { name: 'Find account', exact: true }).click()
  await page.locator('#payment-account').selectOption(String(accountId))
  await page.getByLabel('Payment date').fill('2020-01-02')
  await page.getByLabel('Amount (PKR)', { exact: true }).fill('120000')
  await page
    .getByRole('button', { name: 'Load open documents', exact: true })
    .click()
  await page.getByLabel('Apply ' + first.number, { exact: true }).fill('100000')
  await expect(page.getByTestId('preview-applied')).toHaveText('PKR 100,000.00')
  await expect(page.getByTestId('preview-advance')).toHaveText('PKR 20,000.00')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Post voucher', exact: true }).click()
  await expect(page.getByTestId('voucher-advance')).toHaveText('PKR 20,000.00')
  await expect(page.getByTestId('voucher-amount')).toHaveText('PKR 120,000.00')
  await due(first.id, '2020-01-02', '0.00')
  await cashBalance('120000.00')
  const row = page.getByRole('row').filter({ hasText: partyName })
  const number = (await row.getByRole('button').innerText()).trim()
  expect(number).toMatch(/^RCPT-\d+$/)
  await page.reload()
  await page.getByLabel('Search', { exact: true }).fill(number)
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await page.getByRole('button', { name: number, exact: true }).click()
  await expect(page.getByTestId('voucher-advance')).toHaveText('PKR 20,000.00')
  const dl = page.waitForEvent('download', { timeout: 20000 })
  const pdfResponse = page.waitForResponse(
    (r) => r.url().includes('/payments/') && r.url().includes('/pdf?'),
    { timeout: 18000 },
  )
  await page.getByRole('button', { name: 'Download PDF' }).click()
  const response = await pdfResponse
  expect(response.status()).toBe(200)
  const file = await dl
  expect((await readFile((await file.path())!)).subarray(0, 5).toString()).toBe(
    '%PDF-',
  )
  await file.saveAs(info.outputPath('receipt-demo.pdf'))
  const print = await page.request.get(
    response.url().replace('/pdf?', '/print?'),
    { headers: { Origin: url, Accept: 'text/html' } },
  )
  expect(print.status()).toBe(200)
  expect(await print.text()).toContain('RECEIPT VOUCHER')
  await page.getByRole('button', { name: 'Apply advance', exact: true }).click()
  await page.getByLabel('Payment date').fill('2020-01-04')
  await page
    .getByRole('button', { name: 'Load open documents', exact: true })
    .click()
  await page.getByLabel('Apply ' + second.number, { exact: true }).fill('20000')
  await expect(page.getByTestId('preview-advance')).toHaveText('PKR 0.00')
  page.once('dialog', (dialog) => dialog.accept())
  await page
    .getByRole('button', { name: 'Post allocation', exact: true })
    .click()
  await expect(page.getByTestId('voucher-advance')).toHaveText('PKR 0.00')
  await due(second.id, '2020-01-04', '30000.00')
  await cashBalance('120000.00')
  await page
    .getByRole('button', { name: 'Reverse allocation', exact: true })
    .click()
  await page.getByLabel('Payment date').fill('2020-01-05')
  await page
    .getByLabel('Reason', { exact: true })
    .fill('Fictional allocation reversal')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Post reversal', exact: true }).click()
  await expect(page.getByTestId('voucher-advance')).toHaveText('PKR 20,000.00')
  await due(second.id, '2020-01-04', '30000.00')
  await due(second.id, '2020-01-05', '50000.00')
  await page
    .getByRole('button', { name: 'Refund advance', exact: true })
    .click()
  await page.getByLabel('Payment date').fill('2020-01-06')
  await page.getByRole('button', { name: 'Refresh available advance' }).click()
  await page.getByLabel('Amount (PKR)', { exact: true }).fill('10000')
  await page
    .getByLabel('Reason', { exact: true })
    .fill('Fictional unused advance return')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Post refund', exact: true }).click()
  await expect(page.getByTestId('voucher-amount')).toHaveText('PKR 10,000.00')
  await expect(
    page.getByRole('heading', { name: /REF-.*Customer refund/ }),
  ).toBeVisible()
  await cashBalance('110000.00')
  await due(second.id, '2020-01-06', '50000.00')
  await page
    .getByRole('row')
    .filter({ hasText: number })
    .getByRole('button', { name: number, exact: true })
    .click()
  await expect(page.getByTestId('voucher-advance')).toHaveText('PKR 10,000.00')
  await page.screenshot({
    path: info.outputPath('payments-desktop.png'),
    fullPage: true,
  })
  await page.setViewportSize({ width: 375, height: 900 })
  expect(
    await page
      .locator('body')
      .evaluate((el) => el.scrollWidth <= window.innerWidth),
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('payments-mobile.png'),
    fullPage: true,
  })
})
