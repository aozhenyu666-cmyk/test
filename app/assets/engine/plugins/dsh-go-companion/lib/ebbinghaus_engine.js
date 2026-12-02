// dsh-go-companion · Mnemo 艾宾浩斯记忆曲线 + FSRS 融合与薄弱项自动追踪
// 参考 Cang-yun/Mnemo (MIT) 4 态反馈（记得/模糊/忘了/跳过）、自动「薄弱」标签与逾期结转算法，
// 零重复存储：统一写入 dsh-go-companion 状态目录 ebbinghaus-store.json。

import { createFsrsCard, reviewFsrsCard } from './fsrs.js'
import { DEFAULT_TZ, startOfDay, zoneOr } from './tz.js'

const MIN = 60_000
const HOUR = 3_600_000
const DAY = 86_400_000

export const EBBINGHAUS_STEPS_MS = Object.freeze([
  20 * MIN,
  12 * HOUR,
  1 * DAY,
  2 * DAY,
  4 * DAY,
  7 * DAY,
  15 * DAY,
])

export const EBBINGHAUS_STAGE_LABELS = Object.freeze([
  '20分',
  '12时',
  '1天',
  '2天',
  '4天',
  '7天',
  '15天',
])

export const WEAK_TAG = '薄弱'
export const VALID_FEEDBACK = new Set(['remembered', 'fuzzy', 'forgotten', 'skipped'])

const clip = (v, max = 400) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max)
const normTags = (tags) => {
  const arr = Array.isArray(tags) ? tags : (typeof tags === 'string' ? tags.split(/[,\s，、]+/) : [])
  return [...new Set(arr.map((t) => String(t || '').trim().replace(/^#/, '').slice(0, 24)).filter(Boolean))].slice(0, 12)
}

export function normalizeItem(raw = {}, now = Date.now()) {
  const stageIndex = Math.max(0, Math.min(EBBINGHAUS_STEPS_MS.length - 1, Math.round(Number(raw.stageIndex) || 0)))
  const createdAt = Math.max(0, Number(raw.createdAt) || now)
  const nextReviewAt = Math.max(0, Number(raw.nextReviewAt) || (createdAt + EBBINGHAUS_STEPS_MS[0]))
  const tags = normTags(raw.tags)
  return {
    id: String(raw.id || `eb-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`),
    title: clip(raw.title || raw.content?.split('\n')?.[0] || '记忆条目', 80),
    content: clip(raw.content || raw.title || '', 2400),
    tags,
    source: clip(raw.source || 'journal', 32) || 'journal',
    stageIndex,
    stageLabel: EBBINGHAUS_STAGE_LABELS[stageIndex] || '20分',
    rememberStreak: Math.max(0, Math.round(Number(raw.rememberStreak) || 0)),
    reviewCount: Math.max(0, Math.round(Number(raw.reviewCount) || 0)),
    lastFeedback: VALID_FEEDBACK.has(String(raw.lastFeedback || '')) ? String(raw.lastFeedback) : '',
    lastReviewedAt: Math.max(0, Number(raw.lastReviewedAt) || 0),
    nextReviewAt,
    fsrs: raw.fsrs && typeof raw.fsrs === 'object' ? raw.fsrs : createFsrsCard(createdAt),
    createdAt,
    updatedAt: Math.max(createdAt, Number(raw.updatedAt) || createdAt),
  }
}

export function defaultEbbinghausState(now = Date.now()) {
  return { v: 1, items: [], updatedAt: now }
}

export function cleanEbbinghausState(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return defaultEbbinghausState(now)
  const items = Array.isArray(raw.items) ? raw.items.map((x) => normalizeItem(x, now)) : []
  return {
    v: 1,
    items: items.slice(0, 500),
    updatedAt: Number(raw.updatedAt) || now,
  }
}

export function createEbbinghausItem(stateRaw, payload = {}, now = Date.now()) {
  const st = cleanEbbinghausState(stateRaw, now)
  const content = clip(payload.content || payload.text || payload.title || '', 2400)
  const title = clip(payload.title || content.split('\n')[0] || '', 80)
  if (!title && !content) {
    return { ok: false, error: '记忆标题或正文不能为空', state: st }
  }
  const dueNow = payload.dueNow === true
  const item = normalizeItem({
    id: payload.id || `eb-${now.toString(36).slice(-5)}-${Math.random().toString(36).slice(2, 5)}`,
    title: title || content.slice(0, 40),
    content: content || title,
    tags: normTags(payload.tags),
    source: payload.source || 'journal',
    stageIndex: 0,
    nextReviewAt: dueNow ? now : now + EBBINGHAUS_STEPS_MS[0],
    createdAt: now,
    updatedAt: now,
  }, now)
  const nextState = cleanEbbinghausState({
    ...st,
    items: [item, ...st.items.filter((x) => x.id !== item.id)],
    updatedAt: now,
  }, now)
  return { ok: true, item, state: nextState }
}

export function updateEbbinghausItem(stateRaw, payload = {}, now = Date.now()) {
  const st = cleanEbbinghausState(stateRaw, now)
  const id = String(payload.id || '').trim()
  const idx = st.items.findIndex((x) => x.id === id)
  if (idx < 0) return { ok: false, error: '找不到该记忆条目', state: st }
  const cur = st.items[idx]
  const nextTitle = payload.title !== undefined ? clip(payload.title, 80) : cur.title
  const nextContent = payload.content !== undefined ? clip(payload.content, 2400) : cur.content
  if (!nextTitle && !nextContent) return { ok: false, error: '标题和正文不能同时为空', state: st }
  const updated = normalizeItem({
    ...cur,
    title: nextTitle || nextContent.slice(0, 40),
    content: nextContent || nextTitle,
    tags: payload.tags !== undefined ? normTags(payload.tags) : cur.tags,
    updatedAt: now,
  }, now)
  const items = st.items.slice()
  items[idx] = updated
  return { ok: true, item: updated, state: cleanEbbinghausState({ ...st, items, updatedAt: now }, now) }
}

export function deleteEbbinghausItem(stateRaw, { id } = {}, now = Date.now()) {
  const st = cleanEbbinghausState(stateRaw, now)
  const cleanId = String(id || '').trim()
  const before = st.items.length
  const items = st.items.filter((x) => x.id !== cleanId)
  if (items.length === before) return { ok: false, error: '找不到该记忆条目', state: st }
  return { ok: true, deletedId: cleanId, state: cleanEbbinghausState({ ...st, items, updatedAt: now }, now) }
}

export function reviewEbbinghausItem(stateRaw, { id, feedback, answer = '' } = {}, now = Date.now()) {
  const st = cleanEbbinghausState(stateRaw, now)
  const cleanId = String(id || '').trim()
  const idx = st.items.findIndex((x) => x.id === cleanId)
  if (idx < 0) return { ok: false, error: '找不到该复习条目', state: st }
  const fb = String(feedback || '').trim().toLowerCase()
  if (!VALID_FEEDBACK.has(fb)) {
    return { ok: false, error: 'feedback 必须是 remembered / fuzzy / forgotten / skipped', state: st }
  }
  const cur = st.items[idx]
  let stageIndex = cur.stageIndex
  let rememberStreak = cur.rememberStreak
  let tags = [...cur.tags]
  let nextFsrs = cur.fsrs
  let delayMs = EBBINGHAUS_STEPS_MS[stageIndex]

  if (fb === 'remembered') {
    stageIndex = Math.min(EBBINGHAUS_STEPS_MS.length - 1, cur.stageIndex + 1)
    rememberStreak += 1
    nextFsrs = reviewFsrsCard(cur.fsrs, 3, now)
    if (rememberStreak >= 2) {
      tags = tags.filter((t) => t !== WEAK_TAG)
    }
    const ebMs = EBBINGHAUS_STEPS_MS[stageIndex]
    const fsrsMs = Math.max(0, Number(nextFsrs.due || 0) - now)
    delayMs = Math.max(ebMs, fsrsMs)
  } else if (fb === 'fuzzy') {
    stageIndex = Math.max(0, cur.stageIndex - 1)
    rememberStreak = 0
    if (!tags.includes(WEAK_TAG)) tags.push(WEAK_TAG)
    nextFsrs = reviewFsrsCard(cur.fsrs, 2, now)
    delayMs = Math.max(EBBINGHAUS_STEPS_MS[0], Math.round(EBBINGHAUS_STEPS_MS[stageIndex] * 0.5))
  } else if (fb === 'forgotten') {
    stageIndex = 0
    rememberStreak = 0
    if (!tags.includes(WEAK_TAG)) tags.push(WEAK_TAG)
    nextFsrs = reviewFsrsCard(cur.fsrs, 1, now)
    delayMs = EBBINGHAUS_STEPS_MS[0]
  } else {
    // skipped: 2 小时后顺延重推，保留当前阶段不进不退
    delayMs = 2 * HOUR
  }

  const updated = normalizeItem({
    ...cur,
    tags,
    stageIndex,
    rememberStreak,
    reviewCount: cur.reviewCount + (fb === 'skipped' ? 0 : 1),
    lastFeedback: fb,
    lastReviewedAt: now,
    nextReviewAt: now + delayMs,
    fsrs: nextFsrs,
    ...(answer ? { lastAnswer: clip(answer, 300) } : {}),
    updatedAt: now,
  }, now)

  const items = st.items.slice()
  items[idx] = updated
  return {
    ok: true,
    item: updated,
    feedback: fb,
    rewardEarned: fb === 'remembered' ? 3 : 0,
    isWeak: updated.tags.includes(WEAK_TAG),
    state: cleanEbbinghausState({ ...st, items, updatedAt: now }, now),
  }
}

export function listEbbinghausItems(stateRaw, { tag = '', q = '', now = Date.now(), tz = DEFAULT_TZ } = {}) {
  const st = cleanEbbinghausState(stateRaw, now)
  const zone = zoneOr(tz)
  const endOfToday = startOfDay(now, zone) + DAY - 1

  const tagCounts = {}
  for (const it of st.items) {
    for (const t of it.tags) {
      tagCounts[t] = (tagCounts[t] || 0) + 1
    }
  }

  const wantTag = String(tag || '').trim().replace(/^#/, '')
  const wantQ = String(q || '').trim().toLowerCase()

  const enriched = st.items.map((it) => ({
    ...it,
    dueNow: it.nextReviewAt <= now,
    dueToday: it.nextReviewAt <= endOfToday,
    overdue: it.nextReviewAt < now,
    isWeak: it.tags.includes(WEAK_TAG),
  }))

  const filtered = enriched.filter((it) => {
    if (wantTag && !it.tags.includes(wantTag)) return false
    if (wantQ) {
      const hay = `${it.title}\n${it.content}\n${it.tags.join(' ')}`.toLowerCase()
      if (!hay.includes(wantQ)) return false
    }
    return true
  })

  // 逾期结转 + 到期优先（薄弱项优先，其次最久逾期）
  const dueQueue = [...enriched]
    .filter((it) => it.dueToday)
    .sort((a, b) => {
      if (a.dueNow !== b.dueNow) return a.dueNow ? -1 : 1
      if (a.isWeak !== b.isWeak) return a.isWeak ? -1 : 1
      return a.nextReviewAt - b.nextReviewAt
    })

  return {
    ok: true,
    total: st.items.length,
    dueNowCount: dueQueue.filter((x) => x.dueNow).length,
    dueTodayCount: dueQueue.length,
    weakCount: tagCounts[WEAK_TAG] || 0,
    tagCounts,
    dueQueue,
    items: filtered.sort((a, b) => b.updatedAt - a.updatedAt),
  }
}
