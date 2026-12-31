// Butterfly computes its document title before the sharing metadata partial.
hexo.extend.filter.register('template_locals', locals => {
  if (locals.page.type === '404') locals.page.title = '404 · 页面没有找到'
  return locals
})

hexo.extend.filter.register('after_render:html', (html, { page }) => {
  if (!page || !(page.current > 1)) return html
  return html.replace('</title>', ' · 第 ' + page.current + ' 页</title>')
})
