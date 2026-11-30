/**
 * 大肥鱼 × Gemini Live 窥视常驻与知识灌料总调度核心 (V1 Core)。
 *
 * 设计铁律：
 * 1. 零影子锁：绝不在 unified_arbiter (P0-P6) 之外另造私锁；所有裁决只读 arbiter，冲突时严格让路。
 * 2. 填平「常规锁下仍摸鱼」漏洞：白天 P4 防分心锁生效期间若用户未刷题/未学而是发呆/听歌/切其他 App，主动点火进 Live。
 * 3. 让路闸门：P0 紧急放行、P1 深夜、P1.2 放风、计划模态弹窗、正在刷题或工作学习、已在 Gemini Live 内、静音期内绝不误触。
 * 4. 6 面骰子只是「1 挡火花塞」，后台把设定、屏幕摘录、笔记、错题/FSRS 与【禁聊体系死命令】一起灌进官方 Gemini Live。
 */

import { DEPT_LABELS, inferDepartment } from './departments.js'
import { runMainlineAlignmentAudit, runRedFlagScamAudit } from './dept_skills.js'
import { pickDualTrackNextStep } from './partner_brain.js'
import { collectAnchorCandidates, pickWeightedCandidate } from './super_spark.js'
import { DEFAULT_GEMINI_SETTING, RECEIPT_FORMAT, settingLines } from './trigger.js'
import { hm as zoneHm, ymd as zoneYmd, zoneOr } from './tz.js'

export const DEPT_FLOW_NEXT = Object.freeze({
  'dept:collect': 'dept:strategize',
  'dept:strategize': 'dept:dispatch',
  'dept:dispatch': 'dept:govern',
  'dept:govern': 'dept:collect',
})

const DEPT_SOP_HINTS = Object.freeze({
  'dept:collect': '先把眼前链接/新素材压成 1 条 ≤25 字靶子问题 + 至少 1 条核验事实，命中交易/买课红旗立刻叫停。',
  'dept:strategize': '锁定 1 个卡脖子前提或错因，用「变更要素预测结果」逼出二阶推演，拒绝空话和折腾工具逃避。',
  'dept:dispatch': '别只停在聊懂：30 秒内拍板下一个 25 分钟微验收块（交付物 + 截止点），并压成三段因果链。',
  'dept:govern': '聚焦手头正在跑的局/验收锁：只核对当前最小可见产出与过关底线，不开启新话题发散。',
})

/**
 * 四部门自动协同路由：无需用户手工选部门，按输入材料、当前骰面与锁态自动确定值班部门与下一跳。
 */
export function resolveLiveDepartmentFlow({
  customFeed = '',
  dice = null,
  anchor = null,
  energyTier = 'L2',
  arbiter = null,
  hasTodayPlan = true,
  runningBout = false,
  reason = '',
} = {}) {
  const custom = String(customFeed || '').trim()
  const combinedText = [custom, anchor?.topic, anchor?.prompt, dice?.name].filter(Boolean).join(' ')
  const redFlag = custom ? runRedFlagScamAudit(custom) : null
  const redFlagAlert = redFlag && redFlag.verdict !== 'CLEAR' ? redFlag.recommendation : ''
  const mainline = custom ? runMainlineAlignmentAudit(custom) : null
  const mainlineAlert = mainline && mainline.isToolEscapeRisk ? mainline.advice : ''

  let id = 'dept:strategize'
  let routeReason = 'cognitive-training'

  if (redFlagAlert || /(https?:\/\/|链接|查一下|是什么|真假|原文|截图|资料|笔记|线索)/.test(custom)) {
    id = 'dept:collect'
    routeReason = redFlagAlert ? 'red-flag-audit' : 'clipboard-material-intake'
  } else if (mainlineAlert) {
    id = 'dept:strategize'
    routeReason = 'anti-sunk-cost-audit'
  } else if (dice?.face === 6 || hasTodayPlan === false || reason === 'autopilot_ignite') {
    id = 'dept:dispatch'
    routeReason = hasTodayPlan === false ? 'missing-today-plan' : 'relay-scheduling'
  } else if (runningBout || arbiter?.priority === 'P3' || arbiter?.priority === 'P4' || dice?.face === 1 || dice?.face === 4) {
    id = 'dept:govern'
    routeReason = runningBout ? 'active-bout-execution' : 'lock-or-screen-supervision'
  } else {
    const inferred = inferDepartment({
      text: combinedText,
      hasNewMaterial: Boolean(custom),
      runningBout: Boolean(runningBout),
    })
    id = inferred.department || 'dept:strategize'
    routeReason = inferred.reason || 'auto-inferred'
  }

  const nextId = DEPT_FLOW_NEXT[id] || 'dept:govern'
  return {
    id,
    label: DEPT_LABELS[id] || id,
    reason: routeReason,
    nextId,
    nextLabel: DEPT_LABELS[nextId] || nextId,
    sopHint: energyTier === 'L0'
      ? '当前 L0 休整态：四部门退居静默，绝不派任务，仅做轻松闲聊或随时休眠。'
      : (DEPT_SOP_HINTS[id] || DEPT_SOP_HINTS['dept:strategize']),
    ...(redFlagAlert ? { redFlagAlert } : {}),
    ...(mainlineAlert ? { mainlineAlert } : {}),
  }
}

export const LIVE_CORE_DEFAULTS = Object.freeze({
  reengageMinDropMs: 90_000,
  reengageMaxDropMs: 20 * 60_000,
  strictReengageMinDropMs: 15_000,
  autoCooldownMs: 12 * 60_000,
  strictAutoCooldownMs: 45_000,
  earlyBailoutSec: 45,
  textModeGraceMs: 15 * 60_000,
  idleTriggerMin: 3,
  musicTriggerMin: 5,
  muteDurationMs: 20 * 60_000,
  recentMax: 8,
  quizReliefThreshold: 5,
  yieldLogDedupMs: 10 * 60_000,
  historyLimit: 40,
  liveTextRatio: 3,
  liveTextQuotaMaxSec: 3600,
  liveTextMinUnlockSec: 60,
  liveHeartbeatStepCapSec: 120,
})

export const LIVE_ENERGY_TIERS = Object.freeze({
  L0: Object.freeze({
    key: 'L0',
    label: 'L0 休息',
    title: 'L0 刷题后零压休息态',
    paceRule: '严禁布置学习任务、严禁催进度或掏错题！若用户想聊，只拿 1 个生活趣事或社会热点玩「变更要素猜后续」解闷，想歇随时收住。',
  }),
  L1: Object.freeze({
    key: 'L1',
    label: 'L1 定型',
    title: 'L1 低带宽动作定型（15-30s）',
    paceRule: '先给眼前 1-2 句完整靶子材料再提问（防工作记忆空白），每次只练 1 把手术刀，30 秒内交 1 个具体回答。',
  }),
  L2: Object.freeze({
    key: 'L2',
    label: 'L2 实战',
    title: 'L2 实战抗噪与二阶博弈（45-90s）',
    paceRule: '加干扰项或做无提示特征盲测；出现“差不多/很有道理”空话红牌重说；追问 1 个反例或变更要素偏移。',
  }),
  L3: Object.freeze({
    key: 'L3',
    label: 'L3 高压',
    title: 'L3 满血高压与基准率推演（90-180s）',
    paceRule: '锚定外部大样本基准率 + 多变量冲突统合 + 连续变更要素两连击，绝不放水过关。',
  }),
})

export const THINKING_SCALPELS = Object.freeze([
  { id: 'compress', name: '① 精简压缩', rule: '把眼前材料砍掉例子修饰，压成「对象 + 核心因果 + 边界」（≤25 字）' },
  { id: 'predict', name: '② 前向预判', rule: '看答案前先猜下一步趋势、出题人埋坑点或对手二阶反制' },
  { id: 'perturb', name: '③ 变更要素预测结果', rule: '锁死其余条件只改 1 个关键要素（数字/成本/规则/激励），逼推结果如何偏移及中间传导步' },
  { id: 'analogy', name: '④ 同构联想', rule: '挂钩已有模型或生活经历，必须同时答出「1 个相同机制 + 1 个失效边界」' },
  { id: 'premise', name: '⑤ 破前提提问', rule: '揪出未定义模糊词、缺失分母或暗中搭桥的脆弱假设' },
  { id: 'tree', name: '⑥ 知识体系挂树', rule: '写成 IF [具体触发特征] -> THEN [优先动作]，指明替换或补充哪条旧分支' },
  { id: 'feynman', name: '⑦ 闭卷回想 & 费曼讲解', rule: '遮住原文 30 秒口述骨架，用 3 句大白话讲给外行听（术语堆砌=假懂重讲）' },
])

export const LIVE_CHECK_MODES = Object.freeze([
  'any_live',
  'visual_live',
  'screen_share_required',
  'camera_required',
])

export const LIVE_REASON_LABELS = Object.freeze({
  always_on_keeper: '常驻 Live 护航自动拉回',
  live_early_bailout: '进入 Live 秒退 · 严格强拉回',
  live_dropped_to_text: '退回 Gemini 文字页（非 Live 通话）· 强制拉回',
  live_missing_visual: '仅语音未开录屏/摄像头 · 按检查模式强制拉回',
  headset_live_dropped: '息屏戴耳机掉麦 · 语音唤醒拉回',
  pulse_super_downclock: '5分钟声学节拍 · 打破不碰手机降频',
  no_plan_acoustic_ignite: '未定计划超时 · 声学破冰接管',
  text_mode_grace: 'Gemini 文本沉淀窗 · 暂不切回 Live',
  switch_to_live: '手动切回 Gemini Live（含看屏）',
  switch_to_text: '手动切至 Gemini 文本（MCP 沉淀）',
  gaze_ignite_under_lock: '白天防分心窗空转点火',
  live_reengage: 'Live 断线未复盘拉回',
  manual_dice_roll: '手动摇骰灌料',
  dice_spark_live: '走神/听歌触发点火',
  active_study_or_quiz: '正在刷题或学习 · 自动让路',
  quiz_relief_valve: '连刷 5 题触发静音泄压 20m',
  plan_modal_priority: '计划模态优先 · 让路',
  sleeping: '深夜睡眠守护 · 让路',
  break: '合法放风时段 · 让路',
  emergency: '应急放行 · 让路',
  live_running: '已在 Gemini Live 中',
  manual_mute: '手动静音',
  muted: '静音冷却中 · 让路',
  screen_off: '息屏待机 · 让路',
  meal_or_quiet: '用餐或安静时段 · 让路',
  disabled: '总调度已关闭',
  cooldown: '自动点火冷却中',
  standby: '窥视待命',
})

export const LIVE_DICE_FACES = Object.freeze([
  {
    face: 1,
    key: 'gaze_check',
    name: '窥屏现抓',
    roleHint: '先盯住屏幕当下画面，把走神或闲逛当场拉回一件 5 分钟可见产出',
    ask: '不管你刚才在划什么或听什么，先用 1 句话报出你屏幕上现在是什么，以及接下来 5 分钟能交出的最小动作。',
  },
  {
    face: 2,
    key: 'vault_recall',
    name: '笔记翻旧账',
    roleHint: '从 Obsidian 近期笔记或长期主线里抽 1 条，逼他 30 秒口述反例',
    ask: '不准翻原文，30 秒内用自己的话复述这条知识的核心结论，并自己挑出 1 个最容易忽视的反例。',
  },
  {
    face: 3,
    key: 'drill_blitz',
    name: '错题追击战',
    roleHint: '直接从错题本或 FSRS 到期记忆卡抽 1 题，无纸笔口头秒判',
    ask: '不用找笔也不用找桌子，直接口头说清这道抽考题的坑点在哪、正确判定条件是什么。',
  },
  {
    face: 4,
    key: 'copy_supervise',
    name: '微抄写盯盘',
    roleHint: '派 1 个 3 分钟极短手写/抄写或列提纲任务，开着屏幕或摄像头盯着做到',
    ask: '别光在脑子里空转，现在用 3 分钟手写抄录 3 条公式/错题骨架（或在屏幕写 3 句提纲），开着 Live 盯着你写完报交货。',
  },
  {
    face: 5,
    key: 'muscle_debate',
    name: '思维肌肉拆解',
    roleHint: '针对他不愿启动复杂思考的弱点，抛 1 个窄问题逼他口述 2 步因果',
    ask: '只花 2 分钟把「抗拒思考的肌肉」拉上线：针对这道题或这件事，说出 A->B 因果链条里的唯一卡点，不许说“差不多”。',
  },
  {
    face: 6,
    key: 'relay_contract',
    name: '25m 接力立契',
    roleHint: '30 秒破冰聊顺后，顺手拍板下一个 25 分钟微验收单',
    ask: '嘴巴已经张开了，别白聊：顺手拍板接下来 25 分钟——选 A（纯刷题 15 道）还是 B（提炼 1 段笔记/真题）？几点前交货？',
  },
])

function cleanLine(raw, maxLen = 160) {
  return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, maxLen)
}

function cleanIdList(raw, limit = LIVE_CORE_DEFAULTS.recentMax) {
  return [...new Set((Array.isArray(raw) ? raw : []).map((x) => String(x || '').trim()).filter(Boolean))].slice(-limit)
}

function cleanDiceList(raw, limit = 3) {
  return (Array.isArray(raw) ? raw : [])
    .map((x) => Number(x))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 6)
    .slice(-limit)
}

function normalizeRecap(raw) {
  if (!raw || typeof raw !== 'object') return null
  const summary = cleanLine(raw.summary, 180)
  const next = cleanLine(raw.next, 100)
  const mode = String(raw.mode || '').trim()
  if (!summary && !next && !mode) return null
  return {
    at: Math.max(0, Number(raw.at) || 0),
    summary,
    next,
    mode,
  }
}

function normalizeLiveState(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}
  const checkRaw = String(s.liveCheckMode || '').trim().toLowerCase()
  return {
    v: 1,
    enabled: s.enabled !== false,
    autoReengage: s.autoReengage !== false,
    wantScreenShare: s.wantScreenShare !== false,
    wantCamera: Boolean(s.wantCamera),
    liveCheckMode: LIVE_CHECK_MODES.includes(checkRaw) ? checkRaw : 'any_live',
    alwaysOnLive: Boolean(s.alwaysOnLive),
    keeperStrict: s.keeperStrict !== false,
    headsetKeepalive: s.headsetKeepalive !== false,
    pulseIntervalMin: [0, 5, 10, 15].includes(Math.round(Number(s.pulseIntervalMin)))
      ? Math.round(Number(s.pulseIntervalMin))
      : 0,
    lastPulseAt: Math.max(0, Number(s.lastPulseAt) || 0),
    energyTier: ['L0', 'L1', 'L2', 'L3'].includes(String(s.energyTier || '').toUpperCase())
      ? String(s.energyTier).toUpperCase()
      : 'L2',
    preferredMode: s.preferredMode === 'text' ? 'text' : 'live',
    textGraceUntil: Math.max(0, Number(s.textGraceUntil) || 0),
    earlyBailoutCount: Math.max(0, Number(s.earlyBailoutCount) || 0),
    lastFeedPreview: s.lastFeedPreview && typeof s.lastFeedPreview === 'object' ? s.lastFeedPreview : null,
    autoCooldownMs: Math.max(60_000, Number(s.autoCooldownMs) || LIVE_CORE_DEFAULTS.autoCooldownMs),
    mutedUntil: Math.max(0, Number(s.mutedUntil) || 0),
    lastVoiceActiveAt: Math.max(0, Number(s.lastVoiceActiveAt) || 0),
    lastVoiceDropHandledAt: Math.max(0, Number(s.lastVoiceDropHandledAt) || 0),
    liveStreakStartedAt: Math.max(0, Number(s.liveStreakStartedAt) || 0),
    liveContinuousSec: Math.max(0, Math.round(Number(s.liveContinuousSec) || 0)),
    liveLongestSecToday: Math.max(0, Math.round(Number(s.liveLongestSecToday) || 0)),
    liveContinuousDay: String(s.liveContinuousDay || ''),
    liveDropCountToday: Math.max(0, Math.round(Number(s.liveDropCountToday) || 0)),
    lastIgniteAt: Math.max(0, Number(s.lastIgniteAt) || 0),
    lastQuizReliefAt: Math.max(0, Number(s.lastQuizReliefAt) || 0),
    receiptSinceLastLive: Boolean(s.receiptSinceLastLive),
    recentAnchorIds: cleanIdList(s.recentAnchorIds),
    recentDice: cleanDiceList(s.recentDice),
    lastPhase: String(s.lastPhase || 'standby'),
    lastReason: String(s.lastReason || ''),
    lastPayload: s.lastPayload && typeof s.lastPayload === 'object' ? s.lastPayload : null,
    lastDepartment: s.lastDepartment && typeof s.lastDepartment === 'object' ? s.lastDepartment : null,
    lastRecap: normalizeRecap(s.lastRecap),
    lastYieldLoggedAt: Math.max(0, Number(s.lastYieldLoggedAt) || 0),
    lastYieldLoggedReason: String(s.lastYieldLoggedReason || ''),
    quizReliefCount: Math.max(0, Number(s.quizReliefCount) || 0),
    textQuotaFromLive: Boolean(s.textQuotaFromLive),
    liveTextRatio: Math.max(1, Math.min(10, Math.round(Number(s.liveTextRatio) || LIVE_CORE_DEFAULTS.liveTextRatio))),
    liveQuotaDay: String(s.liveQuotaDay || ''),
    liveEarnedSecToday: Math.max(0, Math.round(Number(s.liveEarnedSecToday) || 0)),
    liveTextSpentSecToday: Math.max(0, Math.round(Number(s.liveTextSpentSecToday) || 0)),
    lastQuotaTickAt: Math.max(0, Number(s.lastQuotaTickAt) || 0),
  }
}

/**
 * 统一判定当前 Live 硬件/实名通知信号是否满足所选 [liveCheckMode]。
 */
export function isLiveSignalsSatisfied(signals = null, liveCheckMode = 'any_live', voiceFallback = false) {
  const mode = LIVE_CHECK_MODES.includes(String(liveCheckMode || '').trim().toLowerCase())
    ? String(liveCheckMode).trim().toLowerCase()
    : 'any_live'
  const sig = signals && typeof signals === 'object' ? signals : null
  const kernelDenied = Boolean(
    sig &&
    sig.shizukuKernelAvailable === true &&
    !sig.kernelMicRunning &&
    !sig.kernelCameraRunning &&
    !sig.kernelScreenRunning &&
    !sig.voicePlayback &&
    !sig.virtualDisplayActive &&
    !sig.screenCastNotifActive,
  )
  const screenShare = Boolean(
    sig && (sig.kernelScreenRunning || sig.screenShareActive || sig.virtualDisplayActive || sig.screenCastNotifActive || sig.screenShareText),
  )
  const camera = Boolean(sig && (sig.kernelCameraRunning || sig.cameraLiveActive || sig.cameraInUse || sig.cameraNotifActive))
  const fgsWithEvidence = Boolean(
    sig && sig.geminiFgsActive && (sig.micRecording || sig.voicePlayback || sig.geminiNetActive),
  )
  const voiceActive = kernelDenied
    ? false
    : Boolean(
        voiceFallback ||
        (sig && (
          sig.kernelMicRunning ||
          sig.voiceLiveActive ||
          sig.liveOnline ||
          sig.geminiNotifActive ||
          fgsWithEvidence ||
          screenShare ||
          camera
        )),
      )
  let online = voiceActive
  if (mode === 'screen_share_required') online = screenShare
  else if (mode === 'camera_required') online = camera
  else if (mode === 'visual_live') online = screenShare || camera
  return {
    mode,
    online,
    voiceActive,
    screenShare,
    camera,
    voiceOnlyMissingVisual: Boolean(voiceActive && !online),
    probeTier: String(sig?.probeTier || 'hardware_notif'),
    liveMutedOrIdleSuspect: Boolean(sig?.liveMutedOrIdleSuspect || kernelDenied),
  }
}

/**
 * 追踪同一自然日内 Gemini Live 真通话的连续在麦时长与退出次数（纯函数可测）。
 */
export function trackLiveContinuity(
  stateRaw = null,
  { now = Date.now(), day = '', liveOnlineNow = false, graceMs = 25_000 } = {},
) {
  const st = normalizeLiveState(stateRaw)
  const dayKey = String(day || '').trim() || new Date(now).toISOString().slice(0, 10)
  const sameDay = !st.liveContinuousDay || st.liveContinuousDay === dayKey
  let longest = sameDay ? st.liveLongestSecToday : 0
  let drops = sameDay ? st.liveDropCountToday : 0
  let startedAt = st.liveStreakStartedAt
  let continuousSec = st.liveContinuousSec
  const effGrace = Math.max(15_000, Number(graceMs) || 25_000)

  if (liveOnlineNow) {
    if (startedAt <= 0 || (st.lastVoiceActiveAt > 0 && now - st.lastVoiceActiveAt > effGrace)) {
      startedAt = now
    }
    continuousSec = Math.max(1, Math.floor((now - startedAt) / 1000))
    longest = Math.max(longest, continuousSec)
    return {
      liveContinuousDay: dayKey,
      liveStreakStartedAt: startedAt,
      liveContinuousSec: continuousSec,
      liveLongestSecToday: longest,
      liveDropCountToday: drops,
    }
  }

  if (startedAt > 0 && st.lastVoiceActiveAt > 0 && now - st.lastVoiceActiveAt >= effGrace) {
    drops += 1
    startedAt = 0
    continuousSec = 0
  }
  return {
    liveContinuousDay: dayKey,
    liveStreakStartedAt: startedAt,
    liveContinuousSec: startedAt > 0 ? continuousSec : 0,
    liveLongestSecToday: longest,
    liveDropCountToday: drops,
  }
}

/**
 * 追踪并结算「Gemini Live 有效沟通时长兑换普通文字对话额度」（默认 3 秒 Live 挣 1 秒普通文字，屏蔽静音/挂机假在线）。
 */
export function updateLiveTextQuota(
  stateRaw = null,
  {
    now = Date.now(),
    day = '',
    liveOnlineNow = false,
    liveMutedOrIdleSuspect = false,
    inGeminiTextNow = false,
    textGraceActive = false,
  } = {},
) {
  const st = normalizeLiveState(stateRaw)
  const ts = Math.max(0, Number(now) || Date.now())
  const dayKey = String(day || '').trim() || new Date(ts).toISOString().slice(0, 10)
  const sameDay = !st.liveQuotaDay || st.liveQuotaDay === dayKey
  const ratio = Math.max(1, Math.min(10, Math.round(Number(st.liveTextRatio) || LIVE_CORE_DEFAULTS.liveTextRatio)))
  let earnedSec = sameDay ? st.liveEarnedSecToday : 0
  let spentSec = sameDay ? st.liveTextSpentSecToday : 0
  const lastAt = sameDay ? st.lastQuotaTickAt : 0
  const rawDt = lastAt > 0 ? Math.floor((ts - lastAt) / 1000) : 0
  const dtSec = Math.max(0, Math.min(LIVE_CORE_DEFAULTS.liveHeartbeatStepCapSec, rawDt))

  if (liveOnlineNow && !liveMutedOrIdleSuspect && dtSec > 0) {
    earnedSec += dtSec
  } else if (inGeminiTextNow && textGraceActive && dtSec > 0) {
    spentSec += dtSec
  }

  const earnedTextCapSec = Math.min(
    LIVE_CORE_DEFAULTS.liveTextQuotaMaxSec,
    Math.floor(earnedSec / ratio),
  )
  const remainingSec = Math.max(0, earnedTextCapSec - spentSec)
  const quotaExhausted = Boolean(st.textQuotaFromLive && textGraceActive && remainingSec <= 0)

  return {
    liveQuotaDay: dayKey,
    liveTextRatio: ratio,
    liveEarnedSecToday: earnedSec,
    liveTextSpentSecToday: spentSec,
    lastQuotaTickAt: ts,
    liveTextEarnedTotalSec: earnedTextCapSec,
    liveTextRemainingSec: remainingSec,
    quotaExhausted,
  }
}

/**
 * 组装「两条鱼刚备好的实时喂料包」：汇集近期刷到的题/错题/到期复习卡 + 个人经历 + 笔记切片。
 */
export function buildSisterFeed({
  bankState = null,
  questionBank = [],
  reviewCards = [],
  recentQuizzes = [],
  experiences = [],
  vaultSnippets = [],
  commitments = [],
  phone = null,
} = {}) {
  const quizzes = []
  const seenPrompts = new Set()
  const pushQuiz = (topic, prompt, mistake = '') => {
    const p = cleanLine(prompt, 96)
    if (!p || seenPrompts.has(p)) return
    seenPrompts.add(p)
    quizzes.push({
      topic: cleanLine(topic || '刷题抽考', 28),
      prompt: p,
      mistake: cleanLine(mistake, 48),
    })
  }

  for (const rq of Array.isArray(recentQuizzes) ? recentQuizzes : []) {
    if (quizzes.length >= 3) break
    if (!rq || typeof rq !== 'object') continue
    pushQuiz(
      rq.topic || rq.subject || '刚刷的题',
      rq.stem || rq.q || rq.prompt || rq.title,
      rq.wrong === true || rq.ok === false ? '刚才答错待追问' : (rq.mistake || '刚做过可口头复盘'),
    )
  }

  for (const rc of Array.isArray(reviewCards) ? reviewCards : []) {
    if (quizzes.length >= 3) break
    if (!rc || typeof rc !== 'object') continue
    pushQuiz(
      rc.topic || 'FSRS 到期卡',
      rc.q || rc.prompt,
      rc.lapses > 0 ? `错 ${rc.lapses} 次` : '今日到期记忆卡',
    )
  }

  const wrongIds = new Set(Array.isArray(bankState?.wrongIds) ? bankState.wrongIds.map((x) => String(x)) : [])
  const sortedBank = (Array.isArray(questionBank) ? questionBank : [])
    .slice()
    .sort((a, b) => (wrongIds.has(String(b?.id)) ? 1 : 0) - (wrongIds.has(String(a?.id)) ? 1 : 0))
  for (const q of sortedBank) {
    if (quizzes.length >= 3) break
    if (!q || typeof q !== 'object') continue
    pushQuiz(
      q.topic || q.category || '行测题库',
      q.stem || q.q || q.prompt,
      wrongIds.has(String(q.id)) ? '错题本优先追问' : '高频考题',
    )
  }

  const expList = []
  const seenExp = new Set()
  const pushExp = (raw) => {
    const line = cleanLine(raw, 88)
    if (!line || seenExp.has(line)) return
    seenExp.add(line)
    expList.push(line)
  }
  for (const ex of Array.isArray(experiences) ? experiences : []) {
    if (expList.length >= 3) break
    pushExp(typeof ex === 'string' ? ex : ex?.text || ex?.summary)
  }
  for (const c of Array.isArray(commitments) ? commitments : []) {
    if (expList.length >= 3) break
    pushExp(`承诺：${typeof c === 'string' ? c : c?.statement || ''}`)
  }

  const notes = []
  for (const sn of Array.isArray(vaultSnippets) ? vaultSnippets : []) {
    if (notes.length >= 2) break
    const txt = cleanLine(typeof sn === 'string' ? sn : (sn?.title ? `${sn.title}: ${sn.snippet || sn.summary || ''}` : ''), 90)
    if (txt) notes.push(txt)
  }
  const screenText = cleanLine(phone?.screenText || '', 80)
  if (notes.length < 2 && screenText) {
    notes.push(`当前屏幕：${screenText}`)
  }

  const sisterSummary = quizzes.length || expList.length
    ? `鱼丸/鲸澜已备好 ${quizzes.length} 道刷题与记忆卡、${expList.length} 条个人经历`
    : '已接入屏幕现场与默认题库，准备直接开考'

  return {
    quizzes,
    experiences: expList,
    notes,
    sisterSummary,
  }
}

function pickDiceFace({ diceHint = 0, modeHint = '', recentDice = [], rng = Math.random, reason = '' } = {}) {
  const hintNum = Number(diceHint)
  if (Number.isInteger(hintNum) && hintNum >= 1 && hintNum <= 6) {
    return LIVE_DICE_FACES[hintNum - 1]
  }
  const byKey = LIVE_DICE_FACES.find((d) => d.key === String(modeHint || '').trim())
  if (byKey) return byKey
  if (reason === 'gaze_ignite_under_lock') {
    const gazeBias = typeof rng === 'function' ? Number(rng()) : Math.random()
    if (gazeBias < 0.45 && !recentDice.slice(-1).includes(1)) return LIVE_DICE_FACES[0]
  }
  const recentSet = new Set(recentDice.slice(-2))
  let pool = LIVE_DICE_FACES.filter((d) => !recentSet.has(d.face))
  if (!pool.length) pool = [...LIVE_DICE_FACES]
  const rRaw = typeof rng === 'function' ? Number(rng()) : Math.random()
  const r = Number.isFinite(rRaw) ? Math.min(0.999999, Math.max(0, rRaw)) : 0.5
  return pool[Math.floor(r * pool.length)] || LIVE_DICE_FACES[0]
}

const REDUNDANT_SETTING_RE = /(?:禁聊体系|禁聊方法论|出回执|共享屏幕|先看他共享|不说「加油」|每次只说一两句)/

function dedupeSettingLines(lines = [], limit = 3) {
  const out = []
  const seen = new Set()
  for (const raw of Array.isArray(lines) ? lines : []) {
    const s = cleanLine(raw, 100)
    if (!s || REDUNDANT_SETTING_RE.test(s) || seen.has(s)) continue
    seen.add(s)
    out.push(s)
    if (out.length >= limit) break
  }
  return out
}

/**
 * 拼装发给官方 Gemini Live（或切限时文本议事窗）的收敛总控剧本（<= 2800 字）。
 * 消除多模块重复说教：单指挥头 + 严控语音/限时文本双态边界 + 单指令块。
 */
export function buildLiveCoreBrief({
  dice,
  anchor,
  settingText = '',
  phone = null,
  vaultSnippets = [],
  commitments = [],
  recap = null,
  bridge = false,
  wantScreenShare = true,
  reason = '',
  targetMode = 'live',
  sisterFeed = null,
  energyTier = 'L2',
  customFeed = '',
  scalpelHint = '',
  department = null,
  v6Context = null,
} = {}) {
  const face = dice || LIVE_DICE_FACES[0]
  const tierKey = LIVE_ENERGY_TIERS[String(energyTier || '').toUpperCase()] ? String(energyTier).toUpperCase() : 'L2'
  const tierObj = LIVE_ENERGY_TIERS[tierKey]
  const scalpel = THINKING_SCALPELS.find((x) => x.id === scalpelHint) ||
    THINKING_SCALPELS[((face.face || 1) - 1) % THINKING_SCALPELS.length]
  const dept = department && typeof department === 'object'
    ? department
    : resolveLiveDepartmentFlow({ customFeed, dice: face, anchor, energyTier: tierKey, reason })
  const customText = String(customFeed || '').replace(/\r/g, '').trim().slice(0, 900)
  const v6Dec = v6Context?.activeDeclaration && typeof v6Context.activeDeclaration === 'object' ? v6Context.activeDeclaration : null
  const v6Cad = v6Context?.cadence && typeof v6Context.cadence === 'object' ? v6Context.cadence : null
  const v6Staging = Array.isArray(v6Context?.recentStaging) ? v6Context.recentStaging.slice(0, 2) : []
  const v6FocusLines = []
  if (v6Dec?.task) {
    v6FocusLines.push(`- 刚申报正事：【${cleanLine(v6Dec.category || '推进', 20)}】${cleanLine(v6Dec.task, 120)}${v6Dec.blocker ? `（卡点：${cleanLine(v6Dec.blocker, 80)}）` : ''}`)
  }
  if (v6Cad?.active && v6Cad?.knowledgeAnchor?.claim) {
    v6FocusLines.push(`- 5m 知识锚点（第${v6Cad.round || 1}轮）：${cleanLine(v6Cad.knowledgeAnchor.claim, 110)}｜追问：${cleanLine(v6Cad.knowledgeAnchor.question || '', 90)}`)
  } else if (v6Cad?.active && v6Cad?.target) {
    v6FocusLines.push(`- 当前 5m 节拍靶子（第${v6Cad.round || 1}轮）：${cleanLine(v6Cad.target, 110)}`)
  }
  for (const stg of v6Staging) {
    const t = cleanLine(typeof stg === 'string' ? stg : stg?.text || '', 90)
    if (t) v6FocusLines.push(`- 近期临时笔记：${t}`)
  }
  const setting = dedupeSettingLines(settingLines(settingText || DEFAULT_GEMINI_SETTING, 8), 3)
  const frontLabel = cleanLine(phone?.label || phone?.app || '当前桌面/未知界面', 40)
  const frontMin = Math.max(0, Math.round(Number(phone?.minutes) || 0))
  const screenExcerpt = cleanLine(phone?.screenText || '', 200)
  const feed = sisterFeed && typeof sisterFeed === 'object' ? sisterFeed : null
  const feedQuizzes = Array.isArray(feed?.quizzes) ? feed.quizzes.slice(0, 2) : []
  const feedExp = Array.isArray(feed?.experiences) ? feed.experiences.slice(0, 1) : []
  const feedNotes = Array.isArray(feed?.notes) ? feed.notes.slice(0, 1) : []

  if (targetMode === 'text') {
    const textLines = [
      '【限时文本议事窗（15分钟到期自动回严控）】',
      '定位（Gemini 文本模式衔接与 MCP 沉淀剧本）：只用于 3 件事——① 战略战局与长期主线规划；② 长文/链接/错题结构化拆解；③ 调 MCP 落库与导出。严禁变成长文闲聊或方法论自嗨！',
      `【值班部门：${dept.label} → ${dept.nextLabel}】${dept.sopHint}`,
      ...(dept.redFlagAlert ? [`- 🚨 红旗防骗预警：${dept.redFlagAlert}`] : []),
      ...(dept.mainlineAlert ? [`- ⚠️ 主航道提醒：${dept.mainlineAlert}`] : []),
      ...(v6FocusLines.length ? ['', '【当下靶子与 5m 锚点】', ...v6FocusLines] : []),
      ...(customText ? ['', '【用户即时投喂素材】', customText] : []),
      '',
      '【现场素材摘要】',
      `- 考点锚点：${cleanLine(anchor?.topic || '综合复盘', 48)} — ${cleanLine(anchor?.prompt || '', 150)}`,
      ...feedQuizzes.map((q) => `- 刷题/错题（${q.topic}）：${q.prompt}${q.mistake ? ` [${q.mistake}]` : ''}`),
      ...feedExp.map((e) => `- 近期经历：${e}`),
      ...feedNotes.map((n) => `- 笔记线索：${n}`),
      ...(recap?.summary ? [`- 刚才 Live 复盘：${cleanLine(recap.summary, 140)}`] : []),
      '',
      '【MCP 落库动作】优先调 `dafeiyu_today` / `dafeiyu_war_room` 对齐战局；定下结论后用 `dafeiyu_push_cards`、`dafeiyu_add_checkpoints` 或 `dafeiyu_submit_receipt` 写回；完毕立刻提示点回「Live 严控态」。',
    ]
    return textLines.join('\n').slice(0, 2800)
  }

  if (tierKey === 'L0') {
    const l0Lines = [
      '【L0 刷题后零压休息模式（Thinking Gym OS）】',
      tierObj.paceRule,
      ...(dept.redFlagAlert ? [`- 🚨 红旗防骗预警（即便休息也须先停手）：${dept.redFlagAlert}`] : []),
      ...(customText ? ['', '【随手材料（聊得动就用「③ 变更要素预测结果」猜 1 句，不想聊直接歇着）】', customText] : []),
      '',
      '二选一：① 说想歇着就回复“收到，先安心歇着”并安静；② 想解闷就挑上面 1 条或生活趣事按变更 1 个要素猜后续，严禁催任务或掏错题。',
      ...(feedExp.length ? [`近期引子：${feedExp[0]}`] : []),
    ]
    return l0Lines.join('\n').slice(0, 2800)
  }

  const sceneFlags = [
    phone?.mediaPlaying ? '正在播放音频' : '',
    phone?.headsetConnected ? '已戴耳机' : '',
    phone?.fun ? '停留在娱乐区' : '',
    phone?.screenShareLikely ? '已开启共享屏幕，可盯盘施压' : '',
    reason === 'live_early_bailout' ? '刚才不足45s秒退，现强制拉回' : '',
    reason === 'always_on_keeper' ? '常驻 Live 护航态' : '',
    reason === 'live_reengage' ? '中途退出未交复盘，已拉回' : '',
    reason === 'gaze_ignite_under_lock' ? '保护锁窗内闲置空转' : '',
  ].filter(Boolean)

  const lines = [
    '【禁聊体系死命令】',
    '严禁聊方法论、情绪安慰或自建体系！读完只回「收到，直接开始」，每次仅说 1–2 句口语直接出招。',
    '【模态铁律】默认处于严控语音 Live 态：非查长文、战略复盘或导备份禁止退回文字；需整理时限开 15 分钟文本议事窗，到期自动回严控。',
    '',
    `【本轮指令 · ${tierObj.title} × 骰${face.face}「${face.name}」× ${dept.label}】`,
    `- 节奏与手术刀（${scalpel.name}）：${scalpel.rule}（${tierObj.paceRule}）`,
    `- 部门边界（下跳 ${dept.nextLabel}）：${dept.sopHint}`,
    `- 切入抓手：${face.ask}`,
    ...(dept.redFlagAlert ? [`- 🚨 红旗防骗预警：${dept.redFlagAlert}`] : []),
    ...(dept.mainlineAlert ? [`- ⚠️ 主航道提醒：${dept.mainlineAlert}`] : []),
    ...(setting.length ? ['- 个人补充底线：' + setting.join('；')] : []),
    ...(v6FocusLines.length ? ['', '【当下已申报靶子与 5m 知识锚点（第一优先级）】', ...v6FocusLines] : []),
    ...(customText ? ['', '【用户即时投喂素材（第一优先级靶子）】', customText] : []),
    '',
    '【现场与屏幕】',
    `- 前台：${frontLabel}${frontMin > 0 ? `（${frontMin}m）` : ''}${sceneFlags.length ? ` ｜ ${sceneFlags.join('；')}` : ''}`,
    ...(screenExcerpt ? [`- 屏幕摘录：${screenExcerpt}`] : []),
    wantScreenShare
      ? '- 盯盘规则：让他开启「共享屏幕」或摄像头；见摸鱼/发呆当场打断施压，没纸笔直接口头降维考。'
      : '- 现场规则：看不清屏幕就先追问 1 句具体在看什么，不准猜着夸。',
    '',
    '【真实知识弹药】',
    `- 靶子（${cleanLine(anchor?.sourceLabel || anchor?.anchorSource || '高频题池', 32)} · ${cleanLine(anchor?.topic || '判断推理口头抽考', 56)}）：${cleanLine(anchor?.prompt || '用 15 秒拆出“加强论证”里排他对比与解释原因的区别。', 220)}`,
    `- 判分底牌：${cleanLine(anchor?.answerKey || '答对核心条件或举出 1 个准确反例才算过。', 160)}`,
  ]

  const extraSnippets = (Array.isArray(vaultSnippets) ? vaultSnippets : [])
    .map((x) => cleanLine(typeof x === 'string' ? x : (x?.title ? `${x.title}: ${x.snippet || x.summary || ''}` : ''), 100))
    .filter(Boolean)
    .slice(0, 2)
  const commitList = (Array.isArray(commitments) ? commitments : [])
    .map((c) => cleanLine(c, 80))
    .filter(Boolean)
    .slice(0, 2)
  if (feedQuizzes.length || feedExp.length || extraSnippets.length || commitList.length || recap?.summary) {
    lines.push('', '【双鱼实时喂料（仅供参考，勿复述）】')
    for (const q of feedQuizzes) lines.push(`- 刷题（${q.topic}）：${q.prompt}${q.mistake ? ` [${q.mistake}]` : ''}`)
    for (const ex of feedExp) lines.push(`- 经历：${ex}`)
    if (extraSnippets.length) lines.push('- 笔记：' + extraSnippets.join(' | '))
    if (commitList.length) lines.push('- 待兑现：' + commitList.join('；'))
    if (recap?.summary) lines.push(`- 上轮复盘：${cleanLine(recap.summary, 100)}${recap.next ? ` → ${cleanLine(recap.next, 60)}` : ''}`)
  }

  if (bridge) {
    lines.push(
      '',
      '【MCP 工具】开聊先调 `dafeiyu_today` 核对今天账本；拍板后用 `dafeiyu_add_checkpoints` 或 `dafeiyu_submit_receipt`（问满 2 题再判过）。',
    )
  }

  lines.push(
    '',
    '【推进与收口】30 秒内念/贴眼前材料开考，敷衍即打回；收口吐 1 句 `【记忆增量】触发 -> 结论` 并按以下格式交回执：',
    RECEIPT_FORMAT,
  )

  return lines.join('\n').slice(0, 2800)
}

/**
 * 纯函数评估大肥鱼 × Gemini Live 总调度状态。
 */
export function evaluateLiveCore({
  now = Date.now(),
  state = null,
  config = null,
  phone = null,
  arbiter = null,
  planModal = null,
  mealOrQuiet = false,
  inGemini = false,
  runningQuiz = false,
  recentQuizAnswers = 0,
  fgTier = 'other',
  bankState = null,
  questionBank = [],
  reviewCards = [],
  recentQuizzes = [],
  experiences = [],
  horizons = null,
  vault = null,
  vaultSnippets = [],
  settingText = '',
  commitments = [],
  recap = null,
  bridge = false,
  modeHint = '',
  diceHint = 0,
  targetMode = '',
  customFeed = '',
  scalpelHint = '',
  hasTodayPlan = true,
  runningBout = false,
  lastLiveDurationSec = 0,
  v6Context = null,
  planModalityStrict = false,
  force = false,
  rng = Math.random,
} = {}) {
    const ts = Math.max(0, Number(now) || Date.now())
    const tzName = zoneOr(config?.timeZone || 'Asia/Shanghai')
    const st = normalizeLiveState(state)
    const liveCheckRes = isLiveSignalsSatisfied(phone?.liveSignals, st.liveCheckMode, Boolean(phone?.geminiVoiceActive))
    const voiceActiveNow = liveCheckRes.online
    const voiceOnlyMissingVisual = Boolean(liveCheckRes.voiceOnlyMissingVisual)
    const explicitDropAgoMs = Math.max(0, Number(phone?.liveDroppedAgoMs) || 0)
    const inferredDropAgoMs = (!voiceActiveNow && st.lastVoiceActiveAt > 0) ? Math.max(0, ts - st.lastVoiceActiveAt) : 0
    const dropAgoMs = explicitDropAgoMs > 0 ? explicitDropAgoMs : inferredDropAgoMs
    const resolvedTargetMode = targetMode === 'text' ? 'text' : (targetMode === 'live' ? 'live' : 'live')
    const dayKeyNow = zoneYmd(ts, tzName)
    const continuity = trackLiveContinuity(st, {
      now: ts,
      day: dayKeyNow,
      liveOnlineNow: voiceActiveNow,
    })
    const quotaNow = updateLiveTextQuota(st, {
      now: ts,
      day: dayKeyNow,
      liveOnlineNow: voiceActiveNow,
      liveMutedOrIdleSuspect: Boolean(liveCheckRes.liveMutedOrIdleSuspect),
      inGeminiTextNow: Boolean(inGemini && !voiceActiveNow),
      textGraceActive: st.textGraceUntil > ts,
    })

    const nextBase = {
      ...st,
      ...continuity,
      liveQuotaDay: quotaNow.liveQuotaDay,
      liveEarnedSecToday: quotaNow.liveEarnedSecToday,
      liveTextSpentSecToday: quotaNow.liveTextSpentSecToday,
      lastQuotaTickAt: quotaNow.lastQuotaTickAt,
      ...(quotaNow.quotaExhausted ? { textGraceUntil: 0, preferredMode: 'live' } : {}),
      lastVoiceActiveAt: voiceActiveNow ? ts : st.lastVoiceActiveAt,
      receiptSinceLastLive: voiceActiveNow ? false : st.receiptSinceLastLive,
    }

    const yieldWith = (reason, phase, patchState = null) => ({
      triggered: false,
      action: 'yield',
      reason,
      phase,
      urgent: false,
      voiceOnly: false,
      playChime: false,
      directLive: false,
      targetMode: st.textGraceUntil > ts ? 'text' : 'live',
      energyTier: st.energyTier,
      feedPreview: st.lastFeedPreview || null,
      dice: null,
      anchor: null,
      voiceLine: '',
      topic: '',
      brief: '',
      autoClickLive: false,
      requestScreenShare: false,
      pullMode: 'instant',
      nextState: {
        ...nextBase,
        ...(patchState && typeof patchState === 'object' ? patchState : {}),
        lastPhase: phase,
        lastReason: reason,
      },
    })

    if (!force) {
      if (!st.enabled || config?.control === false) return yieldWith('disabled', 'disabled')
      if (arbiter?.priority === 'P0' || config?.emergencyActive) return yieldWith('emergency', 'yielded_emergency')
      if (arbiter?.priority === 'P1') return yieldWith('sleeping', 'yielded_night')
      if (arbiter?.priority === 'P1.2') return yieldWith('break', 'yielded_break')
      const modalShownAt = Math.max(0, Number(planModal?.shownAt) || 0)
      const modalStale = modalShownAt > 0 && ts - modalShownAt >= 10 * 60_000
      if (planModal?.active && !modalStale) return yieldWith('plan_modal_priority', 'yielded_plan_modal')
      if (mealOrQuiet) return yieldWith('meal_or_quiet', 'standby')
      const inTextGrace = st.textGraceUntil > ts && (st.preferredMode === 'text' || (inGemini && !voiceActiveNow))
      const effectiveAlwaysOn = Boolean(st.alwaysOnLive || planModalityStrict)
      if (voiceActiveNow) return yieldWith('live_running', 'live_active')
      if (inTextGrace) return yieldWith('text_mode_grace', 'text_mode')
      if (inGemini && !effectiveAlwaysOn) return yieldWith('live_running', 'live_active')
      if (inGemini && effectiveAlwaysOn && !st.keeperStrict) return yieldWith('live_running', 'live_active')
      if (inGemini && effectiveAlwaysOn && st.keeperStrict && st.lastIgniteAt > 0 && ts - st.lastIgniteAt < 20_000) {
        return yieldWith('live_running', 'live_active')
      }
    if (phone?.screenOn === false) {
      const canHeadsetKeepalive = Boolean(
        st.alwaysOnLive &&
        st.headsetKeepalive &&
        phone?.headsetConnected &&
        !voiceActiveNow &&
        st.lastVoiceActiveAt > 0 &&
        st.lastVoiceActiveAt > st.lastVoiceDropHandledAt &&
        dropAgoMs >= 20_000 &&
        dropAgoMs <= LIVE_CORE_DEFAULTS.reengageMaxDropMs &&
        (st.lastIgniteAt <= 0 || ts - st.lastIgniteAt >= 45_000),
      )
      if (canHeadsetKeepalive) {
        const res = buildTriggeredResult({
          ts,
          nextBase,
          reason: 'headset_live_dropped',
          action: 'voice_nudge',
          urgent: true,
          voiceOnly: true,
          playChime: true,
          targetMode: 'live',
          bankState,
          questionBank,
          reviewCards,
          recentQuizzes,
          experiences,
          horizons,
          vault,
          vaultSnippets,
          settingText,
          phone,
          commitments,
          recap,
          bridge,
          modeHint,
          diceHint,
          customFeed,
          scalpelHint,
          arbiter,
          hasTodayPlan,
          runningBout,
          v6Context,
          rng,
        })
        return res
      }
      const hmNow = zoneHm(ts, config?.timeZone || 'Asia/Shanghai')
      const hhNow = Number(hmNow.slice(0, 2)) || 0
      const awakeDaytime = hhNow >= 8 && hhNow < 22
      const pulseGapMs = st.pulseIntervalMin > 0 ? st.pulseIntervalMin * 60_000 : 0
      const lastAcousticRef = Math.max(st.lastPulseAt, st.lastVoiceActiveAt, st.lastIgniteAt)
      const canAcousticPulse = Boolean(
        pulseGapMs > 0 &&
        awakeDaytime &&
        st.energyTier !== 'L0' &&
        (lastAcousticRef <= 0 || ts - lastAcousticRef >= pulseGapMs),
      )
      if (canAcousticPulse) {
        return buildTriggeredResult({
          ts,
          nextBase,
          reason: 'pulse_super_downclock',
          action: 'acoustic_pulse',
          urgent: true,
          voiceOnly: true,
          playChime: true,
          targetMode: 'live',
          bankState,
          questionBank,
          reviewCards,
          recentQuizzes,
          experiences,
          horizons,
          vault,
          vaultSnippets,
          settingText,
          phone,
          commitments,
          recap,
          bridge,
          modeHint,
          diceHint,
          customFeed,
          scalpelHint,
          arbiter,
          hasTodayPlan,
          runningBout,
          v6Context,
          rng,
        })
      }
      return yieldWith('screen_off', 'standby')
    }

    const quizCount = Math.max(0, Number(recentQuizAnswers) || 0)
    if (quizCount >= LIVE_CORE_DEFAULTS.quizReliefThreshold && st.mutedUntil <= ts) {
      return yieldWith('quiz_relief_valve', 'yielded_quiz_relief', {
        mutedUntil: ts + LIVE_CORE_DEFAULTS.muteDurationMs,
        quizReliefCount: st.quizReliefCount + 1,
        lastQuizReliefAt: ts,
      })
    }

    const fgTierNorm = String(fgTier || '').trim().toLowerCase()
    const idleMin = Math.max(0, Number(phone?.minutes) || 0)
    const mediaPlaying = Boolean(phone?.mediaPlaying)
    const mediaOnlyDrift = mediaPlaying && fgTierNorm !== 'work'
    const activeStudyOrQuiz = Boolean(runningQuiz) || (fgTierNorm === 'work' && idleMin < 10 && !mediaOnlyDrift && !phone?.fun)
    if (activeStudyOrQuiz) return yieldWith('active_study_or_quiz', 'yielded_studying')

    if (st.mutedUntil > ts || Number(config?.muteUntil) > ts) return yieldWith('muted', 'muted')

    const effectiveAlwaysOnNow = Boolean(st.alwaysOnLive || planModalityStrict)
    const liveDurSec = Math.max(0, Number(phone?.lastLiveDurationSec ?? lastLiveDurationSec) || 0)
    const minDropForBailout = st.keeperStrict ? LIVE_CORE_DEFAULTS.strictReengageMinDropMs : LIVE_CORE_DEFAULTS.reengageMinDropMs
    const isDroppedToText = Boolean(
      st.energyTier !== 'L0' &&
      effectiveAlwaysOnNow &&
      st.keeperStrict &&
      inGemini &&
      !voiceActiveNow &&
      !voiceOnlyMissingVisual &&
      !(st.textGraceUntil > ts) &&
      (st.lastVoiceActiveAt > 0 ? dropAgoMs >= minDropForBailout : true),
    )
    const isMissingVisual = Boolean(
      st.energyTier !== 'L0' &&
      effectiveAlwaysOnNow &&
      st.keeperStrict &&
      voiceOnlyMissingVisual &&
      !(st.textGraceUntil > ts) &&
      (st.lastVoiceActiveAt > 0 ? dropAgoMs >= minDropForBailout : true),
    )
    const isEarlyBailout = Boolean(
      !isDroppedToText &&
      !isMissingVisual &&
      st.energyTier !== 'L0' &&
      effectiveAlwaysOnNow &&
      st.autoReengage &&
      st.lastVoiceActiveAt > 0 &&
      st.lastVoiceActiveAt > st.lastVoiceDropHandledAt &&
      !voiceActiveNow &&
      !st.receiptSinceLastLive &&
      liveDurSec > 0 &&
      liveDurSec < LIVE_CORE_DEFAULTS.earlyBailoutSec &&
      dropAgoMs >= minDropForBailout &&
      dropAgoMs <= LIVE_CORE_DEFAULTS.reengageMaxDropMs,
    )

    const canReengage = Boolean(
      !isDroppedToText &&
      !isMissingVisual &&
      !isEarlyBailout &&
      st.autoReengage &&
      st.lastVoiceActiveAt > 0 &&
      st.lastVoiceActiveAt > st.lastVoiceDropHandledAt &&
      !voiceActiveNow &&
      !st.receiptSinceLastLive &&
      dropAgoMs >= (effectiveAlwaysOnNow && st.keeperStrict ? LIVE_CORE_DEFAULTS.strictReengageMinDropMs : LIVE_CORE_DEFAULTS.reengageMinDropMs) &&
      dropAgoMs <= LIVE_CORE_DEFAULTS.reengageMaxDropMs,
    )

    const keeperCooldownMs = effectiveAlwaysOnNow
      ? (st.keeperStrict ? LIVE_CORE_DEFAULTS.strictAutoCooldownMs : Math.min(st.autoCooldownMs, 120_000))
      : st.autoCooldownMs
    if (!isDroppedToText && !isMissingVisual && !canReengage && !isEarlyBailout && st.lastIgniteAt > 0 && ts - st.lastIgniteAt < keeperCooldownMs) {
      return yieldWith('cooldown', 'standby')
    }

    let triggerReason = ''
    if (isMissingVisual) {
      triggerReason = 'live_missing_visual'
    } else if (isDroppedToText) {
      triggerReason = 'live_dropped_to_text'
    } else if (isEarlyBailout) {
      triggerReason = 'live_early_bailout'
    } else if (canReengage) {
      triggerReason = 'live_reengage'
    } else if (
      (arbiter?.priority === 'P4' || arbiter?.source === 'DAY_WORK_WALL' || arbiter?.source === 'BOUT_STRICT') &&
      (idleMin >= LIVE_CORE_DEFAULTS.idleTriggerMin || mediaPlaying || phone?.fun || ['fun', 'game', 'other'].includes(fgTierNorm))
    ) {
      triggerReason = 'gaze_ignite_under_lock'
    } else if (
      phone?.fun ||
      (mediaPlaying && idleMin >= LIVE_CORE_DEFAULTS.musicTriggerMin) ||
      (phone?.headsetConnected && idleMin >= 2) ||
      (['fun', 'game', 'other'].includes(fgTierNorm) && idleMin >= LIVE_CORE_DEFAULTS.idleTriggerMin)
    ) {
      triggerReason = 'dice_spark_live'
    } else if (effectiveAlwaysOnNow && st.energyTier !== 'L0') {
      triggerReason = 'always_on_keeper'
    }

    if (!triggerReason) return yieldWith('standby', 'standby')

    const urgent = triggerReason === 'live_early_bailout' ||
      triggerReason === 'live_dropped_to_text' ||
      triggerReason === 'live_missing_visual' ||
      (triggerReason === 'always_on_keeper' && Boolean(st.keeperStrict)) ||
      (triggerReason === 'live_reengage' && Boolean(effectiveAlwaysOnNow && st.keeperStrict))

    return buildTriggeredResult({
      ts,
      nextBase,
      reason: triggerReason,
      action: (triggerReason === 'live_reengage' || triggerReason === 'live_early_bailout' || triggerReason === 'live_dropped_to_text' || triggerReason === 'live_missing_visual') ? 'reengage' : 'ignite',
      urgent,
      playChime: Boolean(
        triggerReason === 'live_early_bailout' ||
        triggerReason === 'live_dropped_to_text' ||
        triggerReason === 'live_missing_visual' ||
        (st.pulseIntervalMin > 0 && (triggerReason === 'always_on_keeper' || triggerReason === 'gaze_ignite_under_lock' || triggerReason === 'live_reengage')),
      ),
      targetMode: 'live',
      bankState,
      questionBank,
      reviewCards,
      recentQuizzes,
      experiences,
      horizons,
      vault,
      vaultSnippets,
      settingText,
      phone,
      commitments,
      recap,
      bridge,
      modeHint,
      diceHint,
      customFeed,
      scalpelHint,
      arbiter,
      hasTodayPlan,
      runningBout,
      v6Context,
      rng,
    })
  }

  return buildTriggeredResult({
    ts,
    nextBase,
    reason: resolvedTargetMode === 'text' ? 'switch_to_text' : 'manual_dice_roll',
    action: 'roll_dice',
    urgent: resolvedTargetMode === 'live' && Boolean(st.alwaysOnLive && st.keeperStrict),
    targetMode: resolvedTargetMode,
    bankState,
    questionBank,
    reviewCards,
    recentQuizzes,
    experiences,
    horizons,
    vault,
    vaultSnippets,
    settingText,
    phone,
    commitments,
    recap,
    bridge,
    modeHint,
    diceHint,
    customFeed,
    scalpelHint,
    arbiter,
    hasTodayPlan,
    runningBout,
    v6Context,
    rng,
  })
}

function buildTriggeredResult({
  ts,
  nextBase,
  reason,
  action,
  urgent = false,
  voiceOnly = false,
  playChime = false,
  targetMode = 'live',
  bankState,
  questionBank,
  reviewCards,
  recentQuizzes = [],
  experiences = [],
  horizons,
  vault,
  vaultSnippets,
  settingText,
  phone,
  commitments,
  recap,
  bridge,
  modeHint,
  diceHint,
  customFeed = '',
  scalpelHint = '',
  arbiter = null,
  hasTodayPlan = true,
  runningBout = false,
  v6Context = null,
  rng,
}) {
  const mergedSnippets = [
    ...(Array.isArray(vaultSnippets) ? vaultSnippets : []),
    ...(Array.isArray(vault?.recent) ? vault.recent : []),
  ]
  const candidates = collectAnchorCandidates({
    bankState,
    questionBank,
    reviewCards,
    horizons,
    vault,
    vaultSnippets: mergedSnippets,
    now: ts,
  })
  const anchor = pickWeightedCandidate(candidates, nextBase.recentAnchorIds, rng)
  const dice = pickDiceFace({
    diceHint,
    modeHint,
    recentDice: nextBase.recentDice,
    rng,
    reason,
  })
  const sisterFeed = buildSisterFeed({
    bankState,
    questionBank,
    reviewCards,
    recentQuizzes,
    experiences,
    vaultSnippets: mergedSnippets,
    commitments,
    phone,
  })
  const department = resolveLiveDepartmentFlow({
    customFeed,
    dice,
    anchor,
    energyTier: nextBase.energyTier,
    arbiter,
    hasTodayPlan,
    runningBout,
    reason: modeHint || reason,
  })
  const brief = buildLiveCoreBrief({
    dice,
    anchor,
    settingText,
    phone,
    vaultSnippets: mergedSnippets,
    commitments,
    recap,
    bridge,
    wantScreenShare: targetMode !== 'text' && nextBase.wantScreenShare,
    reason,
    targetMode,
    sisterFeed,
    energyTier: nextBase.energyTier,
    customFeed,
    scalpelHint,
    department,
    v6Context,
  })
  const dualTrackNext = pickDualTrackNextStep({
    horizons,
    wrongQuestions: sisterFeed?.quizzes || [],
    reviewCards,
    vaultRecent: mergedSnippets,
  })
  const v6TaskHint = !customFeed && v6Context?.activeDeclaration?.task
    ? cleanLine(v6Context.activeDeclaration.task, 38)
    : ''
  const v6AnchorClaim = !customFeed && v6Context?.cadence?.active && v6Context?.cadence?.knowledgeAnchor?.claim
    ? cleanLine(v6Context.cadence.knowledgeAnchor.claim, 38)
    : ''
  const shortAsk = cleanLine(v6AnchorClaim || anchor?.prompt || dice.ask, 64)
  const voiceLine = reason === 'pulse_super_downclock'
    ? dualTrackNext.voiceCue
    : (reason === 'headset_live_dropped'
        ? '耳机里的 Gemini Live 刚才断了，别滑进发呆，按一下耳机或亮屏点回到 Live 继续聊'
        : (targetMode === 'text'
            ? '已切至 Gemini 文本模式并带上双鱼素材，直接粘贴发消息调 MCP 沉淀'
            : (reason === 'live_missing_visual'
                ? '当前检查模式要求打开录屏或摄像头，仅语音不算达标，正在补开画面'
                : (reason === 'live_dropped_to_text'
                    ? `你退回 Gemini 文字页了，文字页不算 Live 在线，${v6TaskHint ? `立刻点回 Live 继续「${v6TaskHint}」` : '立刻点回 Live 继续通话'}`
                    : (reason === 'live_early_bailout'
                        ? `刚才进 Live 秒退了，${v6TaskHint ? `继续刚才的「${v6TaskHint}」` : `回来看屏直接接招：${cleanLine(dice.ask, 48)}`}`
                        : (reason === 'live_reengage'
                            ? `刚才连麦断了，别直接散掉，${v6TaskHint ? `回 Live 咬住「${v6TaskHint}」` : `回 Live 接一句：${cleanLine(dice.ask, 54)}`}`
                            : (v6TaskHint && reason === 'always_on_keeper'
                                ? `常驻 Live 护航：继续推进「${v6TaskHint}」，直接开说`
                                : `骰${dice.face}${dice.name}。${shortAsk}`)))))))
  const topic = targetMode === 'text'
    ? `文本沉淀：${cleanLine(v6TaskHint || anchor?.topic || '双鱼喂料与 MCP 落库', 40)}`
    : (reason === 'pulse_super_downclock'
        ? `5m 声学节拍：${cleanLine(dualTrackNext.microTask, 40)}`
        : (reason === 'headset_live_dropped'
            ? '息屏耳机 Live 掉线唤醒'
            : (reason === 'live_missing_visual'
                ? '仅语音未达标 · 自动补开录屏/摄像头'
                : (reason === 'live_dropped_to_text'
                    ? `文字页防退·回 Live：${cleanLine(v6TaskHint || '保持长连', 36)}`
                    : `骰${dice.face}·${dice.name}：${cleanLine(v6TaskHint || anchor?.topic || '高密度拆题', 40)}`))))
  const autoClickLive = !voiceOnly && targetMode !== 'text'
  const directLive = autoClickLive && ['always_on_keeper', 'live_early_bailout', 'live_dropped_to_text', 'live_missing_visual', 'headset_live_dropped', 'live_reengage'].includes(reason)
  const requestScreenShare = !voiceOnly && targetMode !== 'text' && (
    nextBase.liveCheckMode === 'screen_share_required' ||
    (nextBase.liveCheckMode !== 'camera_required' && Boolean(nextBase.wantScreenShare))
  )
  const requestCamera = !voiceOnly && targetMode !== 'text' && (
    nextBase.liveCheckMode === 'camera_required' || Boolean(nextBase.wantCamera)
  )
  const payload = {
    id: `live-${ts.toString(36)}-${dice.face}`,
    at: ts,
    reason,
    action,
    urgent: Boolean(urgent),
    voiceOnly: Boolean(voiceOnly),
    playChime: Boolean(playChime),
    directLive,
    targetMode,
    energyTier: nextBase.energyTier,
    department,
    dualTrackNext,
    dice,
    anchorId: anchor?.id || '',
    anchorSource: anchor?.anchorSource || 'exam_pool',
    topic,
    voiceLine,
    brief,
    feedPreview: sisterFeed,
    autoClickLive,
    requestScreenShare,
    requestCamera,
    pullMode: 'instant',
  }
  const nextPhase = voiceOnly ? 'voice_nudge' : (targetMode === 'text' ? 'text_mode' : 'ignited')
  const nextState = {
    ...nextBase,
    lastIgniteAt: ts,
    lastPulseAt: reason === 'pulse_super_downclock' ? ts : nextBase.lastPulseAt,
    lastVoiceDropHandledAt: (reason === 'live_reengage' || reason === 'live_early_bailout' || reason === 'live_dropped_to_text' || reason === 'live_missing_visual' || reason === 'headset_live_dropped')
      ? ts
      : nextBase.lastVoiceDropHandledAt,
    earlyBailoutCount: (reason === 'live_early_bailout' || reason === 'live_dropped_to_text') ? (nextBase.earlyBailoutCount + 1) : nextBase.earlyBailoutCount,
    lastFeedPreview: sisterFeed,
    lastDepartment: department,
    recentAnchorIds: cleanIdList([...nextBase.recentAnchorIds, anchor?.id], LIVE_CORE_DEFAULTS.recentMax),
    recentDice: cleanDiceList([...nextBase.recentDice, dice.face], 3),
    lastPhase: nextPhase,
    lastReason: reason,
    lastPayload: payload,
  }
  return {
    triggered: true,
    action,
    reason,
    phase: nextPhase,
    urgent: Boolean(urgent),
    voiceOnly: Boolean(voiceOnly),
    playChime: Boolean(playChime),
    directLive,
    targetMode,
    energyTier: nextBase.energyTier,
    department,
    dualTrackNext,
    dice,
    anchor,
    feedPreview: sisterFeed,
    voiceLine,
    topic,
    brief,
    autoClickLive,
    requestScreenShare,
    requestCamera,
    pullMode: 'instant',
    payload,
    nextState,
  }
}

export function reasonLabelOf(reason) {
  const key = String(reason || '').trim()
  return LIVE_REASON_LABELS[key] || key || '未知状态'
}

function normalizeHistoryEntry(entry, idx, tzName) {
  if (!entry || typeof entry !== 'object') return null
  const st = String(entry.state || '').trim()
  const at = Math.max(0, Number(entry.at) || 0)
  if (!at) return null
  const hm = zoneHm(at, tzName)

  if (st === 'live-core-ignite') {
    const face = Number(entry.diceFace) || 0
    const diceObj = face >= 1 && face <= 6 ? LIVE_DICE_FACES[face - 1] : null
    const reason = String(entry.reason || '')
    const action = String(entry.action || 'ignite')
    return {
      id: `lc-ig-${at}-${idx}`,
      at,
      hm,
      kind: 'ignite',
      badge: action === 'reengage' ? '断线拉回' : (action === 'roll_dice' ? '手动摇骰' : '窥视点火'),
      title: diceObj ? `骰${diceObj.face} · ${diceObj.name}` : 'Gemini Live 点火',
      detail: reasonLabelOf(reason) + (entry.anchorId ? ` · 锚点 ${cleanLine(entry.anchorId, 28)}` : ''),
      diceFace: face,
      reason,
    }
  }

  if (st === 'super-spark') {
    const mode = String(entry.mode || '')
    const src = String(entry.anchorSource || '')
    return {
      id: `lc-sp-${at}-${idx}`,
      at,
      hm,
      kind: 'ignite',
      badge: '火花点火',
      title: src === 'vault' ? '笔记记忆抽考' : '错题/待复习火花',
      detail: mode ? reasonLabelOf(mode) : '后台碎片定时破冰',
      diceFace: 0,
      reason: mode || 'super_spark',
    }
  }

  if (st === 'live-core-yield') {
    const reason = String(entry.reason || '')
    return {
      id: `lc-yd-${at}-${idx}`,
      at,
      hm,
      kind: 'yield',
      badge: '自动让路',
      title: reasonLabelOf(reason),
      detail: entry.phase ? `裁决阶段：${cleanLine(entry.phase, 32)}` : '不抢屏、让给当前正事',
      diceFace: 0,
      reason,
    }
  }

  if (st === 'live-core-mute') {
    const mins = Math.max(1, Number(entry.minutes) || 20)
    return {
      id: `lc-mt-${at}-${idx}`,
      at,
      hm,
      kind: 'mute',
      badge: '静音泄压',
      title: `静音 ${mins} 分钟`,
      detail: '期间暂停自动拉起 Gemini Live',
      diceFace: 0,
      reason: 'manual_mute',
    }
  }

  if (st === 'live-core-relay') {
    const mode = String(entry.mode || 'checkpoint_25m')
    const mins = Math.max(5, Number(entry.minutes) || 25)
    const title = mode === 'quiz_only'
      ? `接力进 ${mins}m 纯刷题舱`
      : (mode === 'recap_only' ? '记录本轮 Live 复盘' : `签下 ${mins}m 微验收点`)
    const detail = cleanLine(entry.next || entry.summary || '已完成本轮 Live 交接', 80)
    return {
      id: `lc-rl-${at}-${idx}`,
      at,
      hm,
      kind: 'relay',
      badge: '接力回流',
      title,
      detail,
      diceFace: 0,
      reason: mode,
    }
  }

  if (st === 'reverse-capsule') {
    const mode = String(entry.mode || 'quiz_only')
    const mins = Math.max(5, Number(entry.minutes) || 20)
    const label = mode === 'gemini_only' ? '只留 Gemini 舱' : (mode === 'quiz_only' ? '纯考公刷题舱' : '定制专注舱')
    return {
      id: `lc-cp-${at}-${idx}`,
      at,
      hm,
      kind: 'capsule',
      badge: '反向单开舱',
      title: `${label} · ${mins} 分钟`,
      detail: '严控白名单护航',
      diceFace: 0,
      reason: `capsule_${mode}`,
    }
  }

  if (st === 'live-core-switch') {
    const mode = String(entry.mode || 'live')
    const reason = String(entry.reason || (mode === 'text' ? 'switch_to_text' : 'switch_to_live'))
    return {
      id: `lc-sw-${at}-${idx}`,
      at,
      hm,
      kind: mode === 'text' ? 'yield' : 'ignite',
      badge: mode === 'text' ? '切文本沉淀' : '切回 Live',
      title: reasonLabelOf(reason),
      detail: mode === 'text' ? '15 分钟 MCP 文本沉淀保护窗已开启' : '强拉回语音 + 实时看屏监督',
      diceFace: 0,
      reason,
    }
  }

  if (st === 'checkpoints-by-ai') {
    const n = Math.max(0, Number(entry.added) || 0)
    if (n <= 0) return null
    return {
      id: `lc-ai-${at}-${idx}`,
      at,
      hm,
      kind: 'relay',
      badge: '写入验收点',
      title: `Gemini 写入 ${n} 个验收点`,
      detail: '已同步至今日时间轴与验收锁',
      diceFace: 0,
      reason: 'checkpoints_by_ai',
    }
  }

  return null
}

/**
 * 格式化结构化运行记录（倒序），支持 all / ignite / yield / relay 过滤。
 */
export function formatLiveCoreHistory(
  ledgerEntries = [],
  { limit = LIVE_CORE_DEFAULTS.historyLimit, filter = 'all', tz = 'Asia/Shanghai' } = {},
) {
  const tzName = zoneOr(tz)
  const normFilter = String(filter || 'all').trim().toLowerCase()
  const maxItems = Math.max(1, Math.min(100, Number(limit) || LIVE_CORE_DEFAULTS.historyLimit))
  const list = Array.isArray(ledgerEntries) ? ledgerEntries : []
  const out = []

  for (let i = 0; i < list.length; i += 1) {
    const item = normalizeHistoryEntry(list[i], i, tzName)
    if (!item) continue
    if (normFilter === 'ignite' && item.kind !== 'ignite') continue
    if (normFilter === 'yield' && item.kind !== 'yield' && item.kind !== 'mute') continue
    if (normFilter === 'relay' && item.kind !== 'relay' && item.kind !== 'capsule') continue
    out.push(item)
  }

  out.sort((a, b) => b.at - a.at)
  return out.slice(0, maxItems)
}

/**
 * 构建极简直观的功能图谱（4 大闭环能力 + P0–P6 零冲突梯子 + 今日计数）。
 */
export function buildLiveCoreAtlas({
  now = Date.now(),
  liveCore = null,
  arbiter = null,
  bridgeHealthy = false,
  capabilities = null,
  todayStats = null,
  bankStats = null,
  planState = null,
  history = [],
  tz = 'Asia/Shanghai',
} = {}) {
  const ts = Math.max(0, Number(now) || Date.now())
  const tzName = zoneOr(tz)
  const todayStr = zoneYmd(ts, tzName)
  const lc = liveCore && typeof liveCore === 'object' ? liveCore : {}
  const hist = Array.isArray(history) ? history : []

  let ignites = 0
  let reengages = 0
  let yields = 0
  let relays = 0
  let capsules = 0
  for (const item of hist) {
    if (!item || typeof item !== 'object') continue
    if (item.kind === 'ignite') {
      ignites += 1
      if (item.reason === 'live_reengage') reengages += 1
    } else if (item.kind === 'yield' || item.kind === 'mute') {
      yields += 1
    } else if (item.kind === 'relay') {
      relays += 1
    } else if (item.kind === 'capsule') {
      capsules += 1
    }
  }

  const dailyHist = bankStats?.stats?.dailyHistory?.[todayStr]
  const quizAnsweredToday = Math.max(
    0,
    Number(
      todayStats?.quizAnsweredToday ??
      bankStats?.todayAnswered ??
      dailyHist?.answered ??
      bankStats?.session?.solved ??
      0,
    ) || 0,
  )
  const liveMinutesToday = Math.max(0, Math.round(Number(todayStats?.liveMinutesToday) || 0))

  const todaySeals = (Array.isArray(planState?.items) ? planState.items : []).filter((s) => s && s.day === todayStr && s.status !== 'waived')
  const phase = String(lc.phase || 'standby')
  const activePrio = String(arbiter?.priority || 'P6')

  const igniteStatus = lc.enabled === false
    ? 'off'
    : (lc.muted
        ? 'yielded'
        : (phase === 'live_active' || phase === 'ignited' || lc.alwaysOnLive
            ? 'active'
            : (phase.startsWith('yielded') || phase === 'text_mode' ? 'yielded' : 'ready')))
  const locksStatus = arbiter?.active ? 'active' : 'ready'
  const planStatus = activePrio === 'P3' ? 'active' : (todaySeals.length > 0 ? 'ready' : 'ready')
  const quizStatus = lc.reason === 'quiz_relief_valve' ? 'yielded' : (quizAnsweredToday > 0 ? 'active' : 'ready')

  const pipeline = [
    {
      step: 1,
      key: 'sense',
      label: '感知现场',
      status: capabilities?.a11y ? 'ready' : 'needs_setup',
    },
    {
      step: 2,
      key: 'dice',
      label: '双鱼喂料',
      status: lc.dice?.face || lc.feedPreview?.quizzes?.length ? 'active' : 'ready',
    },
    {
      step: 3,
      key: 'live',
      label: phase === 'text_mode' ? '文本沉淀' : '官方 Live',
      status: phase === 'live_active' ? 'active' : (bridgeHealthy ? 'ready' : 'fallback'),
    },
    {
      step: 4,
      key: 'relay',
      label: '25m 接力',
      status: relays + capsules > 0 ? 'active' : 'ready',
    },
  ]

  const pillars = [
    {
      id: 'ignite',
      title: '① 常驻护航与双鱼喂料（Always-On Live）',
      tagline: '后台整合设定/错题/近期经历/屏幕摘录，一键灌进官方 Gemini Live',
      triggerRule: lc.alwaysOnLive ? '已开启常驻护航：秒退/断线 15s-45s 严守拉回' : '白天防分心窗空转/听歌/断线未复盘时自动点火',
      yieldRule: '文本沉淀窗/刷题/学习/睡眠/计划模态/连刷 5 题时绝对让路',
      status: igniteStatus,
      statusLabel: igniteStatus === 'active'
        ? (phase === 'live_active' ? 'Live 在线' : (lc.alwaysOnLive ? '常驻护航中' : '已点火'))
        : (phase === 'text_mode' ? '文本沉淀窗' : (igniteStatus === 'yielded' ? '已让路' : (igniteStatus === 'off' ? '已关闭' : '待命中'))),
      metricText: `今日点火 ${ignites} 次 · 拉回 ${reengages} 次 · 拦截秒退 ${Number(lc.earlyBailoutCount) || 0} 次`,
      route: 'live_core',
    },
    {
      id: 'locks',
      title: '② 零冲突锁仲裁（P0–P6 · 6 只手）',
      tagline: '单一裁判裁决优先级，绝无影子锁互相打架',
      triggerRule: '按 P0 急事 > P1 睡眠 > P2 连麦舱 > P3 逾期验收 > P4 专心局/防分心 > P6 余额 裁决',
      yieldRule: '应急通道、电话/短信/支付/导航永不误锁',
      status: locksStatus,
      statusLabel: arbiter?.active ? `${activePrio} 生效中` : '空闲守望',
      metricText: arbiter?.label ? `当前：${cleanLine(arbiter.label, 24)}` : '当前：暂无强锁',
      route: 'locks',
    },
    {
      id: 'plan',
      title: '③ 计划模态与验收锁（25m 接力）',
      tagline: '先定今日计划再启动验收锁；Live 聊完可 1 键签 25m 微验收点',
      triggerRule: '未定计划时温和拉回，到点未交按节点转 P3 验收锁',
      yieldRule: '已过保底或放风/午休时段不打扰',
      status: planStatus,
      statusLabel: activePrio === 'P3' ? 'P3 逾期严锁' : (todaySeals.length > 0 ? `今日 ${todaySeals.length} 个点` : '待立约'),
      metricText: `今日接力 ${relays} 次 · 单开舱 ${capsules} 次`,
      route: 'plan',
    },
    {
      id: 'quiz',
      title: '④ 刷题账本与记忆回流（10 题 5 分）',
      tagline: '刷题挣余额不被旧债吞噬，错题与 FSRS 到期卡自动灌回下次 Live',
      triggerRule: '锁屏刷题或进入 20m 纯刷题舱直接累积正向额度',
      yieldRule: '连刷 5 题自动触发 20m 静音泄压阀',
      status: quizStatus,
      statusLabel: quizStatus === 'yielded' ? '5 题泄压中' : (quizAnsweredToday > 0 ? '正产出中' : '就绪'),
      metricText: `今日刷题 ${quizAnsweredToday} 题 · Live ${liveMinutesToday}m`,
      route: 'bank',
    },
  ]

  const lockLadder = [
    { priority: 'P0', name: '应急通道 & 安全底线', rule: '3m 应急解禁、电话/短信/支付/导航永不锁', active: activePrio === 'P0' },
    { priority: 'P1', name: '睡眠守护 & 放风窗', rule: '23:00–07:00 睡眠锁或午休/合法放风窗（Live 让路）', active: activePrio === 'P1' || activePrio === 'P1.2' },
    { priority: 'P2', name: 'Gemini 连麦共脑舱', rule: '语音/口头考辩专属时段，只放行共脑应用', active: activePrio === 'P2' },
    { priority: 'P3', name: '计划验收逾期严锁', rule: '到点未交保底转严锁（不可花零散余额绕过）', active: activePrio === 'P3' || activePrio === 'P3.5' },
    { priority: 'P4', name: '专心局 & 白天防分心窗', rule: '常规白名单护航；闲逛发呆时自动点火进 Live', active: activePrio === 'P4' },
    { priority: 'P6', name: '余额门槛 & 雷达软提示', rule: '无强锁时的温和余额计量与频率约束', active: activePrio === 'P5' || activePrio === 'P6' },
  ]

  return {
    pipeline,
    pillars,
    lockLadder,
    todayMetrics: {
      ignites,
      reengages,
      yields,
      relays,
      capsules,
      quizAnsweredToday,
      liveMinutesToday,
    },
  }
}
