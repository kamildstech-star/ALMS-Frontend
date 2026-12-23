import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const url = process.env.ALMS_BROWSER_BASE_URL
const password = process.env.ALMS_BROWSER_OWNER_PASSWORD

test('real party and cash account opening, reload, export, archive guard and viewer denial', async ({
  page,
  browser,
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
  const suffix = randomUUID().slice(0, 8)
  const party = 'CI dual party ' + suffix
  await page.goto(url + '/parties')
  await expect(
    page.getByRole('heading', { name: 'Parties', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'New party' }).click()
  await page.getByLabel('Name', { exact: true }).fill(party)
  await page.getByRole('checkbox', { name: 'Supplier', exact: true }).check()
  await page.getByLabel('Opening receivable').fill('5000')
  await page.getByLabel('Opening payable').fill('25000')
  await page.getByLabel('Opening date').fill('2020-01-01')
  await page
    .getByRole('checkbox', {
      name: 'I confirm these opening amounts and effective date.',
    })
    .check()
  await page.getByRole('button', { name: 'Create party' }).click()
  await expect(
    page.getByRole('heading', { name: party + ' · Statement' }),
  ).toBeVisible()
  await expect(page.getByTestId('balance-ar')).toHaveText('PKR 5,000.00')
  await expect(page.getByTestId('balance-ap')).toHaveText('PKR 25,000.00')
  await page.screenshot({
    path: info.outputPath('party-desktop.png'),
    fullPage: true,
  })
  await page.reload()
  await page.getByLabel('Search', { exact: true }).fill(party)
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page.getByText('1 records', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: party, exact: true }).click()
  await expect(page.getByTestId('balance-ar')).toHaveText('PKR 5,000.00')
  await expect(page.getByTestId('balance-ap')).toHaveText('PKR 25,000.00')
  const downloadPromise = page.waitForEvent('download', { timeout: 15000 })
  const responsePromise = page.waitForResponse(
    (r) => r.url().includes('/ledger/export?'),
    { timeout: 12000 },
  )
  await page.getByRole('button', { name: 'Export CSV' }).click()
  expect((await responsePromise).status()).toBe(200)
  const file = await downloadPromise
  const filePath = await file.path()
  expect(filePath).not.toBeNull()
  const csv = await readFile(filePath!, 'utf8')
  expect(csv).toContain('5000.00')
  expect(csv).toContain('25000.00')
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Archive', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Settle the balance')

  await page.goto(url + '/accounts')
  await page.getByRole('button', { name: 'New account' }).click()
  await page.getByLabel('Name', { exact: true }).fill('CI cash ' + suffix)
  await page.getByLabel('Account code').fill('cash-' + suffix)
  await page.getByLabel('Opening cash or bank balance').fill('50000')
  await page.getByLabel('Opening date').fill('2020-01-01')
  await page
    .getByRole('checkbox', {
      name: 'I confirm these opening amounts and effective date.',
    })
    .check()
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByTestId('balance-cash')).toHaveText('PKR 50,000.00')
  await page.setViewportSize({ width: 375, height: 900 })
  expect(
    await page
      .locator('body')
      .evaluate((element) => element.scrollWidth <= window.innerWidth),
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('account-mobile.png'),
    fullPage: true,
  })
  await page.setViewportSize({ width: 1280, height: 900 })

  const viewerEmail = randomUUID() + '@example.test'
  const viewerPassword = randomUUID() + '!t'
  const csrf = (await page.context().cookies()).find(
    (cookie) => cookie.name === 'XSRF-TOKEN',
  )?.value
  expect(csrf).toBeTruthy()
  const added = await page.request.post(url + '/api/v1/users', {
    headers: {
      Origin: url,
      Accept: 'application/json',
      'X-XSRF-TOKEN': decodeURIComponent(csrf!),
    },
    data: {
      name: 'CI directory viewer',
      email: viewerEmail,
      password: viewerPassword,
      role: 'viewer',
    },
  })
  expect(added.status()).toBe(201)
  const viewer = await browser.newPage()
  try {
    await viewer.goto(url + '/sign-in')
    await viewer.getByLabel('Email', { exact: true }).fill(viewerEmail)
    await viewer.getByLabel('Password', { exact: true }).fill(viewerPassword)
    await viewer.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(
      viewer.getByRole('heading', { name: 'Accounts dashboard' }),
    ).toBeVisible()
    await viewer.goto(url + '/parties')
    await expect(
      viewer.getByRole('button', { name: party, exact: true }),
    ).toBeVisible()
    await expect(viewer.getByRole('button', { name: 'New party' })).toHaveCount(
      0,
    )
    await expect(
      viewer.getByRole('button', { name: 'Edit', exact: true }),
    ).toHaveCount(0)
    await viewer.getByRole('button', { name: party, exact: true }).click()
    await expect(viewer.getByTestId('balance-ar')).toHaveText('PKR 5,000.00')
    await expect(
      viewer.getByRole('button', { name: 'Export CSV' }),
    ).toHaveCount(0)
  } finally {
    await viewer.close()
  }
})
