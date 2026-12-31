import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseFrontMatter } from './build-blog-data.mjs'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const postsDir = path.join(rootDir, 'source', '_posts')
const semverPattern = /^\d+\.\d+\.\d+$/
const datePattern = /^\d{4}-\d{2}-\d{2}$/

async function main () {
  const files = (await walk(postsDir)).filter(function (file) {
    return file.endsWith('.md')
  })
  const failures = []

  for (const file of files) {
    const frontMatter = parseFrontMatter(await readFile(file, 'utf8'), file)
    const rel = path.relative(rootDir, file)
    failures.push(...validatePost(frontMatter, rel))
  }

  if (failures.length) {
    console.error('[article-metadata] failed')
    failures.forEach(function (failure) {
      console.error('- ' + failure)
    })
    process.exitCode = 1
    return
  }

  console.log('[article-metadata] ok. checked ' + files.length + ' posts.')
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

function validatePost (frontMatter, rel) {
  const failures = []
  if (!frontMatter) return [rel + ': missing front-matter']
  if (frontMatter.draft === true || frontMatter.published === false) return failures

  requireField(frontMatter, rel, 'title', failures)
  requireField(frontMatter, rel, 'date', failures)
  requireField(frontMatter, rel, 'permalink', failures)

  const version = String(frontMatter.article_version || '').trim()
  if (!version) {
    failures.push(rel + ': missing article_version')
  } else if (!semverPattern.test(version)) {
    failures.push(rel + ': article_version must be SemVer like 1.0.0')
  }

  const history = Array.isArray(frontMatter.article_history) ? frontMatter.article_history : []
  if (!history.length) {
    failures.push(rel + ': article_history must contain at least one entry')
  }

  let hasCurrentVersion = false
  history.forEach(function (item, index) {
    const prefix = rel + ': article_history[' + index + ']'
    if (!item || typeof item !== 'object') {
      failures.push(prefix + ' must be an object')
      return
    }

    const itemVersion = String(item.version || '').trim()
    const itemDate = normalizeDate(item.date)
    const summary = String(item.summary || '').trim()

    if (!semverPattern.test(itemVersion)) failures.push(prefix + '.version must be SemVer like 1.0.0')
    if (!datePattern.test(itemDate)) failures.push(prefix + '.date must be YYYY-MM-DD')
    if (!summary) failures.push(prefix + '.summary is required')
    if (itemVersion === version) {
      hasCurrentVersion = true
      if (itemDate !== normalizeDate(frontMatter.updated || frontMatter.date)) {
        failures.push(prefix + '.date must match the current updated date')
      }
    }
  })

  if (version && history.length && !hasCurrentVersion) {
    failures.push(rel + ': article_history must include current article_version ' + version)
  }

  return failures
}

function requireField (frontMatter, rel, key, failures) {
  if (!String(frontMatter[key] || '').trim()) failures.push(rel + ': missing ' + key)
}

function normalizeDate (value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10)
  const parsed = new Date(raw)
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10)
  return raw
}

main().catch(function (error) {
  console.error(error)
  process.exitCode = 1
})
