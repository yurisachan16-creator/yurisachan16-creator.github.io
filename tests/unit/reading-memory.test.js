import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const key = 'reading_memory_v1'
const $ = (selector) => document.querySelector(selector)
const dispatch = (type) => document.dispatchEvent(new Event(type))

function loadModule () {
  const modulePath = require.resolve('../../source/js/reading-memory.js')
  delete require.cache[modulePath]
  return require(modulePath)
}

function installMemoryLocalStorage () {
  const store = new Map()
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem (key) {
        return store.has(key) ? store.get(key) : null
      },
      setItem (key, value) {
        store.set(key, String(value))
      },
      removeItem (key) {
        store.delete(key)
      },
      clear () {
        store.clear()
      }
    }
  })
}

function setupDOM () {
  installMemoryLocalStorage()
  document.head.innerHTML = ''
  document.body.innerHTML = `
    <div id="rightside-config-show"><button id="go-up" type="button"></button></div>
  `
}

function post (url = '/posts/a/', height = 2600) {
  window.history.replaceState({}, '', url)
  document.getElementById('content-inner')?.remove()
  document.body.insertAdjacentHTML('afterbegin', [
    '<main id="content-inner"><div id="post"><h1 class="post-title">第一篇</h1>',
    '<article id="article-container"><h2 id="一:节">一</h2><h3 id="two">二</h3></article>',
    '</div></main>'
  ].join(''))
  const article = $('#article-container')
  article.getBoundingClientRect = () => ({ top: 300 - window.scrollY, height })
  article.querySelector('h2').getBoundingClientRect = () => ({ top: 700 - window.scrollY })
  article.querySelector('h3').getBoundingClientRect = () => ({ top: 1700 - window.scrollY })
  return article
}

function scroll (y) {
  window.scrollY = y
  window.dispatchEvent(new Event('scroll'))
}

function startResume (memory, entry = {}) {
  memory.recordHistory({ title: '第一篇', url: '/posts/a/', progress: 50, ...entry })
  memory.openDrawer('history')
  $('[data-reading-resume]').click()
}

describe('reading-memory', () => {
  let listeners

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('scrollY', 0)
    vi.stubGlobal('innerHeight', 600)
    vi.stubGlobal('scrollTo', vi.fn())
    vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(fn, 16))
    window.history.replaceState({}, '', '/')
    sessionStorage.clear()
    setupDOM()
    listeners = [window, document].map(target => [target, vi.spyOn(target, 'addEventListener')])
  })

  afterEach(() => {
    for (const [target, spy] of listeners) {
      for (const args of spy.mock.calls) target.removeEventListener(...args)
    }
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    document.head.innerHTML = ''
    document.body.innerHTML = ''
    delete window.__readingMemory
  })

  it('records reading history with newest entry first and de-duplicates by URL', () => {
    const memory = loadModule()

    expect(memory.recordHistory({ title: '第一篇', url: '/posts/a/', progress: 12 })).toBe(true)
    expect(memory.recordHistory({ title: '第二篇', url: '/posts/b/', progress: 44 })).toBe(true)
    expect(memory.recordHistory({ title: '第一篇更新', url: '/posts/a/', progress: 70 })).toBe(true)

    const state = memory.readState()
    expect(state.history.map((entry) => entry.title)).toEqual(['第一篇更新', '第二篇'])
    expect(state.history[0].progress).toBe(70)
  })

  it('toggles saved posts and normalizes URLs', () => {
    const memory = loadModule()

    expect(memory.toggleSaved({ title: '稍后读', url: 'posts/a/index.html' })).toBe(true)
    expect(memory.hasSaved('/posts/a/')).toBe(true)
    expect(memory.toggleSaved({ title: '稍后读', url: '/posts/a/' })).toBe(false)
    expect(memory.hasSaved('/posts/a/')).toBe(false)
  })

  it('injects the rightside reading memory button once', () => {
    loadModule()
    loadModule()

    expect(document.querySelectorAll('#reading-memory-btn')).toHaveLength(1)
    expect(document.getElementById('reading-memory-btn').getAttribute('aria-label')).toBe('打开稍后读和阅读历史')
    expect(document.getElementById('reading-memory-btn').getAttribute('aria-controls')).toBe('reading-memory-drawer')
    expect(document.getElementById('reading-memory-btn').getAttribute('aria-expanded')).toBe('false')
  })

  it('updates drawer expanded state and closes with Escape', () => {
    const memory = loadModule()
    const button = document.getElementById('reading-memory-btn')
    const drawer = document.getElementById('reading-memory-drawer')

    memory.openDrawer('saved')

    expect(drawer.hidden).toBe(false)
    expect(button.getAttribute('aria-expanded')).toBe('true')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    expect(drawer.hidden).toBe(true)
    expect(button.getAttribute('aria-expanded')).toBe('false')
  })

  it('measures only the article and throttles scroll writes without waiting for scrolling to stop', () => {
    post()
    const memory = loadModule()
    loadModule()
    const writes = vi.spyOn(window.localStorage, 'setItem')
    for (let i = 0; i < 5; i++) {
      scroll(500 + i * 200)
      vi.advanceTimersByTime(95)
    }
    expect(writes).not.toHaveBeenCalled()
    vi.advanceTimersByTime(25)
    expect(writes).toHaveBeenCalledTimes(1)
    expect(memory.readState().history[0]).toMatchObject({ url: '/posts/a/', progress: 50, anchor: '一:节' })
    scroll(1300)
    vi.advanceTimersByTime(500)
    expect(writes).toHaveBeenCalledTimes(1)
    scroll(2300)
    window.dispatchEvent(new Event('pagehide'))
    vi.advanceTimersByTime(500)
    expect(writes).toHaveBeenCalledTimes(2)
    expect(memory.readState().history[0]).toMatchObject({ progress: 100, anchor: 'two' })
  })

  it('handles short and unmeasurable posts and flushes on visibility loss', () => {
    post('/short/', 500)
    const memory = loadModule()
    expect(memory.readState().history[0].progress).toBe(0)
    scroll(200)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    dispatch('visibilitychange')
    expect(memory.readState().history[0].progress).toBe(100)
    post('/empty/', 0)
    expect(window.__readingMemory.getCurrentEntry().progress).toBe(0)
  })

  it('captures a new section even when rounded progress did not change', () => {
    post()
    const memory = loadModule()
    scroll(619)
    vi.advanceTimersByTime(500)
    expect(memory.readState().history[0]).toMatchObject({ progress: 16 })
    expect(memory.readState().history[0].anchor).toBeUndefined()
    scroll(620)
    window.dispatchEvent(new Event('pagehide'))
    expect(memory.readState().history[0]).toMatchObject({ progress: 16, anchor: '一:节' })
  })

  it('saves the outgoing post, clears the drawer and never transfers its scroll offset to the next DOM', () => {
    post()
    const memory = loadModule()
    memory.openDrawer('history')
    scroll(1900)
    dispatch('pjax:send')
    expect(memory.readState().history[0].progress).toBe(80)
    expect($('#reading-memory-drawer').hidden).toBe(true)
    expect($('#reading-memory-mask').hidden).toBe(true)
    expect($('.reading-memory-item')).toBeNull()
    post('/posts/b/')
    $('#rightside-config-show').replaceChildren()
    dispatch('pjax:complete')
    scroll(0)
    vi.advanceTimersByTime(600)
    expect(memory.readState().history.map(item => item.progress)).toEqual([0, 80])
    $('#reading-memory-btn').click()
    dispatch('pjax:complete')
    expect($('#reading-memory-drawer').hidden).toBe(true)
    expect($('#reading-memory-btn').getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelectorAll('#reading-memory-inline')).toHaveLength(1)
  })

  it('does not attribute the old DOM to a failed PJAX destination and resumes saving on the original page', () => {
    post()
    const memory = loadModule()
    dispatch('pjax:send')
    window.history.replaceState({}, '', '/posts/failed/')
    dispatch('pjax:error')
    scroll(1300)
    vi.advanceTimersByTime(500)
    expect(memory.readState().history.map(item => item.url)).toEqual(['/posts/a/'])
    window.history.replaceState({}, '', '/posts/a/')
    scroll(1700)
    vi.advanceTimersByTime(500)
    expect(memory.readState().history[0].progress).toBe(70)
  })

  it('preserves v1 progress on an ordinary revisit; only an explicit resume scrolls to the section', () => {
    post()
    window.localStorage.setItem(key, JSON.stringify({
      history: [{ url: '/posts/a/index.html', progress: 50, anchor: '一:节' }]
    }))
    const memory = loadModule()
    scroll(500)
    vi.advanceTimersByTime(600)
    expect(memory.readState().history[0]).toMatchObject({ progress: 50, anchor: '一:节' })
    expect(window.scrollTo).not.toHaveBeenCalled()
    $('[data-reading-open-history]').click()
    expect($('.reading-memory-item a').getAttribute('href')).toBe('/posts/a/')
    expect($('.reading-memory-item small').textContent).toContain('读到 50%')
    $('[data-reading-resume]').click()
    vi.advanceTimersByTime(20)
    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 620 }))
    expect(document.activeElement).toBe($('h2'))
    expect($('#reading-memory-drawer').hidden).toBe(true)
  })

  it('restores a position inside a section, scaling when the section reflows', () => {
    const article = post()
    const memory = loadModule()
    scroll(1120)
    vi.advanceTimersByTime(500)
    expect(memory.readState().history[0].sectionRatio).toBeCloseTo(0.5)
    scroll(0)
    article.querySelector('h3').getBoundingClientRect = () => ({ top: 1900 })
    memory.openDrawer('history')
    $('[data-reading-resume]').click()
    vi.advanceTimersByTime(20)
    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 1220 }))
  })

  it('uses PJAX when present and falls back to the article percentage if a heading is missing or outside', () => {
    vi.stubGlobal('pjax', { loadUrl: vi.fn() })
    const memory = loadModule()
    startResume(memory, { anchor: 'outside' })
    expect(window.pjax.loadUrl).toHaveBeenCalledWith('/posts/a/')
    dispatch('pjax:send')
    post('/posts/a/index.html')
    document.body.insertAdjacentHTML('beforeend', '<h2 id="outside">站点标题</h2>')
    dispatch('pjax:complete')
    expect(window.scrollTo).not.toHaveBeenCalled()
    vi.advanceTimersByTime(20)
    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 1300 }))
    expect(document.activeElement).toBe($('#article-container'))
    dispatch('pjax:complete')
    vi.advanceTimersByTime(20)
    expect(window.scrollTo).toHaveBeenCalledTimes(1)
  })

  it('consumes a direct navigation intent once and avoids ambiguous heading IDs', () => {
    const article = post()
    article.querySelector('h3').id = '一:节'
    const url = '/posts/a/'
    window.localStorage.setItem(key, JSON.stringify({ history: [{ url, progress: 50, anchor: '一:节' }] }))
    sessionStorage.setItem('reading_memory_resume_v1', JSON.stringify({ url, expires: Date.now() + 1000 }))
    loadModule()
    vi.advanceTimersByTime(20)
    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 1300 }))
    expect(sessionStorage.getItem('reading_memory_resume_v1')).toBeNull()
  })

  it.each(['other post', 'hash', 'expired', 'error', 'replaced DOM', 'late hash'])('discards stale resume intent: %s', (scenario) => {
    vi.stubGlobal('pjax', { loadUrl: vi.fn() })
    startResume(loadModule(), { anchor: 'two' })
    dispatch('pjax:send')
    if (scenario === 'error') dispatch('pjax:error')
    if (scenario === 'expired') vi.advanceTimersByTime(31000)
    post(scenario === 'other post' ? '/posts/b/' : scenario === 'hash' ? '/posts/a/#one' : '/posts/a/')
    dispatch('pjax:complete')
    if (scenario === 'replaced DOM') post('/posts/b/')
    if (scenario === 'late hash') window.history.replaceState({}, '', '/posts/a/#two')
    vi.advanceTimersByTime(20)
    post('/posts/a/')
    dispatch('pjax:complete')
    vi.advanceTimersByTime(20)
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  it('syncs saved state for all normalized URL buttons, drawer removal and other tabs without replacing focus', () => {
    post()
    document.body.insertAdjacentHTML('beforeend', [
      '<button data-reading-save="/posts/a/index.html#one"></button>',
      '<button data-reading-save="posts/a/?from=reading"></button>',
      '<button data-reading-save="/posts/b/"></button>'
    ].join(''))
    const memory = loadModule()
    const save = $('[data-reading-save-current]')
    save.focus()
    save.click()
    expect(document.activeElement).toBe(save)
    expect(document.querySelectorAll('[aria-pressed="true"]')).toHaveLength(3)
    expect($('[data-reading-save]').textContent).toBe('已加入稍后读')
    scroll(1300)
    memory.openDrawer('saved')
    expect(memory.readState().saved[0]).toMatchObject({ progress: 50, anchor: '一:节' })
    $('[data-reading-unsave]').click()
    expect(document.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0)
    expect(save.textContent).toBe('加入稍后读')
    expect(document.activeElement).toBe($('[aria-selected="true"]'))
    window.localStorage.setItem(key, JSON.stringify({ saved: [{ title: '另一页保存', url: '/posts/a/' }] }))
    window.dispatchEvent(new StorageEvent('storage', { key }))
    expect(save.getAttribute('aria-pressed')).toBe('true')
    expect($('.reading-memory-item a').textContent).toBe('另一页保存')
    $('[data-reading-unsave]').focus()
    window.localStorage.setItem(key, JSON.stringify({ saved: [{ url: '/posts/b/' }, { url: '/posts/a/' }] }))
    window.dispatchEvent(new StorageEvent('storage', { key }))
    expect(document.activeElement.dataset.readingUnsave).toBe('/posts/a/')
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(document.activeElement.dataset.readingUnsave).toBe('/posts/a/')
  })

  it('supports dialog and tab keyboard navigation, focus wrap and return to the inline trigger', () => {
    post()
    loadModule()
    const trigger = $('[data-reading-open-history]')
    trigger.click()
    const dialog = $('#reading-memory-drawer')
    const press = key => document.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))
    expect(dialog.getAttribute('role')).toBe('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement.dataset.readingMemoryTab).toBe('history')
    press('ArrowLeft')
    expect(document.activeElement.dataset.readingMemoryTab).toBe('saved')
    expect($('[role="tabpanel"]').getAttribute('aria-labelledby')).toBe(document.activeElement.id)
    press('End')
    expect(document.activeElement.dataset.readingMemoryTab).toBe('history')
    $('.reading-memory-item a').focus()
    expect(press('Tab')).toBe(false)
    expect(document.activeElement).toBe($('[data-reading-memory-close]'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true }))
    expect(document.activeElement).toBe($('.reading-memory-item a'))
    press('Escape')
    expect(document.activeElement).toBe(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  })

  it('does not turn malformed or off-site stored URLs into navigation targets', () => {
    window.localStorage.setItem(key, JSON.stringify({
      history: [null, { url: '//other.example/path' }, { url: 'javascript:void(0)' }, { url: '/x/..//other.example/path' }]
    }))
    const memory = loadModule()
    memory.openDrawer('history')
    expect($('.reading-memory-item')).toBeNull()
    expect(memory.toggleSaved({ url: 'https://other.example/path' })).toBe(false)
  })

  it('does not show a successful save when browser storage rejects the write', () => {
    post()
    const memory = loadModule()
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => { throw new Error('quota') })
    $('[data-reading-save-current]').click()
    expect(memory.hasSaved('/posts/a/')).toBe(false)
    expect($('[data-reading-save-current]').getAttribute('aria-pressed')).toBe('false')
  })
})
