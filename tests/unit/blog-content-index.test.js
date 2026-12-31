import { readFileSync } from 'node:fs'
import path from 'node:path'
import Hexo from 'hexo'
import { describe, expect, it } from 'vitest'
import { collectBlogData, parseFrontMatter } from '../../tools/build-blog-data.mjs'

const data = JSON.parse(readFileSync(path.join(process.cwd(), 'source/data/blog-content-index.json'), 'utf8'))
const collected = await collectBlogData()

describe.each([['checked-in', data], ['in-memory', collected]])('blog-content-index (%s)', (_, data) => {
  it('contains the expected reading routes with entries', () => {
    const routes = Object.fromEntries(data.routes.map((route) => [route.id, route]))

    expect(routes['claude-code'].entries.length).toBeGreaterThanOrEqual(3)
    expect(routes['future-master'].entries.length).toBeGreaterThanOrEqual(4)
    expect(routes['blog-building'].entries.length).toBeGreaterThanOrEqual(1)
    expect(routes['ai-tools'].entries.length).toBeGreaterThanOrEqual(1)
    expect(routes['game-design'].entries.length).toBeGreaterThanOrEqual(1)

    expect(routes['future-master'].entries.map((entry) => entry.url)).toContain('/music/luo-dayou-future-master/00-guide/')
  })

  it('keeps update entries complete and sorted newest first', () => {
    expect(data.updates.length).toBeGreaterThan(0)
    data.updates.forEach((item) => {
      expect(item.title).toBeTruthy()
      expect(item.url).toMatch(/^\//)
      expect(item.version).toMatch(/^\d+\.\d+\.\d+$/)
      expect(item.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(item.summary).toBeTruthy()
    })

    const dates = data.updates.map((item) => item.date)
    const sorted = [...dates].sort().reverse()
    expect(dates).toEqual(sorted)
  })
})

describe('blog post metadata', () => {
  it('handles BOM, CRLF, comments, quoted hashes and nested dates without timezone conversion', () => {
    const raw = [
      '\uFEFF---', 'title: "A #1" # hidden', 'tags: [AI, "x, y"] # tags',
      'date: 2026-02-09 02:51:48', 'article_history:',
      '  - version: 1.0.0', '    date: 2026-02-09', '    summary: "value: #1"',
      '---', 'title: ignored'
    ].join('\r\n')
    expect(parseFrontMatter(raw)).toEqual({
      title: 'A #1',
      tags: ['AI', 'x, y'],
      date: '2026-02-09 02:51:48',
      article_history: [{ version: '1.0.0', date: '2026-02-09', summary: 'value: #1' }]
    })
    expect(parseFrontMatter('text\n---\ntitle: ignored\n---')).toBeNull()
  })

  it('indexes the three BOM posts and their history, including inline and commented metadata', () => {
    const byUrl = new Map(collected.posts.map(post => [post.url, post]))
    const game = '/2025/11/26/honkai-star-rail-analysis/'
    for (const url of [game, '/2025/11/26/player-model/', '/2026/02/14/butterfly-music-player-tutorial/']) {
      expect(byUrl.has(url)).toBe(true)
      expect(collected.updates).toContainEqual(expect.objectContaining({ url, date: byUrl.get(url).date }))
    }
    expect(byUrl.get(game)).toMatchObject({
      title: '崩坏：星穹铁道深度游戏分析',
      date: '2025-11-26',
      tags: ['游戏设计', '崩坏星穹铁道', '深度分析'],
      categories: ['游戏评测']
    })
    expect(byUrl.get('/2026/02/09/lei-xing-cun-zhe-you-xi/')).toMatchObject({
      tags: ['survivor-like', '数值设计', '游戏策划'],
      categories: ['游戏开发']
    })
    expect(collected.updates).toHaveLength(collected.posts.flatMap(post => post.articleHistory).length)
  })

  it('uses the latest revision even if a post retains its original updated date', () => {
    const dates = collected.posts.flatMap(post => [
      post.date, post.updated, ...post.articleHistory.map(revision => revision.date)
    ])
    expect(collected.generatedAt).toBe(dates.sort().at(-1))
  })

  it('orders the five topics by subject and does not match AI inside domain, weilai or rail', () => {
    const expected = {
      'claude-code': ['claude-code-architecture', 'claude-code-agent-loop', 'claude-code-memory-architecture'],
      'future-master': ['00-guide', '01-yaxiya-de-gu-er', '03-xianxiang-qishier-bian', '05-weilai-de-zhurenweng'],
      'blog-building': ['my-first-blog', 'butterfly-music-player-tutorial', 'cloudflare-short-domain-blog'],
      'ai-tools': ['ai-websearch-mcp', 'github-actions-accidental-charge'],
      'game-design': ['player-model', 'honkai-star-rail-analysis', 'lei-xing-cun-zhe-you-xi']
    }
    const known = new Set([...Object.values(expected).flat(), '2026-year-in-review', 'root-phone-banking'])
    expect(collected.routes.map(route => route.id)).toEqual(Object.keys(expected))
    for (const { id, entries } of collected.routes) {
      expect(entries.map(entry => entry.step)).toEqual(entries.map((_, i) => i + 1))
      const slugs = entries.map(entry => entry.url.split('/').at(-2))
      expect(slugs.filter(slug => known.has(slug))).toEqual(expected[id])
    }
  })
})

describe('blog content tags', () => {
  it('expands both page tags to working links without JS controls or loading placeholders', async () => {
    const hexo = new Hexo()
    await hexo.loadPlugin(require.resolve('hexo-renderer-marked'))
    await hexo.loadPlugin(path.resolve('scripts/tags/blog-content.js'))
    for (const [page, selector, entries] of [
      ['reading', '#reading-routes-app .reading-route-step a', data.routes.flatMap(route => route.entries)],
      ['updates', '#recent-updates-app .updates-timeline-item h3 a', data.updates]
    ]) {
      const filename = path.resolve('source', page, 'index.md')
      const markdown = readFileSync(filename, 'utf8')
      const result = await hexo.post.render(filename, { content: markdown.slice(markdown.indexOf('<section')) })
      const template = document.createElement('template')
      template.innerHTML = result.content
      const content = template.content
      expect(Array.from(content.querySelectorAll(selector), a => a.getAttribute('href'))).toEqual(entries.map(entry => entry.url))
      expect(content.querySelector('button, .feature-loading, .updates-toolbar')).toBeNull()
      expect(content.querySelector('script[type="module"][data-pjax][src]')).not.toBeNull()
    }
  })

  it('invalidates just the two cached index consumers in the in-memory Page model', async () => {
    const hexo = new Hexo()
    await hexo.loadPlugin(path.resolve('scripts/tags/blog-content.js'))
    const pages = hexo.model('Page')
    for (const page of ['reading', 'updates', 'about']) {
      await pages.insert({ source: page + '/index.md', path: page + '/index.html', content: 'cached' })
    }
    const [invalidate] = hexo.extend.filter.list('before_generate')
    expect(invalidate.priority).toBeLessThan(10)
    await invalidate()
    expect(pages.findOne({ source: 'reading/index.md' }).content).toBeUndefined()
    expect(pages.findOne({ source: 'updates/index.md' }).content).toBeUndefined()
    expect(pages.findOne({ source: 'about/index.md' }).content).toBe('cached')
  })
})
