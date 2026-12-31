// Derive filters from the static timeline so the HTML remains the only data source.
function init () {
  const root = document.getElementById('recent-updates-app')
  const timeline = root?.querySelector('.updates-timeline')
  if (!timeline || root.querySelector('.updates-toolbar')) return

  const items = Array.from(timeline.querySelectorAll('.updates-timeline-item'))
  const categories = new Map()
  for (const item of items) {
    for (const label of item.querySelectorAll('[data-update-category]')) {
      const category = label.textContent
      if (!categories.has(category)) categories.set(category, new Set())
      categories.get(category).add(item)
    }
  }
  if (categories.size < 2) return

  const toolbar = document.createElement('div')
  toolbar.className = 'updates-toolbar'
  toolbar.setAttribute('role', 'group')
  toolbar.setAttribute('aria-label', '按分类筛选更新')

  function addFilter (category, entries) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = category ? 'feature-button secondary' : 'feature-button'
    button.dataset.updateFilter = category || 'all'
    button.textContent = category || '全部'
    button.setAttribute('aria-pressed', String(!category))
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return
      for (const option of toolbar.children) {
        option.classList.toggle('secondary', option !== button)
        option.setAttribute('aria-pressed', String(option === button))
      }
      timeline.replaceChildren(...entries)
    })
    toolbar.append(button)
  }

  addFilter(null, items)
  for (const category of [...categories.keys()].sort((a, b) => a.localeCompare(b, 'zh-CN'))) {
    addFilter(category, categories.get(category))
  }
  timeline.before(toolbar)
}

document.addEventListener('pjax:complete', init)
init()
