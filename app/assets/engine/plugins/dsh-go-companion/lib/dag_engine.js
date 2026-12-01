/**
 * dsh-go-companion · DAG 依赖调度与步骤推进内核
 *
 * Portions of the DAG transitive reduction (`reduceEdges`), topological cycle detection,
 * lineage traversal, and 4-state derived status (`ready | waiting | done | dropped`) with
 * downstream deadline bubbling & `due_after` semantics are adapted from JunieXD/NextTodo
 * (MIT License: https://github.com/JunieXD/NextTodo).
 *
 * Dafeiyu extensions welded onto each node:
 * - Point-to-Point JIT Allowlist spec (`allowApps`, `leaseMinutes`)
 * - Progressive disclosure lock (`revealBody` masked while status === 'waiting')
 * - Shape Up hillPhase (`uphill` | `downhill`) & Shushi layer (`initial` | `trial` | `iter`)
 * - Verification gate (`verifyGate`) + earned reward minutes (`rewardMinutes`)
 * - 10-second resume anchor (`lastBreakpoint`)
 * - Gemini playbook importer (`parseGeminiPlaybook`) & Shushi single-track runState + Parking Lot
 */

import { dayString } from './daily.js'

const DAY_MS = 86_400_000
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/
const clip = (v, max = 160) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max)
const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback
}

export const DAG_TRACKS = Object.freeze(['primary', 'secondary', 'risk_desk', 'bd_intel'])
export const HILL_PHASES = Object.freeze(['uphill', 'downhill'])
export const SHUSHI_LAYERS = Object.freeze(['initial', 'trial', 'iter'])
export const VERIFY_KINDS = Object.freeze(['evidence', 'voice', 'flaw_spot', 'quiz', 'deeptutor', 'manual_audit'])

function addDaysYmd(ymd, days) {
  if (!YMD_RE.test(String(ymd || ''))) return ''
  const ms = Date.parse(`${ymd}T00:00:00Z`) + clampInt(days, 0, 3650, 0) * DAY_MS
  return new Date(ms).toISOString().slice(0, 10)
}

export function cleanYmd(v) {
  const s = String(v || '').trim()
  return YMD_RE.test(s) ? s : ''
}

export function makeEdgeKey(beforeId, afterId) {
  return `${String(beforeId || '').trim()}>${String(afterId || '').trim()}`
}

/**
 * Transitive reduction of a DAG: drops `A -> C` when `A -> ... -> C` exists.
 * Adapted from JunieXD/NextTodo `apps/web/src/domain/graph.ts` (MIT).
 * @param {Array<[string, string]>} edges
 * @returns {Array<[string, string]>}
 */
export function reduceEdges(edges = []) {
  const clean = []
  const seen = new Set()
  for (const raw of Array.isArray(edges) ? edges : []) {
    if (!Array.isArray(raw) || raw.length < 2) continue
    const a = String(raw[0] || '').trim()
    const b = String(raw[1] || '').trim()
    if (!a || !b || a === b) continue
    const k = makeEdgeKey(a, b)
    if (seen.has(k)) continue
    seen.add(k)
    clean.push([a, b])
  }

  const out = new Map()
  const waiting = new Map()
  for (const e of clean) {
    const [a, b] = e
    if (!out.has(a)) out.set(a, [])
    out.get(a).push(e)
    waiting.set(a, waiting.get(a) ?? 0)
    waiting.set(b, (waiting.get(b) ?? 0) + 1)
  }

  // Kahn's topological rank
  const rank = new Map()
  const ready = [...waiting.entries()].filter(([, n]) => n === 0).map(([id]) => id)
  while (ready.length) {
    const id = ready.pop()
    rank.set(id, rank.size)
    for (const [, b] of out.get(id) ?? []) {
      const next = (waiting.get(b) ?? 1) - 1
      waiting.set(b, next)
      if (next === 0) ready.push(b)
    }
  }
  // Cycle fallback safety: assign rank for any unranked nodes so reduction never crashes
  for (const [a, b] of clean) {
    if (!rank.has(a)) rank.set(a, rank.size)
    if (!rank.has(b)) rank.set(b, rank.size)
  }

  const redundant = new Set()
  for (const list of out.values()) {
    if (list.length < 2) continue
    const sorted = [...list].sort((x, y) => (rank.get(x[1]) ?? 0) - (rank.get(y[1]) ?? 0))
    const last = rank.get(sorted.at(-1)[1]) ?? 0
    const reached = new Set()
    for (const e of sorted) {
      if (reached.has(e[1])) {
        redundant.add(e)
        continue
      }
      const stack = [e[1]]
      while (stack.length) {
        const cur = stack.pop()
        for (const [, nextId] of out.get(cur) ?? []) {
          if ((rank.get(nextId) ?? 0) <= last && !reached.has(nextId)) {
            reached.add(nextId)
            stack.push(nextId)
          }
        }
      }
    }
  }
  return clean.filter((e) => !redundant.has(e))
}

/**
 * Checks if adding edge `beforeId -> afterId` introduces a cycle.
 * Returns `{ cycle: boolean, path: string[] }`.
 */
export function wouldCreateCycle(edges = [], beforeId = '', afterId = '') {
  const a = String(beforeId || '').trim()
  const b = String(afterId || '').trim()
  if (!a || !b) return { cycle: false, path: [] }
  if (a === b) return { cycle: true, path: [a, a] }
  const adj = new Map()
  for (const e of edges) {
    if (!Array.isArray(e) || e.length < 2) continue
    if (!adj.has(e[0])) adj.set(e[0], [])
    adj.get(e[0]).push(e[1])
  }
  // Check if `a` is already reachable from `b`
  const parent = new Map()
  const visited = new Set([b])
  const queue = [b]
  while (queue.length) {
    const cur = queue.shift()
    if (cur === a) {
      const path = [a]
      let p = a
      while (parent.has(p)) {
        p = parent.get(p)
        path.push(p)
      }
      path.reverse()
      return { cycle: true, path }
    }
    for (const next of adj.get(cur) ?? []) {
      if (!visited.has(next)) {
        visited.add(next)
        parent.set(next, cur)
        queue.push(next)
      }
    }
  }
  return { cycle: false, path: [] }
}

/**
 * Computes all transitive prerequisites (`up`) and dependents (`down`) of `taskId`.
 */
export function computeLineage(edges = [], taskId = '') {
  const target = String(taskId || '').trim()
  if (!target) return { up: new Set(), down: new Set() }
  const walk = (fromIdx) => {
    const nextMap = new Map()
    for (const e of edges) {
      if (!Array.isArray(e) || e.length < 2) continue
      const k = e[fromIdx]
      const v = e[1 - fromIdx]
      if (!nextMap.has(k)) nextMap.set(k, [])
      nextMap.get(k).push(v)
    }
    const found = new Set()
    const stack = [target]
    while (stack.length) {
      const cur = stack.pop()
      for (const m of nextMap.get(cur) ?? []) {
        if (!found.has(m)) {
          found.add(m)
          stack.push(m)
        }
      }
    }
    return found
  }
  return { up: walk(1), down: walk(0) }
}

export function cleanDagFolder(raw = {}) {
  if (!raw || typeof raw !== 'object') return null
  const id = clip(raw.id, 60)
  const name = clip(raw.name || raw.title, 80).replace(/\//g, '-')
  if (!id || !name) return null
  return {
    id,
    name,
    parentId: clip(raw.parentId, 60),
    track: DAG_TRACKS.includes(raw.track) ? raw.track : 'primary',
    color: clip(raw.color, 24) || 'amber',
    sortOrder: clampInt(raw.sortOrder, 0, 100_000, 0),
    horizonId: clip(raw.horizonId, 60),
    externalDeadline: cleanYmd(raw.externalDeadline),
    appetiteMinutes: clampInt(raw.appetiteMinutes, 15, 20_000, 600),
    archived: raw.archived === true,
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  }
}

export function cleanDagTask(raw = {}) {
  if (!raw || typeof raw !== 'object') return null
  const id = clip(raw.id, 64)
  const title = clip(raw.title, 120)
  if (!id || !title) return null
  const vg = raw.verifyGate && typeof raw.verifyGate === 'object' ? raw.verifyGate : {}
  const allowApps = [...new Set(
    (Array.isArray(raw.allowApps) ? raw.allowApps : [])
      .map((x) => String(x || '').trim())
      .filter(Boolean),
  )].slice(0, 10)
  const doneAt = raw.doneAt != null && Number(raw.doneAt) > 0 ? Number(raw.doneAt) : null
  return {
    id,
    folderId: clip(raw.folderId, 60),
    title,
    description: String(raw.description || '').trim().slice(0, 4000),
    revealBody: String(raw.revealBody || raw.revealMaterial || '').trim().slice(0, 4000),
    thinkPrompt: clip(raw.thinkPrompt || vg.question, 300),
    doneAt,
    dropped: raw.dropped === true,
    startDate: cleanYmd(raw.startDate),
    dueDate: cleanYmd(raw.dueDate),
    dueAfterDays: raw.dueAfterDays != null && raw.dueAfterDays !== ''
      ? clampInt(raw.dueAfterDays, 0, 365, 0)
      : null,
    sortOrder: clampInt(raw.sortOrder, 0, 100_000, 0),
    allowApps,
    leaseMinutes: clampInt(raw.leaseMinutes, 3, 240, 20),
    rewardMinutes: clampInt(raw.rewardMinutes, 0, 180, 15),
    spentMinutes: clampInt(raw.spentMinutes, 0, 100_000, 0),
    hillPhase: HILL_PHASES.includes(raw.hillPhase) ? raw.hillPhase : 'uphill',
    layer: SHUSHI_LAYERS.includes(raw.layer) ? raw.layer : 'initial',
    track: DAG_TRACKS.includes(raw.track) ? raw.track : 'primary',
    pcDeepTutor: raw.pcDeepTutor === true,
    lastBreakpoint: clip(raw.lastBreakpoint, 240),
    verifyGate: {
      kind: VERIFY_KINDS.includes(vg.kind) ? vg.kind : 'evidence',
      minChars: clampInt(vg.minChars, 0, 500, 8),
      question: clip(vg.question || raw.thinkPrompt, 300),
    },
    evidenceSummary: clip(raw.evidenceSummary, 280),
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  }
}

export function cleanInspiration(raw = {}) {
  if (!raw || typeof raw !== 'object') return null
  const id = clip(raw.id, 64)
  const text = clip(raw.text, 400)
  if (!id || !text) return null
  const status = ['pending', 'deployed', 'discarded'].includes(raw.status) ? raw.status : 'pending'
  return {
    id,
    text,
    folderId: clip(raw.folderId, 60),
    sourceTaskId: clip(raw.sourceTaskId, 64),
    status,
    deployedTaskId: clip(raw.deployedTaskId, 64),
    createdAt: Number(raw.createdAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  }
}

export function defaultDagState(now = Date.now()) {
  return {
    v: 1,
    folders: [],
    tasks: [],
    edges: [],
    inspirations: [],
    runState: {
      activeTaskId: '',
      startedAt: 0,
      accumulatedMs: 0,
      paused: false,
      allowApps: [],
      leaseUntilMs: 0,
    },
    durableCursor: {
      folderId: '',
      taskId: '',
      lastBreakpoint: '',
      updatedAt: now,
    },
    updatedAt: now,
  }
}

export function cleanDagState(raw = {}, now = Date.now()) {
  const s = raw && typeof raw === 'object' ? raw : {}
  const folders = (Array.isArray(s.folders) ? s.folders : []).map(cleanDagFolder).filter(Boolean)
  const tasks = (Array.isArray(s.tasks) ? s.tasks : []).map(cleanDagTask).filter(Boolean)
  const taskIds = new Set(tasks.map((t) => t.id))
  const edges = reduceEdges(
    (Array.isArray(s.edges) ? s.edges : []).filter(
      (e) => Array.isArray(e) && taskIds.has(String(e[0] || '')) && taskIds.has(String(e[1] || '')),
    ),
  )
  const inspirations = (Array.isArray(s.inspirations) ? s.inspirations : []).map(cleanInspiration).filter(Boolean)
  const rs = s.runState && typeof s.runState === 'object' ? s.runState : {}
  const dc = s.durableCursor && typeof s.durableCursor === 'object' ? s.durableCursor : {}
  return {
    v: 1,
    folders,
    tasks,
    edges,
    inspirations,
    runState: {
      activeTaskId: taskIds.has(String(rs.activeTaskId || '')) ? String(rs.activeTaskId) : '',
      startedAt: Math.max(0, Number(rs.startedAt) || 0),
      accumulatedMs: Math.max(0, Number(rs.accumulatedMs) || 0),
      paused: rs.paused === true,
      allowApps: [...new Set((Array.isArray(rs.allowApps) ? rs.allowApps : []).map((x) => String(x || '').trim()).filter(Boolean))],
      leaseUntilMs: Math.max(0, Number(rs.leaseUntilMs) || 0),
    },
    durableCursor: {
      folderId: clip(dc.folderId, 60),
      taskId: taskIds.has(String(dc.taskId || '')) ? String(dc.taskId) : '',
      lastBreakpoint: clip(dc.lastBreakpoint, 240),
      updatedAt: Number(dc.updatedAt) || now,
    },
    updatedAt: Number(s.updatedAt) || now,
  }
}

/**
 * Evaluates full DAG board state:
 * - Derived 4-state (`ready` | `waiting` | `done` | `dropped`)
 * - Relative `dueAfterDays` computed from latest prerequisite completion day
 * - `effectiveDue` bubbled up from downstream dependents
 * - `unlocksCount` and progressive-disclosure mask (`revealLocked`)
 */
export function evaluateDagBoard(stateRaw, { now = Date.now(), tz = 'Asia/Shanghai', today = '' } = {}) {
  const s = cleanDagState(stateRaw, now)
  const todayYmd = cleanYmd(today) || dayString(now, tz)
  const taskMap = new Map(s.tasks.map((t) => [t.id, t]))
  const prereqsOf = new Map()
  const depsOf = new Map()
  for (const t of s.tasks) {
    prereqsOf.set(t.id, [])
    depsOf.set(t.id, [])
  }
  for (const [a, b] of s.edges) {
    if (taskMap.has(a) && taskMap.has(b)) {
      prereqsOf.get(b).push(a)
      depsOf.get(a).push(b)
    }
  }

  const baseStatus = new Map()
  const resolvedDue = new Map()
  for (const t of s.tasks) {
    if (t.doneAt !== null) {
      baseStatus.set(t.id, t.dropped ? 'dropped' : 'done')
    } else {
      const pres = prereqsOf.get(t.id) || []
      const blockedByPre = pres.some((pid) => {
        const pt = taskMap.get(pid)
        return pt && pt.doneAt === null
      })
      const blockedByStart = Boolean(t.startDate && t.startDate > todayYmd)
      baseStatus.set(t.id, blockedByPre || blockedByStart ? 'waiting' : 'ready')
    }

    let ownDue = t.dueDate
    if (!ownDue && t.dueAfterDays != null) {
      const pres = prereqsOf.get(t.id) || []
      if (!pres.length) {
        ownDue = addDaysYmd(todayYmd, t.dueAfterDays)
      } else if (pres.every((pid) => taskMap.get(pid)?.doneAt != null)) {
        const maxDoneMs = Math.max(...pres.map((pid) => Number(taskMap.get(pid).doneAt) || now))
        ownDue = addDaysYmd(dayString(maxDoneMs, tz), t.dueAfterDays)
      }
    }
    resolvedDue.set(t.id, ownDue || '')
  }

  // Downstream deadline bubbling upward to open blockers
  const effectiveDue = new Map(resolvedDue)
  let changed = true
  for (let guard = 0; changed && guard < s.tasks.length + 2; guard++) {
    changed = false
    for (const [beforeId, afterId] of s.edges) {
      if (taskMap.get(beforeId)?.doneAt !== null) continue
      const afterDue = effectiveDue.get(afterId)
      if (!afterDue) continue
      const curBefore = effectiveDue.get(beforeId)
      if (!curBefore || afterDue < curBefore) {
        effectiveDue.set(beforeId, afterDue)
        changed = true
      }
    }
  }

  const enrichedTasks = s.tasks.map((t) => {
    const status = baseStatus.get(t.id) || 'ready'
    const effDue = effectiveDue.get(t.id) || ''
    const { up, down } = computeLineage(s.edges, t.id)
    const directDeps = depsOf.get(t.id) || []
    const unlocksCount = directDeps.filter((did) => {
      const dt = taskMap.get(did)
      if (!dt || dt.doneAt !== null) return false
      const otherOpen = (prereqsOf.get(did) || []).some((pid) => pid !== t.id && taskMap.get(pid)?.doneAt === null)
      return !otherOpen
    }).length
    const revealLocked = status === 'waiting'
    return {
      ...t,
      status,
      ownDue: resolvedDue.get(t.id) || '',
      effectiveDue: effDue,
      inheritedDue: Boolean(effDue && effDue !== (resolvedDue.get(t.id) || '')),
      prereqIds: prereqsOf.get(t.id) || [],
      dependentIds: directDeps,
      upstreamCount: up.size,
      downstreamCount: down.size,
      unlocksCount,
      revealLocked,
      visibleRevealBody: revealLocked ? '🔒 前置节点验收通过后解锁本步思考材料' : t.revealBody,
      needsAppSetupPrompt: t.allowApps.length === 0,
    }
  })

  const readyQueue = enrichedTasks
    .filter((t) => t.status === 'ready')
    .sort((a, b) => {
      const da = a.effectiveDue || '9999-12-31'
      const db = b.effectiveDue || '9999-12-31'
      if (da !== db) return da.localeCompare(db)
      if (a.unlocksCount !== b.unlocksCount) return b.unlocksCount - a.unlocksCount
      return a.sortOrder - b.sortOrder
    })

  return {
    today: todayYmd,
    folders: s.folders,
    tasks: enrichedTasks,
    edges: s.edges,
    readyQueue,
    inspirations: s.inspirations,
    runState: s.runState,
    durableCursor: s.durableCursor,
  }
}

export function upsertDagFolder(stateRaw, payload = {}, now = Date.now()) {
  const s = cleanDagState(stateRaw, now)
  const id = clip(payload.id, 60) || `fld-${now.toString(36).slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`
  const existingIdx = s.folders.findIndex((f) => f.id === id)
  const base = existingIdx >= 0 ? s.folders[existingIdx] : {}
  const folder = cleanDagFolder({
    ...base,
    ...payload,
    id,
    createdAt: base.createdAt || now,
    updatedAt: now,
  })
  if (!folder) return { ok: false, error: '文件夹名称不能为空', state: s }
  const folders = [...s.folders]
  if (existingIdx >= 0) folders[existingIdx] = folder
  else folders.push(folder)
  return { ok: true, folder, state: cleanDagState({ ...s, folders, updatedAt: now }, now) }
}

export function upsertDagTask(stateRaw, payload = {}, now = Date.now()) {
  const s = cleanDagState(stateRaw, now)
  const id = clip(payload.id, 64) || `tsk-${now.toString(36).slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`
  const existingIdx = s.tasks.findIndex((t) => t.id === id)
  const base = existingIdx >= 0 ? s.tasks[existingIdx] : {}
  const task = cleanDagTask({
    ...base,
    ...payload,
    id,
    createdAt: base.createdAt || now,
    updatedAt: now,
  })
  if (!task) return { ok: false, error: '步骤标题不能为空', state: s }
  const tasks = [...s.tasks]
  if (existingIdx >= 0) tasks[existingIdx] = task
  else tasks.push(task)
  return { ok: true, task, state: cleanDagState({ ...s, tasks, updatedAt: now }, now) }
}

export function addDagEdge(stateRaw, beforeId, afterId, now = Date.now()) {
  const s = cleanDagState(stateRaw, now)
  const a = String(beforeId || '').trim()
  const b = String(afterId || '').trim()
  if (!s.tasks.some((t) => t.id === a) || !s.tasks.some((t) => t.id === b)) {
    return { ok: false, error: '前置或后续步骤不存在', state: s }
  }
  const chk = wouldCreateCycle(s.edges, a, b)
  if (chk.cycle) {
    return { ok: false, error: `依赖会成环（${chk.path.join(' -> ')}），已拦截`, cyclePath: chk.path, state: s }
  }
  const edges = reduceEdges([...s.edges, [a, b]])
  return { ok: true, edges, state: cleanDagState({ ...s, edges, updatedAt: now }, now) }
}

export function removeDagEdge(stateRaw, beforeId, afterId, now = Date.now()) {
  const s = cleanDagState(stateRaw, now)
  const key = makeEdgeKey(beforeId, afterId)
  const edges = s.edges.filter((e) => makeEdgeKey(e[0], e[1]) !== key)
  return { ok: true, edges, state: cleanDagState({ ...s, edges, updatedAt: now }, now) }
}

/**
 * Clones a folder and all contained tasks & internal dependencies into a fresh template copy.
 * Adapted from JunieXD/NextTodo folder template copy semantics (MIT).
 */
export function cloneFolderTemplate(stateRaw, folderId, newName = '', now = Date.now()) {
  const s = cleanDagState(stateRaw, now)
  const srcFolder = s.folders.find((f) => f.id === String(folderId || ''))
  if (!srcFolder) return { ok: false, error: '未找到要复制的流程文件夹', state: s }
  const nextFolderId = `fld-${now.toString(36).slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`
  const clonedFolder = cleanDagFolder({
    ...srcFolder,
    id: nextFolderId,
    name: clip(newName, 80) || `${srcFolder.name} 副本`,
    createdAt: now,
    updatedAt: now,
  })
  const oldTasks = s.tasks.filter((t) => t.folderId === srcFolder.id)
  const idMap = new Map()
  const clonedTasks = oldTasks.map((t, idx) => {
    const newId = `tsk-${now.toString(36).slice(-4)}-${idx + 1}-${Math.floor(Math.random() * 90 + 10)}`
    idMap.set(t.id, newId)
    return cleanDagTask({
      ...t,
      id: newId,
      folderId: nextFolderId,
      doneAt: null,
      dropped: false,
      spentMinutes: 0,
      lastBreakpoint: '',
      evidenceSummary: '',
      createdAt: now,
      updatedAt: now,
    })
  })
  const clonedEdges = []
  for (const [a, b] of s.edges) {
    if (idMap.has(a) && idMap.has(b)) {
      clonedEdges.push([idMap.get(a), idMap.get(b)])
    }
  }
  const nextState = cleanDagState({
    ...s,
    folders: [...s.folders, clonedFolder],
    tasks: [...s.tasks, ...clonedTasks],
    edges: [...s.edges, ...clonedEdges],
    updatedAt: now,
  }, now)
  return { ok: true, folder: clonedFolder, tasks: clonedTasks, state: nextState }
}

export function completeDagTaskVerified(
  stateRaw,
  { taskId, dropped = false, evidenceSummary = '', breakpoint = '', spentMinutes = 0, now = Date.now(), tz = 'Asia/Shanghai' } = {},
) {
  const s = cleanDagState(stateRaw, now)
  const idx = s.tasks.findIndex((t) => t.id === String(taskId || ''))
  if (idx < 0) return { ok: false, error: '步骤不存在', state: s }
  const cur = s.tasks[idx]
  const evalBefore = evaluateDagBoard(s, { now, tz })
  const enrichedCur = evalBefore.tasks.find((t) => t.id === cur.id)
  if (!dropped && enrichedCur?.status === 'waiting') {
    return { ok: false, error: '前置步骤尚未结束，不允许跨步直接打勾', state: s }
  }
  const nextTask = cleanDagTask({
    ...cur,
    doneAt: now,
    dropped: Boolean(dropped),
    spentMinutes: cur.spentMinutes + clampInt(spentMinutes, 0, 600, 0),
    evidenceSummary: clip(evidenceSummary, 280) || cur.evidenceSummary,
    lastBreakpoint: clip(breakpoint, 240) || cur.lastBreakpoint,
    updatedAt: now,
  })
  const tasks = [...s.tasks]
  tasks[idx] = nextTask
  const isRunningThis = s.runState.activeTaskId === cur.id
  const nextRunState = isRunningThis
    ? { activeTaskId: '', startedAt: 0, accumulatedMs: 0, paused: false, allowApps: [], leaseUntilMs: 0 }
    : s.runState
  const afterState = cleanDagState({
    ...s,
    tasks,
    runState: nextRunState,
    durableCursor: {
      folderId: cur.folderId,
      taskId: cur.id,
      lastBreakpoint: nextTask.lastBreakpoint,
      updatedAt: now,
    },
    updatedAt: now,
  }, now)
  const evalAfter = evaluateDagBoard(afterState, { now, tz })
  const unlockedTasks = evalAfter.tasks.filter(
    (t) => t.status === 'ready' && (t.prereqIds || []).includes(cur.id),
  )
  return {
    ok: true,
    task: nextTask,
    unlockedTasks,
    rewardMinutes: dropped ? 0 : cur.rewardMinutes,
    state: afterState,
  }
}

export function startDagRunDock(stateRaw, { taskId, allowApps = [], leaseMinutes = 0, now = Date.now(), tz = 'Asia/Shanghai' } = {}) {
  const s = cleanDagState(stateRaw, now)
  const board = evaluateDagBoard(s, { now, tz })
  const target = board.tasks.find((t) => t.id === String(taskId || ''))
  if (!target) return { ok: false, error: '步骤不存在', state: s }
  if (target.status === 'waiting') return { ok: false, error: '前置步骤未完成，当前锁定不可开局', state: s }
  if (target.status === 'done' || target.status === 'dropped') return { ok: false, error: '该步骤已完结', state: s }
  const mergedApps = [...new Set([
    ...(Array.isArray(allowApps) ? allowApps : []).map((x) => String(x || '').trim()).filter(Boolean),
    ...target.allowApps,
  ])].slice(0, 10)
  const mins = clampInt(leaseMinutes, 0, 240, 0) || target.leaseMinutes || 20
  const leaseUntilMs = now + mins * 60_000
  const tasks = s.tasks.map((t) => (t.id === target.id ? { ...t, allowApps: mergedApps, leaseMinutes: mins, updatedAt: now } : t))
  const nextState = cleanDagState({
    ...s,
    tasks,
    runState: {
      activeTaskId: target.id,
      startedAt: now,
      accumulatedMs: 0,
      paused: false,
      allowApps: mergedApps,
      leaseUntilMs,
    },
    durableCursor: {
      folderId: target.folderId,
      taskId: target.id,
      lastBreakpoint: target.lastBreakpoint,
      updatedAt: now,
    },
    updatedAt: now,
  }, now)
  return {
    ok: true,
    activeTask: target,
    allowApps: mergedApps,
    leaseMinutes: mins,
    leaseUntilMs,
    state: nextState,
  }
}

export function pauseOrStopDagRunDock(stateRaw, { action = 'pause', breakpoint = '', now = Date.now() } = {}) {
  const s = cleanDagState(stateRaw, now)
  const rs = s.runState
  if (!rs.activeTaskId) return { ok: true, elapsedMinutes: 0, state: s }
  const delta = !rs.paused && rs.startedAt > 0 ? Math.max(0, now - rs.startedAt) : 0
  const totalMs = rs.accumulatedMs + delta
  const elapsedMinutes = Math.max(0, Math.round(totalMs / 60_000))
  const tasks = s.tasks.map((t) => {
    if (t.id !== rs.activeTaskId) return t
    return {
      ...t,
      spentMinutes: action === 'stop' ? t.spentMinutes + elapsedMinutes : t.spentMinutes,
      lastBreakpoint: clip(breakpoint, 240) || t.lastBreakpoint,
      updatedAt: now,
    }
  })
  const nextRunState = action === 'resume'
    ? { ...rs, paused: false, startedAt: now }
    : action === 'stop'
      ? { activeTaskId: '', startedAt: 0, accumulatedMs: 0, paused: false, allowApps: [], leaseUntilMs: 0 }
      : { ...rs, paused: true, startedAt: 0, accumulatedMs: totalMs }
  return {
    ok: true,
    elapsedMinutes,
    state: cleanDagState({
      ...s,
      tasks,
      runState: nextRunState,
      durableCursor: {
        ...s.durableCursor,
        lastBreakpoint: clip(breakpoint, 240) || s.durableCursor.lastBreakpoint,
        updatedAt: now,
      },
      updatedAt: now,
    }, now),
  }
}

/**
 * Parses Gemini's structured `【大肥鱼分析剧本】` into a DAG folder, steps, and dependency edges.
 * Supports sequential `Step 1 -> Step 2` AND parallel fork/merge via `前置: Step 1, Step 2`.
 */
export function parseGeminiPlaybook(rawText = '', { track = 'primary', now = Date.now() } = {}) {
  const raw = String(rawText || '').trim()
  if (!raw) return { ok: false, error: '剧本内容为空' }
  const lines = raw.split(/\r?\n/)
  let folderName = ''
  const steps = []
  let current = null

  const flush = () => {
    if (current && current.title) steps.push(current)
    current = null
  }

  for (const line0 of lines) {
    const line = line0.trim()
    if (!line) continue
    const hdr = /^【大肥鱼分析剧本】\s*[:：]?\s*(.+)$/.exec(line)
    if (hdr && !folderName) {
      folderName = clip(hdr[1], 80)
      continue
    }
    const stepM = /^(?:[-*]\s*)?(?:Step|步骤)\s*(\d+)\s*[|｜:：\-]\s*(.+)$/i.exec(line)
    if (stepM) {
      flush()
      const idx = Number(stepM[1])
      const parts = stepM[2].split(/[|｜]/).map((p) => p.trim()).filter(Boolean)
      current = {
        stepNum: idx,
        title: clip(parts[0].replace(/^目标\s*[:：]\s*/, ''), 120),
        allowApps: [],
        leaseMinutes: 20,
        rewardMinutes: 15,
        hillPhase: 'uphill',
        prereqNums: [],
        dueAfterDays: null,
        revealLines: [],
        thinkPrompt: '',
        verifyKind: 'evidence',
        pcDeepTutor: false,
      }
      for (const seg of parts.slice(1)) {
        const mApps = /^(?:需调用|调用|App)\s*[:：]\s*(.+)$/i.exec(seg)
        if (mApps) {
          const minM = /(\d+)\s*[m分]/i.exec(mApps[1])
          if (minM) current.leaseMinutes = clampInt(minM[1], 3, 240, 20)
          const cleaned = mApps[1].replace(/\d+\s*[m分](?:钟)?/gi, '').trim()
          current.allowApps = cleaned.split(/[,，、+\s]+/).map((s) => s.trim()).filter(Boolean).slice(0, 8)
          if (current.allowApps.some((a) => /deeptutor/i.test(a))) current.pcDeepTutor = true
          continue
        }
        const mRew = /^奖励\s*[:：]\s*\+?(\d+)/.exec(seg)
        if (mRew) {
          current.rewardMinutes = clampInt(mRew[1], 0, 180, 15)
          continue
        }
        const mPre = /^前置\s*[:：]\s*(.+)$/.exec(seg)
        if (mPre) {
          current.prereqNums = [...mPre[1].matchAll(/\d+/g)].map((m) => Number(m[0])).filter((n) => n > 0 && n !== idx)
          continue
        }
        const mPhase = /^坡位\s*[:：]\s*(.+)$/.exec(seg)
        if (mPhase) {
          current.hillPhase = /(下坡|推进|刷题|量)/.test(mPhase[1]) ? 'downhill' : 'uphill'
          continue
        }
        const mDue = /^due_after\s*[:：]\s*(\d+)/i.exec(seg)
        if (mDue) {
          current.dueAfterDays = clampInt(mDue[1], 0, 365, 1)
        }
      }
      continue
    }
    if (current) {
      const mRev = /^(?:揭示材料|揭示信息|材料)\s*[:：]\s*(.+)$/.exec(line)
      if (mRev) {
        current.revealLines.push(mRev[1].trim())
        continue
      }
      const mThink = /^(?:思考验收|验收|追问)\s*[:：]\s*(.+)$/.exec(line)
      if (mThink) {
        current.thinkPrompt = clip(mThink[1], 300)
        if (/(语音|口述)/.test(mThink[1])) current.verifyKind = 'voice'
        else if (/(挑刺|漏洞)/.test(mThink[1])) current.verifyKind = 'flaw_spot'
        else if (/(deeptutor|试卷|测验)/i.test(mThink[1])) current.verifyKind = 'deeptutor'
        continue
      }
      const mPreLine = /^前置\s*[:：]\s*(.+)$/.exec(line)
      if (mPreLine) {
        current.prereqNums = [...mPreLine[1].matchAll(/\d+/g)].map((m) => Number(m[0])).filter((n) => n > 0 && n !== current.stepNum)
        continue
      }
      current.revealLines.push(line)
    }
  }
  flush()

  if (!steps.length) {
    return { ok: false, error: '未解析到 Step 步骤行（需包含 Step 1 | 目标：... 格式）' }
  }
  const hasExplicitPrereqs = steps.some((st) => st.prereqNums.length > 0)
  const folderId = `fld-${now.toString(36).slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`
  const stepNumToId = new Map()
  const tasks = steps.map((st, idx) => {
    const id = `tsk-${now.toString(36).slice(-4)}-${st.stepNum}-${idx}`
    stepNumToId.set(st.stepNum, id)
    return cleanDagTask({
      id,
      folderId,
      title: st.title,
      revealBody: st.revealLines.join('\n'),
      thinkPrompt: st.thinkPrompt,
      allowApps: st.allowApps,
      leaseMinutes: st.leaseMinutes,
      rewardMinutes: st.rewardMinutes,
      hillPhase: st.hillPhase,
      dueAfterDays: st.dueAfterDays,
      sortOrder: (idx + 1) * 10,
      track: DAG_TRACKS.includes(track) ? track : 'primary',
      pcDeepTutor: st.pcDeepTutor,
      verifyGate: { kind: st.verifyKind, minChars: 8, question: st.thinkPrompt },
      createdAt: now,
      updatedAt: now,
    })
  })

  const rawEdges = []
  steps.forEach((st, idx) => {
    const afterId = stepNumToId.get(st.stepNum)
    if (st.prereqNums.length) {
      for (const pNum of st.prereqNums) {
        const beforeId = stepNumToId.get(pNum)
        if (beforeId && afterId) rawEdges.push([beforeId, afterId])
      }
    } else if (!hasExplicitPrereqs && idx > 0) {
      const prevId = stepNumToId.get(steps[idx - 1].stepNum)
      if (prevId && afterId) rawEdges.push([prevId, afterId])
    }
  })

  const folder = cleanDagFolder({
    id: folderId,
    name: folderName || `分析剧本 ${dayString(now, 'Asia/Shanghai')}`,
    track: DAG_TRACKS.includes(track) ? track : 'primary',
    createdAt: now,
    updatedAt: now,
  })
  return {
    ok: true,
    folder,
    tasks,
    edges: reduceEdges(rawEdges),
  }
}

export function importGeminiPlaybookIntoDag(stateRaw, rawText, opts = {}) {
  const parsed = parseGeminiPlaybook(rawText, opts)
  if (!parsed.ok) return { ...parsed, state: cleanDagState(stateRaw, opts.now) }
  const s = cleanDagState(stateRaw, opts.now)
  const next = cleanDagState({
    ...s,
    folders: [...s.folders, parsed.folder],
    tasks: [...s.tasks, ...parsed.tasks],
    edges: [...s.edges, ...parsed.edges],
    updatedAt: opts.now || Date.now(),
  }, opts.now)
  return { ok: true, folder: parsed.folder, tasks: parsed.tasks, edges: parsed.edges, state: next }
}
