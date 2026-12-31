import { expect, test } from '@playwright/test'

const postPath = '/mock-reading/post/'
const post = `
  <div id="post">
    <h1 class="post-title">阅读测试</h1>
    <article id="article-container">
      <h2 id="第一节">第一节</h2>
      <h2 id="second">第二节</h2>
    </article>
  </div>`

test.beforeEach(async ({ page }) => {
  await page.route('**/*', async route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/js/reading-memory.js' || path === '/css/blog-features.css') {
      const type = path.endsWith('.js') ? 'application/javascript' : 'text/css'
      return route.fulfill({ path: 'source' + path, contentType: type + '; charset=utf-8' })
    }
    if (![postPath, '/mock-reading/'].includes(path)) return route.abort()
    await route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
        <link rel="stylesheet" href="/css/blog-features.css">
        <style>
          * { box-sizing: border-box; margin: 0 }
          #rightside-config-show { position: fixed; top: 10px; left: 10px }
          #reading-memory-btn { width: 44px; height: 44px }
          h1 { height: 300px }
          article#article-container { position: relative; height: 2600px }
          h2 { position: absolute; top: 400px }
          h2#second { top: 1600px }
        </style></head><body>
        <div id="rightside-config-show"></div>
        <main id="content-inner">${path === postPath ? post : ''}</main>
        <script src="/js/reading-memory.js"></script></body></html>`
    })
  })
})

for (const mode of ['直达', 'PJAX']) {
  test(`阅读记录：${mode} 只在主动续读后回到章节`, async ({ page }, testInfo) => {
    await page.goto(postPath)
    await page.evaluate(() => window.scrollTo(0, 300 + (2600 - innerHeight) / 2))
    const progress = () => page.evaluate(() => JSON.parse(localStorage.getItem('reading_memory_v1')!).history[0].progress)
    await expect.poll(progress).toBe(50)
    await page.goto('/mock-reading/')
    if (mode === 'PJAX') {
      await page.evaluate(html => {
        Object.assign(window, { pjax: {
          loadUrl (url: string) {
            document.dispatchEvent(new Event('pjax:send'))
            history.pushState({}, '', url)
            document.getElementById('content-inner')!.innerHTML = html
            document.body.dataset.pjax = 'complete'
            document.dispatchEvent(new Event('pjax:complete'))
            window.scrollTo(0, 0)
          }
        } })
      }, post)
    }
    await page.locator('#reading-memory-btn').click()
    await page.keyboard.press('ArrowRight')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('tab', { name: /最近阅读/ })).toBeFocused()
    await expect(dialog).toContainText('读到 50%')
    await testInfo.attach('阅读历史', { body: await page.screenshot(), contentType: 'image/png' })
    await dialog.getByRole('button', { name: /继续阅读/ }).click()
    await expect(page).toHaveURL(postPath)
    if (mode === 'PJAX') await expect(page.locator('body')).toHaveAttribute('data-pjax', 'complete')
    await expect(dialog).toBeHidden()
    await expect(page.locator('#reading-memory-mask')).toBeHidden()
    await expect(page.locator('#第一节')).toBeFocused()
    await expect.poll(() => page.evaluate(() => Math.abs(window.scrollY - (300 + (2600 - innerHeight) / 2)))).toBeLessThanOrEqual(1)
    await page.goto('/mock-reading/')
    await page.goto(postPath)
    await expect(page.locator('#reading-memory-inline')).toBeVisible()
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    expect(await progress()).toBe(50)
  })
}
