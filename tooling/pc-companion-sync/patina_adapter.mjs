#!/usr/bin/env node
/**
 * DSH Go 大肥鱼 · PC 端 Patina (MIT: Ceceliaee/patina) 安全适配器
 *
 * 读取 Patina 导出的按域名与音频持续活动汇总（或本机导出 JSON 文件），
 * 归类为 `primaryMinutes / secondaryMinutes / entertainmentMinutes / audioActiveMinutes`
 * 推送给手机端 `/pc-patina`，合并进 CFO 7 天时间 P&L；未发现或超时时降级 `pc_unknown`。
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export const DEFAULT_PATINA_TIMEOUT_MS = 2000

const PRIMARY_RE = /(deeptutor|obsidian|code|terminal|pdf|wps|notion|ankidroid|粉笔|华图|中公|国考|申论|行测|学习通|bnu|gov\.cn)/i
const FUN_RE = /(bilibili|douyin|tiktok|youtube|netflix|steam|weibo|zhihu|xiaohongshu|game|iqiyi|youku)/i
const SECONDARY_RE = /(chrome|msedge|firefox|wechat|weixin|qq|mail|gemini|chatgpt|claude)/i

export function classifyPatinaRecord(rec = {}) {
  const cat = String(rec.category || '').toLowerCase()
  const label = `${rec.app || ''} ${rec.domain || ''} ${rec.title || ''}`
  if (cat === 'study' || cat === 'work' || cat === 'primary' || PRIMARY_RE.test(label)) return 'primary'
  if (cat === 'entertainment' || cat === 'fun' || cat === 'game' || FUN_RE.test(label)) return 'entertainment'
  if (cat === 'audio_study' || (Number(rec.audioActiveMinutes) > 0 && !FUN_RE.test(label))) return 'primary'
  if (SECONDARY_RE.test(label)) return 'secondary'
  return 'secondary'
}

export function aggregatePatinaSnapshot(records = [], { day = '', now = Date.now() } = {}) {
  let primaryMinutes = 0
  let secondaryMinutes = 0
  let entertainmentMinutes = 0
  let audioActiveMinutes = 0

  for (const r of Array.isArray(records) ? records : []) {
    if (!r || typeof r !== 'object') continue
    const mins = Math.max(0, Math.round(Number(r.minutes ?? ((Number(r.durationMs || r.seconds * 1000) || 0) / 60_000))))
    const audioMin = Math.max(0, Math.round(Number(r.audioActiveMinutes) || 0))
    audioActiveMinutes += audioMin
    const bucket = classifyPatinaRecord(r)
    if (bucket === 'primary') primaryMinutes += mins
    else if (bucket === 'entertainment') entertainmentMinutes += mins
    else secondaryMinutes += mins
  }

  return {
    type: 'pc-patina',
    status: 'online',
    day: day || new Date(now).toISOString().slice(0, 10),
    primaryMinutes,
    secondaryMinutes,
    entertainmentMinutes,
    audioActiveMinutes,
    at: now,
  }
}

export async function syncPatinaSafe({
  exportPath = process.env.PATINA_EXPORT_JSON || '',
  companionUrl = process.env.COMPANION_PATINA_URL || '',
  outFile = '',
  timeoutMs = DEFAULT_PATINA_TIMEOUT_MS,
  now = Date.now(),
  fetchFn = fetch,
} = {}) {
  if (!exportPath || !existsSync(exportPath)) {
    const payload = { type: 'pc-patina', status: 'pc_unknown', primaryMinutes: 0, secondaryMinutes: 0, entertainmentMinutes: 0, audioActiveMinutes: 0, at: now, reason: 'patina-export-missing' }
    if (outFile) writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n', 'utf8')
    return { ok: true, status: 'pc_unknown', payload, pushed: false }
  }

  let parsed = null
  try {
    parsed = JSON.parse(readFileSync(exportPath, 'utf8'))
  } catch (err) {
    const payload = { type: 'pc-patina', status: 'pc_unknown', primaryMinutes: 0, secondaryMinutes: 0, entertainmentMinutes: 0, audioActiveMinutes: 0, at: now, reason: 'patina-parse-error', detail: String(err?.message || err).slice(0, 100) }
    return { ok: true, status: 'pc_unknown', payload, pushed: false }
  }

  const records = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.records) ? parsed.records : (Array.isArray(parsed?.activities) ? parsed.activities : []))
  const payload = aggregatePatinaSnapshot(records, { day: parsed?.day || '', now })
  if (outFile) writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n', 'utf8')

  let pushed = false
  if (companionUrl) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.max(200, Number(timeoutMs) || DEFAULT_PATINA_TIMEOUT_MS))
    try {
      const res = await fetchFn(companionUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })
      pushed = Boolean(res?.ok)
    } catch {
      pushed = false
    } finally {
      clearTimeout(timer)
    }
  }
  return { ok: true, status: 'online', payload, pushed }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (isMain) {
  const args = {}
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i]
    if (k === '--file' && argv[i + 1]) args.exportPath = argv[++i]
    else if (k === '--target' && argv[i + 1]) args.companionUrl = argv[++i]
    else if (k === '--out' && argv[i + 1]) args.outFile = argv[++i]
  }
  const out = await syncPatinaSafe(args)
  console.log(JSON.stringify(out))
}
