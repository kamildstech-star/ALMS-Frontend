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
