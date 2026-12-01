#!/usr/bin/env node
/**
 * DSH Go 大肥鱼 · 本机 DeepTutor (:3782) 双向安全适配器
 *
 * 零第三方依赖、Strict 2500ms 超时 + `pc_unknown` 优雅降级（PC 未开机或未启动 DeepTutor 绝不扣分惩罚）：
 * 1. 拉取 DeepTutor 本地学情 / 掌握度路径 / 测验记录生成 `deep_tutor_receipt`；
 * 2. 把薄弱点自动蒸馏成符合 CardLint 规范的手机端离线判断微题；
 * 3. 推送 `/deeptutor-receipt`，自动点亮手机对应 NextTodo DAG 节点并发放解锁奖励。
 */

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export const DEFAULT_DEEPTUTOR_TIMEOUT_MS = 2500

function timedFetch(fetchFn, timeoutMs) {
  return async (url, init = {}) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error(`DeepTutor timeout after ${timeoutMs}ms`)), timeoutMs)
    try {
      return await fetchFn(url, { ...init, signal: init.signal || controller.signal })
    } finally {
      clearTimeout(timer)
    }
  }
}

export function buildPcUnknownDeepTutor({ now = Date.now(), reason = 'deeptutor-offline', error = '' } = {}) {
  return {
    type: 'deeptutor-receipt',
    status: 'pc_unknown',
    passed: false,
    focusMinutes: 0,
    score: 0,
    weakTopics: [],
    distilledCards: [],
    at: now,
    reason,
    ...(error ? { detail: String(error).slice(0, 120) } : {}),
  }
}

/**
 * 将 DeepTutor 薄弱知识点列表蒸馏成极简手机离线记忆卡（天然遵守 CardLint 长度与原子性）。
 */
export function distillWeakPointsToCards(weakTopics = []) {
  const list = Array.isArray(weakTopics) ? weakTopics : []
  const cards = []
  for (const item of list.slice(0, 10)) {
    if (item && typeof item === 'object') {
      const topic = String(item.topic || item.title || '').trim().slice(0, 80)
      const takeaway = String(item.takeaway || item.answer || item.fix || '').trim().slice(0, 110)
      if (!topic || !takeaway) continue
      const front = `【DeepTutor错因】${topic} 的核心避坑结论是？`.slice(0, 140)
      cards.push({ front, back: takeaway, topic })
    } else if (typeof item === 'string' && item.trim()) {
      const t = item.trim().slice(0, 80)
      cards.push({
        front: `【DeepTutor薄弱点】遇到「${t}」第一步应检查哪个前提？`.slice(0, 140),
        back: `先核对「${t}」的题干限制条件再代公式。`.slice(0, 110),
        topic: t,
      })
    }
  }
  return cards
}

export async function fetchDeepTutorLearningSnapshot({
  baseUrl = process.env.DEEPTUTOR_BASE_URL || 'http://127.0.0.1:3782',
  timeoutMs = DEFAULT_DEEPTUTOR_TIMEOUT_MS,
  fetchFn = fetch,
} = {}) {
  const safeFetch = timedFetch(fetchFn, Math.max(200, Number(timeoutMs) || DEFAULT_DEEPTUTOR_TIMEOUT_MS))
  const root = String(baseUrl).replace(/\/+$/, '')

  const tryJson = async (path) => {
    try {
      const r = await safeFetch(`${root}${path}`, { method: 'GET' })
      if (!r?.ok) return null
      return await r.json()
    } catch {
      return null
    }
  }

  // Probe server availability first
  const health = (await tryJson('/api/health')) ?? (await tryJson('/health'))
  if (!health) {
    throw new Error('deeptutor-unreachable')
  }

  const journal = (await tryJson('/api/learning_journal/recent')) ?? (await tryJson('/api/learning-journal')) ?? {}
  const mastery = (await tryJson('/api/mastery_path/summary')) ?? (await tryJson('/api/mastery-path')) ?? {}

  const entries = Array.isArray(journal.entries) ? journal.entries : (Array.isArray(journal.items) ? journal.items : [])
  const focusMinutes = entries.reduce((sum, e) => sum + Math.max(0, Math.round(Number(e?.minutes || e?.durationMinutes) || 0)), 0)
  const latestScore = entries.length ? Number(entries[0]?.score ?? mastery?.latestScore ?? 80) : Number(mastery?.latestScore ?? 0)
  const masteryWeak = Array.isArray(mastery?.weakTopics) ? mastery.weakTopics : []
  const entryWeak = entries.flatMap((e) => (Array.isArray(e?.weakTopics) ? e.weakTopics : []))
  const weakTopics = [...masteryWeak, ...entryWeak].slice(0, 10)

  return {
    online: true,
    focusMinutes,
    score: Math.max(0, Math.min(100, Math.round(Number.isFinite(latestScore) ? latestScore : 0))),
    weakTopics,
    entriesCount: entries.length,
  }
}

export function buildDeepTutorReceipt(snapshot = {}, { dagTaskId = '', now = Date.now(), minPassScore = 60 } = {}) {
  const focusMinutes = Math.max(0, Math.round(Number(snapshot.focusMinutes) || 0))
  const score = Math.max(0, Math.min(100, Math.round(Number(snapshot.score) || 0)))
  const weakTopics = Array.isArray(snapshot.weakTopics) ? snapshot.weakTopics : []
  const passed = focusMinutes >= 15 || score >= minPassScore
  return {
    type: 'deeptutor-receipt',
    id: `dt-${now.toString(36)}`,
    status: 'online',
    focusMinutes,
    score,
    passed,
    dagTaskId: String(dagTaskId || '').trim(),
    weakTopics,
    distilledCards: distillWeakPointsToCards(weakTopics),
    at: now,
  }
}

export async function syncDeepTutorSafe({
  baseUrl = process.env.DEEPTUTOR_BASE_URL || 'http://127.0.0.1:3782',
  companionUrl = process.env.COMPANION_DEEPTUTOR_URL || '',
  dagTaskId = '',
  outFile = '',
  timeoutMs = DEFAULT_DEEPTUTOR_TIMEOUT_MS,
  now = Date.now(),
  fetchFn = fetch,
} = {}) {
  const safeFetch = timedFetch(fetchFn, Math.max(200, Number(timeoutMs) || DEFAULT_DEEPTUTOR_TIMEOUT_MS))
  try {
    const snap = await fetchDeepTutorLearningSnapshot({ baseUrl, timeoutMs, fetchFn })
    const payload = buildDeepTutorReceipt(snap, { dagTaskId, now })
    if (outFile) writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n', 'utf8')
    let pushed = false
    if (companionUrl) {
      try {
        const res = await safeFetch(companionUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        })
        pushed = Boolean(res?.ok)
      } catch {
        pushed = false
      }
    }
    return { ok: true, status: 'online', payload, pushed }
  } catch (err) {
    const msg = err?.message || String(err)
    const reason = /timeout|abort/i.test(msg) ? 'deeptutor-timeout' : 'deeptutor-offline'
    const payload = buildPcUnknownDeepTutor({ now, reason, error: msg })
    if (outFile) writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n', 'utf8')
    return { ok: true, status: 'pc_unknown', reason, payload, pushed: false }
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (isMain) {
  const args = {}
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i]
    if (k === '--deeptutor' && argv[i + 1]) args.baseUrl = argv[++i]
    else if (k === '--target' && argv[i + 1]) args.companionUrl = argv[++i]
    else if (k === '--dag-task' && argv[i + 1]) args.dagTaskId = argv[++i]
    else if (k === '--out' && argv[i + 1]) args.outFile = argv[++i]
    else if (k === '--timeout-ms' && argv[i + 1]) args.timeoutMs = Number(argv[++i]) || DEFAULT_DEEPTUTOR_TIMEOUT_MS
  }
  const out = await syncDeepTutorSafe(args)
  console.log(JSON.stringify(out))
}
