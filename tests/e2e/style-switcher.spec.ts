import { test, expect } from '@playwright/test'

test.describe('风格切换器 E2E 测试', () => {
  test.describe.configure({ mode: 'serial' })

  async function showStyleButton (page) {
    await page.evaluate(() => window.scrollTo(0, 300))
    await expect(page.locator('#rightside')).toHaveClass(/rightside-show/)
    if (await page.locator('#rightside-config-hide #style-switcher-btn').count() &&
        !(await page.locator('#style-switcher-btn').isVisible())) {
      await page.locator('#rightside-config').click()
    }
    await expect(page.locator('#style-switcher-btn')).toBeVisible()
  }

  async function toggleStyle (page) {
    await showStyleButton(page)
    await page.locator('#style-switcher-btn').click()
  }

  test.beforeEach(async ({ page }) => {
    await page.route(/^https:\/\//, route => route.fulfill({ status: 204 }))
    await page.goto('/?launch=off', { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => localStorage.removeItem('site_style_v1'))
    await page.goto('/?launch=off', { waitUntil: 'domcontentloaded' })
    await showStyleButton(page)
  })

  test('rightside 风格按钮可见', async ({ page }) => {
    await page.evaluate(() => window.scrollTo(0, 300))
    await page.waitForTimeout(500)

    const btn = page.locator('#style-switcher-btn')
    await expect(btn).toBeVisible()
    await expect(btn.locator('i.fas.fa-palette')).toBeVisible()
  })

  test('点击按钮切换 html[data-style]', async ({ page }) => {
    await page.evaluate(() => window.scrollTo(0, 300))
    await page.waitForTimeout(500)

    await expect(page.locator('html')).toHaveAttribute('data-style', 'pixel')
    await toggleStyle(page)
    await expect(page.locator('html')).toHaveAttribute('data-style', 'vereis')
    await expect(page.locator('#style-switcher-btn')).toHaveAttribute('aria-pressed', 'true')
  })

  test('Vereis 首页展示面板只在柔和风格显示', async ({ page }) => {
    const panel = page.locator('#vereis-home-panel')
    await expect(panel).toBeHidden()

    await toggleStyle(page)

    await expect(page.locator('html')).toHaveAttribute('data-style', 'vereis')
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('Yurisachan studio')
    await expect(panel).toContainText('Writing')
  })

  test('刷新后保留已选择的风格', async ({ page }) => {
    await page.evaluate(() => window.scrollTo(0, 300))
    await page.waitForTimeout(500)
    await toggleStyle(page)
    await expect(page.locator('html')).toHaveAttribute('data-style', 'vereis')

    await page.goto('/?launch=off', { waitUntil: 'domcontentloaded' })
    await showStyleButton(page)

    await expect(page.locator('html')).toHaveAttribute('data-style', 'vereis')
    await expect(page.locator('#style-switcher-btn')).toHaveAttribute('aria-pressed', 'true')
  })

  test('PJAX 导航后按钮和风格状态保留', async ({ page }) => {
    await page.evaluate(() => window.scrollTo(0, 300))
    await page.waitForTimeout(500)
    await toggleStyle(page)
    await expect(page.locator('html')).toHaveAttribute('data-style', 'vereis')

    await page.evaluate(() => {
      window.history.pushState({}, '', '/about/')
      document.dispatchEvent(new Event('pjax:complete'))
    })
    await showStyleButton(page)

    await expect(page.locator('html')).toHaveAttribute('data-style', 'vereis')
    await expect(page.locator('#style-switcher-btn')).toBeVisible()
    await expect(page.locator('#vereis-home-panel')).toHaveCount(0)
  })

  test('移动端可以切换风格', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/?launch=off', { waitUntil: 'domcontentloaded' })
    await showStyleButton(page)

    await page.evaluate(() => window.scrollTo(0, 300))
    await page.waitForTimeout(500)
    await toggleStyle(page)

    await expect(page.locator('html')).toHaveAttribute('data-style', 'vereis')
  })

  test('移动端 Vereis 首页面板不溢出视口', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/?launch=off', { waitUntil: 'domcontentloaded' })
    await showStyleButton(page)
    await toggleStyle(page)

    const panel = page.locator('#vereis-home-panel')
    await expect(panel).toBeVisible()

    const box = await panel.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(375)
  })
})
