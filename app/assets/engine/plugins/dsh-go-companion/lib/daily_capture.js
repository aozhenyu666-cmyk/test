// dsh-go-companion · SELF_OS 零表单每日信息收集、3秒体征打点、事后补录与48h停滞清理
// 参考 YouMingKaMi/SELF_OS_public (MIT) 的单口零阻力捕获 + L1 日流沉淀。
// 数据存于 daily-capture.json，若宿主挂载 /sdcard/Documents/obsidian/test/大肥鱼 则同步追加 L1_日流/YYYY-MM-DD.md。

import { appendFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { dayString } from './daily.js'
import { DEFAULT_TZ, hm, zoneOr } from './tz.js'
import { PINNED_OBSIDIAN_VAULT } from './vault_wall.js'

export const CAPTURE_KINDS = Object.freeze(['chronicle', 'thought', 'raw', 'chore', 'mainline'])
export const DECLUTTER_CHOICES = new Set(['break_2m', 'defer_evening', 'drop'])
export const STAGNANT_AGE_MS = 48 * 3_600_000

const clip = (v, max = 500) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max)
const clampMetric = (v, d = 3) => {
  if (v === null || v === undefined || v === '') return d
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(1, Math.min(5, n)) : d
}
const normTags = (tags) => {
  const arr = Array.isArray(tags) ? tags : (typeof tags === 'string' ? tags.split(/[,\s，、]+/) : [])
  return [...new Set(arr.map((t) => String(t || '').trim().replace(/^#/, '').slice(0, 24)).filter(Boolean))].slice(0, 10)
}

export function classifyCaptureKind(text = '', explicitKind = '') {
  const k = String(explicitKind || '').trim().toLowerCase()
  if (CAPTURE_KINDS.includes(k)) return k
  const s = String(text || '').trim()
  if (/已完成|做完了|写完|刷完|搞定|刚结束|复盘/.test(s)) return 'chronicle'
  if (/素材|资料|引用|案例|数据|条款|真题|金句/.test(s)) return 'raw'
  if (/交费|买|拿快递|打扫|预约|挂号|洗衣|缴费/.test(s)) return 'chore'
  if (/必须|主线|考公|行测|申论|面试|投递|简历|推进/.test(s)) return 'mainline'
  return 'thought'
}

export function defaultDailyCaptureState(now = Date.now()) {
  return {
    v: 1,
    captures: [],
    metricsByDay: {},
    retroLogs: [],
    declutteredIds: {},
    updatedAt: now,
  }
}

export function cleanDailyCaptureState(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return defaultDailyCaptureState(now)
  const captures = Array.isArray(raw.captures)
    ? raw.captures.filter((x) => x && x.text).slice(0, 500)
    : []
  const metricsByDay = raw.metricsByDay && typeof raw.metricsByDay === 'object' ? { ...raw.metricsByDay } : {}
  const retroLogs = Array.isArray(raw.retroLogs) ? raw.retroLogs.slice(0, 200) : []
  const declutteredIds = raw.declutteredIds && typeof raw.declutteredIds === 'object' ? { ...raw.declutteredIds } : {}
  return {
    v: 1,
    captures,
    metricsByDay,
    retroLogs,
    declutteredIds,
    updatedAt: Number(raw.updatedAt) || now,
  }
}

export function addDailyCapture(stateRaw, payload = {}, { now = Date.now(), tz = DEFAULT_TZ } = {}) {
  const st = cleanDailyCaptureState(stateRaw, now)
  const text = clip(payload.text || payload.content || '', 1200)
  if (!text) return { ok: false, error: '捕获内容不能为空', state: st }
  const clientId = clip(payload.clientId || '', 80)
  if (clientId && st.captures.some((c) => c.clientId && c.clientId === clientId)) {
    const existing = st.captures.find((c) => c.clientId === clientId)
    return { ok: true, duplicate: true, item: existing, state: st }
  }
  const zone = zoneOr(tz)
  const kind = classifyCaptureKind(text, payload.kind)
  const day = dayString(now, zone)
  const tags = normTags(payload.tags)
  const item = {
    id: clip(payload.id || `cap-${now.toString(36).slice(-5)}-${Math.random().toString(36).slice(2, 5)}`, 64),
    clientId,
    kind,
    text,
    tags,
    day,
    status: 'open',
    at: Number(payload.at) || now,
    updatedAt: Number(payload.at) || now,
  }
  const next = cleanDailyCaptureState({
    ...st,
    captures: [item, ...st.captures],
    updatedAt: now,
  }, now)
  return { ok: true, duplicate: false, item, state: next }
}

export function setDailyMetrics(stateRaw, payload = {}, { now = Date.now(), tz = DEFAULT_TZ } = {}) {
  const st = cleanDailyCaptureState(stateRaw, now)
  const zone = zoneOr(tz)
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(payload.day || '')) ? String(payload.day) : dayString(now, zone)
  const prev = st.metricsByDay[day] || {}
  const metrics = {
    day,
    energy: payload.energy !== undefined ? clampMetric(payload.energy, 3) : clampMetric(prev.energy, 3),
    sleep: payload.sleep !== undefined ? clampMetric(payload.sleep, 3) : clampMetric(prev.sleep, 3),
    mood: payload.mood !== undefined ? clampMetric(payload.mood, 3) : clampMetric(prev.mood, 3),
    focus: payload.focus !== undefined ? clampMetric(payload.focus, 3) : clampMetric(prev.focus, 3),
    updatedAt: now,
  }
  const next = cleanDailyCaptureState({
    ...st,
    metricsByDay: { ...st.metricsByDay, [day]: metrics },
    updatedAt: now,
  }, now)
  return { ok: true, metrics, state: next }
}

export function recordRetroLog(stateRaw, payload = {}, { now = Date.now(), tz = DEFAULT_TZ } = {}) {
  const st = cleanDailyCaptureState(stateRaw, now)
  const title = clip(payload.title || payload.text || '', 160)
  if (!title) return { ok: false, error: '事后补录标题不能为空', state: st }
  const minutes = Math.max(5, Math.min(240, Math.round(Number(payload.minutes) || 25)))
  const evidence = clip(payload.evidence || payload.note || title, 300)
  const dagTaskId = clip(payload.dagTaskId || '', 64)
  const zone = zoneOr(tz)
  const day = dayString(now, zone)
  const breakCreditMinutes = Math.max(5, Math.min(30, Math.round(minutes / 3)))
  const retro = {
    id: `retro-${now.toString(36).slice(-5)}-${Math.random().toString(36).slice(2, 5)}`,
    title,
    minutes,
    evidence,
    dagTaskId,
    breakCreditMinutes,
    day,
    at: now,
  }
  const capRes = addDailyCapture(st, {
    kind: 'chronicle',
    text: `事后补录「${title}」（${minutes}m · +${breakCreditMinutes}m 休整/奖励）：${evidence}`,
    tags: ['事后补录'],
  }, { now, tz })
  const next = cleanDailyCaptureState({
    ...capRes.state,
    retroLogs: [retro, ...st.retroLogs],
    updatedAt: now,
  }, now)
  return {
    ok: true,
    retro,
    breakCreditMinutes,
    capture: capRes.item,
    state: next,
  }
}

export function findStagnantItems(stateRaw, dagTasks = [], now = Date.now()) {
  const st = cleanDailyCaptureState(stateRaw, now)
  const dismissed = st.declutteredIds || {}
  const list = []
  for (const t of Array.isArray(dagTasks) ? dagTasks : []) {
    if (!t || (t.status !== 'ready' && t.status !== 'waiting')) continue
    const refAt = Number(t.updatedAt || t.createdAt) || 0
    if (!refAt || now - refAt < STAGNANT_AGE_MS) continue
    if (dismissed[t.id] && Number(dismissed[t.id].untilAt || 0) > now) continue
    list.push({
      id: t.id,
      source: 'dag',
      title: String(t.title || ''),
      stagnantHours: Math.round((now - refAt) / 3_600_000),
      choices: ['break_2m', 'defer_evening', 'drop'],
    })
  }
  for (const c of st.captures) {
    if (!c || c.status !== 'open' || (c.kind !== 'mainline' && c.kind !== 'chore')) continue
    const refAt = Number(c.updatedAt || c.at) || 0
    if (!refAt || now - refAt < STAGNANT_AGE_MS) continue
    if (dismissed[c.id] && Number(dismissed[c.id].untilAt || 0) > now) continue
    list.push({
      id: c.id,
      source: 'capture',
      title: c.text.slice(0, 60),
      stagnantHours: Math.round((now - refAt) / 3_600_000),
      choices: ['break_2m', 'defer_evening', 'drop'],
    })
  }
  return list
}

export function resolveStagnantItem(stateRaw, { id, choice, now = Date.now() } = {}) {
  const st = cleanDailyCaptureState(stateRaw, now)
  const cleanId = clip(id, 80)
  const ch = String(choice || '').trim()
  if (!cleanId || !DECLUTTER_CHOICES.has(ch)) {
    return { ok: false, error: 'choice 必须是 break_2m / defer_evening / drop', state: st }
  }
  const deferHours = ch === 'defer_evening' ? 8 : (ch === 'break_2m' ? 4 : 365 * 24)
  const captures = st.captures.map((c) => {
    if (c.id !== cleanId) return c
    return ch === 'drop' ? { ...c, status: 'dropped', updatedAt: now } : { ...c, updatedAt: now }
  })
  const next = cleanDailyCaptureState({
    ...st,
    captures,
    declutteredIds: {
      ...st.declutteredIds,
      [cleanId]: { choice: ch, at: now, untilAt: now + deferHours * 3_600_000 },
    },
    updatedAt: now,
  }, now)
  return { ok: true, id: cleanId, choice: ch, state: next }
}

export function flushOfflineOutboxItems(stateRaw, items = [], { now = Date.now(), tz = DEFAULT_TZ } = {}) {
  let cur = cleanDailyCaptureState(stateRaw, now)
  let imported = 0
  let duplicates = 0
  for (const raw of Array.isArray(items) ? items : []) {
    const res = addDailyCapture(cur, raw, { now: Number(raw?.at) || now, tz })
    if (res.ok) {
      cur = res.state
      if (res.duplicate) duplicates += 1
      else imported += 1
    }
  }
  return { ok: true, imported, duplicates, totalReceived: Array.isArray(items) ? items.length : 0, state: cur }
}

export function appendObsidianL1Line(vaultDir = PINNED_OBSIDIAN_VAULT, { kind = 'thought', text = '', tags = [], now = Date.now(), tz = DEFAULT_TZ } = {}) {
  try {
    if (!vaultDir || !statSync(vaultDir).isDirectory()) {
      return { written: false, path: '', reason: 'vault_unmounted' }
    }
    const zone = zoneOr(tz)
    const day = dayString(now, zone)
    const clock = hm(now, zone)
    const l1Dir = join(vaultDir, 'L1_日流')
    mkdirSync(l1Dir, { recursive: true })
    const file = join(l1Dir, `${day}.md`)
    if (!existsSync(file)) {
      writeFileSync(file, `# L1 日流 · ${day}\n\n`, 'utf8')
    }
    const labelMap = {
      chronicle: '纪事',
      thought: '想法',
      raw: '素材',
      chore: '杂事',
      mainline: '主线',
      retro_log: '事后补录',
    }
    const label = labelMap[kind] || '想法'
    const tagStr = normTags(tags).map((t) => `#${t}`).join(' ')
    const singleLine = clip(text, 1200).replace(/\n+/g, ' ')
    const bullet = tagStr ? `- ${clock} [${label}] ${singleLine} ${tagStr}\n` : `- ${clock} [${label}] ${singleLine}\n`
    appendFileSync(file, bullet, 'utf8')
    return { written: true, path: file }
  } catch (e) {
    return { written: false, path: '', reason: String(e?.message || e) }
  }
}

export function buildCaptureSummary(stateRaw, { dagTasks = [], vaultHealth = null, now = Date.now(), tz = DEFAULT_TZ } = {}) {
  const st = cleanDailyCaptureState(stateRaw, now)
  const zone = zoneOr(tz)
  const today = dayString(now, zone)
  const todayItems = st.captures.filter((c) => c.day === today)
  const grouped = {
    chronicle: todayItems.filter((x) => x.kind === 'chronicle'),
    thought: todayItems.filter((x) => x.kind === 'thought'),
    raw: todayItems.filter((x) => x.kind === 'raw'),
    chore: todayItems.filter((x) => x.kind === 'chore'),
    mainline: todayItems.filter((x) => x.kind === 'mainline'),
  }
  const metrics = st.metricsByDay[today] || { day: today, energy: 3, sleep: 3, mood: 3, focus: 3, updatedAt: 0 }
  const stagnant = findStagnantItems(st, dagTasks, now)
  return {
    ok: true,
    day: today,
    metrics,
    totalToday: todayItems.length,
    grouped,
    items: st.captures.slice(0, 60),
    retroLogsToday: st.retroLogs.filter((r) => r.day === today),
    stagnant,
    ...(vaultHealth ? { vaultHealth } : {}),
  }
}
