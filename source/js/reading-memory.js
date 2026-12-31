/**
 * reading-memory.js
 * Local-only reading history and saved posts. No backend, no account, no secrets.
 */
;(function () {
  'use strict'

  var STORAGE_KEY = 'reading_memory_v1'
  var RESUME_KEY = 'reading_memory_resume_v1'
  var DRAWER_ID = 'reading-memory-drawer'
  var MASK_ID = 'reading-memory-mask'
  var BUTTON_ID = 'reading-memory-btn'
  var INLINE_ID = 'reading-memory-inline'
  var MAX_HISTORY = 30
  var MAX_SAVED = 80
  var HEADINGS = 'h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]'
  var HEADER_OFFSET = 80
  var currentPage
  var saveTimer
  var pendingResume
  var drawerOpener

  function readState () {
    try {
      var raw = localStorage.getItem(STORAGE_KEY)
      var parsed = raw ? JSON.parse(raw) : {}
      return {
        saved: normalizeList(parsed.saved).slice(0, MAX_SAVED),
        history: normalizeList(parsed.history).slice(0, MAX_HISTORY)
      }
    } catch (_) {
      return { saved: [], history: [] }
    }
  }

  function writeState (state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        saved: state.saved.slice(0, MAX_SAVED),
        history: state.history.slice(0, MAX_HISTORY)
      }))
      return true
    } catch (_) {
      return false
    }
  }

  function normalizeList (items) {
    var seen = {}
    return (Array.isArray(items) ? items : []).map(normalizeEntry).filter(function (entry) {
      if (!entry.url || seen[entry.url]) return false
      seen[entry.url] = true
      return true
    })
  }

  function normalizeEntry (entry) {
    entry = entry || {}
    var normalized = {
      title: stripText(entry.title) || '未命名文章',
      url: normalizeUrl(entry.url),
      date: stripText(entry.date),
      savedAt: stripText(entry.savedAt),
      readAt: stripText(entry.readAt),
      progress: clampPercent(entry.progress)
    }
    if (normalized.progress && typeof entry.anchor === 'string' && entry.anchor) {
      normalized.anchor = entry.anchor
      if (Number.isFinite(entry.sectionRatio)) {
        normalized.sectionRatio = Math.min(1, Math.max(0, entry.sectionRatio))
      }
    }
    return normalized
  }

  function normalizeUrl (url) {
    var raw = String(url || '').trim()
    if (!raw) return ''
    try {
      var parsed = new URL(raw, window.location.origin)
      if (parsed.origin !== window.location.origin || !/^\/(?!\/)/.test(parsed.pathname)) return ''
      return parsed.pathname.replace(/\/index\.html$/, '/')
    } catch (_) {
      return ''
    }
  }

  function stripText (value) {
    return String(value || '').replace(/\s+/g, ' ').trim()
  }

  function clampPercent (value) {
    var parsed = Number(value)
    if (!Number.isFinite(parsed)) return 0
    return Math.max(0, Math.min(100, Math.round(parsed)))
  }

  function getArticle () {
    var post = document.getElementById('post')
    return post && (post.querySelector('#article-container') || post.querySelector('.post-content, article') || post)
  }

  function getPosition (article) {
    var rect = article.getBoundingClientRect()
    var height = rect.height || article.scrollHeight
    var distance = height - window.innerHeight
    var progress = distance > 0 ? clampPercent(-rect.top / distance * 100)
      : (height && rect.top + height <= window.innerHeight ? 100 : 0)
    var position = { progress: progress }
    if (progress) {
      var headings = article.querySelectorAll(HEADINGS)
      // Store a fraction within the active section, not a viewport-specific pixel offset.
      var end = rect.top + height
      for (var i = headings.length - 1; i >= 0; i--) {
        var start = headings[i].getBoundingClientRect().top
        if (start <= HEADER_OFFSET) {
          position.anchor = headings[i].id
          if (end > start) position.sectionRatio = Math.min(1, (HEADER_OFFSET - start) / (end - start))
          break
        }
        end = start
      }
    }
    return position
  }

  function getCurrentEntry () {
    var article = getArticle()
    if (!article) return null
    var titleNode = document.querySelector('#article-title, .post-title, h1')
    var title = titleNode ? stripText(titleNode.textContent) : stripText(document.title.split('|')[0])
    return Object.assign({
      title: title,
      url: normalizeUrl(window.location.pathname),
      date: new Date().toISOString().slice(0, 10),
      readAt: new Date().toISOString()
    }, getPosition(article))
  }

  function keepFurthest (entry, previous) {
    if (!previous || previous.progress < entry.progress) return
    if (previous.progress === entry.progress && entry.anchor) return
    entry.progress = previous.progress
    entry.sectionRatio = previous.sectionRatio
    if (previous.anchor) entry.anchor = previous.anchor
    else delete entry.anchor
  }

  function recordHistory (entry) {
    var normalized = normalizeEntry(entry)
    if (!normalized.url) return false
    var state = readState()
    state.history = [normalized].concat(state.history.filter(function (item) {
      if (item.url !== normalized.url) return true
      keepFurthest(normalized, item)
      return false
    }))
    var saved = state.saved.find(function (item) { return item.url === normalized.url })
    if (saved) {
      keepFurthest(normalized, saved)
      saved.progress = normalized.progress
      saved.anchor = normalized.anchor
      saved.sectionRatio = normalized.sectionRatio
    }
    return writeState(state)
  }

  function hasSaved (url) {
    var normalizedUrl = normalizeUrl(url)
    return readState().saved.some(function (item) {
      return item.url === normalizedUrl
    })
  }

  function toggleSaved (entry) {
    var normalized = normalizeEntry(entry)
    if (!normalized.url) return false
    var state = readState()
    var exists = state.saved.some(function (item) { return item.url === normalized.url })
    if (exists) {
      state.saved = state.saved.filter(function (item) {
        return item.url !== normalized.url
      })
    } else {
      normalized.savedAt = new Date().toISOString()
      keepFurthest(normalized, state.history.find(function (item) { return item.url === normalized.url }))
      state.saved = [normalized].concat(state.saved)
    }
    if (!writeState(state)) return exists
    refreshSaved()
    return !exists
  }

  function refreshSaved () {
    var saved = new Set(readState().saved.map(function (item) { return item.url }))
    document.querySelectorAll('[data-reading-save-current], [data-reading-save]').forEach(function (button) {
      var url = button.hasAttribute('data-reading-save-current') ? window.location.pathname : button.dataset.readingSave
      var active = saved.has(normalizeUrl(url))
      button.textContent = active ? '已加入稍后读' : (button.hasAttribute('data-reading-save') ? '稍后读最后一篇' : '加入稍后读')
      button.setAttribute('aria-pressed', String(active))
    })
    var drawer = document.getElementById(DRAWER_ID)
    if (drawer && !drawer.hidden) renderDrawer(getActiveTab(), true)
  }

  function getActiveTab () {
    var selected = document.querySelector('#' + DRAWER_ID + ' [aria-selected="true"]')
    return selected ? selected.dataset.readingMemoryTab : 'saved'
  }

  function injectRightsideButton () {
    if (document.getElementById(BUTTON_ID)) return
    var show = document.getElementById('rightside-config-show')
    if (!show) return
    var btn = document.createElement('button')
    btn.id = BUTTON_ID
    btn.type = 'button'
    btn.title = '稍后读'
    btn.setAttribute('aria-label', '打开稍后读和阅读历史')
    btn.setAttribute('aria-controls', DRAWER_ID)
    btn.setAttribute('aria-haspopup', 'dialog')
    btn.setAttribute('aria-expanded', 'false')
    btn.innerHTML = '<i class="fas fa-bookmark" aria-hidden="true"></i>'
    btn.addEventListener('click', function () {
      openDrawer('saved', btn)
    })

    var goUp = document.getElementById('go-up')
    if (goUp) show.insertBefore(btn, goUp)
    else show.appendChild(btn)
  }

  function ensureDrawer () {
    var mask = document.getElementById(MASK_ID)
    if (!mask) {
      mask = document.createElement('div')
      mask.id = MASK_ID
      mask.hidden = true
      mask.setAttribute('aria-hidden', 'true')
      mask.addEventListener('click', closeDrawer)
      document.body.appendChild(mask)
    }

    var drawer = document.getElementById(DRAWER_ID)
    if (!drawer) {
      drawer = document.createElement('aside')
      drawer.id = DRAWER_ID
      drawer.className = 'blog-feature-page'
      drawer.hidden = true
      drawer.setAttribute('role', 'dialog')
      drawer.setAttribute('aria-modal', 'true')
      drawer.setAttribute('aria-label', '稍后读和阅读历史')
      drawer.addEventListener('click', onDrawerClick)
      document.body.appendChild(drawer)
    }

    return drawer
  }

  function openDrawer (tab, opener) {
    flushProgress()
    var drawer = ensureDrawer()
    var mask = document.getElementById(MASK_ID)
    if (drawer.hidden) drawerOpener = opener || document.activeElement
    drawer.hidden = false
    if (mask) mask.hidden = false
    setDrawerExpanded(true)
    renderDrawer(tab || 'saved')
  }

  function closeDrawer (restoreFocus) {
    var drawer = document.getElementById(DRAWER_ID)
    var mask = document.getElementById(MASK_ID)
    if (drawer) {
      drawer.hidden = true
      drawer.replaceChildren()
    }
    if (mask) mask.hidden = true
    setDrawerExpanded(false)
    if (restoreFocus !== false && drawerOpener && drawerOpener.isConnected) drawerOpener.focus({ preventScroll: true })
    drawerOpener = null
  }

  function setDrawerExpanded (expanded) {
    document.querySelectorAll('#' + BUTTON_ID + ', [data-reading-open-history]').forEach(function (button) {
      button.setAttribute('aria-expanded', String(expanded))
    })
  }

  function renderTab (tab, label, active) {
    return '<button type="button" role="tab" id="reading-memory-tab-' + tab + '" data-reading-memory-tab="' + tab +
      '" aria-controls="reading-memory-panel" tabindex="' + (active ? '0' : '-1') + '" aria-selected="' + active + '">' + label + '</button>'
  }

  function renderDrawer (tab, preserveFocus) {
    var drawer = ensureDrawer()
    var state = readState()
    var active = tab === 'history' ? 'history' : 'saved'
    var list = active === 'history' ? state.history : state.saved
    var focused = preserveFocus && document.activeElement
    var item = focused && focused.closest('.reading-memory-item')
    var index = item && Array.prototype.indexOf.call(drawer.querySelectorAll('.reading-memory-item'), item)
    drawer.innerHTML = [
      '<div class="reading-memory-header">',
        '<strong>阅读记录</strong>',
        '<button type="button" class="reading-memory-button secondary" aria-label="关闭阅读记录" data-reading-memory-close><i class="fas fa-times" aria-hidden="true"></i></button>',
      '</div>',
      '<div class="reading-memory-tabs" role="tablist" aria-label="阅读记录">',
        renderTab('saved', '稍后读 ' + state.saved.length, active === 'saved'),
        renderTab('history', '最近阅读 ' + state.history.length, active === 'history'),
      '</div>',
      '<div class="reading-memory-list" role="tabpanel" id="reading-memory-panel" aria-labelledby="reading-memory-tab-' + active + '">' + renderList(list, active) + '</div>'
    ].join('')

    var next = drawer.querySelector('[aria-selected="true"]')
    if (item && list.length) {
      var url = item.querySelector('a').getAttribute('href')
      var match = list.findIndex(function (entry) { return entry.url === url })
      var row = drawer.querySelectorAll('.reading-memory-item')[match < 0 ? Math.min(index, list.length - 1) : match]
      next = row.querySelector(focused.tagName) || row.querySelector('a')
    } else if (focused && focused.hasAttribute('data-reading-memory-close')) {
      next = drawer.querySelector('[data-reading-memory-close]')
    }
    next.focus()
  }

  function renderList (items, mode) {
    if (!items.length) return '<div class="feature-empty">' + (mode === 'history' ? '还没有阅读历史。' : '还没有稍后读。') + '</div>'
    return items.map(function (item) {
      var time = mode === 'history' ? item.readAt : item.savedAt
      var meta = [
        time ? formatTime(time) : '',
        mode === 'history' && item.progress ? '读到 ' + item.progress + '%' : ''
      ].filter(Boolean).join(' · ')
      return [
        '<article class="reading-memory-item">',
          '<a href="' + escapeHtml(item.url) + '">' + escapeHtml(item.title) + '</a>',
          meta ? '<small>' + escapeHtml(meta) + '</small>' : '',
          mode === 'history' && item.progress ? '<button type="button" class="reading-memory-button secondary" data-reading-resume="' + escapeHtml(item.url) + '" aria-label="继续阅读：' + escapeHtml(item.title) + '">继续阅读</button>' : '',
          mode === 'saved' ? '<button type="button" class="reading-memory-button secondary" data-reading-unsave="' + escapeHtml(item.url) + '" aria-label="移出稍后读：' + escapeHtml(item.title) + '">移出稍后读</button>' : '',
        '</article>'
      ].join('')
    }).join('')
  }

  function onDrawerClick (event) {
    var button = event.target.closest('button')
    if (!button) return
    if (button.hasAttribute('data-reading-memory-close')) closeDrawer()
    else if (button.dataset.readingMemoryTab) renderDrawer(button.dataset.readingMemoryTab)
    else if (button.dataset.readingResume) requestResume(button.dataset.readingResume)
    else if (button.dataset.readingUnsave) toggleSaved({ url: button.dataset.readingUnsave })
  }

  function renderInlinePanel () {
    var existed = document.getElementById(INLINE_ID)
    if (existed) existed.remove()
    if (!currentPage) return false
    var target = document.querySelector('#article-container')
    if (!target) return false

    var saved = hasSaved(currentPage.url)
    var panel = document.createElement('section')
    panel.id = INLINE_ID
    panel.className = 'reading-memory-inline blog-feature-page'
    panel.innerHTML = [
      '<h3>阅读动作</h3>',
      '<div class="reading-memory-actions">',
        '<button type="button" class="reading-memory-button" data-reading-save-current aria-pressed="' + saved + '">' + (saved ? '已加入稍后读' : '加入稍后读') + '</button>',
        '<button type="button" class="reading-memory-button secondary" data-reading-open-history aria-haspopup="dialog" aria-controls="' + DRAWER_ID + '" aria-expanded="false">最近阅读</button>',
        '<a class="reading-memory-button secondary" href="/reading/">阅读路线</a>',
      '</div>'
    ].join('')
    target.parentNode.insertBefore(panel, target.nextSibling)
    window.pjax?.refresh?.(panel)

    var saveBtn = panel.querySelector('[data-reading-save-current]')
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        toggleSaved(getCurrentEntry())
      })
    }

    var historyBtn = panel.querySelector('[data-reading-open-history]')
    if (historyBtn) {
      historyBtn.addEventListener('click', function () {
        openDrawer('history', historyBtn)
      })
    }
    return true
  }

  function isCurrentPage (page) {
    return page && !page.leaving && page === currentPage && page.article === getArticle() && page.url === normalizeUrl(window.location.pathname)
  }

  function flushProgress () {
    clearTimeout(saveTimer)
    saveTimer = null
    if (!isCurrentPage(currentPage)) return
    var entry = getCurrentEntry()
    if (entry.progress < currentPage.progress) return
    if (entry.progress === currentPage.progress && entry.anchor === currentPage.anchor &&
        entry.sectionRatio === currentPage.sectionRatio) return
    if (recordHistory(entry)) {
      currentPage.progress = entry.progress
      currentPage.anchor = entry.anchor
      currentPage.sectionRatio = entry.sectionRatio
    }
  }

  function scheduleProgress () {
    if (currentPage && !currentPage.leaving && !saveTimer) saveTimer = setTimeout(flushProgress, 500)
  }

  function resumeReading (page, entry) {
    if (!entry || !entry.progress) return
    var initialHash = window.location.hash
    // PJAX may reset the scroll position after dispatching pjax:complete.
    window.requestAnimationFrame(function () {
      if (!isCurrentPage(page) || entry.url !== page.url || window.location.hash !== initialHash) return
      var article = page.article
      var headings = Array.from(article.querySelectorAll(HEADINGS))
      var matches = entry.anchor && headings.filter(function (heading) {
        return heading.id === entry.anchor
      })
      var rect = article.getBoundingClientRect()
      var distance = Math.max(0, (rect.height || article.scrollHeight) - window.innerHeight)
      var top = rect.top + distance * entry.progress / 100
      var target = article
      if (matches && matches.length === 1) {
        target = matches[0]
        var start = target.getBoundingClientRect().top
        var next = headings[headings.indexOf(target) + 1]
        var end = next ? next.getBoundingClientRect().top : rect.top + (rect.height || article.scrollHeight)
        top = start - HEADER_OFFSET + Math.max(0, end - start) * (entry.sectionRatio || 0)
      }
      if (!target.hasAttribute('tabindex')) {
        target.tabIndex = -1
        target.addEventListener('blur', function () { target.removeAttribute('tabindex') }, { once: true })
      }
      target.focus({ preventScroll: true })
      window.scrollTo({ top: Math.max(0, window.scrollY + top), behavior: 'instant' })
    })
  }

  function requestResume (url) {
    var entry = readState().history.find(function (item) { return item.url === url })
    if (!entry || !entry.progress) return
    closeDrawer(false)
    if (isCurrentPage(currentPage) && entry.url === currentPage.url) {
      resumeReading(currentPage, entry)
      return
    }

    // Only carry a short-lived, tab-local intent; never put reading data in a URL.
    pendingResume = { url: entry.url, expires: Date.now() + 30000 }
    try { sessionStorage.setItem(RESUME_KEY, JSON.stringify(pendingResume)) } catch (_) {}
    if (window.pjax && typeof window.pjax.loadUrl === 'function') {
      try { return window.pjax.loadUrl(entry.url) } catch (_) {}
    }
    window.location.assign(entry.url)
  }

  function takeResume () {
    var intent = pendingResume
    pendingResume = null
    try {
      var raw = sessionStorage.getItem(RESUME_KEY)
      sessionStorage.removeItem(RESUME_KEY)
      if (!intent && raw) intent = JSON.parse(raw)
    } catch (_) {}
    if (!intent || !(intent.expires > Date.now()) || window.location.hash) return
    if (!currentPage || currentPage.url !== intent.url) return
    return readState().history.find(function (item) { return item.url === intent.url })
  }

  function onDrawerKey (event) {
    var drawer = document.getElementById(DRAWER_ID)
    if (!drawer || drawer.hidden) return
    if (event.key === 'Escape') {
      event.preventDefault()
      closeDrawer()
    } else if (event.key === 'Tab') {
      var controls = drawer.querySelectorAll('button:not([tabindex="-1"]), a[href]')
      var first = controls[0]
      var last = controls[controls.length - 1]
      if (!drawer.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    } else if (document.activeElement.matches('[data-reading-memory-tab]')) {
      var tab = getActiveTab()
      if (event.key === 'Home') tab = 'saved'
      else if (event.key === 'End') tab = 'history'
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') tab = tab === 'saved' ? 'history' : 'saved'
      else return
      event.preventDefault()
      renderDrawer(tab)
    }
  }

  function bindGlobalEvents () {
    document.addEventListener('keydown', onDrawerKey)
    window.addEventListener('scroll', scheduleProgress, { passive: true })
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) flushProgress()
    })
    window.addEventListener('pagehide', function () {
      flushProgress()
      closeDrawer(false)
      pendingResume = null
    })
    window.addEventListener('pageshow', function (event) {
      if (event.persisted) refreshSaved()
    })
    window.addEventListener('storage', function (event) {
      if (event.key === STORAGE_KEY || event.key === null) refreshSaved()
    })
    document.addEventListener('pjax:send', function () {
      flushProgress()
      if (currentPage) currentPage.leaving = true
      closeDrawer(false)
    })
    document.addEventListener('pjax:error', function () {
      takeResume()
      if (currentPage) currentPage.leaving = false
    })
    document.addEventListener('pjax:complete', init)
  }

  function init (event) {
    clearTimeout(saveTimer)
    saveTimer = null
    closeDrawer(false)
    injectRightsideButton()
    ensureDrawer()
    var entry = getCurrentEntry()
    currentPage = entry && { url: entry.url, article: getArticle(), progress: 0 }
    var resume = takeResume()
    if (entry) {
      // The incoming DOM can still be at the previous article's scroll offset.
      if (event && event.type === 'pjax:complete') {
        entry.progress = 0
        delete entry.anchor
        delete entry.sectionRatio
        scheduleProgress()
      }
      recordHistory(entry)
      currentPage.progress = entry.progress
      currentPage.anchor = entry.anchor
      currentPage.sectionRatio = entry.sectionRatio
      resumeReading(currentPage, resume)
    }
    renderInlinePanel()
  }

  function escapeHtml (value) {
    return String(value || '').replace(/[&<>"']/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
    })
  }

  function formatTime (value) {
    var date = new Date(value)
    if (Number.isNaN(date.getTime())) return String(value || '')
    return date.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  if (!window.__readingMemory) {
    window.__readingMemory = {
      readState: readState,
      recordHistory: recordHistory,
      hasSaved: hasSaved,
      toggleSaved: toggleSaved,
      openDrawer: openDrawer,
      closeDrawer: closeDrawer,
      getCurrentEntry: getCurrentEntry
    }
    bindGlobalEvents()
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true })
    else init()
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Object.assign({ normalizeEntry: normalizeEntry, normalizeUrl: normalizeUrl }, window.__readingMemory)
  }
})()
