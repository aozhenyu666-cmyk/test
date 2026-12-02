/**
 * dsh-go-companion · 热配置自调参策略 + 安全包络线 + 72h 自动回滚 + 干净室 Skill 生命周期管理
 *
 * Implements:
 * 1. Safety-envelope bounded policy mutations (`policy_state.json`) so Two Fish can adapt thresholds
 *    without rebuilding APK:
 *    - Hard floor >= 3m (`5 micro-quiz + 1 structured report`, keeps streak alive on collapsed days)
 *    - Popup cooldown >= 15m
 *    - Overnight debt reset = true
 *    - Routine relaxation T+1 delayed; emergency override logged for audit
 *    - 2-day consecutive miss -> auto-downshift to 15m or 3m floor
 *    - 5-day consecutive pass -> ratchet up (60 -> 90 -> 120m)
 *    - 72h Auto-Rollback Watchdog if failure rate spikes after a policy mutation
 * 2. Clean-room Skill Registry Lifecycle (conceptually inspired by multi-bot learning governance):
 *    - Immutable revision history & rollback
 *    - 14-day unused -> `stale`; 30-day unused -> `archived` (auto-restores on read)
 *    - `pinned` (never auto-expires) and `locked` (prevents overwrite)
 */

const DAY_MS = 86_400_000
const WATCHDOG_MS = 72 * 3600_000
const clip = (v, max = 160) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max)
const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback
}

export const SAFETY_ENVELOPE = Object.freeze({
  minFloorMinutes: 3, // Never drops below 3m minimal survival floor
  maxFloorMinutes: 180,
  minPopupCooldownMinutes: 15, // Never spam faster than 15m
  maxPopupCooldownMinutes: 180,
  overnightDebtReset: true,
})

export const DEFAULT_SKILLS = Object.freeze([
  {
    id: 'skill-cold-verifier',
    name: '冷静反事实盘问官',
    summary: '遇交付/特赦申请固定追问 1-2 个反事实细节，零说教。',
    pinned: true,
    locked: false,
  },
  {
    id: 'skill-jit-gatekeeper',
    name: '点对点 JIT 白名单批条官',
    summary: '开工前必问清楚「只调哪 1-3 个 App + 限几分钟」，超时即回砖。',
    pinned: true,
    locked: false,
  },
  {
    id: 'skill-drift-reconciler',
    name: 'K8s 防漂移调谐器',
    summary: '主航道占比 < 50% 时自动把杂题奖励倍率砍半、主线提至 2x。',
    pinned: true,
    locked: false,
  },
  {
    id: 'skill-intake-distiller',
    name: '外部 AI 剧本三拆蒸馏器',
    summary: '将 Gemini 剧本拆入 DAG 轨道、Obsidian 卡片与 CardLint 微题库。',
    pinned: false,
    locked: false,
  },
  {
    id: 'skill-life-risk-defusal',
    name: '第 9 部现实风控拆弹手',
    summary: '双周 6 雷区扫描与母亲社保 3 步照稿脱敏拆弹。',
    pinned: false,
    locked: false,
  },
  {
    id: 'skill-reporting-coach',
    name: '90% 预填三格述职教练',
    summary: '提供 4 选 1 病因钮与 10 秒断点写回，拒收敷衍词。',
    pinned: false,
    locked: false,
  },
])

export function defaultPolicyState(now = Date.now()) {
  const skills = DEFAULT_SKILLS.map((sk) => ({
    id: sk.id,
    name: sk.name,
    summary: sk.summary,
    status: 'active',
    pinned: sk.pinned,
    locked: sk.locked,
    lastUsedAt: now,
    currentRev: 1,
    revisions: [{ rev: 1, summary: sk.summary, at: now, by: 'system' }],
  }))
  return {
    v: 1,
    dailyFloorMinutes: 60,
    popupCooldownMinutes: 25,
    adaptiveMode: 'standard', // 'rescue_3m' | 'downshift_15m' | 'standard' | 'ratchet_up'
    invincibleBrick: true,
    pendingT1Relaxations: [],
    mutationLog: [],
    skills,
    updatedAt: now,
  }
}

export function cleanPolicyState(raw = {}, now = Date.now()) {
  const def = defaultPolicyState(now)
  const s = raw && typeof raw === 'object' ? raw : {}
  const existingSkills = Array.isArray(s.skills) && s.skills.length ? s.skills : def.skills
  return {
    v: 1,
    dailyFloorMinutes: clampInt(s.dailyFloorMinutes, SAFETY_ENVELOPE.minFloorMinutes, SAFETY_ENVELOPE.maxFloorMinutes, 60),
    popupCooldownMinutes: clampInt(s.popupCooldownMinutes, SAFETY_ENVELOPE.minPopupCooldownMinutes, SAFETY_ENVELOPE.maxPopupCooldownMinutes, 25),
    adaptiveMode: ['rescue_3m', 'downshift_15m', 'standard', 'ratchet_up'].includes(s.adaptiveMode) ? s.adaptiveMode : 'standard',
    invincibleBrick: s.invincibleBrick !== false,
    pendingT1Relaxations: Array.isArray(s.pendingT1Relaxations) ? s.pendingT1Relaxations.slice(-20) : [],
    mutationLog: Array.isArray(s.mutationLog) ? s.mutationLog.slice(-50) : [],
    skills: existingSkills.map((sk) => ({
      id: clip(sk.id, 60),
      name: clip(sk.name, 80),
      summary: clip(sk.summary, 300),
      status: ['active', 'stale', 'archived'].includes(sk.status) ? sk.status : 'active',
      pinned: sk.pinned === true,
      locked: sk.locked === true,
      lastUsedAt: Number(sk.lastUsedAt) || now,
      currentRev: Math.max(1, Number(sk.currentRev) || 1),
      revisions: Array.isArray(sk.revisions) && sk.revisions.length ? sk.revisions.slice(-15) : [{ rev: 1, summary: clip(sk.summary, 300), at: now, by: 'system' }],
    })).filter((sk) => sk.id && sk.name),
    updatedAt: Number(s.updatedAt) || now,
  }
}

/**
 * Mutates policy parameters strictly within Safety Envelope, enforcing T+1 for routine relaxations.
 */
export function mutatePolicy(
  stateRaw,
  { dailyFloorMinutes, popupCooldownMinutes, invincibleBrick, actor = 'two_fish', reason = '', emergencyOverride = false, baselinePassRate = 0.5, now = Date.now(), tz = 'Asia/Shanghai' } = {},
) {
  const s = cleanPolicyState(stateRaw, now)
  const snapshotBefore = {
    dailyFloorMinutes: s.dailyFloorMinutes,
    popupCooldownMinutes: s.popupCooldownMinutes,
    adaptiveMode: s.adaptiveMode,
    invincibleBrick: s.invincibleBrick,
  }

  const nextFloor = dailyFloorMinutes !== undefined
    ? clampInt(dailyFloorMinutes, SAFETY_ENVELOPE.minFloorMinutes, SAFETY_ENVELOPE.maxFloorMinutes, s.dailyFloorMinutes)
    : s.dailyFloorMinutes
  const nextCooldown = popupCooldownMinutes !== undefined
    ? clampInt(popupCooldownMinutes, SAFETY_ENVELOPE.minPopupCooldownMinutes, SAFETY_ENVELOPE.maxPopupCooldownMinutes, s.popupCooldownMinutes)
    : s.popupCooldownMinutes

  // Routine user relaxation (lowering floor or turning off brick) takes effect T+1 unless Two-Fish adaptive rescue or audited emergency override
  const isUserRelaxation = actor === 'user' && !emergencyOverride && (nextFloor < s.dailyFloorMinutes || invincibleBrick === false)
  if (isUserRelaxation) {
    const tomorrowMs = now + DAY_MS
    const applyDay = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(tomorrowMs))
    const pending = {
      id: `t1-${now.toString(36)}`,
      applyDay,
      patch: { dailyFloorMinutes: nextFloor, popupCooldownMinutes: nextCooldown, ...(invincibleBrick !== undefined ? { invincibleBrick } : {}) },
      reason: clip(reason, 160) || '常规放宽遵循 T+1 生效防冲动毁约',
      createdAt: now,
    }
    return {
      ok: true,
      deferredT1: true,
      pending,
      message: `常规放宽调整将于明日 (${applyDay}) 生效；若属今日突发变故，请先完成鲸澜盘问以走紧急通道。`,
      state: cleanPolicyState({ ...s, pendingT1Relaxations: [...s.pendingT1Relaxations, pending], updatedAt: now }, now),
    }
  }

  const mutation = {
    id: `mut-${now.toString(36).slice(-6)}`,
    at: now,
    actor: clip(actor, 32),
    reason: clip(reason, 200),
    emergencyOverride: Boolean(emergencyOverride),
    baselinePassRate: Number(baselinePassRate) || 0,
    snapshotBefore,
    rolledBack: false,
  }
  const adaptiveMode = nextFloor <= 5
    ? 'rescue_3m'
    : nextFloor <= 20
      ? 'downshift_15m'
      : nextFloor > 60
        ? 'ratchet_up'
        : 'standard'

  const next = cleanPolicyState({
    ...s,
    dailyFloorMinutes: nextFloor,
    popupCooldownMinutes: nextCooldown,
    adaptiveMode,
    ...(invincibleBrick !== undefined ? { invincibleBrick: Boolean(invincibleBrick) } : {}),
    mutationLog: [...s.mutationLog, mutation],
    updatedAt: now,
  }, now)
  return { ok: true, deferredT1: false, mutation, state: next }
}

/**
 * Evaluates consecutive misses / passes to auto-downshift (break collapse spirals) or ratchet up.
 */
export function evaluateAdaptivePolicy(stateRaw, { consecutiveMissDays = 0, consecutivePassDays = 0, now = Date.now() } = {}) {
  const s = cleanPolicyState(stateRaw, now)
  if (consecutiveMissDays >= 2 && s.dailyFloorMinutes > 15) {
    return mutatePolicy(s, {
      actor: 'two_fish',
      dailyFloorMinutes: 15,
      reason: `连续 ${consecutiveMissDays} 天断档，自动降档至 15m（最低不断火底线 3m）防止死锁弃疗`,
      now,
    })
  }
  if (consecutiveMissDays >= 4 && s.dailyFloorMinutes > 3) {
    return mutatePolicy(s, {
      actor: 'two_fish',
      dailyFloorMinutes: 3,
      reason: `连续 ${consecutiveMissDays} 天低迷，切换至 3m 残血保火种底线（5微题+1断点）`,
      now,
    })
  }
  if (consecutivePassDays >= 5 && s.dailyFloorMinutes < 90) {
    const nextTarget = s.dailyFloorMinutes < 60 ? 60 : Math.min(120, s.dailyFloorMinutes + 30)
    return mutatePolicy(s, {
      actor: 'two_fish',
      dailyFloorMinutes: nextTarget,
      reason: `连续 ${consecutivePassDays} 天稳健达标，阶梯提档至 ${nextTarget}m`,
      now,
    })
  }
  return { ok: true, changed: false, state: s }
}

/**
 * Checks 72h watchdog: if passRate dropped sharply (> 0.25) within 72h of an unrolled mutation, auto-rolls back.
 */
export function checkRollbackWatchdog(stateRaw, { currentPassRate = 1, now = Date.now() } = {}) {
  const s = cleanPolicyState(stateRaw, now)
  const latest = [...s.mutationLog].reverse().find((m) => !m.rolledBack && now - m.at <= WATCHDOG_MS && m.actor === 'two_fish')
  if (!latest) return { triggered: false, state: s }
  if (Number(currentPassRate) + 0.25 < Number(latest.baselinePassRate || 0)) {
    const updatedLog = s.mutationLog.map((m) => (m.id === latest.id ? { ...m, rolledBack: true, rolledBackAt: now } : m))
    const restored = cleanPolicyState({
      ...s,
      ...latest.snapshotBefore,
      mutationLog: updatedLog,
      updatedAt: now,
    }, now)
    return {
      triggered: true,
      rolledBackMutationId: latest.id,
      reason: `72h 自调参看门狗触发：改参后通过率明显下滑，已自动回滚至 ${latest.snapshotBefore.dailyFloorMinutes}m 基线并记录故障单。`,
      state: restored,
    }
  }
  return { triggered: false, state: s }
}

/**
 * Clean-room Skill lifecycle curator (14d unused -> stale, 30d unused -> archived; pinned skills exempt).
 */
export function curateSkillsLifecycle(stateRaw, { now = Date.now() } = {}) {
  const s = cleanSelfPolicy(stateRaw, now)
  const skills = s.skills.map((sk) => {
    if (sk.pinned) return { ...sk, status: 'active' }
    const idleDays = (now - (sk.lastUsedAt || now)) / DAY_MS
    const status = idleDays >= 30 ? 'archived' : idleDays >= 14 ? 'stale' : 'active'
    return { ...sk, status }
  })
  return { ok: true, skills, state: cleanPolicyState({ ...s, skills, updatedAt: now }, now) }
}

function cleanSelfPolicy(raw, now) {
  return cleanPolicyState(raw, now)
}

export function updateSkillEntry(stateRaw, { skillId, action = 'touch', name = '', summary = '', pinned = false, locked = false, by = 'user', targetRev = 0, now = Date.now() } = {}) {
  const s = cleanPolicyState(stateRaw, now)
  if (action === 'create') {
    const cleanName = clip(name, 80)
    const cleanSum = clip(summary, 300)
    if (!cleanName || !cleanSum) return { ok: false, error: '新建 Skill 必须填写名称与行动摘要', state: s }
    const id = clip(skillId, 60) || `skill-${now.toString(36).slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`
    if (s.skills.some((k) => k.id === id)) return { ok: false, error: 'Skill ID 已存在', state: s }
    const created = {
      id,
      name: cleanName,
      summary: cleanSum,
      status: 'active',
      pinned: Boolean(pinned),
      locked: Boolean(locked),
      lastUsedAt: now,
      currentRev: 1,
      revisions: [{ rev: 1, summary: cleanSum, at: now, by: clip(by, 24) }],
    }
    const nextSkills = [...s.skills, created].slice(-40)
    return { ok: true, skill: created, state: cleanPolicyState({ ...s, skills: nextSkills, updatedAt: now }, now) }
  }
  const idx = s.skills.findIndex((k) => k.id === String(skillId || ''))
  if (idx < 0) return { ok: false, error: 'Skill 不存在', state: s }
  const sk = { ...s.skills[idx] }
  if (action === 'touch') {
    sk.lastUsedAt = now
    sk.status = 'active'
  } else if (action === 'pin') {
    sk.pinned = !sk.pinned
    if (sk.pinned) sk.status = 'active'
  } else if (action === 'lock') {
    sk.locked = !sk.locked
  } else if (action === 'revise') {
    if (sk.locked) return { ok: false, error: '该 Skill 已锁定（Lock），禁止自动覆盖', state: s }
    const nextText = clip(summary, 300)
    if (!nextText) return { ok: false, error: '修订内容不能为空', state: s }
    const nextRev = sk.currentRev + 1
    sk.summary = nextText
    sk.currentRev = nextRev
    sk.lastUsedAt = now
    sk.status = 'active'
    sk.revisions = [...sk.revisions, { rev: nextRev, summary: nextText, at: now, by: clip(by, 24) }].slice(-15)
  } else if (action === 'rollback') {
    if (sk.locked) return { ok: false, error: '该 Skill 已锁定（Lock），请先解锁再回滚', state: s }
    const found = sk.revisions.find((r) => r.rev === Number(targetRev))
    if (!found) return { ok: false, error: '目标版本号不存在', state: s }
    const nextRev = sk.currentRev + 1
    sk.summary = found.summary
    sk.currentRev = nextRev
    sk.status = 'active'
    sk.revisions = [...sk.revisions, { rev: nextRev, summary: found.summary, at: now, by: `rollback-from-v${found.rev}` }].slice(-15)
  }
  const skills = [...s.skills]
  skills[idx] = sk
  return { ok: true, skill: sk, state: cleanPolicyState({ ...s, skills, updatedAt: now }, now) }
}
