const fs = require('node:fs')
const path = require('node:path')

// Publish only the browser assets and their licenses, not entire npm packages.
hexo.extend.generator.register('theme-assets', () => {
  const icons = path.dirname(require.resolve('@fortawesome/fontawesome-free/package.json'))
  const pjax = path.dirname(require.resolve('pjax'))
  const asset = (dir, name, file) => ({
    path: 'vendor/' + name + '/' + file,
    data: () => fs.createReadStream(path.join(dir, file))
  })
  return [
    asset(pjax, 'pjax', 'pjax.min.js'),
    asset(pjax, 'pjax', 'LICENSE'),
    asset(icons, 'fa', 'LICENSE.txt'),
    asset(icons, 'fa', 'css/all.min.css'),
    ...fs.readdirSync(path.join(icons, 'webfonts'))
      .filter(file => file.endsWith('.woff2'))
      .map(file => asset(icons, 'fa', 'webfonts/' + file))
  ]
})
