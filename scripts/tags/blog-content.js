const { readFileSync } = require('node:fs')
const path = require('node:path')

function escapeHtml (value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char])
}

function href (url) {
  if (!/^\/(?!\/)/.test(url) || /[\\\u0000-\u001f]/.test(url)) {
    throw new Error('Expected a local permalink in blog-content-index.json')
  }
  return escapeHtml(url)
}

function renderStep (entry) {
  const meta = [entry.date, entry.categories.join(' / ')].filter(Boolean).join(' · ')
  return `<li class="reading-route-step">
    <span class="reading-route-step-num" aria-hidden="true">${escapeHtml(entry.step)}</span>
    <span><a href="${href(entry.url)}">${escapeHtml(entry.title)}</a><small>${escapeHtml(meta)}</small></span>
  </li>`
}

function renderRoute (route) {
  const { entries } = route
  const accent = /^#[0-9a-f]{6}$/i.test(route.accent) ? route.accent : '#49b1f5'
  const keywords = route.keywords.slice(0, 3).map(word => `<span>${escapeHtml(word)}</span>`)
  return `<article id="route-${escapeHtml(route.id)}" class="reading-route-card" style="--route-accent:${accent}">
    <div><h3>${escapeHtml(route.title)}</h3><p>${escapeHtml(route.summary)}</p></div>
    <div class="reading-route-meta"><span>${entries.length} 篇</span>${keywords.join('')}</div>
    <ol class="reading-route-list">${entries.map(renderStep).join('')}</ol>
    <div class="feature-actions"><a class="feature-button" href="${href(entries[0].url)}">从第一篇开始</a></div>
  </article>`
}

function renderRoutes (routes) {
  const cards = routes.filter(route => route.entries.length).map(renderRoute)
  return cards.length
    ? `<div class="reading-route-grid">${cards.join('')}</div>`
    : '<div class="feature-empty">暂时没有可用路线。</div>'
}

function renderUpdate (item) {
  const categories = item.categories.length ? item.categories : ['未分类']
  const labels = categories.map(name => `<span data-update-category>${escapeHtml(name)}</span>`)
  return `<article class="updates-timeline-item">
    <small>${escapeHtml(item.date)} · v${escapeHtml(item.version)} · ${labels.join(' / ')}</small>
    <h3><a href="${href(item.url)}">${escapeHtml(item.title)}</a></h3>
    <p>${escapeHtml(item.summary)}</p>
  </article>`
}

function renderUpdates (updates) {
  return updates.length
    ? `<div class="updates-timeline">${updates.map(renderUpdate).join('')}</div>`
    : '<div class="feature-empty">暂时没有更新记录。</div>'
}

if (typeof hexo !== 'undefined') {
  let index
  function getIndex () {
    index ??= JSON.parse(readFileSync(path.join(hexo.source_dir, 'data/blog-content-index.json'), 'utf8'))
    return index
  }

  // Hexo otherwise reuses cached page content when only the index changed.
  hexo.extend.filter.register('before_generate', async () => {
    index = null
    await hexo.model('Page').update(
      { source: { $in: ['reading/index.md', 'updates/index.md'] } },
      { $unset: { content: true } }
    )
  }, 5)
  hexo.extend.tag.register('reading_routes', () => renderRoutes(getIndex().routes))
  hexo.extend.tag.register('recent_updates', () => renderUpdates(getIndex().updates))
  hexo.extend.helper.register('reading_neighbors', function (post) {
    const url = '/' + post.path.replace(/^\/+/, '').replace(/index\.html$/, '')
    for (const route of getIndex().routes) {
      const pos = route.entries.findIndex(entry => entry.url === url)
      if (pos !== -1) {
        return { route, step: pos + 1, previous: route.entries[pos - 1], next: route.entries[pos + 1] }
      }
    }
  })
}

module.exports = { renderRoutes, renderUpdates }
