import { expect, test } from '@playwright/test'

const annual = '/2026/12/31/2026-year-in-review/'
const api = 'https://api.yurisa.top/api/v1/**'
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.hostname === 'localhost') return route.continue()
    return route.fulfill({ status: 204 })
  })
  await page.route(api, route => route.fulfill({ headers, json: { comments: [], views: 1 } }))
})

test('首页置顶、全文搜索、无刷新导航与分享信息一致', async ({ page, isMobile }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/?launch=off')
  await page.evaluate(() => {
    const win = window as Window & { routeCounter?: number }
    win.routeCounter = 0
    document.addEventListener('pjax:complete', () => { win.routeCounter!++ })
  })
  const pinned = page.locator('#recent-posts .article-title').first()
  await expect(pinned).toHaveAttribute('href', annual)
  await expect(pinned.locator('.sticky')).toBeVisible()
  if (isMobile) {
    await expect(pinned).toBeInViewport({ ratio: 1 })
    expect(await pinned.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2)
  }
  await page.locator('#search-button .search').click()
  const field = page.locator('.local-search-input input')
  await expect(field).toBeVisible()
  await field.fill('上海做游戏')
  const hit = page.locator('.local-search-hit-item a').first()
  await expect(hit).toHaveAttribute('href', /localhost:4000\/2026\/12\/31\/2026-year-in-review\//)
  await hit.click()
  await expect(page.locator('#article-container img')).toHaveCount(8)
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://yurisa.top' + annual)
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://yurisa.top' + annual + 'cover.webp')
  const ld = page.locator('script[type="application/ld+json"]')
  expect(JSON.parse(await ld.textContent() || '{}')['@type']).toBe('BlogPosting')
  await expect(page.locator('#local-search .search-dialog')).toBeHidden()
  await page.locator('#reading-memory-inline a').click()
  await expect(page.locator('.reading-route-card')).toHaveCount(5)
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website')
  await expect(page.locator('meta[property="article:published_time"]')).toHaveCount(0)
  await expect(page.locator('[data-reading-save]')).toHaveCount(5)
  expect(await page.evaluate(() => (window as Window & { routeCounter?: number }).routeCounter)).toBe(2)
  expect(errors).toEqual([])
})

test('新旧文章的移动端文本和图片不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  for (const url of [annual, '/2025/11/26/honkai-star-rail-analysis/', '/2026/08/09/github-actions-accidental-charge/']) {
    await page.goto(url)
    const title = page.locator('.post-title')
    await expect(title).toBeVisible()
    expect(await title.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(2)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await expect(page.locator('#article-container img:not([alt][width][height])')).toHaveCount(0)
    const first = page.locator('#article-container img').first()
    await first.scrollIntoViewIfNeeded()
    await expect.poll(() => first.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 1)).toBe(true)
    await first.evaluate((img: HTMLImageElement) => img.decode())
  }
})

test('从文章进入同专题下一篇，再返回对应路线', async ({ page }) => {
  await page.goto('/2025/11/26/player-model/')
  const nav = page.locator('.post-route')
  await expect(nav.locator('.route-progress')).toHaveText('1 / 3')
  await nav.locator('.route-neighbor').last().click()
  await expect(page.locator('.post-title')).toContainText('星穹铁道')
  await expect(nav.locator('.route-progress')).toHaveText('2 / 3')
  await nav.locator('.route-index').click()
  await expect(page).toHaveURL(/\/reading\/#route-game-design$/)
  await expect(page.locator('#route-game-design h3')).toBeInViewport()
  await expect.poll(() => page.locator('#route-game-design h3').evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThan(60)
})

test('评论加载失败可重试，提交失败保留输入', async ({ page }) => {
  let reads = 0
  await page.route(api, route => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (!req.url().endsWith('/comments')) return route.fulfill({ headers, json: { views: 2 } })
    if (req.method() === 'POST' || ++reads === 1) {
      return route.fulfill({ headers, status: 503, json: { error: '请稍后重试' } })
    }
    return route.fulfill({ headers, json: { comments: [] } })
  })
  await page.goto(annual)
  await page.getByRole('button', { name: '重新加载', exact: true }).click()
  await expect(page.locator('#db-comment-list')).toContainText('还没有评论')
  await page.locator('#db-nickname').fill('本地验收')
  await page.locator('#db-content').fill('保留这条输入')
  await page.locator('.db-submit-btn').click()
  await expect(page.locator('#db-msg')).toHaveText('请稍后重试')
  await expect(page.locator('#db-content')).toHaveValue('保留这条输入')
  await expect(page.locator('.db-submit-btn')).toBeEnabled()
})

test('评论翻页保留已有内容，提交期间不重复发出请求', async ({ page }) => {
  let count = 0
  await page.route(api, async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (!url.pathname.endsWith('/comments')) return route.fulfill({ headers, json: { views: 2 } })
    if (req.method() === 'POST') {
      count++
      await new Promise(resolve => setTimeout(resolve, 300))
      return route.fulfill({ headers, status: 201, json: { ok: true, status: 'pending' } })
    }
    const next = url.searchParams.get('cursor') === '7'
    return route.fulfill({ headers, json: {
      comments: [{ nickname: '测试', content: next ? '较早评论' : '最新评论' }], nextCursor: next ? null : 7
    } })
  })
  await page.goto(annual)
  await page.locator('.db-more').click()
  await expect(page.locator('.db-comment-content')).toHaveText(['最新评论', '较早评论'])
  await expect(page.locator('.db-more')).toBeHidden()
  await page.locator('#db-nickname').fill('本地验收')
  await page.locator('#db-content').fill('本地测试内容')
  await page.locator('#db-comment-form').evaluate((form: HTMLFormElement) => {
    form.requestSubmit()
    form.requestSubmit()
  })
  await expect(page.locator('#db-msg')).toContainText('等待审核')
  expect(count).toBe(1)
  await expect(page.locator('.db-comment-content')).toHaveCount(2)
})

test('窄屏阅读模式不会被看板娘遮挡，退出后恢复工具栏', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto(annual)
  await page.evaluate(() => window.scrollTo(0, 700))
  await page.locator('#rightside-config').click()
  await page.locator('#readmode').click()
  const exit = page.getByRole('button', { name: '退出阅读模式' })
  await expect(exit).toBeVisible()
  await expect(page.locator('#waifu-toggle')).toBeHidden()
  await exit.click({ position: { x: 36, y: 36 } })
  await expect(page.locator('#rightside-config')).toBeVisible()
  await expect(page.locator('#waifu-toggle')).toBeVisible()
})

test.describe('禁用脚本', () => {
  test.use({ javaScriptEnabled: false })
  test('路线和更新页仍然提供可阅读的链接', async ({ page }) => {
    await page.goto('/reading/')
    await expect(page.locator('#loading-box')).toHaveCount(0)
    await expect(page.locator('.reading-route-card')).toHaveCount(5)
    await expect(page.locator('.reading-route-step a').first()).toBeVisible()
    await page.goto('/updates/')
    await expect(page.locator('.updates-timeline-item h3 a').first()).toBeVisible()
    await expect(page.locator('.updates-toolbar')).toHaveCount(0)
  })
})
