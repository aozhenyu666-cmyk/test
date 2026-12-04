/**
 * dsh-go-companion · 每日调度与自我提升 12 项核心能力引擎 (Daily OS Toolkit)
 *
 * 12 项实战能力全部纯函数+持久态落盘+可被大鱼/小鱼直接调用或一键执行：
 *  1. morning_boot_brief        晨间强制开机简报与今日自动排程
 *  2. micro_step_breaker        卡壳破冰·2 分钟最小物理动作自动拆解并写入 DAG 连线
 *  3. energy_chronotype_map     柳比歇夫精力-产出时段热力图与高危电脑逃逸窗预警
 *  4. feynman_micro_drill       费曼/苏格拉底追问主动抽查 + FSRS 简化间隔复习
 *  5. anti_drift_redflag_check  反漂移/沉没成本/防骗红旗快检（STOP / MINIMAL_PROBE / GO）
 *  6. context_checklist_runner  场景化检查清单（出门自习/家人就医转院核查/晚间电脑断电/报考材料）
 *  7. habit_streak_shield       规则版本化微习惯与残血保火种连击
 *  8. life_risk_defuser         第 9 部门现实风控雷达与 3 步脱敏拆弹编制
 *  9. inspiration_triage_inbox  1 秒杂念中转匣与批量归类（转 DAG / 转推进台 / 清理）
 * 10. controlled_holiday_valve  受控「临时放假/缓一缓」特赦阀（限次+强制原因+到期自动回锁防卸载）
 * 11. nightly_auto_review       晚间 3 分钟自动复盘 + 因果卡沉淀 + 明日第一动作写回 durableCursor
 * 12. deadline_backwards_planner 外部硬死线自动倒推每日最低步数与分钟配额
 */

import { dayString } from './daily.js'
import { addDagEdge, cleanDagState, evaluateDagBoard, importGeminiPlaybookIntoDag, upsertDagFolder, upsertDagTask } from './dag_engine.js'
import { listEbbinghausItems } from './ebbinghaus_engine.js'
import {
  BIWEEKLY_RADAR_ITEMS,
  addJournalOrMetric,
  buildRiskDefusalPlaybookText,
  checkinHabit,
  cleanSelfOsState,
  scanLifeRiskRadar,
  upsertHabit,
  upsertPracticeEntity,
} from './self_os_engine.js'

export const ENERGY_LEVELS = Object.freeze(['high', 'normal', 'low'])
export function cleanEnergyLevel(v) {
  const s = String(v || '').trim().toLowerCase()
  return ENERGY_LEVELS.includes(s) ? s : 'normal'
}

const clip = (v, max = 200) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max)
const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback
}

export const TOOLKIT_CAPABILITIES = Object.freeze([
  { id: 'morning_boot_brief', title: '1. 晨间强制开机简报与排程', category: '调度', desc: '聚合遗留/DAG队首/风险/死线，一键生成今日 ≤3 步推进块' },
  { id: 'micro_step_breaker', title: '2. 卡壳破冰 2 分钟拆解器', category: '破冰', desc: '把卡住任务自动拆成 2m 起步 + 15m 跟进 并写入 DAG 前置依赖' },
  { id: 'energy_chronotype_map', title: '3. 精力-产出热力与高危逃逸窗', category: '节律', desc: '统计早/午/晚/深夜产出与坏账，锁定最易沉迷电脑的高危时段' },
  { id: 'feynman_micro_drill', title: '4. 费曼追问抽查 & FSRS 复习', category: '精进', desc: '抽检因果卡/错题并按 FSRS 更新间隔稳定性，答过立即奖时' },
  { id: 'anti_drift_redflag_check', title: '5. 反漂移与沉没成本红旗快检', category: '风控', desc: '买课/折腾工具/开新坑前对主航道做 STOP / MINIMAL_PROBE 审计' },
  { id: 'context_checklist_runner', title: '6. 四大现实场景强制核查清单', category: '实操', desc: '出门自习 / 家人住院转院一手核查 / 晚间断电收尾 / 报考材料' },
  { id: 'habit_streak_shield', title: '7. 微习惯与残血保火种连击', category: '习惯', desc: '保留规则版本号，低电量用 2 分钟微动作不断连击火种' },
  { id: 'life_risk_defuser', title: '8. 第 9 部门现实风控拆弹台', category: '拆弹', desc: '扫描社保/医疗/档案/租房等隐雷并一键编译成 3 步脱敏轨道' },
  { id: 'inspiration_triage_inbox', title: '9. 杂念中转匣分拣清理台', category: '减噪', desc: '专注中 1 秒收杂念，收工批量转入推进轨道/推进台/废弃' },
  { id: 'controlled_holiday_valve', title: '10. 受控「临时放假/缓一缓」阀', category: '韧性', desc: '每日30m/每周4h或全天限额特赦，填真理由+到期自锁，杜绝压力卸载' },
  { id: 'nightly_auto_review', title: '11. 晚间自动复盘与明日锚点', category: '沉淀', desc: '汇总当日损益、压出 1 张因果卡并自动预装明日第一步到光标' },
  { id: 'deadline_backwards_planner', title: '12. 硬死线自动倒推每日配额', category: '全局', desc: '根据外部截止日期与剩余步骤，精确倒推每日最低推进分钟' },
])

export const BUILTIN_CHECKLIST_TEMPLATES = Object.freeze([
  {
    id: 'tpl-medical-triage',
    title: '家人住院 / 重大诊疗一手情报核查（T+0 必问 3 项）',
    items: [
      '直接联系主管/值班医生询问当下准确诊断与分期/危机指征',
      '书面或录音确认「是否需要转上级医院 + 最晚转院时间窗」',
      '核实医保报销/异地转诊备案手续，避免家人口头误传拖延',
    ],
  },
  {
    id: 'tpl-evening-pc-shutdown',
    title: '晚间 22:30 电脑断电与明日预装收尾清单',
    items: [
      '关闭无关娱乐/网页标签，电脑锁屏或物理合盖离开工位',
      '在手机写下明早第一件 2 分钟物理动作（已放入 durableCursor）',
      '手机放远充电，确认只留语锚/闹钟白名单',
    ],
  },
  {
    id: 'tpl-exam-materials',
    title: '考公 / 招聘报名与材料零遗漏清单',
    items: [
      '核对招考岗位学历/专业/基层年限/应届身份硬门槛',
      '确认学信网证明/社保记录/身份证有效期电子档清晰完整',
      '记录缴费/打印准考证硬截止日期进重要日倒计时',
    ],
  },
])

export function defaultToolkitState(now = Date.now()) {
  return {
    v: 1,
    holidays: {
      history: [],
      active: null, // { id, kind, startAt, untilAt, reason, day, weekKey }
    },
    targetedPasses: {
      history: [],
      active: null, // { id, pkg, label, startAt, untilAt, minutes, reason, day }
    },
    feynmanCards: [
      {
        id: 'fm-1',
        topic: '资料分析 · 两期比重差',
        question: '若部分增速 a% < 整体增速 b%，现期比重要比基期上升还是下降？为什么？',
        answerHint: '下降；(a-b)/(1+a) 的分子决定正负，且绝对比重差常小于 |a-b|。',
        stability: 1.5,
        difficulty: 5,
        reps: 0,
        nextReviewAt: now,
        lastGrade: 0,
      },
      {
        id: 'fm-2',
        topic: '现实防失灵 · 重大事项情报',
        question: '当家人转述病情或关键决策时，T+0 必须亲自向谁核哪 3 项一手信息？',
        answerHint: '直接向主管医生核：①当前诊断与风险 ②是否转院及最晚窗口 ③具体用药/手续方案。',
        stability: 1.5,
        difficulty: 4,
        reps: 0,
        nextReviewAt: now,
        lastGrade: 0,
      },
      {
        id: 'fm-3',
        topic: '执行启动 · 破冰原则',
        question: '昨晚或清晨在电脑前连续失控未行动时，为什么靠「想清楚再做」100% 失败，唯一破冰动作是什么？',
        answerHint: '执行模态缺失+跨端逃逸；先脱离电脑并启动 2 分钟最小物理动作（开题/写30字/拨1个电话）。',
        stability: 1.5,
        difficulty: 4,
        reps: 0,
        nextReviewAt: now,
        lastGrade: 0,
      },
    ],
    redflagChecks: [],
    briefings: [],
    proactiveQueue: [], // [{ id, speaker, headline, body, nextStepTitle, nextStepTaskId, mandatory, suggestLive, createdAt, ackAt }]
    energyLevel: 'normal', // 'high' | 'normal' | 'low'
    hardIssuePool: [], // [{ id, text, goalId, createdAt, resolvedAt }]
    consumedPlanIds: [],
    evidenceHashes: [], // [{ sha256, ahash, at, blockId }]
    fallbackLedger: { day: dayString(now, 'Asia/Shanghai'), count: 0, lastBlockWasFallback: false },
    activeDfyPlan: null,
    rejectCountToday: { day: dayString(now, 'Asia/Shanghai'), count: 0 },
    updatedAt: now,
  }
}

export function cleanToolkitState(raw = {}, now = Date.now()) {
  const def = defaultToolkitState(now)
  const s = raw && typeof raw === 'object' ? raw : {}
  const hol = s.holidays && typeof s.holidays === 'object' ? s.holidays : {}
  const active = hol.active && typeof hol.active === 'object' && Number(hol.active.untilAt) > now ? hol.active : null
  const tp = s.targetedPasses && typeof s.targetedPasses === 'object' ? s.targetedPasses : {}
  const tpActive = tp.active && typeof tp.active === 'object' && Number(tp.active.untilAt) > now ? tp.active : null
  const fl = s.fallbackLedger && typeof s.fallbackLedger === 'object' ? s.fallbackLedger : def.fallbackLedger
  const rc = s.rejectCountToday && typeof s.rejectCountToday === 'object' ? s.rejectCountToday : def.rejectCountToday
  const cutoff30d = now - 30 * 86_400_000
  return {
    v: 1,
    holidays: {
      history: Array.isArray(hol.history) ? hol.history.slice(-60) : [],
      active,
    },
    targetedPasses: {
      history: Array.isArray(tp.history) ? tp.history.slice(-60) : [],
      active: tpActive,
    },
    feynmanCards: Array.isArray(s.feynmanCards) && s.feynmanCards.length ? s.feynmanCards.slice(0, 200) : def.feynmanCards,
    redflagChecks: Array.isArray(s.redflagChecks) ? s.redflagChecks.slice(-60) : [],
    briefings: Array.isArray(s.briefings) ? s.briefings.slice(-30) : [],
    proactiveQueue: Array.isArray(s.proactiveQueue) ? s.proactiveQueue.slice(-40) : [],
    energyLevel: cleanEnergyLevel(s.energyLevel),
    hardIssuePool: Array.isArray(s.hardIssuePool) ? s.hardIssuePool.filter((x) => x && x.text).slice(-30) : [],
    consumedPlanIds: Array.isArray(s.consumedPlanIds) ? s.consumedPlanIds.map((x) => clip(x, 64)).filter(Boolean).slice(-40) : [],
    evidenceHashes: Array.isArray(s.evidenceHashes)
      ? s.evidenceHashes.filter((h) => h && (h.sha256 || h.ahash) && (!h.at || Number(h.at) >= cutoff30d)).slice(-200)
      : [],
    fallbackLedger: {
      day: clip(fl.day || def.fallbackLedger.day, 16) || def.fallbackLedger.day,
      count: clampInt(fl.count, 0, 20, 0),
      lastBlockWasFallback: fl.lastBlockWasFallback === true,
    },
    activeDfyPlan: s.activeDfyPlan && typeof s.activeDfyPlan === 'object' ? s.activeDfyPlan : null,
    rejectCountToday: {
      day: clip(rc.day || def.rejectCountToday.day, 16) || def.rejectCountToday.day,
      count: clampInt(rc.count, 0, 200, 0),
    },
    updatedAt: Number(s.updatedAt) || now,
  }
}

function isoWeekKey(ymd) {
  const d = new Date(`${ymd}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return ymd.slice(0, 7)
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil((((d - yearStart) / 86_400_000) + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`
}

function slotOfHour(hour) {
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 18) return 'afternoon'
  if (hour >= 18 && hour < 23) return 'evening'
  return 'late_night'
}

function hourInTz(ts, tz = 'Asia/Shanghai') {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', hour12: false })
    const h = Number(fmt.format(new Date(ts)))
    return Number.isFinite(h) ? h % 24 : new Date(ts).getHours()
  } catch {
    return new Date(ts).getHours()
  }
}

/** 能力 3：柳比歇夫精力-产出热力与高危逃逸窗 */
export function computeEnergyChronotype({ ledgerEntries = [], selfOs = {}, tz = 'Asia/Shanghai', now = Date.now() } = {}) {
  const slots = {
    morning: { key: 'morning', label: '早晨 05–12 点', verified: 0, focusMin: 0, leakage: 0 },
    afternoon: { key: 'afternoon', label: '下午 12–18 点', verified: 0, focusMin: 0, leakage: 0 },
    evening: { key: 'evening', label: '晚间 18–23 点', verified: 0, focusMin: 0, leakage: 0 },
    late_night: { key: 'late_night', label: '深夜 23–05 点', verified: 0, focusMin: 0, leakage: 0 },
  }
  const cutoff = now - 14 * 86_400_000
  for (const e of Array.isArray(ledgerEntries) ? ledgerEntries : []) {
    const at = Number(e?.at) || 0
    if (at < cutoff) continue
    const sl = slots[slotOfHour(hourInTz(at, tz))]
    if (!sl) continue
    if (e.state === 'dag-verified-pass' || e.state === 'substantive' || e.state === 'quiz-pass') {
      sl.verified += 1
      sl.focusMin += clampInt(e.minutes, 0, 240, 15)
    } else if (['breakglass', 'emergency-pass-grant', 'entertainment-overrun', 'say-rejected'].includes(e.state)) {
      sl.leakage += clampInt(e.minutes, 5, 180, 15)
    }
  }
  const list = Object.values(slots)
  const bestSlot = [...list].sort((a, b) => (b.verified * 20 + b.focusMin - b.leakage) - (a.verified * 20 + a.focusMin - a.leakage))[0]
  const highRiskSlot = [...list].sort((a, b) => (b.leakage - b.verified * 15) - (a.leakage - a.verified * 15))[0]
  const metrics = Array.isArray(selfOs?.metrics) ? selfOs.metrics.slice(-7) : []
  const avgEnergy = metrics.length ? Number((metrics.reduce((s, m) => s + (Number(m.energy) || 3), 0) / metrics.length).toFixed(1)) : 3.0
  const avgFocus = metrics.length ? Number((metrics.reduce((s, m) => s + (Number(m.focus) || 3), 0) / metrics.length).toFixed(1)) : 3.0
  return {
    slots: list,
    bestSlot,
    highRiskSlot: highRiskSlot.leakage > 0 ? highRiskSlot : slots.late_night,
    avgEnergy,
    avgFocus,
    recommendation: highRiskSlot.leakage > 0
      ? `高危逃逸窗在「${highRiskSlot.label}」（坏账 ${highRiskSlot.leakage}m），建议提前开启严锁或电脑断电清单；黄金产出窗在「${bestSlot.label}」。`
      : `近期节律较稳：黄金产出窗在「${bestSlot.label}」，请把最难的主线第一步放在该时段。`,
  }
}

/** 能力 12：外部硬死线自动倒推每日最低配额 */
export function computeDeadlineBackwardsPlan({ dagBoard = {}, selfOs = {}, now = Date.now(), tz = 'Asia/Shanghai' } = {}) {
  const today = dayString(now, tz)
  const todayMs = Date.parse(`${today}T00:00:00Z`)
  const rows = []
  const openTasks = (dagBoard.tasks || []).filter((t) => t.status === 'ready' || t.status === 'waiting')
  for (const f of (dagBoard.folders || []).filter((x) => !x.archived && x.externalDeadline)) {
    const ddlMs = Date.parse(`${f.externalDeadline}T00:00:00Z`)
    if (Number.isNaN(ddlMs)) continue
    const daysLeft = Math.max(1, Math.ceil((ddlMs - todayMs) / 86_400_000))
    const fOpen = openTasks.filter((t) => t.folderId === f.id)
    const remainMin = fOpen.reduce((s, t) => s + (Number(t.leaseMinutes) || 20), 0)
    rows.push({
      source: 'dag_folder',
      id: f.id,
      title: f.name,
      deadline: f.externalDeadline,
      daysLeft,
      remainingSteps: fOpen.length,
      dailyStepsQuota: Math.max(fOpen.length > 0 ? 1 : 0, Math.ceil(fOpen.length / daysLeft)),
      dailyMinutesQuota: Math.max(fOpen.length > 0 ? 15 : 0, Math.ceil(remainMin / daysLeft)),
    })
  }
  for (const d of (selfOs.importantDays || [])) {
    if (!d?.date) continue
    const ddlMs = Date.parse(`${d.date}T00:00:00Z`)
    if (Number.isNaN(ddlMs) || ddlMs < todayMs) continue
    const daysLeft = Math.max(1, Math.ceil((ddlMs - todayMs) / 86_400_000))
    rows.push({
      source: 'important_day',
      id: d.id,
      title: d.title,
      deadline: d.date,
      daysLeft,
      remainingSteps: 1,
      dailyStepsQuota: daysLeft <= 3 ? 1 : 0,
      dailyMinutesQuota: daysLeft <= 3 ? 30 : 15,
    })
  }
  rows.sort((a, b) => a.daysLeft - b.daysLeft)
  const totalDailyMinutes = rows.reduce((s, r) => s + r.dailyMinutesQuota, 0)
  return {
    today,
    deadlines: rows,
    totalDailyMinutes,
    urgentCount: rows.filter((r) => r.daysLeft <= 7).length,
    summary: rows.length
      ? `最近死线「${rows[0].title}」仅剩 ${rows[0].daysLeft} 天，今日倒推最低推进配额 ${Math.max(15, totalDailyMinutes)} 分钟。`
      : '暂无外部硬死线，建议在「重要日子」或轨道里标出考试/投递截止日。',
  }
}

/** 能力 10：受控「临时放假 / 缓一缓」特赦阀 */
export function evaluateHolidayStatus(toolkitState, { now = Date.now(), tz = 'Asia/Shanghai' } = {}) {
  const s = cleanToolkitState(toolkitState, now)
  const today = dayString(now, tz)
  const weekKey = isoWeekKey(today)
  const hist = s.holidays.history || []
  const usedRestToday = hist.filter((h) => h.day === today && h.kind === 'rest_30m').length
  const usedHalfWeek = hist.filter((h) => h.weekKey === weekKey && h.kind === 'half_day_4h').length
  const usedDayWeek = hist.filter((h) => h.weekKey === weekKey && h.kind === 'day_holiday').length
  const active = s.holidays.active && Number(s.holidays.active.untilAt) > now ? s.holidays.active : null
  return {
    active,
    remainingMinutes: active ? Math.max(1, Math.ceil((Number(active.untilAt) - now) / 60_000)) : 0,
    quotas: {
      rest_30m: { label: '缓一缓 30 分钟', remaining: Math.max(0, 1 - usedRestToday), limitLabel: '每日 1 次' },
      half_day_4h: { label: '半天休整 4 小时', remaining: Math.max(0, 2 - usedHalfWeek), limitLabel: '每周 2 次' },
      day_holiday: { label: '今日放假（至 23:59）', remaining: Math.max(0, 1 - usedDayWeek), limitLabel: '每周 1 次' },
    },
    history: hist.slice(-10).reverse(),
  }
}

export function requestControlledHoliday(toolkitState, { kind = 'rest_30m', reason = '', now = Date.now(), tz = 'Asia/Shanghai' } = {}) {
  const s = cleanToolkitState(toolkitState, now)
  const cleanReason = clip(reason, 160)
  if (cleanReason.length < 6) {
    return { ok: false, error: '临时放假必须填写至少 6 个字真实原因（防止无意识滑走）', state: s }
  }
  const status = evaluateHolidayStatus(s, { now, tz })
  if (status.active) {
    return { ok: true, alreadyActive: true, active: status.active, remainingMinutes: status.remainingMinutes, quotas: status.quotas, state: s }
  }
  const quota = status.quotas[kind]
  if (!quota) return { ok: false, error: '未知放假档位（可选 rest_30m / half_day_4h / day_holiday）', state: s }
  if (quota.remaining <= 0) {
    return { ok: false, error: `「${quota.label}」额度已用完（${quota.limitLabel}），可切「2分钟卡壳拆解」先做极小一步`, state: s }
  }
  const today = dayString(now, tz)
  const weekKey = isoWeekKey(today)
  let untilAt = now + 30 * 60_000
  if (kind === 'half_day_4h') untilAt = now + 4 * 3_600_000
  else if (kind === 'day_holiday') {
    const endOfDay = Date.parse(`${today}T23:59:00+08:00`)
    untilAt = Number.isFinite(endOfDay) && endOfDay > now + 15 * 60_000 ? endOfDay : now + 6 * 3_600_000
  }
  const entry = {
    id: `hol-${now.toString(36).slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`,
    kind,
    label: quota.label,
    reason: cleanReason,
    startAt: now,
    untilAt,
    day: today,
    weekKey,
  }
  const next = cleanToolkitState({
    ...s,
    holidays: {
      history: [...s.holidays.history, entry].slice(-60),
      active: entry,
    },
    updatedAt: now,
  }, now)
  const nextStatus = evaluateHolidayStatus(next, { now, tz })
  return { ok: true, entry, ...nextStatus, state: next }
}

export function endControlledHoliday(toolkitState, { now = Date.now(), tz = 'Asia/Shanghai' } = {}) {
  const s = cleanToolkitState(toolkitState, now)
  const next = cleanToolkitState({
    ...s,
    holidays: { ...s.holidays, active: null },
    updatedAt: now,
  }, now)
  return { ok: true, ended: true, ...evaluateHolidayStatus(next, { now, tz }), state: next }
}

const APP_ALIAS_MAP = {
  微信: { pkg: 'com.tencent.mm', label: '微信' },
  wechat: { pkg: 'com.tencent.mm', label: '微信' },
  支付宝: { pkg: 'com.eg.android.AlipayGphone', label: '支付宝' },
  b站: { pkg: 'tv.danmaku.bili', label: '哔哩哔哩' },
  bilibili: { pkg: 'tv.danmaku.bili', label: '哔哩哔哩' },
  哔哩哔哩: { pkg: 'tv.danmaku.bili', label: '哔哩哔哩' },
  知乎: { pkg: 'com.zhihu.android', label: '知乎' },
  抖音: { pkg: 'com.ss.android.ugc.aweme', label: '抖音' },
  小红书: { pkg: 'com.xingin.xhs', label: '小红书' },
  微博: { pkg: 'com.sina.weibo', label: '微博' },
  淘宝: { pkg: 'com.taobao.taobao', label: '淘宝' },
  拼多多: { pkg: 'com.xunmeng.pinduoduo', label: '拼多多' },
  美团: { pkg: 'com.sankuai.meituan', label: '美团' },
  高德: { pkg: 'com.autonavi.minimap', label: '高德地图' },
  高德地图: { pkg: 'com.autonavi.minimap', label: '高德地图' },
  百度地图: { pkg: 'com.baidu.BaiduMap', label: '百度地图' },
  百度网盘: { pkg: 'com.baidu.netdisk', label: '百度网盘' },
  qq: { pkg: 'com.tencent.mobileqq', label: 'QQ' },
  网易云: { pkg: 'com.netease.cloudmusic', label: '网易云音乐' },
  obsidian: { pkg: 'md.obsidian', label: 'Obsidian' },
  gemini: { pkg: 'com.google.android.apps.bard', label: 'Gemini' },
}

export function resolveAppPackageAlias(appInput, installedApps = []) {
  const raw = clip(appInput, 120)
  if (!raw) return null
  const lower = raw.toLowerCase()
  if (APP_ALIAS_MAP[lower]) return APP_ALIAS_MAP[lower]
  for (const [k, v] of Object.entries(APP_ALIAS_MAP)) {
    if (lower.includes(k)) return v
  }
  for (const row of Array.isArray(installedApps) ? installedApps : []) {
    const pkg = clip(row?.pkg || row?.packageName, 120)
    const label = clip(row?.label || row?.name, 80)
    if (!pkg) continue
    if (pkg.toLowerCase() === lower || (label && label.toLowerCase() === lower)) {
      return { pkg, label: label || pkg }
    }
  }
  if (/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(raw)) {
    return { pkg: raw, label: raw }
  }
  return null
}

/** 鲸澜专属：签发「单 App 定向限时通行证」（15–30 分钟，到期自动回锁） */
export function requestTargetedPass(toolkitState, { app = '', label = '', minutes = 15, reason = '', installedApps = [], now = Date.now(), tz = 'Asia/Shanghai', dailyCap = 3 } = {}) {
  const s = cleanToolkitState(toolkitState, now)
  const cleanReason = clip(reason, 120)
  if (cleanReason.replace(/\s+/g, '').length < 6) {
    return { ok: false, error: '申请定向限时通行证须写明至少 6 字真实原因或产出承诺', state: s }
  }
  const today = dayString(now, tz)
  const hist = s.targetedPasses?.history || []
  const usedToday = hist.filter((x) => x.day === today).length
  if (usedToday >= clampInt(dailyCap, 1, 6, 3)) {
    return { ok: false, error: `今日鲸澜定向通行证已达 ${dailyCap} 次上限`, state: s }
  }
  const resolved = resolveAppPackageAlias(app, installedApps)
  if (!resolved) {
    return { ok: false, error: `无法识别目标应用「${clip(app, 40)}」，请给出中文名或完整包名`, state: s }
  }
  const clampedMin = clampInt(minutes, 15, 30, 15)
  const entry = {
    id: `tpass-${now.toString(36).slice(-5)}`,
    pkg: resolved.pkg,
    label: clip(label, 60) || resolved.label,
    minutes: clampedMin,
    startAt: now,
    untilAt: now + clampedMin * 60_000,
    reason: cleanReason,
    day: today,
  }
  const next = cleanToolkitState({
    ...s,
    targetedPasses: {
      active: entry,
      history: [...hist, entry].slice(-60),
    },
    updatedAt: now,
  }, now)
  return { ok: true, pass: entry, state: next }
}

/** 能力 2：卡壳破冰 · 2 分钟最小物理动作自动拆解并写入 DAG */
export function runMicroStepBreaker(dagRaw, { taskId = '', title = '', folderId = '', allowApps = ['md.obsidian'], now = Date.now(), tz = 'Asia/Shanghai' } = {}) {
  let dag = cleanDagState(dagRaw, now)
  const cleanTitle = clip(title, 90)
  const orig = taskId ? dag.tasks.find((t) => t.id === taskId) : null
  const baseTitle = orig?.title || cleanTitle
  if (!baseTitle) return { ok: false, error: '请提供卡住的任务名或 taskId', state: dag }
  let targetFolderId = orig?.folderId || clip(folderId, 60) || dag.folders.find((f) => !f.archived)?.id || ''
  if (!targetFolderId) {
    const fRes = upsertDagFolder(dag, { name: '今日破冰推进轨', track: 'primary' }, now)
    if (fRes.ok) {
      dag = fRes.state
      targetFolderId = fRes.folder.id
    }
  }
  const apps = orig?.allowApps?.length ? orig.allowApps : (Array.isArray(allowApps) && allowApps.length ? allowApps : ['md.obsidian'])
  const s1 = upsertDagTask(dag, {
    folderId: targetFolderId,
    title: `【2m物理起步】打开材料对「${baseTitle.slice(0, 32)}」写出第1行`,
    description: '不要追求一次做完：立刻打开所需文档/电话/题目，做完前 2 分钟物理起步并记 1 句现场断点。',
    thinkPrompt: '你打开了什么界面/联系了谁，第 1 步实际输出了什么字/结论？',
    allowApps: apps,
    leaseMinutes: 5,
    rewardMinutes: 10,
    layer: 'initial',
    hillPhase: 'uphill',
  }, now)
  if (!s1.ok) return { ok: false, error: s1.error || '拆解第 1 步失败', state: dag }
  dag = s1.state
  const s2 = upsertDagTask(dag, {
    folderId: targetFolderId,
    title: `【15m推进】继续完成「${baseTitle.slice(0, 34)}」核心一段`,
    description: orig?.description || '沿刚才 2 分钟打开的窗口继续推 15 分钟并交真实产物。',
    thinkPrompt: orig?.thinkPrompt || '提交具体完成的题量/字数/沟通结果与卡点。',
    allowApps: apps,
    leaseMinutes: 15,
    rewardMinutes: 15,
    layer: 'trial',
    hillPhase: 'downhill',
  }, now)
  if (!s2.ok) return { ok: false, error: s2.error || '拆解第 2 步失败', state: dag }
  dag = s2.state
  const eRes = addDagEdge(dag, s1.task.id, s2.task.id, now)
  if (eRes.ok) dag = eRes.state
  if (orig) {
    const e2 = addDagEdge(dag, s2.task.id, orig.id, now)
    if (e2.ok) dag = e2.state
  }
  return {
    ok: true,
    starterTask: s1.task,
    followTask: s2.task,
    board: evaluateDagBoard(dag, { now, tz }),
    state: dag,
  }
}

/** 能力 4：费曼主动抽查 & FSRS 简化复习 */
export function pickNextFeynmanDrill(toolkitState, { now = Date.now() } = {}) {
  const s = cleanToolkitState(toolkitState, now)
  const sorted = [...s.feynmanCards].sort((a, b) => (Number(a.nextReviewAt) || 0) - (Number(b.nextReviewAt) || 0))
  const card = sorted[0] || null
  const dueCount = sorted.filter((c) => (Number(c.nextReviewAt) || 0) <= now).length
  return { ok: Boolean(card), card, dueCount, total: sorted.length }
}

export function gradeFeynmanDrill(toolkitState, { cardId = '', answer = '', grade = 3, now = Date.now() } = {}) {
  const s = cleanToolkitState(toolkitState, now)
  const cleanAns = clip(answer, 300)
  if (cleanAns.length < 6) {
    return { ok: false, error: '口述作答至少 6 个字，说出核心判断或机制', state: s }
  }
  const g = clampInt(grade, 1, 4, 3)
  const idx = s.feynmanCards.findIndex((c) => c.id === cardId)
  const target = idx >= 0 ? s.feynmanCards[idx] : s.feynmanCards[0]
  if (!target) return { ok: false, error: '暂无费曼卡片', state: s }
  const prevStab = Math.max(0.5, Number(target.stability) || 1.5)
  const mult = g === 1 ? 0.5 : (g === 2 ? 1.2 : (g === 3 ? 2.1 : 3.2))
  const nextStab = Number((prevStab * mult).toFixed(2))
  const intervalDays = Math.max(0.25, Math.min(60, nextStab))
  const updatedCard = {
    ...target,
    stability: nextStab,
    reps: (Number(target.reps) || 0) + 1,
    lastGrade: g,
    lastAnswer: cleanAns,
    nextReviewAt: Math.round(now + intervalDays * 86_400_000),
  }
  const nextCards = s.feynmanCards.map((c) => (c.id === target.id ? updatedCard : c))
  const rewardEarned = g >= 3 ? 5 : 2
  const next = cleanToolkitState({ ...s, feynmanCards: nextCards, updatedAt: now }, now)
  return {
    ok: true,
    card: updatedCard,
    nextReviewDays: Number(intervalDays.toFixed(1)),
    rewardEarned,
    state: next,
  }
}

/** 能力 5：反漂移与沉没成本红旗快检 */
export function runAntiDriftRedflagCheck(toolkitState, {
  topic = '',
  estimatedHours = 0,
  estimatedCostYuan = 0,
  prepaidPrivateChat = false,
  unrelatedToMainline = false,
  dagBoard = {},
  now = Date.now(),
} = {}) {
  const s = cleanToolkitState(toolkitState, now)
  const cleanTopic = clip(topic, 120)
  if (!cleanTopic) return { ok: false, error: '请写明你要评估的买课/折腾/决策事项', state: s }
  const flags = []
  if (prepaidPrivateChat) flags.push('私聊先款/脱离担保（一票否决高风险）')
  if (Number(estimatedCostYuan) >= 300) flags.push(`潜在资金沉没 ¥${Math.round(Number(estimatedCostYuan))}`)
  if (Number(estimatedHours) >= 2) flags.push(`预期耗时 ${Number(estimatedHours)}h（高时间沉没）`)
  if (unrelatedToMainline) flags.push('偏离当前考公/就业/现实拆弹主航道')
  if (/刷手机|折腾配置|装新插件|游戏|短视频|私下转账/i.test(cleanTopic)) flags.push('命中逃避正事/高风险关键词')
  const openPrimary = (dagBoard.readyQueue || []).slice(0, 2).map((t) => t.title)
  const verdict = prepaidPrivateChat || flags.length >= 2 ? 'STOP' : (flags.length === 1 ? 'MINIMAL_PROBE' : 'GO')
  const actionAdvice = verdict === 'STOP'
    ? `红旗截停：先暂停此事 24 小时，改回主线当前一步「${openPrimary[0] || '今日主线第一步'}」或用 5 分钟最小核查替代。`
    : (verdict === 'MINIMAL_PROBE'
        ? '仅允许最小采数实验：限定 15 分钟 / 0 元先拿 1 条一手证据，拿不到立刻退回主线。'
        : '通过检查：可并入推进轨道并用单一白名单租约执行。')
  const entry = {
    id: `rf-${now.toString(36).slice(-5)}`,
    topic: cleanTopic,
    verdict,
    flags,
    actionAdvice,
    at: now,
  }
  const next = cleanToolkitState({ ...s, redflagChecks: [...s.redflagChecks, entry].slice(-60), updatedAt: now }, now)
  return { ok: true, check: entry, state: next }
}

/** 能力 1：晨间强制开机简报与今日排程生成 */
export function buildMorningBriefAndSchedule({
  dagRaw,
  selfOsRaw,
  toolkitRaw,
  ledgerEntries = [],
  applyToDag = false,
  now = Date.now(),
  tz = 'Asia/Shanghai',
} = {}) {
  let dag = cleanDagState(dagRaw, now)
  let selfOs = cleanSelfOsState(selfOsRaw, now)
  const tk = cleanToolkitState(toolkitRaw, now)
  const board = evaluateDagBoard(dag, { now, tz })
  const chrono = computeEnergyChronotype({ ledgerEntries, selfOs, tz, now })
  const ddl = computeDeadlineBackwardsPlan({ dagBoard: board, selfOs, now, tz })
  const risks = (selfOs.lifeRiskDesk?.risks || []).filter((r) => !r.linkedFolderId)
  const readyTop = (board.readyQueue || []).slice(0, 3)

  const planSteps = readyTop.map((t, i) => ({
    order: i + 1,
    taskId: t.id,
    title: t.title,
    track: t.track,
    leaseMinutes: t.leaseMinutes || 20,
    allowApps: t.allowApps || [],
  }))

  let createdFolder = null
  if (applyToDag && planSteps.length === 0) {
    const fName = risks[0] ? `拆弹：${clip(risks[0].title, 24)}` : `今日主线 ${dayString(now, tz)}`
    const pb = risks[0]
      ? buildRiskDefusalPlaybookText(risks[0].title, risks[0].estimatedLossYuan || 10000)
      : `【大肥鱼分析剧本】${fName}\nStep 1 | 目标：写清今日唯一核心产出并完成前15分钟 | 需调用：Obsidian 15m | 奖励：+15m\n揭示材料：切忌先整理环境半小时，直接从核心真题或真实交付开始。\n思考验收：交出一句话具体数字或产物结论。\nStep 2 | 目标：复核今日核心输出并归档断点 | 需调用：Obsidian,微信 15m | 奖励：+15m\n揭示材料：核对明天第一动作是否已经定死。\n思考验收：写下一句话明日起步动作。`
    const imp = importGeminiPlaybookIntoDag(dag, pb, { track: risks[0] ? 'risk_desk' : 'primary', now })
    if (imp.ok) {
      dag = imp.state
      createdFolder = imp.folder
      if (risks[0]) {
        selfOs = {
          ...selfOs,
          lifeRiskDesk: {
            ...selfOs.lifeRiskDesk,
            risks: selfOs.lifeRiskDesk.risks.map((r) => (r.id === risks[0].id ? { ...r, linkedFolderId: imp.folder.id, updatedAt: now } : r)),
          },
          updatedAt: now,
        }
      }
    }
  }

  const finalBoard = evaluateDagBoard(dag, { now, tz })
  const finalSteps = (finalBoard.readyQueue || []).slice(0, 3)
  const focusStep = finalSteps[0] || null
  const headline = focusStep
    ? `今日唯一先推：「${focusStep.title}」`
    : (risks[0] ? `紧急拆弹未入轨：${risks[0].title}` : '今日推进轨道空：点一键生成今日前 2 步')
  const briefText = [
    headline,
    ddl.summary,
    chrono.recommendation,
    risks.length ? `第 9 部待拆雷 ${risks.length} 项（首项潜在损失 ¥${risks[0].estimatedLossYuan || 0}）` : '现实风控暂清零',
  ].join('\n')

  const nextTk = cleanToolkitState({
    ...tk,
    briefings: [...tk.briefings, { day: dayString(now, tz), at: now, headline, focusTaskId: focusStep?.id || '', dailyQuotaMin: ddl.totalDailyMinutes }].slice(-30),
    updatedAt: now,
  }, now)

  return {
    ok: true,
    headline,
    briefText,
    focusStep,
    steps: finalSteps,
    unresolvedRisks: risks.slice(0, 3),
    deadlinePlan: ddl,
    chronotype: chrono,
    createdFolder,
    dagState: dag,
    selfOsState: selfOs,
    toolkitState: nextTk,
  }
}

/** 能力 11：晚间自动复盘 + 因果卡沉淀 + 明日第一动作预装 */
export function runNightlyAutoReview({ dagRaw, selfOsRaw, ledgerEntries = [], now = Date.now(), tz = 'Asia/Shanghai', reflection = '' } = {}) {
  const dag = cleanDagState(dagRaw, now)
  let selfOs = cleanSelfOsState(selfOsRaw, now)
  const board = evaluateDagBoard(dag, { now, tz })
  const today = dayString(now, tz)
  const todayDone = (dag.tasks || []).filter((t) => t.doneAt && dayString(Number(t.doneAt), tz) === today)
  const nextAnchor = (board.readyQueue || [])[0] || null
  const cleanRefl = clip(reflection, 160)
  const summary = `【${today} 晚间自动复盘】今日实打实过关 ${todayDone.length} 步；` +
    (cleanRefl ? `核心复盘：${cleanRefl}；` : '') +
    (nextAnchor ? `明日已锁定第一动作：「${nextAnchor.title}」。` : '明日轨道待生成。')
  const jRes = addJournalOrMetric(selfOs, { type: 'journal', text: summary, day: today, now, tz })
  if (jRes.ok) selfOs = jRes.state
  const nextDag = nextAnchor
    ? cleanDagState({
        ...dag,
        durableCursor: {
          folderId: nextAnchor.folderId,
          taskId: nextAnchor.id,
          lastBreakpoint: nextAnchor.lastBreakpoint || `明早直接从「${nextAnchor.title}」起手`,
          updatedAt: now,
        },
        updatedAt: now,
      }, now)
    : dag
  return {
    ok: true,
    today,
    verifiedCountToday: todayDone.length,
    nextAnchor,
    journalText: summary,
    dagState: nextDag,
    selfOsState: selfOs,
  }
}

function buildGeminiPromptWithHeader({ energyLevel, trigger, title, body }) {
  const energyText = energyLevel === 'high' ? '高能' : (energyLevel === 'low' ? '残血低电量' : '常规')
  return [
    `[状态:${energyText}|触发:${trigger}] 唯一视觉靶子：${title}`,
    clip(body, 150),
    '请直接给出1个最小物理动作，并在结尾按【脱困落地】/【今日契约】/【伙伴沉淀】输出结构化结论。',
  ].join('\n').slice(0, 300)
}

function pickWeightedKind(energyLevel, seed) {
  const weights = energyLevel === 'low'
    ? [
        ['micro_break', 45],
        ['daily_capture', 20],
        ['bonus_rest', 15],
        ['risk_gap', 10],
        ['ebbinghaus_drill', 10],
      ]
    : [
        ['micro_break', 35],
        ['ebbinghaus_drill', 25],
        ['risk_gap', 20],
        ['daily_capture', 10],
        ['bonus_rest', 10],
      ]
  const total = weights.reduce((s, x) => s + x[1], 0)
  const rawRand = Number.isFinite(Number(seed)) && seed !== null
    ? Math.abs(Math.sin(Number(seed) * 9301 + 49297) * 233280) % 1
    : Math.random()
  let r = rawRand * total
  for (const [kind, w] of weights) {
    r -= w
    if (r < 0) return kind
  }
  return weights[0][0]
}

function pickHorizonNode(horizons = {}) {
  const all = [...(horizons?.medium || []), ...(horizons?.long || [])].filter((h) => h && h.status === 'active')
  for (const h of all) {
    const node = (h.nodes || []).find((n) => n && n.status !== 'passed')
    if (node) return { horizonTitle: h.title, node }
  }
  return null
}

/** 从 Obsidian 大肥鱼/清单/*.md 中扫描未勾选待查项 `[ ]`，忽视已勾选 `[x]` */
export function extractObsidianChecklistGaps(markdownFiles = []) {
  const out = []
  for (const file of Array.isArray(markdownFiles) ? markdownFiles : []) {
    const sourceFile = clip(file?.name || file?.fileName || '现实核查清单.md', 64) || '现实核查清单.md'
    const lines = String(file?.content || '').split(/\r?\n/)
    const unchecked = []
    for (const line of lines) {
      const m = /^\s*[-*]\s*\[\s\]\s+(.+)$/.exec(line)
      if (!m) continue
      const item = clip(m[1], 90)
      if (item) unchecked.push(item)
    }
    for (const title of unchecked) {
      out.push({
        title,
        sourceFile,
        pendingCount: unchecked.length,
        firstCheckQuestion: `清单《${sourceFile}》待查 ${unchecked.length} 项：先核实「${title}」`,
      })
      if (out.length >= 12) return out
    }
  }
  return out
}

/** 受控随机靶子泵：为全屏白纸统一主动对话页生成自带具体视觉靶子的单卡 */
export function drawProactiveTargetCard({
  dagBoard = {},
  selfOs = {},
  ebbinghaus = {},
  horizons = {},
  toolkit = {},
  obsidianChecklistGaps = [],
  analyticsSummary = null,
  trigger = 'unlock',
  targetPkg = '',
  liveDurationSec = 0,
  liveClosingNote = '',
  energyLevel,
  seed = null,
  now = Date.now(),
  tz = 'Asia/Shanghai',
} = {}) {
  const tk = cleanToolkitState(toolkit, now)
  const level = cleanEnergyLevel(energyLevel ?? tk.energyLevel)
  const cleanTrigger = clip(trigger || 'unlock', 32) || 'unlock'
  const cleanPkg = clip(targetPkg, 120)
  const readyQueue = Array.isArray(dagBoard?.readyQueue)
    ? dagBoard.readyQueue
    : (dagBoard?.tasks || []).filter((t) => t.status === 'ready')
  const topDag = [...readyQueue].sort((a, b) => (Number(b.unlockCount) || 0) - (Number(a.unlockCount) || 0))[0] || null
  const horizonAnchor = pickHorizonNode(horizons)
  const idSuffix = `${now.toString(36).slice(-5)}-${Math.floor((seed !== null && Number.isFinite(Number(seed)) ? Math.abs(Math.sin(Number(seed))) : Math.random()) * 90 + 10)}`

  const finalize = (base) => {
    const quickActions = (base.quickActions || []).slice(0, 3)
    const headline = clip(base.headline || base.title, 80)
    const body = clip(base.body, 360)
    const nextStepLabel = clip(base.nextStepLabel || base.nextStepTitle || quickActions[0]?.label || '立刻推进这 1 步', 60)
    const liveTopic = clip(base.liveTopic || headline, 80)
    const liveBrief = clip(base.liveBrief || body, 240)
    return {
      id: `pt-${cleanTrigger}-${idSuffix}`,
      kind: base.kind,
      trigger: cleanTrigger,
      speaker: base.speaker || 'companion',
      title: headline,
      headline,
      body,
      nextStepLabel,
      nextStepTitle: nextStepLabel,
      nextStepTaskId: clip(base.nextStepTaskId || topDag?.id || '', 64),
      targetPkg: cleanPkg,
      mandatory: base.mandatory === true,
      allowLiveRelay: base.allowLiveRelay !== false,
      allowGeminiText: base.allowGeminiText !== false,
      liveTopic,
      liveBrief,
      geminiTextPrompt: buildGeminiPromptWithHeader({ energyLevel: level, trigger: cleanTrigger, title: headline, body }),
      quickActions,
      requireReply: false,
      speakTts: base.speakTts !== false,
      energyLevel: level,
    }
  }

  if (cleanTrigger === 'fun_intercept') {
    const blockedTitle = topDag?.title || horizonAnchor?.node?.title || '今日唯一主线推进步'
    const appLabel = cleanPkg || '娱乐应用'
    return finalize({
      kind: 'fun_negotiate',
      speaker: 'strategist',
      headline: `准备打开 ${appLabel}？先花 1 秒选定谈判方案`,
      body: `当前阻塞推进步：「${blockedTitle}」。不强行黑屏，用最小交换换安心玩：先破冰 3 分钟即可合法换 15 分钟娱乐，或说明理由申请 10 分钟定向通行证。`,
      nextStepLabel: '先破冰 3 分钟换 15 分钟',
      mandatory: false,
      quickActions: [
        { id: 'qa-break-3m', label: '⚡ 先破冰 3 分钟换 15m', action: 'start_2m', payload: topDag?.id || '' },
        { id: 'qa-pass-10m', label: '🎫 申请 10m 定向通行证', action: 'request_pass_10m', payload: cleanPkg },
        { id: 'qa-gemini-untangle', label: '🧠 我乱了·转 Gemini 脱困', action: 'launch_gemini_text', payload: blockedTitle },
      ],
    })
  }

  if (cleanTrigger === 'post_live') {
    const durSec = Math.max(0, Math.round(Number(liveDurationSec) || 0))
    const durLabel = durSec >= 60 ? `${Math.floor(durSec / 60)} 分 ${durSec % 60} 秒` : `${durSec} 秒`
    const note = clip(liveClosingNote, 180)
    const fallbackTask = topDag?.title || horizonAnchor?.node?.title || '把刚才聊透的那 1 步落地'
    return finalize({
      kind: 'post_live_handoff',
      speaker: 'companion',
      headline: `刚结束 ${durLabel} Live：1 键把刚才思路锁进行动`,
      body: note
        ? `刚才收口结论：${note}。趁脑子还热，立刻开 15 分钟契约推进，避免挂断回桌面瞬间断线发呆。`
        : `刚才已对话 ${durLabel}，当下最匹配步：「${fallbackTask}」。选一个动作直接续上节奏。`,
      nextStepLabel: '按刚聊好的立刻开 15m 契约',
      mandatory: false,
      quickActions: [
        { id: 'qa-contract-15m', label: '▶ 立刻开 15m 执行契约', action: 'start_contract_15m', payload: note || fallbackTask },
        { id: 'qa-obsidian-note', label: '📝 写入 Obsidian 沉淀', action: 'save_obsidian', payload: note || fallbackTask },
        { id: 'qa-rejoin-live', label: '🎙️ 再续 10m 语锚 Live', action: 'launch_live', payload: note || fallbackTask },
      ],
    })
  }

  if (cleanTrigger === 'nightly_review') {
    const today = dayString(now, tz)
    const doneToday = (dagBoard?.tasks || []).filter((t) => t.doneAt && dayString(Number(t.doneAt), tz) === today).length
    const topTwo = readyQueue.slice(0, 2).map((t, i) => `${i + 1}. ${t.title}`).join('；')
    const anchorHint = horizonAnchor ? `长期战役节点「${horizonAnchor.node.title}」` : ''
    const hasBuckets = analyticsSummary && typeof analyticsSummary === 'object' &&
      ['focusMin', 'mainlineMin', 'geminiMin', 'videoMin', 'videoStudyMin', 'funMin']
        .some((k) => Number.isFinite(Number(analyticsSummary[k])))
    const fMin = Math.round(Number(analyticsSummary?.focusMin ?? analyticsSummary?.mainlineMin ?? 0) || 0)
    const gMin = Math.round(Number(analyticsSummary?.geminiMin ?? 0) || 0)
    const vMin = Math.round(Number(analyticsSummary?.videoMin ?? analyticsSummary?.videoStudyMin ?? 0) || 0)
    const uMin = Math.round(Number(analyticsSummary?.funMin ?? 0) || 0)
    const bucketSummary = hasBuckets
      ? `今日 5 桶：主线 ${fMin}m · Gemini共脑 ${gMin}m · 视频提炼 ${vMin}m · 娱乐 ${uMin}m；实推完 ${doneToday} 步。`
      : `今日实打实推完 ${doneToday} 步。`
    return finalize({
      kind: 'nightly_summary',
      speaker: 'strategist',
      headline: `${today} 晚间战绩核对 × 明日锚点确认`,
      body: `${bucketSummary}明日优先锚点：${topTwo || anchorHint || '一键生成明日前 2 步'}。确认后写入 Obsidian 并预装明早第一靶。`,
      nextStepLabel: '确认明日锚点并落盘',
      mandatory: false,
      quickActions: [
        { id: 'qa-nightly-ok', label: '✅ 确认明日锚点并落盘', action: 'retro_log', payload: topTwo || anchorHint || '明日第一动作已锁定' },
        { id: 'qa-nightly-gemini', label: '🧠 让 Gemini 复盘 3 分钟', action: 'launch_gemini_text', payload: `${today} 晚间复盘` },
        { id: 'qa-nightly-live', label: '🎙️ 语锚口述睡前收尾', action: 'launch_live', payload: '睡前 3 分钟复盘收尾' },
      ],
    })
  }

  const chosenKind = pickWeightedKind(level, seed)

  if (chosenKind === 'ebbinghaus_drill') {
    const ebListed = listEbbinghausItems(ebbinghaus, { now, tz })
    const dueItem = ebListed.dueQueue?.[0] || null
    const fmCard = dueItem ? null : pickNextFeynmanDrill(tk, { now })
    const drillTitle = dueItem ? `复习靶子：${dueItem.title}` : `费曼变式抽问：${fmCard?.topic || '核心规律'}`
    const drillBody = dueItem
      ? `${clip(dueItem.content, 160)}（阶段 ${dueItem.stageLabel || '20分'} · 勿复制粘贴，用大白话改一个条件推结果）`
      : `${fmCard?.question || '用一句话复述当前主线最易踩的坑。'}`
    return finalize({
      kind: 'ebbinghaus_drill',
      speaker: 'companion',
      headline: drillTitle,
      body: drillBody,
      nextStepLabel: '口述复述过关并推进',
      quickActions: [
        { id: 'qa-eb-pass', label: '✅ 我想通了·记为已复习', action: 'retro_log', payload: `完成复习：${drillTitle}` },
        { id: 'qa-eb-live', label: '🎙️ 拉语锚 1 句口头过关', action: 'launch_live', payload: drillBody },
        { id: 'qa-eb-gemini', label: '🧠 让 Gemini 出变式追问', action: 'launch_gemini_text', payload: drillBody },
      ],
    })
  }

  if (chosenKind === 'risk_gap') {
    const unresolved = (selfOs?.lifeRiskDesk?.risks || []).filter((r) => !r.linkedFolderId)
    const gaps = Array.isArray(obsidianChecklistGaps) ? obsidianChecklistGaps.filter((g) => g && (g.title || g.firstCheckQuestion)) : []
    const combined = [...unresolved, ...gaps]
    const risk = gaps.length && unresolved.length && seed !== null && Math.abs(Math.round(Number(seed))) % 2 === 1
      ? gaps[0]
      : (combined[0] || BIWEEKLY_RADAR_ITEMS[0] || null)
    const rTitle = risk?.title || '高危社会事务前置核查（社保 / 就医）'
    const basePrompt = risk?.firstCheckQuestion || risk?.nextCheckHint || '先花 2 分钟核清 1 个一手硬参数（截止时间/经办规则/所需材料），不要拖到现场签字爆雷。'
    const rPrompt = risk?.sourceFile && !String(basePrompt).includes(`清单《${risk.sourceFile}》`)
      ? `清单《${risk.sourceFile}》待查 ${risk.pendingCount || 1} 项：${basePrompt}`
      : basePrompt
    return finalize({
      kind: 'risk_gap',
      speaker: 'strategist',
      headline: `高危情报 1 缺口：${clip(rTitle, 48)}`,
      body: clip(rPrompt, 240),
      nextStepLabel: '叫 Gemini 列要问的 3 句话',
      quickActions: [
        { id: 'qa-risk-gemini', label: '🧠 让 Gemini 列必查 3 问', action: 'launch_gemini_text', payload: `${rTitle}：${rPrompt}` },
        { id: 'qa-risk-note', label: '🎤 口述记录已查清参数', action: 'save_obsidian', payload: `已核查：${rTitle}` },
        { id: 'qa-risk-2m', label: '⚡ 立刻查 2 分钟', action: 'start_2m', payload: '' },
      ],
    })
  }

  if (chosenKind === 'daily_capture') {
    return finalize({
      kind: 'daily_capture',
      speaker: 'companion',
      headline: '3 秒体征打卡 & 线下成果追认补工时',
      body: `当前精力档「${level}」。刚刚如果线下看书/办完事没开软件，直接下方发 1 句话或点按钮补录，照样给你算有效推进并写入 Obsidian。`,
      nextStepLabel: '追认 15m 线下有效工时',
      quickActions: [
        { id: 'qa-retro-15m', label: '✅ 补录刚才 15m 正事', action: 'retro_log', payload: '刚在线下完成 15 分钟有效推进' },
        { id: 'qa-cap-live', label: '🎙️ 语锚语音记一句现状', action: 'launch_live', payload: '口述记录刚才进展与当前状态' },
        { id: 'qa-cap-2m', label: '⚡ 切回当下微步', action: 'start_2m', payload: topDag?.id || '' },
      ],
    })
  }

  if (chosenKind === 'bonus_rest') {
    return finalize({
      kind: 'bonus_rest',
      speaker: 'companion',
      headline: '🎁 随机合法放风券（10 分钟安心休息）',
      body: '不用偷偷摸摸划走：如果你此刻确实刚撑完一段或电量见底，点一下合法领走 10 分钟休息，期间绝不弹窗打扰，到点自动收心回位。',
      nextStepLabel: '领 10 分钟合法放风券',
      quickActions: [
        { id: 'qa-bonus-rest', label: '🎁 领 10m 合法安心休息', action: 'bonus_rest_10m', payload: '随机奖励 10 分钟合法休息' },
        { id: 'qa-bonus-2m', label: '⚡ 我还有电·直接推 2 分钟', action: 'start_2m', payload: topDag?.id || '' },
        { id: 'qa-bonus-live', label: '🎙️ 边走边聊语锚 Live', action: 'launch_live', payload: '轻松语音陪伴梳理下一步' },
      ],
    })
  }

  // 默认 35%（残血 45%）：2 分钟破冰微步（优先取 DAG + 长期战役节点）
  const stepTitle = topDag?.title || horizonAnchor?.node?.title || '先打开材料只看第 1 行 / 第 1 题'
  const stepDesc = topDag?.description
    ? `${clip(topDag.description, 150)}${topDag.unlockCount ? `（做完立即解锁后续 ${topDag.unlockCount} 项）` : ''}`
    : (horizonAnchor
        ? `关联长期战役「${horizonAnchor.horizonTitle}」节点「${horizonAnchor.node.title}」：只干前 2 分钟，不追求一次做完。`
        : '别把 100 分扛在肩上：只允许自己用 2 分钟打开目标材料并动手第 1 步。')
  return finalize({
    kind: 'micro_break',
    speaker: level === 'low' ? 'companion' : 'strategist',
    headline: `2 分钟傻瓜破冰：${clip(stepTitle, 48)}`,
    body: stepDesc,
    nextStepLabel: '立刻开干 2 分钟破冰',
    nextStepTaskId: topDag?.id || '',
    quickActions: [
      { id: 'qa-start-2m', label: '⚡ 立刻开干 2 分钟破冰', action: 'start_2m', payload: topDag?.id || '' },
      { id: 'qa-break-live', label: '🎙️ 低电量·拉语锚嘴动破冰', action: 'launch_live', payload: stepTitle },
      { id: 'qa-break-gemini', label: '🧠 卡住了·让 Gemini 再拆细', action: 'launch_gemini_text', payload: `${stepTitle}\n${stepDesc}` },
    ],
  })
}

/** 压缩蒸馏 L3 个人画像底稿（严格控制在 <= 800 字，供双鱼与 Gemini 低 Token 常驻共脑） */
export function distillL3PersonaBrief({
  selfOs = {},
  horizons = {},
  analyticsSummary = null,
  recentCaptures = [],
  energyLevel = 'normal',
  now = Date.now(),
  tz = 'Asia/Shanghai',
  maxChars = 800,
} = {}) {
  const cap = clampInt(maxChars, 200, 800, 800)
  const today = dayString(now, tz)
  const level = cleanEnergyLevel(energyLevel)
  const energyLabel = level === 'high' ? '高能' : (level === 'low' ? '残血' : '常规')

  const activeHorizons = [...(horizons?.long || []), ...(horizons?.medium || [])]
    .filter((h) => h && h.status !== 'done' && h.status !== 'archived')
    .slice(0, 3)
    .map((h) => {
      const nextNode = (h.nodes || []).find((n) => n && n.status !== 'passed')
      return nextNode ? `${clip(h.title, 26)}→${clip(nextNode.title, 26)}` : clip(h.title, 32)
    })

  const risks = (selfOs?.lifeRiskDesk?.risks || [])
    .filter((r) => r && !r.linkedFolderId)
    .slice(0, 3)
    .map((r) => clip(r.title || r.summary, 32))

  const hasAnalytics = analyticsSummary && typeof analyticsSummary === 'object' &&
    ['focusMin', 'mainlineMin', 'geminiMin', 'videoMin', 'videoStudyMin', 'funMin']
      .some((k) => Number.isFinite(Number(analyticsSummary[k])))
  const analyticsLine = hasAnalytics
    ? `4. 用时5桶：主线${Math.round(Number(analyticsSummary.focusMin ?? analyticsSummary.mainlineMin ?? 0) || 0)}m / Gemini${Math.round(Number(analyticsSummary.geminiMin ?? 0) || 0)}m / 视频${Math.round(Number(analyticsSummary.videoMin ?? analyticsSummary.videoStudyMin ?? 0) || 0)}m / 娱乐${Math.round(Number(analyticsSummary.funMin ?? 0) || 0)}m`
    : ''

  const captureHighlights = (Array.isArray(recentCaptures) ? recentCaptures : [])
    .map((c) => clip(typeof c === 'string' ? c : (c?.text || c?.summary || c?.title || ''), 48))
    .filter(Boolean)
    .slice(0, 3)

  const footer = '约束：禁止说教，单步≤2分钟破冰起手。'
  const sections = [
    `【L3画像 ${today}｜${energyLabel}】`,
    `1. 精力基线：当前${energyLabel}，防宏大叙事逃避，先动再调优。`,
    activeHorizons.length ? `2. 北极星与战役：${activeHorizons.join('；')}` : '2. 北极星与战役：聚焦当日已解锁第一微步',
    risks.length ? `3. 高危待核清：${risks.join('；')}` : '3. 高危待核清：无未入轨高危爆雷',
    analyticsLine,
    captureHighlights.length ? `5. 近期收集摘要：${captureHighlights.join('｜')}` : '',
    footer,
  ].filter(Boolean)

  let out = sections.join('\n')
  if (out.length > cap) {
    const keepBody = Math.max(40, cap - footer.length - 2)
    out = `${out.slice(0, keepBody)}\n${footer}`.slice(0, cap)
  }
  return out
}

/** V5 脊椎 ①：投喂【现实棘手池】——允许一句模糊语音扔进待拆队列，禁止长期冻结 */
export function addToHardIssuePool(toolkitState, { text = '', goalId = '', now = Date.now() } = {}) {
  const s = cleanToolkitState(toolkitState, now)
  const cleanText = clip(text, 240)
  if (!cleanText) return { ok: false, error: '棘手事务描述不能为空', state: s }
  const entry = {
    id: `hi-${now.toString(36).slice(-5)}-${s.hardIssuePool.length + 1}`,
    text: cleanText,
    goalId: clip(goalId, 64),
    createdAt: now,
    resolvedAt: 0,
  }
  return {
    ok: true,
    entry,
    state: cleanToolkitState({ ...s, hardIssuePool: [...s.hardIssuePool, entry].slice(-30), updatedAt: now }, now),
  }
}

/** V5 脊椎 ②：扫描超过 48h 未推进的复杂任务与战役节点，禁止默默躺平 */
export function detectFrozenComplexTasks(dagBoard = {}, horizons = {}, { now = Date.now(), freezeHours = 48 } = {}) {
  const thresholdMs = clampInt(freezeHours, 12, 336, 48) * 3_600_000
  const out = []
  for (const t of Array.isArray(dagBoard?.tasks) ? dagBoard.tasks : []) {
    if (!t || t.doneAt || t.status === 'done') continue
    const lastTouch = Number(t.updatedAt || t.createdAt || t.at || 0)
    if (lastTouch > 0 && now - lastTouch >= thresholdMs) {
      out.push({
        id: clip(t.id, 64),
        title: clip(t.title, 72),
        source: 'dag',
        hoursStalled: Math.round((now - lastTouch) / 3_600_000),
        goalId: clip(t.horizonId || t.goalId || '', 64),
      })
    }
  }
  for (const h of [...(horizons?.long || []), ...(horizons?.medium || [])]) {
    if (!h || h.status === 'done' || h.status === 'archived') continue
    for (const n of Array.isArray(h.nodes) ? h.nodes : []) {
      if (!n || n.status === 'passed') continue
      const lastTouch = Number(n.updatedAt || n.createdAt || h.updatedAt || 0)
      if (lastTouch > 0 && now - lastTouch >= thresholdMs) {
        out.push({
          id: clip(n.id || h.id, 64),
          title: `${clip(h.title, 28)} → ${clip(n.title, 40)}`,
          source: 'horizon',
          hoursStalled: Math.round((now - lastTouch) / 3_600_000),
          goalId: clip(h.id, 64),
        })
      }
    }
  }
  return out.slice(0, 8)
}

/** V5 脊椎 ③：导出标准化 【DFY_BRIEF】 给 Gemini（含硬数据/断点/48h冻结/现实棘手池） */
export function buildDfyBriefText({
  dagBoard = {},
  selfOs = {},
  horizons = {},
  analyticsSummary = null,
  recentCaptures = [],
  toolkitState = {},
  energyLevel,
  windowLabel = '当前主力窗',
  now = Date.now(),
  tz = 'Asia/Shanghai',
} = {}) {
  const tk = cleanToolkitState(toolkitState, now)
  const today = dayString(now, tz)
  const level = cleanEnergyLevel(energyLevel ?? tk.energyLevel)
  const levelZh = level === 'high' ? '高能' : (level === 'low' ? '残血' : '常规')
  const frozen = detectFrozenComplexTasks(dagBoard, horizons, { now, freezeHours: 48 })
  const openHardIssues = tk.hardIssuePool.filter((x) => x && !x.resolvedAt).slice(-5)
  const readyTasks = (Array.isArray(dagBoard?.readyQueue) ? dagBoard.readyQueue : (dagBoard?.tasks || []).filter((t) => t?.status === 'ready')).slice(0, 4)
  const focusMin = Math.round(Number(analyticsSummary?.focusMin ?? analyticsSummary?.mainlineMin ?? 0) || 0)
  const gemMin = Math.round(Number(analyticsSummary?.geminiMin ?? 0) || 0)
  const videoMin = Math.round(Number(analyticsSummary?.videoMin ?? analyticsSummary?.videoStudyMin ?? 0) || 0)
  const funMin = Math.round(Number(analyticsSummary?.funMin ?? 0) || 0)
  const rejectCount = tk.rejectCountToday?.day === today ? tk.rejectCountToday.count : 0
  const fallbackCount = tk.fallbackLedger?.day === today ? tk.fallbackLedger.count : 0
  const captures = (Array.isArray(recentCaptures) ? recentCaptures : []).slice(-5).map((c) => clip(typeof c === 'string' ? c : (c?.text || c?.summary || c?.title), 80)).filter(Boolean)

  const lines = [
    '【DFY_BRIEF】',
    `时间: ${today} ｜ 时段: ${clip(windowLabel, 40)} ｜ 精力档: ${levelZh}`,
    `近24h硬数据: 主线${focusMin}m | Gemini${gemMin}m | 视频${videoMin}m | 娱乐${funMin}m | 验收驳回${rejectCount}次 | 残血降级${fallbackCount}次`,
    '昨日/当前断点:',
    ...(readyTasks.length
      ? readyTasks.map((t) => `- [DAG] ${clip(t.title, 60)}${t.lastBreakpoint ? `（断点: ${clip(t.lastBreakpoint, 60)}）` : ''}`)
      : ['- [暂无就绪任务，请按长期目标生成今日第一块]']),
  ]
  if (frozen.length) {
    lines.push('48h停滞冻结告警（禁再延期，必须拆5分钟第一步）:')
    for (const f of frozen) lines.push(`- [停滞${f.hoursStalled}h] ${f.title}`)
  }
  if (openHardIssues.length) {
    lines.push('现实棘手池（最高优，必须拆成5分钟物理动作）:')
    for (const hi of openHardIssues) lines.push(`- [${hi.id}] ${hi.text}`)
  } else {
    const unresolvedRisk = (selfOs?.lifeRiskDesk?.risks || []).filter((r) => r && !r.linkedFolderId).slice(0, 2)
    if (unresolvedRisk.length) {
      lines.push('现实风控待办:')
      for (const r of unresolvedRisk) lines.push(`- ${clip(r.title, 64)}`)
    }
  }
  lines.push('碎片语音收件箱（最新5条）:')
  lines.push(...(captures.length ? captures.map((c) => `- ${c}`) : ['- （暂无新增速记）']))
  lines.push('请输出严格包裹在 【DFY_PLAN】...【/DFY_PLAN】 内的 JSON（含 plan_id, pre_silence_min, blocks[{id,title,duration_min,whitelist_apps,artifact_type,pass_criteria,low_energy_fallback,reward_pass_min}], commute_prompt）。')
  lines.push('【/DFY_BRIEF】')
  return lines.join('\n')
}

/** V5 脊椎 ④：解析 Gemini 回传的 【DFY_PLAN】...【/DFY_PLAN】 标准化执行协议 */
export function parseDfyPlanBlock(rawText = '') {
  const m = /【\s*DFY_PLAN\s*】([\s\S]*?)【\s*\/DFY_PLAN\s*】/.exec(String(rawText || ''))
  if (!m) return { ok: false, error: '未检测到【DFY_PLAN】...【/DFY_PLAN】协议定界符' }
  const inner = m[1]
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim()
  let parsed = null
  try {
    parsed = JSON.parse(inner)
  } catch (err) {
    return { ok: false, error: `协议 JSON 解析失败：${err?.message || 'syntax error'}` }
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.blocks) || parsed.blocks.length === 0) {
    return { ok: false, error: '【DFY_PLAN】缺少有效的 blocks 任务块数组' }
  }
  const planId = clip(parsed.plan_id || `dfy-${Date.now().toString(36)}`, 64)
  const blocks = parsed.blocks
    .filter((b) => b && (b.title || b.name))
    .slice(0, 8)
    .map((b, idx) => {
      const fb = b.low_energy_fallback && typeof b.low_energy_fallback === 'object' ? b.low_energy_fallback : null
      return {
        id: clip(b.id || `b-${idx + 1}`, 40),
        title: clip(b.title || b.name, 80),
        duration_min: clampInt(b.duration_min, 5, 180, 30),
        whitelist_apps: Array.isArray(b.whitelist_apps) ? b.whitelist_apps.map((p) => clip(p, 80)).filter(Boolean).slice(0, 8) : [],
        artifact_type: ['photo', 'screenshot', 'voice', 'screenshot_or_voice'].includes(String(b.artifact_type || '').trim())
          ? String(b.artifact_type).trim()
          : 'screenshot_or_voice',
        pass_criteria: clip(b.pass_criteria || '提交具体产出照片或说明实际推进及明确断点', 240),
        low_energy_fallback: fb
          ? {
              title: clip(fb.title || `${clip(b.title, 40)}（残血保底）`, 80),
              duration_min: clampInt(fb.duration_min, 5, 30, 15),
              pass_criteria: clip(fb.pass_criteria || '拍3题/1段最小物理痕及1处红笔旁批', 200),
            }
          : null,
        reward_pass_min: clampInt(b.reward_pass_min, 5, 30, 15),
        goal_id: clip(b.goal_id || '', 64),
      }
    })
  if (blocks.length === 0) return { ok: false, error: '【DFY_PLAN】blocks 中无合法标题任务' }
  return {
    ok: true,
    plan: {
      plan_id: planId,
      pre_silence_min: clampInt(parsed.pre_silence_min, 0, 15, 3),
      blocks,
      commute_prompt: clip(parsed.commute_prompt || '', 240),
    },
  }
}

export function hammingDistanceHex64(a = '', b = '') {
  const s1 = String(a || '').trim().toLowerCase()
  const s2 = String(b || '').trim().toLowerCase()
  if (!/^[0-9a-f]{16}$/.test(s1) || !/^[0-9a-f]{16}$/.test(s2)) return 64
  let dist = 0
  for (let i = 0; i < 16; i += 1) {
    let x = parseInt(s1[i], 16) ^ parseInt(s2[i], 16)
    while (x > 0) {
      dist += x & 1
      x >>= 1
    }
  }
  return dist
}

/** V5 脊椎 ⑤：实体证据防重 + blurry_retry 分离 + 语音双问防敷衍硬核裁判 */
export function evaluateEvidenceSubmission({
  artifactType = 'photo',
  passCriteria = '',
  photoSha256 = '',
  photoAhash = '',
  seenHashes = [],
  vlmResult = null,
  voiceSummary = '',
  breakpointText = '',
  foregroundMin = 0,
  requiredMin = 0,
  isFallback = false,
  rewardPassMin = 15,
  blockId = '',
  now = Date.now(),
} = {}) {
  const sha = clip(photoSha256, 128).toLowerCase()
  const ahash = clip(photoAhash, 32).toLowerCase()
  const cutoff30d = now - 30 * 86_400_000
  const freshHashes = (Array.isArray(seenHashes) ? seenHashes : []).filter((h) => h && (!h.at || Number(h.at) >= cutoff30d))

  if (sha) {
    const dupSha = freshHashes.find((h) => String(h.sha256 || '').toLowerCase() === sha)
    if (dupSha) {
      return {
        pass: false,
        blurryRetry: false,
        countAsRejection: true,
        reason: 'duplicate_photo: 检测到完全相同的图片哈希，严禁拿相册旧图重复过关',
      }
    }
  }
  if (/^[0-9a-f]{16}$/.test(ahash)) {
    const nearDup = freshHashes.find((h) => h.ahash && hammingDistanceHex64(ahash, h.ahash) <= 5)
    if (nearDup) {
      return {
        pass: false,
        blurryRetry: false,
        countAsRejection: true,
        reason: 'duplicate_photo: 检测到同一页近似重复翻拍（aHash 汉明距离 ≤ 5），请拍最新作答区域',
      }
    }
  }

  if (vlmResult && vlmResult.blurry_retry === true) {
    return {
      pass: false,
      blurryRetry: true,
      countAsRejection: false,
      reason: '画面模糊或反光，请重新对焦拍摄（不计入驳回次数）',
    }
  }

  if (Number(requiredMin) > 0 && Number(foregroundMin) < Number(requiredMin)) {
    return {
      pass: false,
      blurryRetry: false,
      countAsRejection: true,
      reason: `目标应用前台投入仅 ${Math.round(Number(foregroundMin))}m，未达 ${Math.round(Number(requiredMin))}m 门槛`,
    }
  }

  const cleanVoice = clip(voiceSummary, 400)
  const cleanBp = clip(breakpointText, 240)
  const type = String(artifactType || 'photo').trim()

  if (type === 'photo' || type === 'screenshot') {
    if (!sha && !/^[0-9a-f]{16}$/.test(ahash)) {
      return {
        pass: false,
        blurryRetry: false,
        countAsRejection: true,
        reason: '该任务强制要求现场拍照或近期截图凭证，缺失图片指纹',
      }
    }
    if (vlmResult && vlmResult.pass === false) {
      const missing = Array.isArray(vlmResult.missing_items) && vlmResult.missing_items.length
        ? vlmResult.missing_items.join('；')
        : clip(vlmResult.reason || passCriteria || '未达照片验收标准', 140)
      return {
        pass: false,
        blurryRetry: false,
        countAsRejection: true,
        reason: `多模态质检驳回：${missing}`,
      }
    }
    if (!vlmResult && cleanBp.length < 8 && cleanVoice.length < 12) {
      return {
        pass: false,
        blurryRetry: false,
        countAsRejection: true,
        reason: '请补一句具体断点说明（≥8字），配合拍照凭证一起入账',
        followUpQuestion: '刚才具体推完第几题/哪一步？现在停在哪个断点？',
      }
    }
  } else {
    if (!sha && !/^[0-9a-f]{16}$/.test(ahash)) {
      const fluffRe = /^(?:我?(?:学习|看书|复习|做题|工作|推进|搞定|完成)了?\.?。?!*！*)$/
      const combined = `${cleanVoice} ${cleanBp}`.trim()
      if (combined.length < 12 || fluffRe.test(cleanVoice) || cleanBp.length < 4) {
        return {
          pass: false,
          blurryRetry: false,
          countAsRejection: true,
          reason: '语音/文字回执过于空泛，缺少“推进步骤 + 具体断点”',
          followUpQuestion: '禁止只说「我学了」：刚才具体往前拱了哪一步（带数字或对方答复）？现在停在哪个具体断点？',
        }
      }
    }
  }

  const basePassMin = clampInt(rewardPassMin, 5, 30, 15)
  const grantedPassMin = isFallback ? Math.min(5, Math.max(0, Math.floor(basePassMin / 3))) : basePassMin
  return {
    pass: true,
    blurryRetry: false,
    countAsRejection: false,
    grantedPassMin,
    newHashRecord: (sha || /^[0-9a-f]{16}$/.test(ahash)) ? { sha256: sha, ahash, at: now, blockId: clip(blockId, 40) } : null,
  }
}

/** V5 脊椎 ⑥：残血「降体量不降纯度」防套利状态机（日限 2 次 + 禁连触） */
export function applyLowEnergyFallbackGate(toolkitState, { blockId = '', now = Date.now(), tz = 'Asia/Shanghai' } = {}) {
  const s = cleanToolkitState(toolkitState, now)
  const today = dayString(now, tz)
  const cur = s.fallbackLedger?.day === today ? s.fallbackLedger : { day: today, count: 0, lastBlockWasFallback: false }
  if (cur.lastBlockWasFallback) {
    return {
      ok: false,
      reason: 'forbidden_consecutive: 不允许连续两块触发残血保底，本块必须做常规体量',
      state: s,
    }
  }
  if (cur.count >= 2) {
    return {
      ok: false,
      reason: 'daily_cap_reached: 今日残血降级保底已达上限 2 次，拒绝套利过关',
      state: s,
    }
  }
  const nextCount = cur.count + 1
  const nextState = cleanToolkitState({
    ...s,
    fallbackLedger: { day: today, count: nextCount, lastBlockWasFallback: true, lastBlockId: clip(blockId, 40) },
    updatedAt: now,
  }, now)
  return {
    ok: true,
    remainingToday: 2 - nextCount,
    state: nextState,
  }
}
