import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderUpdates } from '../../scripts/tags/blog-content.js'

const item = {
  title: '修订 "1" <img src=x>',
  summary: '<script>wrong()</script>',
  date: '2026-01-01',
  version: '1.0.0',
  url: '/first/',
  categories: ['技术研究', '博客搭建']
}
const updates = [
  item,
  { ...item, url: '/second/', categories: ['音乐札记'] },
  { ...item, url: '/third/', categories: ['博客搭建'] }
]

function mount (items) {
  document.body.innerHTML = '<div id="recent-updates-app">' + renderUpdates(items) + '</div>'
}

function navigate () {
  document.dispatchEvent(new Event('pjax:complete'))
}

describe('recent updates', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
    mount(updates)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.replaceChildren()
  })

  it('renders escaped links and summaries without client controls or executable data', () => {
    expect(document.querySelectorAll('.updates-timeline-item')).toHaveLength(3)
    expect(document.querySelector('a').textContent).toBe(item.title)
    expect(document.querySelector('p').textContent).toBe(item.summary)
    expect(document.querySelector('button, img, script, .feature-loading')).toBeNull()
    expect(() => renderUpdates([{ ...item, url: '//external.invalid/' }])).toThrow(/local permalink/)
    expect(() => renderUpdates([{ ...item, url: 'javascript:alert(1)' }])).toThrow(/local permalink/)
  })

  it('filters across all categories, exposes one active option and restores the original nodes', async () => {
    const links = () => Array.from(document.querySelectorAll('.updates-timeline-item a'))
    const original = links()
    await import('../../source/js/recent-updates.js')
    navigate()
    navigate()
    expect(document.querySelectorAll('.updates-toolbar')).toHaveLength(1)
    expect(document.querySelectorAll('[data-update-filter]')).toHaveLength(4)
    const filter = name => document.querySelector('[data-update-filter="' + name + '"]')
    const active = () => document.querySelectorAll('.updates-toolbar [aria-pressed="true"]')
    expect(active()[0]).toBe(filter('all'))
    filter('博客搭建').click()
    expect(links()).toEqual([original[0], original[2]])
    expect(filter('博客搭建').classList.contains('secondary')).toBe(false)
    expect(filter('all').classList.contains('secondary')).toBe(true)
    expect(filter('all').getAttribute('aria-pressed')).toBe('false')
    expect(active()).toHaveLength(1)
    expect(active()[0]).toBe(filter('博客搭建'))
    navigate()
    filter('音乐札记').click()
    expect(links()).toEqual([original[1]])
    filter('all').click()
    expect(links()).toEqual(original)
    expect(links()[0]).toBe(original[0])
    expect(active()[0]).toBe(filter('all'))

    mount(updates)
    navigate()
    filter('技术研究').click()
    expect(links().map(link => link.getAttribute('href'))).toEqual(['/first/'])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('leaves an empty timeline free of filters and loading text', async () => {
    mount([])
    await import('../../source/js/recent-updates.js')
    navigate()
    expect(document.querySelector('.feature-empty')).not.toBeNull()
    expect(document.querySelector('button, .feature-loading')).toBeNull()
  })
})
