import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

const url = process.env.ALMS_BROWSER_BASE_URL
const password = process.env.ALMS_BROWSER_OWNER_PASSWORD

test('same-origin sign in, settings, member creation, role denial and logout', async ({
  page,
  browser,
  request,
}) => {
  test.skip(
    !url || !password,
    'Requires the isolated Compose stack and generated test owner',
  )
  if (!url || !password) return

  const rejected = await request.post(url + '/login', {
    headers: { Origin: url, Accept: 'application/json' },
    data: { email: 'ci-owner@example.test', password },
  })
  expect(rejected.status()).toBe(419)
  await page.goto(url + '/')
  await expect(page).toHaveURL(/\/sign-in$/)
  await page.getByLabel('Email', { exact: true }).fill('ci-owner@example.test')
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Accounts dashboard' }),
  ).toBeVisible()
  await page.getByTestId('language-ur').click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(
    page.getByRole('heading', { name: 'اکاؤنٹس ڈیش بورڈ' }),
  ).toBeVisible()
  await page.goto(url + '/settings')
  await expect(
    page.getByRole('heading', { name: 'کمپنی کی ترتیبات' }),
  ).toBeVisible()
  await expect(page.getByLabel('ظاہری نام')).toHaveValue('CI Workspace')
  await page.getByTestId('language-en').click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await page.getByTestId('document-language-ur').click()
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByText('Company settings saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('document-language-ur')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.getByTestId('document-language-en').click()
  await page.getByLabel('Display name').fill('CI Updated Workspace')
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByText('Company settings saved.')).toBeVisible()

  await page.goto(url + '/users')
  const viewerEmail = randomUUID() + '@example.test'
  const viewerPassword = randomUUID() + '!t'
  await page.getByLabel('Name', { exact: true }).fill('CI Viewer')
  await page.getByLabel('Email', { exact: true }).fill(viewerEmail)
  await page.getByLabel('Password', { exact: true }).fill(viewerPassword)
  await page.getByRole('button', { name: 'Add member' }).click()
  await expect(page.getByText(viewerEmail)).toBeVisible()

  const other = await browser.newPage()
  try {
    await other.goto(url + '/sign-in')
    await other.getByLabel('Email', { exact: true }).fill(viewerEmail)
    await other.getByLabel('Password', { exact: true }).fill(viewerPassword)
    await other.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(
      other.getByRole('heading', { name: 'Accounts dashboard' }),
    ).toBeVisible()
    await other.goto(url + '/users')
    await expect(
      other.getByText('You do not have permission to manage users.'),
    ).toBeVisible()
    const denied = await other.request.get(url + '/api/v1/users', {
      headers: { Origin: url, Accept: 'application/json' },
    })
    expect(denied.status()).toBe(403)
  } finally {
    await other.close()
  }

  await page.getByRole('button', { name: 'Workspace menu' }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
  await page.goto(url + '/settings')
  await expect(page).toHaveURL(/\/sign-in$/)
})
