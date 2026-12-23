import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const url = process.env.ALMS_BROWSER_BASE_URL
const password = process.env.ALMS_BROWSER_OWNER_PASSWORD

test('live dashboard, dated ledger opening and closing, drilldown and genuine exports', async ({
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
    (c) => c.name === 'XSRF-TOKEN',
  )?.value
  expect(csrf).toBeTruthy()
  const headers = {
    Origin: url,
    Accept: 'application/json',
    'X-XSRF-TOKEN': decodeURIComponent(csrf!),
  }
  const suffix = randomUUID().slice(0, 8)
  const partyName = 'CI reporting party ' + suffix
  const party = await page.request.post(url + '/api/v1/parties', {
    headers,
    data: {
      name: partyName,
      customer: true,
      supplier: true,
      due_terms_days: 0,
      opening_ar: '30000',
      opening_ap: '20000',
      opening_date: '2021-01-01',
      idempotency_key: randomUUID(),
    },
  })
  expect(party.status()).toBe(201)
  const partyId = (await party.json()).data.id
  const bank = await page.request.post(url + '/api/v1/accounts', {
    headers,
    data: {
      name: 'CI reporting bank ' + suffix,
      code: 'bank-' + suffix,
      kind: 'bank',
      opening_cash: '70000',
      opening_date: '2021-01-01',
      idempotency_key: randomUUID(),
    },
  })
  expect(bank.status()).toBe(201)
  const bankId = (await bank.json()).data.id
  const draft = await page.request.post(url + '/api/v1/obligations', {
    headers,
    data: {
      kind: 'manual',
      direction: 'ar',
      party_id: partyId,
      business_date: '2021-01-05',
      due_date: '2021-01-08',
      amount: '100000',
      description: 'Fictional services',
      idempotency_key: randomUUID(),
    },
  })
  expect(draft.status()).toBe(201)
  const doc = (await draft.json()).data
  const post = await page.request.post(
    url + '/api/v1/obligations/' + doc.id + '/post',
    {
      headers,
      data: { idempotency_key: randomUUID(), revision: doc.revision },
    },
  )
  expect(post.status()).toBe(200)
  const payment = await page.request.post(url + '/api/v1/payments', {
    headers,
    data: {
      party_id: partyId,
      cash_account_id: bankId,
      direction: 'ar',
      amount: '40000',
      date: '2021-01-10',
      method: 'bank_transfer',
      reference: 'CI-date-window',
      allocations: [{ obligation_id: doc.id, amount: '40000' }],
      idempotency_key: randomUUID(),
    },
  })
  expect(payment.status()).toBe(201)
  const voucher = (await payment.json()).data
  await page.getByLabel('From', { exact: true }).fill('2021-01-10')
  await page.getByLabel('To', { exact: true }).fill('2021-01-11')
  await page.getByRole('button', { name: 'Apply dates' }).click()
  await expect(page.getByTestId('kpi-received')).toHaveText('PKR 40,000.00')
  await expect(page.getByTestId('kpi-paid')).toHaveText('PKR 0.00')
  await expect(page.locator('.apexcharts-canvas')).toBeVisible()
  await page.getByText('View exact chart values').click()
  await expect(
    page.getByText('PKR 40,000.00', { exact: true }).first(),
  ).toBeVisible()
  await page.getByRole('button', { name: voucher.number, exact: true }).click()
  await expect(
    page.getByRole('dialog', { name: 'Transaction details' }),
  ).toBeVisible()
  await expect(
    page.getByRole('dialog').getByText('Reference: CI-date-window'),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.screenshot({
    path: info.outputPath('dashboard-desktop.png'),
    fullPage: true,
  })
  await page.setViewportSize({ width: 375, height: 900 })
  expect(
    await page
      .locator('body')
      .evaluate((e) => e.scrollWidth <= window.innerWidth),
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('dashboard-mobile.png'),
    fullPage: true,
  })
  await page.setViewportSize({ width: 1280, height: 900 })
  // A real scoped link uses the same cutoff; open by query even when the record is not first page.
  await page.goto(
    url +
      '/parties?record=' +
      partyId +
      '&from=2021-01-10&to=2021-01-11&bucket=ar',
  )
  await expect(
    page.getByRole('heading', { name: partyName + ' · Statement' }),
  ).toBeVisible()
  await expect(page.getByTestId('opening-ar')).toHaveText('PKR 130,000.00')
  await expect(page.getByTestId('closing-ar')).toHaveText('PKR 90,000.00')
  await expect(page.getByTestId('opening-ap')).toHaveCount(0)
  await page.getByRole('button', { name: voucher.number, exact: true }).click()
  await expect(
    page.getByRole('dialog').getByText('Reference: CI-date-window'),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  for (const [button, extension, magic] of [
    ['Export PDF', 'pdf', '%PDF-'],
    ['Export Excel', 'xlsx', 'PK'],
  ] as const) {
    const pending = page.waitForEvent('download')
    await page.getByRole('button', { name: button, exact: true }).click()
    const file = await pending
    const path = info.outputPath('statement-demo.' + extension)
    await file.saveAs(path)
    expect((await readFile(path)).subarray(0, magic.length).toString()).toBe(
      magic,
    )
  }
  await page.screenshot({
    path: info.outputPath('ledger-desktop.png'),
    fullPage: true,
  })
  await page.goto(
    url + '/accounts?record=' + bankId + '&from=2021-01-10&to=2021-01-11',
  )
  await expect(page.getByTestId('opening-cash')).toHaveText('PKR 70,000.00')
  await expect(page.getByTestId('closing-cash')).toHaveText('PKR 110,000.00')
  await page.goto(url + '/ledgers')
  await expect(
    page.getByRole('heading', { name: 'Ledgers', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Cash & bank ledgers' }).click()
  await expect(
    page.getByRole('heading', { name: 'Cash & bank accounts', exact: true }),
  ).toBeVisible()
})
