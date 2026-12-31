import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSON_SCHEMA, load } from 'js-yaml'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const postsDir = path.join(rootDir, 'source', '_posts')
const outputDir = path.join(rootDir, 'source', 'data')
const outputFile = path.join(outputDir, 'blog-content-index.json')

const routeDefs = [
  {
    id: 'claude-code',
    title: 'Claude Code 源码阅读路线',
    summary: '从整体架构进入，再读 Agent Loop、记忆系统和工程边界。',
    accent: '#49b1f5',
    keywords: ['Claude Code', 'Agent', 'Memory', 'AI CLI', '源码分析'],
    match: isClaudeCode
  },
  {
    id: 'future-master',
    title: '罗大佑《未来的主人翁》系列',
    summary: '先读总序，再按唱片曲序读单曲长文，看看罗大佑怎样追问未来。',
    accent: '#ee9ab3',
    keywords: ['罗大佑', '未来的主人翁', '音乐札记', '专辑考证'],
    match: function (post) {
      return post.url.startsWith('/music/luo-dayou-future-master/') || post.tags.includes('未来的主人翁')
    }
  },
  {
    id: 'blog-building',
    title: '博客搭建与 Cloudflare 路线',
    summary: '从博客的第一篇文章读起，给 Butterfly 加上播放器，再把域名接到 Cloudflare Pages。',
    accent: '#76bea7',
    keywords: ['Hexo', 'Butterfly', 'Cloudflare', '博客搭建', '域名'],
    match: function (post) {
      return hasTopic(post, /^(?:博客|博客搭建|Hexo|Butterfly|Cloudflare)$/i)
    }
  },
  {
    id: 'ai-tools',
    title: 'AI 工具与 Web 搜索路线',
    summary: '先用 MCP 给 Agent 接入联网搜索，再看多 Agent 协作怎样放大 CI 成本。',
    accent: '#b78bec',
    keywords: ['AI Agent', 'MCP', 'WebSearch', 'GitHub Actions'],
    match: function (post) {
      return !isClaudeCode(post) && hasTopic(post, /^(?:AI|AI Agent|AI 工具|MCP|WebSearch)$/i)
    }
  },
  {
    id: 'game-design',
    title: '游戏体验与系统拆解路线',
    summary: '从玩家动机模型出发，拆解《星穹铁道》的玩法循环，再看类幸存者游戏的数值设计。',
    accent: '#ffb84d',
    keywords: ['游戏', '玩家模型', '系统拆解', '玩法设计'],
    match: function (post) {
      return hasTopic(post, /^(?:游戏设计|游戏策划|游戏理论|游戏评测|玩家心理学|玩法设计)$/) ||
        post.categories.includes('游戏开发')
    }
  }
]

export async function collectBlogData () {
  const files = await walk(postsDir)
  const posts = []

  for (const file of files) {
    if (!file.endsWith('.md')) continue
    const raw = await readFile(file, 'utf8')
    const frontMatter = parseFrontMatter(raw, file)
    if (!frontMatter?.title || frontMatter.draft === true || frontMatter.published === false) continue

    posts.push(normalizePost(frontMatter, file))
  }

  posts.sort(function (a, b) {
    return compareDateDesc(a.date, b.date) || a.title.localeCompare(b.title, 'zh-CN')
  })

  const routes = routeDefs.map(function (route) {
    const entries = posts
      .filter(route.match)
      .sort(function (a, b) {
        if (route.id === 'future-master') return a.url.localeCompare(b.url)
        const stage = route.id === 'game-design' ? gameStage(a) - gameStage(b) : 0
        return stage || compareDateAsc(a.date, b.date) || a.title.localeCompare(b.title, 'zh-CN')
      })
      .map(function (post, index) {
        return {
          step: index + 1,
          title: post.title,
          url: post.url,
          date: post.date,
          description: post.description,
          tags: post.tags,
          categories: post.categories
        }
      })

    return {
      id: route.id,
      title: route.title,
      summary: route.summary,
      accent: route.accent,
      keywords: route.keywords,
      entries
    }
  }).filter(function (route) {
    return route.entries.length > 0
  })

  const updates = posts.flatMap(function (post) {
    return post.articleHistory.map(function (item) {
      return {
        title: post.title,
        url: post.url,
        version: item.version,
        date: item.date,
        summary: item.summary,
        tags: post.tags,
        categories: post.categories
      }
    })
  }).sort(function (a, b) {
    return compareDateDesc(a.date, b.date) || b.version.localeCompare(a.version)
  })

  return {
    generatedAt: latestContentDate(posts, updates),
    posts,
    routes,
    updates
  }
}

async function main () {
  const payload = await collectBlogData()
  await mkdir(outputDir, { recursive: true })
  await writeFile(outputFile, JSON.stringify(payload, null, 2) + '\n', 'utf8')
}

async function walk (dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...await walk(fullPath))
    } else if (entry.isFile()) {
      files.push(fullPath)
    }
  }
  return files
}

export function parseFrontMatter (raw, filename) {
  const block = raw.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)
  // Keep YAML dates as written, including nested history dates, independent of the build timezone.
  return block ? load(block[1], { filename, schema: JSON_SCHEMA }) : null
}

function normalizePost (frontMatter, file) {
  return {
    title: String(frontMatter.title || '').trim(),
    url: normalizeUrl(frontMatter.permalink),
    date: normalizeDate(frontMatter.date),
    updated: normalizeDate(frontMatter.updated || frontMatter.date),
    description: String(frontMatter.description || '').trim(),
    tags: normalizeStringArray(frontMatter.tags),
    categories: normalizeStringArray(frontMatter.categories),
    articleVersion: String(frontMatter.article_version || '').trim(),
    articleHistory: normalizeHistory(frontMatter.article_history),
    source: path.relative(rootDir, file)
  }
}

function normalizeStringArray (value) {
  if (Array.isArray(value)) return value.map(function (item) { return String(item).trim() }).filter(Boolean)
  if (typeof value === 'string' && value.trim()) return [value.trim()]
  return []
}

function normalizeHistory (value) {
  if (!Array.isArray(value)) return []
  return value.map(function (item) {
    if (!item || typeof item !== 'object') return null
    const version = String(item.version || '').trim()
    const date = normalizeDate(item.date)
    const summary = String(item.summary || '').trim()
    if (!version || !date || !summary) return null
    return { version, date, summary }
  }).filter(Boolean)
}

function normalizeUrl (value) {
  const raw = String(value || '').trim()
  if (!raw) return '/'
  if (raw.startsWith('/')) return raw
  return '/' + raw
}

function normalizeDate (value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10)
  const parsed = new Date(raw)
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10)
  return raw
}

function compareDateAsc (a, b) {
  return String(a || '').localeCompare(String(b || ''))
}

function compareDateDesc (a, b) {
  return String(b || '').localeCompare(String(a || ''))
}

function latestContentDate (posts, updates) {
  return posts.reduce(function (latest, post) {
    if (post.date > latest) latest = post.date
    return post.updated > latest ? post.updated : latest
  }, updates[0]?.date || '')
}

function hasTopic (post, pattern) {
  return post.tags.some(tag => pattern.test(tag)) || post.categories.some(category => pattern.test(category))
}

function isClaudeCode (post) {
  return /\bClaude Code\b/i.test(post.title) || hasTopic(post, /^Claude Code$/i)
}

function gameStage (post) {
  if (post.categories.includes('游戏理论')) return 0
  if (post.categories.includes('游戏评测')) return 1
  return 2
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(function (error) {
    console.error(error)
    process.exitCode = 1
  })
}
