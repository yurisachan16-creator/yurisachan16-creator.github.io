import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const Hexo = require('hexo')

async function streamToString (stream) {
  let html = ''

  for await (const chunk of stream) {
    html += chunk.toString()
  }

  return html
}

describe('published blog pages', () => {
  let hexo

  beforeAll(async () => {
    hexo = new Hexo(process.cwd(), { silent: true })
    await hexo.init()
    await hexo.call('generate')
  }, 30000)

  afterAll(async () => {
    if (hexo) await hexo.exit()
  })

  it('does not render the article version section on post pages', async () => {
    const html = await streamToString(
      hexo.route.get('2025/11/25/my-first-blog/index.html')
    )

    expect(html).not.toContain('<section class="article-version">')
    expect(html).not.toContain('class="article-version__title">更新记录')
  })

  it('publishes consistent local search, sitemap and Atom links without private pages', async () => {
    const readXml = async path => {
      const xml = await streamToString(hexo.route.get(path))
      const doc = new DOMParser().parseFromString(xml, 'application/xml')
      expect(doc.querySelector('parsererror')).toBeNull()
      return doc
    }
    const search = await readXml('search.xml')
    const feed = await readXml('atom.xml')
    const sitemap = await readXml('sitemap.xml')
    const posts = hexo.locals.get('posts').toArray()
    const urls = [...search.querySelectorAll('entry url')].map(n => n.textContent)
    const locs = [...sitemap.querySelectorAll('loc')].map(n => n.textContent)
    const revisions = new Map([...feed.querySelectorAll('entry')].map(node => [
      node.querySelector('id').textContent, node.querySelector('updated').textContent
    ]))
    expect(urls).toHaveLength(posts.length)
    expect(feed.querySelectorAll('entry')).toHaveLength(Math.min(20, posts.length))
    expect(locs.some(loc => /\/admin\/|\.json$|\/404\.html/.test(loc))).toBe(false)
    for (const post of posts) {
      const url = new URL(post.permalink)
      expect(urls).toContain(url.pathname)
      expect(locs).toContain(url.href)
      const mapEntry = [...sitemap.querySelectorAll('url')].find(node => node.querySelector('loc').textContent === url.href)
      expect(mapEntry.querySelector('lastmod').textContent).toBe(post.updated.toISOString())
      if (revisions.has(url.href)) expect(revisions.get(url.href)).toBe(post.updated.toISOString())
      expect(hexo.route.list()).toContain(hexo.route.format(decodeURI(url.pathname)))
    }
  })

  it('sets the cover, heading, canonical and image dimensions on the pinned article', async () => {
    const path = '/2026/12/31/2026-year-in-review/'
    const parse = async p => new DOMParser().parseFromString(await streamToString(hexo.route.get(p)), 'text/html')
    const home = await parse('index.html')
    const first = home.querySelector('#recent-posts .article-title')
    expect(first.getAttribute('href')).toBe(path)
    expect(first.querySelector('.sticky')).not.toBeNull()
    const article = await parse(path)
    expect(article.querySelector('link[rel=canonical]').href).toBe(hexo.config.url + path)
    expect(article.querySelector('meta[property="og:image"]').content).toBe(hexo.config.url + path + 'cover.webp')
    expect(article.querySelector('meta[name="twitter:card"]').content).toBe('summary_large_image')
    expect(article.querySelectorAll('h1')).toHaveLength(1)
    expect(article.querySelectorAll('#article-container img[alt][width][height]')).toHaveLength(8)
    expect(article.querySelector('#article-container img').getAttribute('loading')).toBe('eager')
    expect(article.querySelector('img[data-lazy-src]')).toBeNull()
    expect((await parse('admin/comments/')).querySelector('meta[name=robots]').content).toContain('noindex')
  })
})
