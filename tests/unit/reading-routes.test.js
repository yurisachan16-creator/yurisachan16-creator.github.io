import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderRoutes } from '../../scripts/tags/blog-content.js'

const route = {
  title: 'A & B',
  summary: '<script>wrong()</script>',
  accent: '#76bea7',
  keywords: ['<em>标签</em>'],
  entries: [
    { step: 1, url: '/start/', title: '开始', date: '2026-01-01', categories: ['技术研究'] },
    { step: 2, url: '/end/?x=1&y=2', title: '最后的 "一篇" <img src=x>', date: '2026-01-02', categories: [] }
  ]
}

function mount () {
  document.body.innerHTML = '<div id="reading-routes-app">' + renderRoutes([route]) + '</div>'
}

function navigate () {
  document.dispatchEvent(new Event('pjax:complete'))
}

describe('reading routes', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    mount()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    delete window.__readingMemory
    document.body.replaceChildren()
  })

  it('keeps the static start and step links without a memory API and escapes article data', async () => {
    await import('../../source/js/reading-routes.js')
    navigate()
    expect(document.querySelector('.feature-actions a').getAttribute('href')).toBe('/start/')
    const links = document.querySelectorAll('.reading-route-step a')
    expect(links).toHaveLength(2)
    expect(links[1].textContent).toBe(route.entries[1].title)
    expect(links[1].getAttribute('href')).toBe(route.entries[1].url)
    expect(document.querySelector('button, script, img, em')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('saves only the last article once per click, restores state and handles PJAX replacements', async () => {
    const last = route.entries[1]
    const saved = new Set([last.url])
    const toggleSaved = vi.fn(({ url }) => {
      if (!saved.delete(url)) saved.add(url)
      return saved.has(url)
    })
    window.__readingMemory = { hasSaved: url => saved.has(url), toggleSaved }
    await import('../../source/js/reading-routes.js')
    navigate()
    navigate()
    const button = document.querySelector('[data-reading-save]')
    expect(document.querySelectorAll('[data-reading-save]')).toHaveLength(1)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(button.textContent).toBe('已加入稍后读')
    button.click()
    expect(toggleSaved).toHaveBeenCalledTimes(1)
    expect(toggleSaved).toHaveBeenCalledWith({ url: last.url, title: last.title })
    expect(button.getAttribute('aria-pressed')).toBe('false')
    saved.add(last.url)
    navigate()
    expect(button.getAttribute('aria-pressed')).toBe('true')
    mount()
    navigate()
    const next = document.querySelector('[data-reading-save]')
    expect(next).not.toBe(button)
    next.click()
    expect(toggleSaved).toHaveBeenCalledTimes(2)
    expect(fetch).not.toHaveBeenCalled()
  })
})
