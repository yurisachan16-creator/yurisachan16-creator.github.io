const path = require('node:path')
const fs = require('node:fs/promises')
const { parseFragment, serialize } = require('parse5')
const sharp = require('sharp')

// Hexo returns explicit permalinks with a leading slash. Generators such as
// searchdb add config.root themselves, so expose the same paths as native posts.
hexo.extend.filter.register('post_permalink', value => value.replace(/^\/+/, ''), 20)

const mobileWidth = 760
const largeImage = /\.(png|jpe?g|webp)$/i

// Keep the original address as the fallback. Generate only smaller responsive
// variants, including on cached Hexo builds where after_post_render is skipped.
async function variantWidth (source) {
  if (!largeImage.test(source) || (await fs.stat(source)).size < 120000) return 0
  const { width, height, orientation, pages } = await sharp(source).metadata()
  if (pages > 1) return 0
  const actual = orientation >= 5 ? height : width
  return actual > mobileWidth ? mobileWidth : 0
}

hexo.extend.generator.register('post-mobile-images', async () => {
  const routes = []
  for (const asset of hexo.model('PostAsset').toArray()) {
    if (!asset.path || !await variantWidth(asset.source)) continue
    routes.push({
      path: asset.path + '.mobile.webp',
      data: () => sharp(asset.source).rotate().resize(mobileWidth).webp({ quality: 86 }).toBuffer()
    })
  }
  return routes
})

hexo.extend.filter.register('after_post_render', async post => {
  if (!post.asset_dir || !post.content.includes('<img')) return post
  const root = parseFragment(post.content)
  const images = []
  function walk (node) {
    if (node.tagName === 'img') images.push(node)
    if (node.childNodes) node.childNodes.forEach(walk)
  }
  walk(root)
  const prefix = '/' + post.path
  for (const [index, img] of images.entries()) {
    const attrs = new Map(img.attrs.map(a => [a.name, a.value]))
    const src = attrs.get('src') || ''
    if (!src.startsWith(prefix)) continue
    const filename = decodeURIComponent(src.slice(prefix.length))
    if (path.basename(filename) !== filename || !/\.(png|webp|jpe?g|gif|avif)$/i.test(filename)) continue
    const source = path.join(post.asset_dir, filename)
    if (!attrs.has('alt') && attrs.has('title')) attrs.set('alt', attrs.get('title'))
    if (!attrs.has('width') || !attrs.has('height')) {
      const { width, height, orientation } = await sharp(source).metadata()
      attrs.set('width', String(orientation >= 5 ? height : width))
      attrs.set('height', String(orientation >= 5 ? width : height))
    }
    const small = await variantWidth(source)
    if (small && !attrs.has('srcset')) {
      attrs.set('srcset', src + '.mobile.webp ' + small + 'w, ' + src + ' ' + attrs.get('width') + 'w')
      attrs.set('sizes', '(max-width: 900px) calc(100vw - 56px), 800px')
    }
    attrs.set('decoding', 'async')
    if (index === 0 && post.content.indexOf('<img') < 250) {
      attrs.set('loading', 'eager')
      attrs.set('fetchpriority', 'high')
    }
    img.attrs = Array.from(attrs, ([name, value]) => ({ name, value }))
  }
  post.content = serialize(root)
  return post
})
