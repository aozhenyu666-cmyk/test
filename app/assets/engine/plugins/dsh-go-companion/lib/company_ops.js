/**
 * dsh-go-companion · 完整公司制控制面（CFO / Shape Up / K8s Drift Reconciler / 4态 Bot 看板 / 周董事会）
 *
 * Synthesizes:
 * - CFO WIP Governance & Hard Stops (paperclipai/paperclip model)
 * - Tally 7-Day Time P&L & strict `timeSpent ≠ verifiedDone` separation (MIT)
 * - Basecamp Shape Up Appetite / Hill Chart / Circuit Breaker / 2-day Cooldown
 * - Kubernetes Reconciliation Loop (`root_spec` vs `status`, dynamic economic leverage against drift)
 * - Clean-room 4-State Bot Board (`needs_you | working | review | idle`)
 */

import { dayString } from './daily.js'
import { prevYmd } from './week_pack.js'

const clip = (v, max = 160) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max)
const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback
}

export const CFO_WIP_CAPS = Object.freeze({
  maxActivePrimary: 2,
  maxActiveCycles: 2,
  maxActiveRiskDesk: 1,
})

/**
 * Checks CFO Work-In-Progress caps before activating a new long/medium/risk track.
 */
export function checkCfoWipGate({ horizons = {}, dagBoard = {}, lifeRiskDesk = {}, track = 'primary', kind = 'cycle' } = {}) {
  const longActive = (horizons.long || []).filter((g) => g.status === 'active').length
  const medActive = (horizons.medium || []).filter((g) => g.status === 'active' && g.circuitBreaker !== 'tripped' && g.circuitBreaker !== 'archived').length
  const dagPrimaryActive = (dagBoard.folders || []).filter((f) => !f.archived && f.track === 'primary').length
  const riskActive = (lifeRiskDesk.risks || []).filter((r) => r.status === 'open').length

  if (kind === 'long' && longActive >= CFO_WIP_CAPS.maxActivePrimary) {
    return {
      ok: false,
      code: 'ERR_CFO_WIP_LONG_CAP',
      active: longActive,
      cap: CFO_WIP_CAPS.maxActivePrimary,
      message: `CFO 编制锁拦截：当前已有 ${longActive}/${CFO_WIP_CAPS.maxActivePrimary} 条活跃长期主航道。请先将一条【结项入万世铭】或【签字停损归档】再开新坑。`,
    }
  }
  if (kind === 'cycle' && track === 'primary' && Math.max(medActive, dagPrimaryActive) >= CFO_WIP_CAPS.maxActiveCycles) {
    return {
      ok: false,
      code: 'ERR_CFO_WIP_CYCLE_CAP',
      active: Math.max(medActive, dagPrimaryActive),
      cap: CFO_WIP_CAPS.maxActiveCycles,
      message: `CFO 编制锁拦截：活跃 14 天主战役已满（${Math.max(medActive, dagPrimaryActive)}/${CFO_WIP_CAPS.maxActiveCycles}）。禁止贪多烂尾，请先结项立碑或熔断一条旧战役。`,
    }
  }
  if (track === 'risk_desk' && riskActive > CFO_WIP_CAPS.maxActiveRiskDesk) {
    return {
      ok: false,
      code: 'ERR_CFO_WIP_RISK_CAP',
      active: riskActive,
      cap: CFO_WIP_CAPS.maxActiveRiskDesk,
      message: `现实风控拆弹台建议每次只拆 1 颗主雷（当前待拆 ${riskActive} 颗），先做完再切下一颗。`,
    }
  }
  return { ok: true }
}

/**
 * Computes Tally-style 7-Day Personal Time P&L combining mobile DAG/practice/ledger and PC Patina/DeepTutor.
 * Strictly separates `timeSpent` from `verifiedDone` count.
 */
export function computeTimePnL({
  dagBoard = {},
  practiceSessions = [],
  ledgerEntries = [],
  patinaLogs = [],
  deepTutorReceipts = [],
  now = Date.now(),
  tz = 'Asia/Shanghai',
  days = 7,
} = {}) {
  const today = dayString(now, tz)
  const span = clampInt(days, 1, 14, 7)
  const dayList = []
  for (let i = span - 1; i >= 0; i--) dayList.push(prevYmd(today, i))
  const byDay = Object.fromEntries(
    dayList.map((d) => [d, { day: d, primaryMin: 0, secondaryBdMin: 0, leakageMin: 0, verifiedDone: 0, spentNotVerifiedMin: 0 }]),
  )

  for (const s of Array.isArray(practiceSessions) ? practiceSessions : []) {
    const d = s.at ? dayString(Number(s.at), tz) : ''
    if (byDay[d]) byDay[d].primaryMin += clampInt(s.minutes, 0, 600, 0)
  }

  for (const r of Array.isArray(deepTutorReceipts) ? deepTutorReceipts : []) {
    const d = r.at ? dayString(Number(r.at), tz) : ''
    if (byDay[d]) {
      byDay[d].primaryMin += clampInt(r.focusMinutes, 0, 600, 0)
      if (r.passed) byDay[d].verifiedDone += 1
    }
  }

  for (const p of Array.isArray(patinaLogs) ? patinaLogs : []) {
    const d = cleanDay(p.day) || (p.at ? dayString(Number(p.at), tz) : '')
    if (!byDay[d]) continue
    byDay[d].primaryMin += clampInt(p.primaryMinutes, 0, 960, 0)
    byDay[d].secondaryBdMin += clampInt(p.secondaryMinutes, 0, 960, 0)
    byDay[d].leakageMin += clampInt(p.entertainmentMinutes, 0, 960, 0)
  }

  for (const e of Array.isArray(ledgerEntries) ? ledgerEntries : []) {
    if (!e || !e.at) continue
    const d = dayString(Number(e.at), tz)
    if (!byDay[d]) continue
    if (['breakglass', 'emergency-pass-grant', 'entertainment-overrun'].includes(e.state)) {
      byDay[d].leakageMin += clampInt(e.minutes, 0, 300, 15)
    } else if (e.state === 'quiz-pass' || e.state === 'flaw-pass') {
      byDay[d].secondaryBdMin += clampInt(e.minutes, 0, 180, 5)
    } else if (e.state === 'dag-verified-pass') {
      if (e.track === 'primary' || e.track === 'risk_desk') byDay[d].primaryMin += clampInt(e.minutes, 0, 480, 15)
      else byDay[d].secondaryBdMin += clampInt(e.minutes, 0, 480, 15)
      byDay[d].verifiedDone += 1
    }
  }

  for (const t of Array.isArray(dagBoard.tasks) ? dagBoard.tasks : []) {
    if (t.doneAt) {
      const d = dayString(Number(t.doneAt), tz)
      if (byDay[d] && !t.dropped) byDay[d].verifiedDone += 1
    } else if (t.spentMinutes > 0 && byDay[today]) {
      byDay[today].spentNotVerifiedMin += t.spentMinutes
    }
  }

  const rows = dayList.map((d) => byDay[d])
  const sum = (k) => rows.reduce((acc, r) => acc + r[k], 0)
  const primaryTotal = sum('primaryMin')
  const secondaryTotal = sum('secondaryBdMin')
  const leakageTotal = sum('leakageMin')
  const grandTotal = primaryTotal + secondaryTotal + leakageTotal
  const mainlineSharePct = grandTotal > 0 ? Math.round((primaryTotal / grandTotal) * 100) : 100
  const todayRow = byDay[today] || { primaryMin: 0, secondaryBdMin: 0, leakageMin: 0, verifiedDone: 0, spentNotVerifiedMin: 0 }

  // Detect 7-day zombie folders (active DAG folder with zero verified completions & zero recent activity > 7d)
  const zombieAlerts = []
  for (const f of Array.isArray(dagBoard.folders) ? dagBoard.folders : []) {
    if (f.archived) continue
    const fTasks = (dagBoard.tasks || []).filter((t) => t.folderId === f.id)
    if (!fTasks.length) continue
    const lastTouch = Math.max(f.updatedAt || 0, ...fTasks.map((t) => Math.max(t.updatedAt || 0, t.doneAt || 0)))
    const hasOpen = fTasks.some((t) => t.status === 'ready' || t.status === 'waiting')
    if (hasOpen && lastTouch > 0 && now - lastTouch >= 7 * 86_400_000) {
      zombieAlerts.push({
        folderId: f.id,
        title: f.name,
        idleDays: Math.floor((now - lastTouch) / 86_400_000),
        message: `「${f.name}」已连续 ${Math.floor((now - lastTouch) / 86_400_000)} 天零推进，触发 CFO 僵尸清算警报。`,
      })
    }
  }

  return {
    days: span,
    today,
    rows,
    totals: {
      primaryMin: primaryTotal,
      secondaryBdMin: secondaryTotal,
      leakageMin: leakageTotal,
      verifiedDone: sum('verifiedDone'),
      spentNotVerifiedMin: sum('spentNotVerifiedMin'),
      mainlineSharePct,
    },
    todaySummary: todayRow,
    cfoWarning: grandTotal >= 30 && mainlineSharePct < 50
      ? `⚠️ 主营失血：近 7 天主航道有效投入仅占 ${mainlineSharePct}%（低于 50% 红线），疑似用杂题/伪学习逃避主线。`
      : '',
    zombieAlerts,
  }
}

function cleanDay(v) {
  const s = String(v || '').trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''
}

/**
 * K8s-style Drift Reconciler comparing Desired `root_spec` vs Actual 7d Time P&L & Durable Cursor.
 * Automatically shifts reward leverage when drifting off mainline.
 */
export function reconcileDrift({
  rootSpec = {},
  pnl7d = {},
  dagBoard = {},
  now = Date.now(),
} = {}) {
  const share = Number(pnl7d?.totals?.mainlineSharePct ?? 100)
  const grandMin = Number(pnl7d?.totals?.primaryMin || 0) + Number(pnl7d?.totals?.secondaryBdMin || 0) + Number(pnl7d?.totals?.leakageMin || 0)
  const drifting = grandMin >= 30 && share < 50
  const stalledTasks = (dagBoard.tasks || []).filter(
    (t) => t.status === 'ready' && now - (t.updatedAt || now) >= 2 * 86_400_000,
  )
  const miscQuizMultiplier = drifting ? 0.5 : 1.0
  const mainlineStepMultiplier = drifting ? 2.0 : 1.0
  const cursor = dagBoard.durableCursor || {}
  const targetFocus = (dagBoard.readyQueue || [])[0] || null

  return {
    drifting,
    mainlineSharePct: share,
    miscQuizMultiplier,
    mainlineStepMultiplier,
    stalledCount: stalledTasks.length,
    shouldPromptGeminiHalve: stalledTasks.length > 0,
    durableAnchor: {
      folderId: cursor.folderId || targetFocus?.folderId || '',
      taskId: targetFocus?.id || cursor.taskId || '',
      title: targetFocus?.title || '',
      lastBreakpoint: targetFocus?.lastBreakpoint || cursor.lastBreakpoint || '',
    },
    rootSpecLockedToday: true,
    pendingSpecChanges: Array.isArray(rootSpec.pendingChanges) ? rootSpec.pendingChanges : [],
    reason: drifting
      ? `防漂移调谐器触发：主航道占比 ${share}% < 50%，杂题解锁倍率已自动降至 0.5x，主线推进步奖励提至 2.0x。`
      : '航向稳定：主线与风控投入符合预期，保持正常 1.0x 兑换汇率。',
  }
}

/**
 * Shape Up Appetite + Circuit Breaker + 2-day Cooldown status for active campaigns/folders.
 */
export function evaluateShapeUpCampaigns(dagBoard = {}, { now = Date.now(), tz = 'Asia/Shanghai' } = {}) {
  const today = dayString(now, tz)
  const folders = (dagBoard.folders || []).filter((f) => !f.archived)
  return folders.map((f) => {
    const tasks = (dagBoard.tasks || []).filter((t) => t.folderId === f.id)
    const spent = tasks.reduce((s, t) => s + (t.spentMinutes || 0), 0)
    const done = tasks.filter((t) => t.status === 'done').length
    const uphillCount = tasks.filter((t) => t.status !== 'done' && t.status !== 'dropped' && t.hillPhase === 'uphill').length
    const downhillCount = tasks.filter((t) => t.status !== 'done' && t.status !== 'dropped' && t.hillPhase === 'downhill').length
    const hillPos = tasks.length === 0
      ? 0
      : done === tasks.length
        ? 100
        : uphillCount > 0
          ? Math.round(15 + (done / Math.max(1, tasks.length)) * 35)
          : Math.round(55 + (done / Math.max(1, tasks.length)) * 42)
    const expired = Boolean(f.externalDeadline && f.externalDeadline < today && done < tasks.length)
    const overAppetite = f.appetiteMinutes > 0 && spent >= f.appetiteMinutes && done < tasks.length
    return {
      folderId: f.id,
      title: f.name,
      track: f.track,
      spentMinutes: spent,
      appetiteMinutes: f.appetiteMinutes || 600,
      doneCount: done,
      totalCount: tasks.length,
      hillPos,
      hillLabel: hillPos <= 50 ? '⛰️ 上坡 · 摸底破盲区' : '⛷️ 下坡 · 确定性猛推',
      circuitStatus: expired || overAppetite ? 'tripped' : (done === tasks.length && tasks.length > 0 ? 'cooldown' : 'running'),
      cooldownRecommended: done === tasks.length && tasks.length > 0,
    }
  })
}

/**
 * Clean-room 4-State Bot Board (`needs_you | working | review | idle`) inspired by multi-agent dashboards.
 */
export function buildBotBoard({
  dagBoard = {},
  pnl7d = {},
  drift = {},
  policyAlerts = [],
  deepTutorOnline = false,
  now = Date.now(),
} = {}) {
  const needsYouCount = (pnl7d.zombieAlerts?.length || 0) + (drift.shouldPromptGeminiHalve ? 1 : 0) + policyAlerts.length
  const running = Boolean(dagBoard.runState?.activeTaskId)
  return [
    {
      id: 'fish-dispatch',
      name: '鱼丸 · PMO调度与内阁',
      state: drift.shouldPromptGeminiHalve ? 'needs_you' : (running ? 'working' : 'idle'),
      summary: running
        ? '正在看守单轨推进胶囊与杂念中转匣'
        : drift.shouldPromptGeminiHalve
          ? `${drift.stalledCount} 个步骤停滞超 2 天，待切半降维`
          : '已锁定下次 10 秒复工断点，等待开局',
      at: now,
    },
    {
      id: 'fish-verifier',
      name: '鲸澜 · QA验收与防漂移',
      state: drift.drifting || policyAlerts.length ? 'needs_you' : 'review',
      summary: drift.drifting ? drift.reason : '全天候执行防敷衍门禁与 T+1 宪章审计',
      at: now,
    },
    {
      id: 'pc-deeptutor',
      name: 'DeepTutor · 电脑重装考官',
      state: deepTutorOnline ? 'working' : 'idle',
      summary: deepTutorOnline ? '电脑桥在线：已接通 :3782 验卷与微题蒸馏' : '电脑端未在线（已启用 pc_unknown 离线容错）',
      at: now,
    },
    {
      id: 'life-risk-desk',
      name: '第 9 部 · 现实风控拆弹台',
      state: needsYouCount > 0 ? 'needs_you' : 'idle',
      summary: pnl7d.zombieAlerts?.[0]?.message || '双周 6 雷区扫描与母亲社保模板随时待命',
      at: now,
    },
  ]
}

export function buildWeeklyBoardroom({
  pnl7d = {},
  drift = {},
  campaigns = [],
  policyStatus = {},
  now = Date.now(),
} = {}) {
  const questions = []
  if (pnl7d.cfoWarning) questions.push(pnl7d.cfoWarning)
  for (const z of pnl7d.zombieAlerts || []) questions.push(z.message)
  for (const c of campaigns.filter((x) => x.circuitStatus === 'tripped')) {
    questions.push(`战役「${c.title}」已触及胃口/死线熔断器，请决定：【砍半重启 / 熔断停损 / 结项入万世铭】`)
  }
  if (!questions.length) {
    questions.push('本周航向正常，请选择下周战役聚焦点（维持单核 / 阶梯提档）。')
  }
  return {
    generatedAt: now,
    pnl7d,
    drift,
    campaigns,
    policySummary: {
      dailyFloorMinutes: policyStatus.dailyFloorMinutes ?? 60,
      effectiveMode: policyStatus.adaptiveMode || 'standard',
      mutationsPendingAudit: (policyStatus.mutationLog || []).filter((m) => !m.rolledBack && now - m.at < 72 * 3600_000).length,
    },
    questions,
    allowedActions: ['continue', 'cut_half', 'circuit_break', 'archive_stele'],
  }
}
