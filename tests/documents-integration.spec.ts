import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const url = process.env.ALMS_BROWSER_BASE_URL
const password = process.env.ALMS_BROWSER_OWNER_PASSWORD

test('real invoice draft, post, reload, protected PDF download, credit and print markup', async ({
  page,
}, info) => {
  test.setTimeout(60000)
  test.skip(
    !url || !password,
    'Requires the disposable MySQL and Nginx integration stack',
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
  const name = 'CI invoice customer ' + randomUUID().slice(0, 8)
  const created = await page.request.post(url + '/api/v1/parties', {
    headers: {
      Origin: url,
      Accept: 'application/json',
      'X-XSRF-TOKEN': decodeURIComponent(csrf!),
    },
    data: {
      name,
      customer: true,
      supplier: false,
      due_terms_days: 30,
      idempotency_key: randomUUID(),
    },
  })
  expect(created.status()).toBe(201)
  await page.goto(url + '/invoices')
  await expect(
    page.getByRole('heading', { name: 'Sales invoices', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'New sales invoice' }).click()
  await page.getByLabel('Find party').fill(name)
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await page.getByRole('combobox', { name: 'Party', exact: true }).click()
  await page.getByRole('option', { name, exact: true }).click()
  await page.getByLabel('Document date').fill('2020-01-01')
  await page
    .getByLabel('Item 1', { exact: true })
    .fill('Fictional browser services')
  await page.getByLabel('Quantity 1', { exact: true }).fill('1')
  await page.getByLabel('Unit price 1', { exact: true }).fill('100000')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByTestId('document-total')).toHaveText('PKR 100,000.00')
  await expect(page.getByTestId('document-due')).toHaveText('PKR 0.00')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Post document' }).click()
  await expect(page.getByTestId('document-due')).toHaveText('PKR 100,000.00')
  const row = page.getByRole('row').filter({ hasText: name })
  const number = (await row.getByRole('button').innerText()).trim()
  expect(number).toMatch(/^INV-\d+$/)
  await page.reload()
  await page.getByLabel('Search', { exact: true }).fill(number)
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(
    page.getByRole('button', { name: number, exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: number, exact: true }).click()
  await expect(page.getByTestId('document-due')).toHaveText('PKR 100,000.00')
  const downloadPromise = page.waitForEvent('download', { timeout: 20000 })
  const responsePromise = page.waitForResponse(
    (r) => r.url().includes('/pdf?'),
    { timeout: 18000 },
  )
  await page.getByRole('button', { name: 'Download PDF' }).click()
  const pdfResponse = await responsePromise
  expect(pdfResponse.status()).toBe(200)
  const file = await downloadPromise
  const filePath = await file.path()
  expect(filePath).not.toBeNull()
  const pdf = await readFile(filePath!)
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
  await file.saveAs(info.outputPath('invoice-demo.pdf'))
  const printUrl = pdfResponse.url().replace('/pdf?', '/print?')
  const print = await page.request.get(printUrl, {
    headers: { Origin: url, Accept: 'text/html' },
  })
  expect(print.status()).toBe(200)
  expect(await print.text()).toContain(number)
  await page.getByRole('button', { name: 'Credit note', exact: true }).click()
  await page.getByLabel('Effective date').fill('2020-01-02')
  await page.getByLabel('Credit amount (PKR)').fill('10000')
  await page.getByLabel('Reason', { exact: true }).fill('Fictional credit')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Post correction' }).click()
  await expect(page.getByTestId('document-total')).toHaveText('PKR 100,000.00')
  await expect(page.getByTestId('document-due')).toHaveText('PKR 90,000.00')
  await page.screenshot({
    path: info.outputPath('invoice-desktop.png'),
    fullPage: true,
  })
  await page.setViewportSize({ width: 375, height: 900 })
  expect(
    await page
      .locator('body')
      .evaluate((el) => el.scrollWidth <= window.innerWidth),
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('invoice-mobile.png'),
    fullPage: true,
  })
})
