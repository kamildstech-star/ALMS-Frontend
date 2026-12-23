import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const url = process.env.ALMS_BROWSER_BASE_URL
const password = process.env.ALMS_BROWSER_OWNER_PASSWORD

test('filtered financial reports, full exports, reconciliation and permission controls', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120000)
  test.skip(
    !url || !password,
    'Requires disposable MySQL integration workspace',
  )
  if (!url || !password) return
  await page.goto(url + '/sign-in')
  await page
    .getByLabel('Email', { exact: true })
    .fill('ci-report-owner@example.test')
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
  const partyName = 'CI reports customer ' + suffix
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
  const bank = await page.request.post(url + '/api/v1/accounts', {
    headers,
    data: {
      name: 'CI reports bank ' + suffix,
      code: 'bank-' + suffix,
      kind: 'bank',
      idempotency_key: randomUUID(),
    },
  })
  expect(bank.status()).toBe(201)
  const accountId = (await bank.json()).data.id
  let first = 0
  for (let i = 0; i < 22; i++) {
    const draft = await page.request.post(url + '/api/v1/obligations', {
      headers,
      data: {
        kind: 'manual',
        direction: 'ar',
        party_id: partyId,
        business_date: '2022-02-01',
        due_date: '2022-02-01',
        amount: '100',
        description: 'Fictional report item',
        reference: 'REF-' + i,
        idempotency_key: randomUUID(),
      },
    })
    expect(draft.status()).toBe(201)
    const d = (await draft.json()).data
    if (i === 0) first = d.id
    const post = await page.request.post(
      url + '/api/v1/obligations/' + d.id + '/post',
      {
        headers,
        data: { revision: d.revision, idempotency_key: randomUUID() },
      },
    )
    expect(post.status()).toBe(200)
  }
  const receipt = await page.request.post(url + '/api/v1/payments', {
    headers,
    data: {
      party_id: partyId,
      cash_account_id: accountId,
      direction: 'ar',
      amount: '40',
      date: '2022-02-02',
      method: 'cash',
      allocations: [{ obligation_id: first, amount: '40' }],
      idempotency_key: randomUUID(),
    },
  })
  expect(receipt.status()).toBe(201)
  await page.goto(url + '/reports')
  await page
    .getByRole('button', { name: 'Receivables detail', exact: false })
    .click()
  await page.getByLabel('As of', { exact: true }).fill('2022-02-02')
  await page.getByLabel('Search party', { exact: true }).fill(partyName)
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await expect(
    page.getByRole('option', { name: partyName, exact: true }),
  ).toHaveCount(1)
  await page.getByLabel('Party', { exact: true }).selectOption(String(partyId))
  await page
    .getByLabel('Status / type', { exact: true })
    .selectOption('outstanding')
  await page.getByRole('button', { name: 'Run report' }).click()
  await expect(page.getByTestId('report-total-Outstanding')).toHaveText(
    '2,160.00',
  )
  await expect(page.getByText('22 rows', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByText('Page 2 of 2')).toBeVisible()
  await expect(page.getByTestId('report-total-Outstanding')).toHaveText(
    '2,160.00',
  )
  for (const [button, extension, magic] of [
    ['CSV', 'csv', 'Receivables Detail'],
    ['Excel', 'xlsx', 'PK'],
    ['PDF', 'pdf', '%PDF-'],
  ] as const) {
    const pending = page.waitForEvent('download', { timeout: 30000 })
    await page.getByRole('button', { name: button, exact: true }).click()
    const file = await pending
    const path = info.outputPath('financial-report-demo.' + extension)
    await file.saveAs(path)
    const content = await readFile(path)
    if (extension === 'csv') expect(content.toString()).toContain(magic)
    else expect(content.subarray(0, magic.length).toString()).toBe(magic)
    if (extension === 'csv') {
      const csv = content.toString()
      expect(csv).toContain('2160.00')
      expect(csv.match(/REF-\d+/g)?.length).toBe(22)
    }
    await expect(
      page
        .getByRole('status')
        .filter({ hasText: 'Exported 22 filtered rows.' }),
    ).toBeVisible()
  }
  const popupPromise = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  const popup = await popupPromise
  await expect(popup.getByText('22 rows', { exact: false })).toBeVisible()
  await expect(popup.getByText('2160.00', { exact: true })).toBeVisible()
  await popup.close()
  await page.screenshot({
    path: info.outputPath('reports-desktop.png'),
    fullPage: true,
  })
  await page.setViewportSize({ width: 375, height: 900 })
  expect(
    await page
      .locator('body')
      .evaluate((e) => e.scrollWidth <= window.innerWidth),
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('reports-mobile.png'),
    fullPage: true,
  })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page
    .getByRole('button', { name: 'Reconciliation', exact: false })
    .click()
  await page.getByLabel('As of', { exact: true }).fill('2022-02-02')
  await page.getByRole('button', { name: 'Run report' }).click()
  await expect(
    page.getByRole('cell', { name: 'matched', exact: true }),
  ).toHaveCount(5)
  await page.screenshot({
    path: info.outputPath('reconciliation-desktop.png'),
    fullPage: true,
  })
  const email = randomUUID() + '@example.test'
  const secret = randomUUID() + '!t'
  const viewer = await page.request.post(url + '/api/v1/users', {
    headers,
    data: { name: 'CI report viewer', email, password: secret, role: 'viewer' },
  })
  expect(viewer.status()).toBe(201)
  const other = await browser.newPage()
  try {
    await other.goto(url + '/sign-in')
    await other.getByLabel('Email', { exact: true }).fill(email)
    await other.getByLabel('Password', { exact: true }).fill(secret)
    await other.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(
      other.getByRole('heading', { name: 'Accounts dashboard' }),
    ).toBeVisible()
    await other.goto(url + '/reports')
    await expect(other.getByTestId('report-total-Outstanding')).toBeVisible()
    await expect(
      other.getByRole('button', { name: 'PDF', exact: true }),
    ).toHaveCount(0)
    await expect(
      other.getByRole('button', { name: 'Audit history', exact: false }),
    ).toHaveCount(0)
  } finally {
    await other.close()
  }
})
