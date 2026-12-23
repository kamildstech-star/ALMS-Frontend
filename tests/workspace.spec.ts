import { test, expect } from '@playwright/test'
import { stat } from 'node:fs/promises'
import { resolve, sep, extname } from 'node:path'

const output = resolve('.output/public')
const types: Record<string, string> = {
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.json': 'application/json',
  '.html': 'text/html',
}

test.beforeEach(async ({ page }) => {
  await page.route('http://alms.test/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/v1/me') {
      return route.fulfill({
        json: {
          data: {
            user: {
              id: 1,
              name: 'Fixture owner',
              email: 'fixture@example.test',
            },
            company: {
              id: 1,
              display_name: 'Fixture Company',
              currency: 'PKR',
              timezone: 'Asia/Karachi',
              invoice_prefix: 'INV',
            },
            roles: ['owner'],
            permissions: ['workspace.read', 'users.manage', 'settings.manage'],
            companies: [{ id: 1, display_name: 'Fixture Company' }],
          },
        },
      })
    }
    if (path === '/api/v1/health' || path === '/api/v1/dashboard') {
      return route.fulfill({
        status: 503,
        json: { code: 'service_unavailable' },
      })
    }
    if (path.startsWith('/api/'))
      return route.fulfill({
        status: 503,
        json: { code: 'service_unavailable' },
      })
    let file = resolve(output, '.' + path)
    if (file !== output && !file.startsWith(output + sep)) return route.abort()
    if (!(await stat(file).catch(() => null))?.isFile())
      file = resolve(output, 'index.html')
    await route.fulfill({ path: file, contentType: types[extname(file)] })
  })
})

for (const width of [375, 768, 1440]) {
  test(`dashboard layout and navigation at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 1000 })
    await page.goto('http://alms.test/')
    await expect(
      page.getByRole('heading', { name: 'Accounts dashboard' }),
    ).toBeVisible()
    await expect(page.getByText('API not connected')).toBeVisible()
    await expect(page.getByLabel('Data not yet available')).toHaveCount(4)
    expect(
      await page
        .locator('body')
        .evaluate((element) => element.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await page.screenshot({
      path: info.outputPath('dashboard.png'),
      fullPage: true,
    })
    if (width < 1024) {
      await page.getByRole('button', { name: 'Open navigation' }).click()
      const drawer = page.getByRole('dialog', { name: 'Workspace navigation' })
      await expect(drawer).toBeVisible()
      await drawer.getByRole('link', { name: 'Invoices', exact: true }).click()
      await expect(drawer).toHaveCount(0)
    } else {
      await page.getByRole('button', { name: 'Collapse sidebar' }).click()
      await expect(
        page.getByRole('button', { name: 'Expand sidebar' }),
      ).toBeVisible()
      await page.getByRole('button', { name: 'Expand sidebar' }).click()
      await page
        .getByRole('navigation', { name: 'Workspace' })
        .getByRole('link', { name: 'Invoices', exact: true })
        .click()
    }
    await expect(page.getByRole('heading', { name: 'Invoices' })).toBeVisible()
    await page.getByRole('button', { name: 'Search workspace' }).click()
    await page
      .getByRole('searchbox', { name: 'Search sections' })
      .fill('payments')
    await page
      .getByRole('dialog')
      .getByRole('link', { name: 'Payments', exact: true })
      .click()
    await expect(page.getByRole('heading', { name: 'Payments' })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
}

test('keyboard skip link, date selection, dark theme and search dismissal', async ({
  page,
}, info) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.goto('http://alms.test/')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.screenshot({
    path: info.outputPath('dashboard-dark.png'),
    fullPage: true,
  })
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('link', { name: 'Skip to content' }),
  ).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#workspace-content')).toBeFocused()
  await page.getByLabel('From', { exact: true }).fill('2026-12-01')
  await page.getByLabel('To', { exact: true }).fill('2026-11-30')
  await expect(page.getByRole('button', { name: 'Apply dates' })).toBeDisabled()
  await page.getByLabel('To', { exact: true }).fill('2026-12-31')
  await page.getByRole('button', { name: 'Apply dates' }).click()
  await expect(
    page.getByText('2026-12-01 to 2026-12-31', { exact: false }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Search workspace' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('Urdu switch localizes navigation, mirrors sidebar, persists and restores English', async ({
  page,
}, info) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('http://alms.test/')
  await expect(
    page.getByRole('heading', { name: 'Accounts dashboard' }),
  ).toBeVisible()
  await page.getByTestId('language-ur').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ur')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(
    page.getByRole('heading', { name: 'اکاؤنٹس ڈیش بورڈ' }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'تاریخیں لاگو کریں' }),
  ).toBeVisible()
  await expect(page.getByText('Fixture Company')).toBeVisible()
  const sidebar = await page.locator('aside').boundingBox()
  expect(sidebar?.x).toBeGreaterThan(1000)
  await page.screenshot({
    path: info.outputPath('urdu-desktop.png'),
    fullPage: true,
  })
  await page.getByRole('button', { name: 'ورک اسپیس میں تلاش' }).click()
  await page.getByRole('searchbox', { name: 'سیکشنز تلاش کریں' }).fill('رپورٹس')
  await page
    .getByRole('dialog')
    .getByRole('link', { name: 'رپورٹس', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'رپورٹس', exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(
    page.getByRole('heading', { name: 'رپورٹس', exact: true }),
  ).toBeVisible()
  for (const [path, title] of [
    ['/parties', 'فریقین'],
    ['/accounts', 'نقد اور بینک اکاؤنٹس'],
    ['/receivables', 'قابل وصول'],
    ['/payables', 'واجب الادا'],
    ['/invoices', 'فروخت کی انوائسز'],
    ['/bills', 'سپلائر بلز'],
    ['/payments', 'ادائیگیاں'],
    ['/ledgers', 'کھاتے'],
    ['/users', 'صارفین اور کردار'],
    ['/settings', 'کمپنی کی ترتیبات'],
  ]) {
    await page.goto('http://alms.test' + path)
    await expect(
      page.getByRole('heading', { level: 1, name: title, exact: true }),
    ).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  }
  await page.setViewportSize({ width: 375, height: 900 })
  await page.getByRole('button', { name: 'مینو کھولیں' }).click()
  const drawer = page.getByRole('dialog', { name: 'ورک اسپیس کے حصے' })
  await expect(drawer).toBeVisible()
  await drawer.getByRole('link', { name: 'ڈیش بورڈ', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'اکاؤنٹس ڈیش بورڈ' }),
  ).toBeVisible()
  expect(
    await page
      .locator('body')
      .evaluate((element) => element.scrollWidth <= window.innerWidth),
  ).toBe(true)
  await page.screenshot({
    path: info.outputPath('urdu-mobile.png'),
    fullPage: true,
  })
  await page.getByTestId('language-en').click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await expect(
    page.getByRole('heading', { name: 'Accounts dashboard' }),
  ).toBeVisible()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
})

test('language toggle works before authentication', async ({ page }) => {
  await page.goto('http://alms.test/sign-in')
  await page.getByTestId('language-ur').click()
  await expect(
    page.getByRole('heading', { name: 'اپنے ورک اسپیس میں لاگ ان کریں' }),
  ).toBeVisible()
  await expect(page.getByLabel('ای میل', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await page.getByTestId('language-en').click()
  await expect(
    page.getByRole('heading', { name: 'Sign in to your workspace' }),
  ).toBeVisible()
})
