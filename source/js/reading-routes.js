// The route links are static. Only offer saving when the memory API is available.
function setSaved (button, saved) {
  button.textContent = saved ? '已加入稍后读' : '稍后读最后一篇'
  button.setAttribute('aria-pressed', String(saved))
}

function init () {
  const root = document.getElementById('reading-routes-app')
  const memory = window.__readingMemory
  if (!root || !memory?.hasSaved || !memory.toggleSaved) return

  for (const card of root.querySelectorAll('.reading-route-card')) {
    const actions = card.querySelector('.feature-actions')
    const last = card.querySelector('.reading-route-step:last-child a')
    if (!actions || !last) continue

    let button = actions.querySelector('[data-reading-save]')
    const url = last.getAttribute('href')
    if (!button) {
      const title = last.textContent
      button = document.createElement('button')
      button.type = 'button'
      button.className = 'feature-button secondary'
      button.dataset.readingSave = url
      button.dataset.readingTitle = title
      button.setAttribute('aria-label', '稍后读最后一篇：' + title)
      button.addEventListener('click', () => {
        const saved = window.__readingMemory.toggleSaved({ title, url })
        setSaved(button, saved)
      })
      actions.append(button)
    }
    setSaved(button, memory.hasSaved(url))
  }
}

// Module scripts run once per document, including Butterfly's data-pjax reinsertion.
document.addEventListener('pjax:complete', init)
init()
