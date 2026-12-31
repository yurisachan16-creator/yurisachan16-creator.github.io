// Butterfly replaces the navigation and article on PJAX visits, but not the sidebar.
;(function () {
  'use strict'

  const narrow = window.matchMedia('(max-width: 768px)')
  function placeTools () {
    const hide = document.getElementById('rightside-config-hide')
    const show = document.getElementById('rightside-config-show')
    const style = document.getElementById('style-switcher-btn')
    if (!hide || !show || !style) return
    if (narrow.matches) hide.append(style)
    else show.insertBefore(style, document.getElementById('reading-memory-btn') || document.getElementById('go-up'))
  }
  narrow.addEventListener('change', placeTools)

  function enhancePage (event) {
    placeTools()
    const menu = document.getElementById('toggle-menu')
    const sidebar = document.getElementById('sidebar-menus')
    const settings = document.getElementById('rightside-config')
    const hidden = document.getElementById('rightside-config-hide')
    const search = document.querySelector('#search-button .search')
    const dialog = document.querySelector('#local-search .search-dialog')

    function syncMenu () {
      const open = sidebar.classList.contains('open')
      menu.setAttribute('aria-expanded', String(open))
      sidebar.inert = !open
    }
    function syncSettings () {
      const open = hidden.classList.contains('show')
      settings.setAttribute('aria-expanded', String(open))
      hidden.inert = !open
    }
    const observer = new MutationObserver(() => {
      if (menu && sidebar) syncMenu()
      if (settings && hidden) syncSettings()
    })
    if (menu && sidebar) {
      syncMenu()
      observer.observe(sidebar, { attributes: true, attributeFilter: ['class'] })
      menu.addEventListener('click', () => {
        syncMenu()
        sidebar.querySelector('a.site-page')?.focus({ preventScroll: true })
      })
    }
    if (settings && hidden) {
      settings.setAttribute('aria-controls', hidden.id)
      syncSettings()
      observer.observe(hidden, { attributes: true, attributeFilter: ['class'] })
    }
    if (event?.type === 'pjax:complete' && location.hash.startsWith('#route-')) {
      const section = document.getElementById(location.hash.slice(1))
      if (section) requestAnimationFrame(() => section.scrollIntoView({ block: 'start', behavior: 'instant' }))
    }
    if (search && dialog) {
      dialog.setAttribute('role', 'dialog')
      dialog.setAttribute('aria-modal', 'true')
      dialog.setAttribute('aria-label', '搜索文章')
      dialog.querySelector('.search-close-button').setAttribute('aria-label', '关闭搜索')
      dialog.querySelector('input').setAttribute('aria-label', '文章关键词')
    }
    document.addEventListener('pjax:send', () => {
      observer.disconnect()
      document.querySelector('.exit-readmode')?.remove()
    }, { once: true })
    document.querySelectorAll('#pagination a.extend').forEach(link => {
      link.setAttribute('aria-label', link.classList.contains('next') ? '下一页' : '上一页')
    })
    document.querySelectorAll('#article-container .highlight table, #article-container .table-wrap').forEach(el => {
      el.tabIndex = 0
    })
    document.querySelectorAll('.social-share a').forEach(link => {
      const platform = { 'icon-weibo': '微博', 'icon-qq': 'QQ', 'icon-wechat': '微信' }
      for (const [cls, value] of Object.entries(platform)) {
        if (link.classList.contains(cls)) link.setAttribute('aria-label', '分享到' + value)
      }
    })
  }

  document.addEventListener('DOMContentLoaded', () => {
    // Only include fields present exactly once on every page; PJAX pairs them by index.
    const selectors = window.pjax?.options?.selectors
    if (selectors) {
      // PJAX executes script selectors, including JSON-LD. Copy the metadata
      // alongside the canonical link instead of evaluating data as JavaScript.
      const canonical = 'link[rel="canonical"]'
      window.pjax.options.switches[canonical] = function (oldLink, newLink) {
        const extra = 'head script[type="application/ld+json"], head meta[property^="article:"]'
        document.querySelectorAll(extra).forEach(node => node.remove())
        newLink.ownerDocument.querySelectorAll(extra).forEach(node => document.head.append(node.cloneNode(true)))
        oldLink.replaceWith(newLink.cloneNode(true))
        this.onSwitch()
      }
      for (const selector of [canonical, 'meta[name="robots"]', 'meta[name="description"]',
        'meta[property="og:title"]', 'meta[property="og:url"]', 'meta[property="og:image"]',
        'meta[property="og:type"]', 'meta[property="og:description"]', 'meta[name="twitter:image"]']) {
        if (!selectors.includes(selector) && document.querySelector(selector)) selectors.push(selector)
      }
    }
    enhancePage()
  })
  document.addEventListener('pjax:complete', enhancePage)
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return
    if (document.body.classList.contains('read-mode')) {
      document.querySelector('.exit-readmode')?.click()
    } else if (document.querySelector('#sidebar-menus.open')) {
      document.getElementById('menu-mask').click()
      document.getElementById('toggle-menu')?.focus({ preventScroll: true })
    } else if (document.querySelector('#rightside-config-hide.show')) {
      document.getElementById('rightside-config')?.click()
    } else if (document.activeElement.closest('#local-search')) {
      document.querySelector('#search-button .search')?.focus({ preventScroll: true })
    }
  })
  document.addEventListener('click', event => {
    if (event.target.closest('#readmode')) {
      const exit = document.querySelector('.exit-readmode')
      exit?.setAttribute('aria-label', '退出阅读模式')
      exit?.focus({ preventScroll: true })
      exit?.addEventListener('click', () => document.getElementById('rightside-config')?.focus({ preventScroll: true }), { once: true })
    }
    if (event.target.closest('.search-close-button, #search-mask')) {
      document.querySelector('#search-button .search')?.focus({ preventScroll: true })
    }
    if (document.querySelector('#rightside-config-hide.show') && !event.target.closest('#rightside-config')) {
      document.getElementById('rightside-config')?.click()
    }
  })
})()
