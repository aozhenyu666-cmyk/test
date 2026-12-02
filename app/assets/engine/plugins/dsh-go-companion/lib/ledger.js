// dsh-go-companion · 互动账本
//
// 一行一次状态变化，requestId 贯穿；用于回答“哪一步失败”和“今天说了几次”。
// 只写完成当前功能所需的数据：不写屏幕内容、不写凭据。

import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const MAX_BYTES = 2 * 1024 * 1024
const KEEP_LINES = 500
const TAIL_READ_BYTES = 256 * 1024
const CACHE_TTL_MS = 2_000
const ledgerCache = new Map()

export function ledgerPath(home) {
  return join(home, 'companion', 'ledger.jsonl')
}

export function appendLedger(home, entry) {
  const file = ledgerPath(home)
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    if (existsSync(file) && statSync(file).size > MAX_BYTES) compact(file)
    appendFileSync(file, JSON.stringify(entry) + '\n', { encoding: 'utf8', mode: 0o600 })
    ledgerCache.delete(file)
    return true
  } catch {
    return false
  }
}

function compact(file) {
  try {
    const lines = readFileSync(file, 'utf8').split('\n').filter(Boolean)
    const kept = lines.slice(-KEEP_LINES).join('\n') + '\n'
    const tmp = file + '.' + String(process.pid) + '.tmp'
    writeFileSync(tmp, kept, { encoding: 'utf8', mode: 0o600 })
    renameSync(tmp, file)
    ledgerCache.delete(file)
  } catch {
    // 压缩失败不影响追加；下一轮再试。
  }
}

export function readLedger(home, limit = 100) {
  const file = ledgerPath(home)
  if (!existsSync(file)) return []
  const want = Math.max(1, limit)
  try {
    const st = statSync(file)
    const cached = ledgerCache.get(file)
    const now = Date.now()
    if (cached && cached.size === st.size && cached.mtimeMs === st.mtimeMs && now - cached.at < CACHE_TTL_MS && cached.limit >= want) {
      return cached.entries.slice(-want)
    }
    let rawText
    if (st.size > TAIL_READ_BYTES && want <= 1500) {
      const start = Math.max(0, st.size - TAIL_READ_BYTES)
      const len = st.size - start
      const fd = openSync(file, 'r')
      try {
        const buf = Buffer.allocUnsafe(len)
        const bytesRead = readSync(fd, buf, 0, len, start)
        rawText = buf.subarray(0, bytesRead).toString('utf8')
        if (start > 0) {
          const nl = rawText.indexOf('\n')
          rawText = nl >= 0 ? rawText.slice(nl + 1) : ''
        }
      } finally {
        closeSync(fd)
      }
    } else {
      rawText = readFileSync(file, 'utf8')
    }
    const lines = rawText.split('\n').filter(Boolean)
    const slice = lines.slice(-want)
    const out = []
    for (const line of slice) {
      try {
        const v = JSON.parse(line)
        if (v && typeof v === 'object') out.push(v)
      } catch {
        // 跳过坏行
      }
    }
    ledgerCache.set(file, { size: st.size, mtimeMs: st.mtimeMs, at: now, limit: want, entries: out })
    return out
  } catch {
    return []
  }
}

/** 当天统计 + 最近一条话题（用于 24h 不重复）。 */
export function summarize(entries, dayStart) {
  const counts = {
    planned: 0,
    accepted: 0,
    generated: 0,
    failed: 0,
    replied: 0,
    substantive: 0,
    none: 0,
    delivered: 0,
    displayed: 0,
    dismissed: 0,
  }
  let lastTopicId = ''
  let lastAt = 0
  const TALKED = new Set(['generated', 'delivered', 'displayed', 'replied', 'substantive'])
  for (const e of entries) {
    if (Number(e.at) >= dayStart && Object.hasOwn(counts, e.state)) counts[e.state] += 1
    if (e.topicId && TALKED.has(e.state) && Number(e.at) >= lastAt) {
      lastTopicId = String(e.topicId)
      lastAt = Number(e.at) || 0
    }
  }
  return { counts, lastTopicId, lastAt }
}
