/**
 * 大肥鱼 V6 主动调度与知识海引擎（ESM 纯模块 · 零重轮询开销）
 *
 * 覆盖双路线核心：
 * 1. 免发版动态时间与严格度框架（scheduler_framework）
 * 2. 统一长期记忆与知识海（剪贴板/分享切片喂鱼、加权随机、18h冷却、FSRS/衰减遗忘清理、储量动效指标）
 * 3. 3刀追问立约工作流 + 【今日契约】剪贴板自动识别入锁
 * 4. 强关联 3x3 九宫格 + 5分钟局严锁后 4 类受限申诉减压阀
 * 5. 《万世铭》长周期碑铭持久化存储
 */

import { mechanicalPerfunctoryGate } from './reply.js'
import { test as jlTest, validate as jlValidate } from './jsonlogic.js'

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

export const DAILY_SILENT_EXAM_DURATION_MIN = 60
export const DAILY_SILENT_EXAM_MIN_START = 7 * 60
export const DAILY_SILENT_EXAM_MAX_START = 22 * 60
export const DAILY_SILENT_EXAM_DEFAULT_START = 12 * 60

export function formatHmMin(minuteOfDay) {
  const m = ((Math.round(Number(minuteOfDay) || 0) % 1440) + 1440) % 1440
  const hh = String(Math.floor(m / 60)).padStart(2, '0')
  const mm = String(m % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

export function validateDailySilentExamStart(rawStart) {
  let startMin = NaN
  if (typeof rawStart === 'number' && Number.isFinite(rawStart)) {
    startMin = Math.round(rawStart)
  } else if (typeof rawStart === 'string') {
    const clean = rawStart.trim()
    if (/^\d{1,4}$/.test(clean)) {
      startMin = Math.round(Number(clean))
    } else {
      const m = clean.match(/^(\d{1,2}):(\d{2})(?:\s*[-~–].*)?$/)
      if (m) {
        const hh = Number(m[1])
        const mm = Number(m[2])
        if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
          startMin = hh * 60 + mm
        }
      }
    }
  }
  if (!Number.isFinite(startMin) || startMin < 0 || startMin >= 1440) {
    return {
      ok: false,
      error: 'invalid-time',
      text: '请输入 07:00–22:00 之间的有效开始时间（如 12:00 或 14:30）。',
    }
  }
  if (startMin < DAILY_SILENT_EXAM_MIN_START || startMin > DAILY_SILENT_EXAM_MAX_START) {
    return {
      ok: false,
      error: 'sleep-window-forbidden',
      text: '每日 1 小时考试静默不可设在深夜睡眠时段（23:00–07:00 / 24 点后），请选择 07:00–22:00 之间的开始时间。',
    }
  }
  const endMin = startMin + DAILY_SILENT_EXAM_DURATION_MIN
  return {
    ok: true,
    startMin,
    endMin,
    window: `${formatHmMin(startMin)}-${formatHmMin(endMin)}`,
  }
}

export const DEFAULT_FRAMEWORK = Object.freeze({
  modalityPreset: 'plan_live_strict',
  liveCheckMode: 'any_live',
  planLiveRequireStrict: true,
  liveAccompanyVerifyMin: 10,
  wakeQuizEnabled: true,
  wakeQuizCooldownMin: 10,
  wakeQuizAntiMashMs: 320,
  liveKeepAliveUnlock: true,
  liveDropGraceSec: 15,
  fiveMinBoutSec: 300,
  strictLockGraceSec: 45,
  planGraceSec: 60,
  planDefaultVerifyType: 'causal_text',
  planAutoKickoffEnabled: true,
  planAdaptiveSplitEnabled: true,
  planLunchFreeWindow: '12:00-14:00',
  planSleepCurfewWindow: '23:00-07:00',
  dailyAppealLimit: 3,
  dailyPhysioRestLimit: 1,
  physioRestMin: 15,
  poolCooldownHours: 18,
  poolGraduateStreak: 2,
  poolDecayDays: 14,
  stubbornGateEnabled: true,
  stubbornCooldownMin: 20,
  autoInscribeWanshiming: false,
  overdoseEnabled: true,
  overdoseContinuousMin: 25,
  overdoseDailyMin: 120,
  overdoseBreakMin: 15,
  blackoutEnabled: true,
  blackoutWindows: Object.freeze([]),
  blackoutAllowGemini: true,
  dailySilentExamEnabled: true,
  dailySilentExamStartMin: DAILY_SILENT_EXAM_DEFAULT_START,
  fragmentedWindows: Object.freeze(['11:30-13:30', '17:30-19:30']),
  deskMoatWindows: Object.freeze(['09:00-11:30', '14:30-17:30', '20:00-22:00']),
})

export const PLAN_VERIFY_TYPES = Object.freeze([
  'causal_text',
  'quiz_10',
  'study_recall',
  'live_accompany',
])

export const STUBBORN_CATEGORIES = Object.freeze([
  '刷题',
  '错题复盘',
  '看课笔记',
  '申论输出',
  '现实杂事',
  '休息回血',
])

const VAGUE_DECLARATION_RE = /^(?:刷题|学习|复习|看书|写题|做题|干活|休息|摸鱼|玩|ok|done|test|随便|不知道|待定|看看|搞一下)$/i

const STARTER_KNOWLEDGE_CARDS = [
  {
    id: 'k-seed-01',
    claim: '削弱论证题中，指出“存在其他同样导致结果的原因（另有他因）”，比单纯质疑样本量更直接削弱因果。',
    isTrue: true,
    correction: '另有他因直接切断 A->B 唯一因果链，是高频最强的削弱项。',
    source: 'quiz',
    weight: 1.25,
    tags: ['判断推理', '逻辑'],
  },
  {
    id: 'k-seed-02',
    claim: '资料分析计算“基期量 = 现期 / (1 + 增长率)”，若增长率小于 5% 绝不可用“现期 × (1 - r)”估算。',
    isTrue: false,
    correction: '|r| <= 5% 时，1/(1+r) ≈ 1 - r 化除为乘误差极小，是考场核心速算技巧。',
    source: 'quiz',
    weight: 1.2,
    tags: ['资料分析', '速算'],
  },
  {
    id: 'k-seed-03',
    claim: '判断推理“必要条件”P 是 Q 的必要条件（只有 P 才 Q），等价于“Q -> P”和“非 P -> 非 Q”。',
    isTrue: true,
    correction: '“只有 P 才 Q”后推前：Q -> P，逆否等价“非 P -> 非 Q”。',
    source: 'quiz',
    weight: 1.15,
    tags: ['判断推理', '翻译'],
  },
  {
    id: 'k-seed-04',
    claim: '生活或选品判断里，只凭当下故事推注意事项比先查 1000 个同类案例基准率更准。',
    isTrue: false,
    correction: '没有样本基准率支撑的故事正反都能讲通；判断必须先锚定外部 Base Rate。',
    source: 'obsidian',
    weight: 1.3,
    tags: ['认知模型', '基准率'],
  },
  {
    id: 'k-seed-05',
    claim: '言语理解转折词“但是/然而”之后一定是文段主旨，不需要核对后文是否仍在举反例。',
    isTrue: false,
    correction: '转折常只是引子或铺垫，“因此/所以/由此可见”或对策句才常居真主旨。',
    source: 'quiz',
    weight: 1.1,
    tags: ['言语理解'],
  },
  {
    id: 'k-seed-06',
    claim: '类比推理先看“逻辑关系（包容/并列/交叉）”，排不掉时再看二级辨析（必然/或然、词性、褒贬）。',
    isTrue: true,
    correction: '先一级逻辑大类，再二级微观属性，严禁上来硬脑补造句。',
    source: 'quiz',
    weight: 1.1,
    tags: ['判断推理', '类比'],
  },
  {
    id: 'k-seed-07',
    claim: '行为经济学双曲贴现中，延迟 D 越大，当下激励价值 V=A/(1+kD) 越接近于零，所以周末结算不如秒级反馈。',
    isTrue: true,
    correction: '分母 1+kD 会迅速稀释远期奖励，即时 0 延迟反馈才是真启动引擎。',
    source: 'obsidian',
    weight: 1.25,
    tags: ['认知模型', '执行'],
  },
  {
    id: 'k-seed-08',
    claim: '资料分析“增长率比大小”可以直接拿“增长量”代替“增长率”比较，因为分子大分数就大。',
    isTrue: false,
    correction: '错！基期差异大时高增长量可能对应极低增长率，必须比较 增长量/基期量。',
    source: 'quiz',
    weight: 1.25,
    tags: ['资料分析'],
  },
  {
    id: 'k-seed-09',
    claim: '申论大作文抓核心分论点，最稳妥的方式是从给定材料的高频词和官方权威批示里直接提炼，而非自己编文艺词。',
    isTrue: true,
    correction: '申论立足材料，贴近材料问题-原因-对策主轴得分最稳。',
    source: 'quiz',
    weight: 1.15,
    tags: ['申论'],
  },
  {
    id: 'k-seed-10',
    claim: '坐桌前突然急着找 AI 梳理体系，大概率是大脑在用“伪讨论”逃避眼前解题的启动痛苦。',
    isTrue: true,
    correction: '这叫桌前逃避位移：把谈体系移到零碎时段，桌前只咬眼前一道具体动作。',
    source: 'obsidian',
    weight: 1.35,
    tags: ['自我察觉', '桌前护城河'],
  },
  {
    id: 'k-seed-11',
    claim: '图推看到封闭区间极多、且出现明显生活化图标（如电话/叶子），第一反应应数对称轴而非部分数/面。',
    isTrue: false,
    correction: '生活化粗线条图形优先看部分数、笔画与封闭面，切忌死盯对称。',
    source: 'quiz',
    weight: 1.15,
    tags: ['图形推理'],
  },
  {
    id: 'k-seed-12',
    claim: '识别别人真实态度不能看口头表态（Cheap Talk），而要看他付出了什么不可逆时间或机会成本（Costly Signal）。',
    isTrue: true,
    correction: '低成本好话零信噪比，真正作数的是高成本投入与风险共担。',
    source: 'obsidian',
    weight: 1.2,
    tags: ['认知模型', '信号'],
  },
  {
    id: 'k-seed-13',
    claim: '混合增长率口诀“整体增长率必然偏向基期量大的一方，且介于两部分增长率之间”。',
    isTrue: true,
    correction: '混合增长率居中但不正中，更靠近基期权重更大的一端。',
    source: 'quiz',
    weight: 1.2,
    tags: ['资料分析'],
  },
  {
    id: 'k-seed-14',
    claim: '定义判断遇到特别长且绕的法条，应该一口气从头背到尾再看选项，否则一定会看漏。',
    isTrue: false,
    correction: '拆主语、客体、方式、目的关键词，边划要件边排除选项效率翻倍。',
    source: 'quiz',
    weight: 1.1,
    tags: ['定义判断'],
  },
  {
    id: 'k-seed-15',
    claim: '在精力降频态，把目标从“必须搞定一整套”强行拆成“只咬下 1 个具体 5 分钟切片”能绕过拖延死机。',
    isTrue: true,
    correction: '大脑排斥的是瞬时高启动功耗，极小确定切口最易跨过 90 秒惯性阈值。',
    source: 'obsidian',
    weight: 1.25,
    tags: ['自我察觉'],
  },
  {
    id: 'k-seed-16',
    claim: '行测“两期比重比较”，只需比较部分增长率 a 与整体增长率 b：若 a > b，则今年比重比去年上升。',
    isTrue: true,
    correction: 'a > b 比重上升，a < b 比重下降，无需完整算出两个比重再相减。',
    source: 'quiz',
    weight: 1.2,
    tags: ['资料分析', '比重'],
  },
]

const SEED_STELES = [
  {
    id: 'stele-foundation-obsidian',
    title: '立实证底律：先查基准率，不作伪闭环',
    date: '2026-11-19',
    stage: '筑基 · 底律',
    epoch: '丙午 · 筑基',
    category: '悟道',
    body: '一切重大判断先查同类大样本基准率与个人真实行为分布，用反事实剃刀只抓唯一卡脖子变量；缺数据时先跑最小采数实验。',
    echo: '区分廉价口头表态与高成本真实投入，不靠堆砌道理自欺。',
    links: ['stele-v6-scheduler', 'stele-live-keeper'],
    starred: true,
    createdAt: '2026-11-19T20:00:00+08:00',
  },
  {
    id: 'stele-live-keeper',
    title: 'Gemini Live 真通话与硬件感知常驻',
    date: '2026-11-24',
    stage: '破壁 · 外脑',
    epoch: '丙午 · 破壁',
    category: '战役',
    body: '用音频通话态、语音麦、摄像头占用与投影副屏直接锁住 Live 在线状态；掉回文字页或秒退时自动语音破冰拉回。',
    echo: '高强度交互靠硬件真实态护航，而非脆弱文字提示。',
    links: ['stele-foundation-obsidian', 'stele-v6-scheduler', 'stele-final-sprint'],
    starred: true,
    createdAt: '2026-11-24T22:00:00+08:00',
  },
  {
    id: 'stele-v6-scheduler',
    title: '固执调度器与 5m 知识节拍大融合',
    date: '2026-11-27',
    stage: '锻刃 · 体系',
    epoch: '丙午 · 锻刃',
    category: '纪元',
    body: '日常刷题/动作必须申报具体内容方纳入体系；每一棒 5 分钟节拍直接挂接知识海真实切口，产出回流临时数据库而非污染长卷。',
    echo: '日常归日常，长卷只留决定航向的星辰坐标。',
    links: ['stele-foundation-obsidian', 'stele-live-keeper', 'stele-final-sprint'],
    starred: true,
    createdAt: '2026-11-27T16:00:00+08:00',
  },
  {
    id: 'stele-final-sprint',
    title: '行测 80+ 决胜主航道',
    date: '2026-11-27',
    stage: '决胜 · 主线',
    epoch: '丙午 · 决胜',
    category: '战役',
    body: '把所有碎片时间与桌前护城河窗聚拢到资料速算、判断推理逻辑链和申论材料对策主干上。',
    echo: '少而精，咬死每日真题交付。',
    links: ['stele-v6-scheduler', 'stele-live-keeper'],
    starred: true,
    createdAt: '2026-11-27T16:10:00+08:00',
  },
]

function clampInt(v, lo, hi, fallback) {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback
}

function cleanStr(v, max = 180) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max)
}

function cleanWindows(list, fallback) {
  const src = Array.isArray(list) ? list : fallback
  const valid = src
    .map((x) => String(x || '').trim())
    .filter((s) => /^\d{1,2}:\d{2}\s*[-~–]\s*\d{1,2}:\d{2}$/.test(s))
    .map((s) => s.replace(/\s*[~–]\s*/, '-').replace(/\s+/g, ''))
  return valid.length ? valid.slice(0, 8) : [...fallback]
}

export function normalizeFramework(raw = {}) {
  const s = raw && typeof raw === 'object' ? raw : {}
  const presetRaw = String(s.modalityPreset || '').trim()
  const modalityPreset = ['rest_l0', 'plan_verify', 'plan_live_strict'].includes(presetRaw)
    ? presetRaw
    : DEFAULT_FRAMEWORK.modalityPreset
  const checkRaw = String(s.liveCheckMode || '').trim().toLowerCase()
  const liveCheckMode = ['any_live', 'visual_live', 'screen_share_required', 'camera_required'].includes(checkRaw)
    ? checkRaw
    : DEFAULT_FRAMEWORK.liveCheckMode
  const verifyRaw = String(s.planDefaultVerifyType || '').trim()
  const planDefaultVerifyType = PLAN_VERIFY_TYPES.includes(verifyRaw)
    ? verifyRaw
    : DEFAULT_FRAMEWORK.planDefaultVerifyType
  const normSingleWin = (val, fb) => {
    const str = String(val || '').trim()
    return /^\d{1,2}:\d{2}\s*[-~–]\s*\d{1,2}:\d{2}$/.test(str)
      ? str.replace(/\s*[~–]\s*/, '-').replace(/\s+/g, '')
      : fb
  }
  return {
    modalityPreset,
    liveCheckMode,
    planLiveRequireStrict: s.planLiveRequireStrict !== undefined ? Boolean(s.planLiveRequireStrict) : (modalityPreset === 'plan_live_strict'),
    liveAccompanyVerifyMin: clampInt(s.liveAccompanyVerifyMin, 3, 60, DEFAULT_FRAMEWORK.liveAccompanyVerifyMin),
    wakeQuizEnabled: s.wakeQuizEnabled !== undefined ? Boolean(s.wakeQuizEnabled) : DEFAULT_FRAMEWORK.wakeQuizEnabled,
    wakeQuizCooldownMin: clampInt(s.wakeQuizCooldownMin, 1, 180, DEFAULT_FRAMEWORK.wakeQuizCooldownMin),
    wakeQuizAntiMashMs: clampInt(s.wakeQuizAntiMashMs, 150, 2000, DEFAULT_FRAMEWORK.wakeQuizAntiMashMs),
    liveKeepAliveUnlock: s.liveKeepAliveUnlock !== undefined ? Boolean(s.liveKeepAliveUnlock) : DEFAULT_FRAMEWORK.liveKeepAliveUnlock,
    liveDropGraceSec: clampInt(s.liveDropGraceSec, 15, 600, DEFAULT_FRAMEWORK.liveDropGraceSec),
    fiveMinBoutSec: clampInt(s.fiveMinBoutSec, 60, 1800, DEFAULT_FRAMEWORK.fiveMinBoutSec),
    strictLockGraceSec: clampInt(s.strictLockGraceSec, 10, 300, DEFAULT_FRAMEWORK.strictLockGraceSec),
    planGraceSec: clampInt(s.planGraceSec, 15, 300, DEFAULT_FRAMEWORK.planGraceSec),
    planDefaultVerifyType,
    planAutoKickoffEnabled: s.planAutoKickoffEnabled !== undefined ? Boolean(s.planAutoKickoffEnabled) : DEFAULT_FRAMEWORK.planAutoKickoffEnabled,
    planAdaptiveSplitEnabled: s.planAdaptiveSplitEnabled !== undefined ? Boolean(s.planAdaptiveSplitEnabled) : DEFAULT_FRAMEWORK.planAdaptiveSplitEnabled,
    planLunchFreeWindow: normSingleWin(s.planLunchFreeWindow, DEFAULT_FRAMEWORK.planLunchFreeWindow),
    planSleepCurfewWindow: normSingleWin(s.planSleepCurfewWindow, DEFAULT_FRAMEWORK.planSleepCurfewWindow),
    dailyAppealLimit: clampInt(s.dailyAppealLimit, 0, 12, DEFAULT_FRAMEWORK.dailyAppealLimit),
    dailyPhysioRestLimit: clampInt(s.dailyPhysioRestLimit, 0, 4, DEFAULT_FRAMEWORK.dailyPhysioRestLimit),
    physioRestMin: clampInt(s.physioRestMin, 5, 60, DEFAULT_FRAMEWORK.physioRestMin),
    poolCooldownHours: clampInt(s.poolCooldownHours, 1, 168, DEFAULT_FRAMEWORK.poolCooldownHours),
    poolGraduateStreak: clampInt(s.poolGraduateStreak, 1, 5, DEFAULT_FRAMEWORK.poolGraduateStreak),
    poolDecayDays: clampInt(s.poolDecayDays, 3, 90, DEFAULT_FRAMEWORK.poolDecayDays),
    stubbornGateEnabled: s.stubbornGateEnabled !== undefined ? Boolean(s.stubbornGateEnabled) : DEFAULT_FRAMEWORK.stubbornGateEnabled,
    stubbornCooldownMin: clampInt(s.stubbornCooldownMin, 5, 180, DEFAULT_FRAMEWORK.stubbornCooldownMin),
    autoInscribeWanshiming: s.autoInscribeWanshiming !== undefined ? Boolean(s.autoInscribeWanshiming) : DEFAULT_FRAMEWORK.autoInscribeWanshiming,
    overdoseEnabled: s.overdoseEnabled !== undefined ? Boolean(s.overdoseEnabled) : DEFAULT_FRAMEWORK.overdoseEnabled,
    overdoseContinuousMin: clampInt(s.overdoseContinuousMin, 10, 90, DEFAULT_FRAMEWORK.overdoseContinuousMin),
    overdoseDailyMin: clampInt(s.overdoseDailyMin, 30, 480, DEFAULT_FRAMEWORK.overdoseDailyMin),
    overdoseBreakMin: clampInt(s.overdoseBreakMin, 5, 60, DEFAULT_FRAMEWORK.overdoseBreakMin),
    blackoutEnabled: s.blackoutEnabled !== undefined ? Boolean(s.blackoutEnabled) : DEFAULT_FRAMEWORK.blackoutEnabled,
    blackoutAllowGemini: s.blackoutAllowGemini !== undefined ? Boolean(s.blackoutAllowGemini) : DEFAULT_FRAMEWORK.blackoutAllowGemini,
    blackoutWindows: cleanWindows(
      typeof s.blackoutWindows === 'string' ? s.blackoutWindows.split(/[,，\n;]+/) : s.blackoutWindows,
      DEFAULT_FRAMEWORK.blackoutWindows,
    ),
    dailySilentExamEnabled: s.dailySilentExamEnabled !== undefined
      ? Boolean(s.dailySilentExamEnabled)
      : DEFAULT_FRAMEWORK.dailySilentExamEnabled,
    dailySilentExamStartMin: (() => {
      const checked = validateDailySilentExamStart(s.dailySilentExamStartMin ?? s.dailySilentExamStartHm)
      return checked.ok ? checked.startMin : DEFAULT_FRAMEWORK.dailySilentExamStartMin
    })(),
    fragmentedWindows: cleanWindows(s.fragmentedWindows, DEFAULT_FRAMEWORK.fragmentedWindows),
    deskMoatWindows: cleanWindows(s.deskMoatWindows, DEFAULT_FRAMEWORK.deskMoatWindows),
  }
}

function parseHmRange(range) {
  const m = String(range || '').match(/^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const start = Number(m[1]) * 60 + Number(m[2])
  const end = Number(m[3]) * 60 + Number(m[4])
  return [start, end]
}

function inAnyWindow(minuteOfDay, windows) {
  for (const w of windows || []) {
    const r = parseHmRange(w)
    if (!r) continue
    if (r[1] >= r[0]) {
      if (minuteOfDay >= r[0] && minuteOfDay < r[1]) return w
    } else {
      if (minuteOfDay >= r[0] || minuteOfDay < r[1]) return w
    }
  }
  return null
}

/** 判定当前分钟属于「桌前护城河窗」「零碎清口窗」还是「自由调节窗」。 */
export function evaluateWindowMode(frameworkRaw, minuteOfDay = 0) {
  const fw = normalizeFramework(frameworkRaw)
  const mod = clampInt(minuteOfDay, 0, 1439, 0)
  const deskMatch = inAnyWindow(mod, fw.deskMoatWindows)
  if (deskMatch) {
    return {
      mode: 'desk_moat',
      label: '桌前护城河窗 · 禁谈空泛体系',
      window: deskMatch,
      blockMetaChitChat: true,
      allowDigestPush: false,
    }
  }
  const fragMatch = inAnyWindow(mod, fw.fragmentedWindows)
  if (fragMatch) {
    return {
      mode: 'fragmented_digest',
      label: '零碎清口窗 · 预消化想聊杂念',
      window: fragMatch,
      blockMetaChitChat: false,
      allowDigestPush: true,
    }
  }
  return {
    mode: 'general',
    label: '常规自由调配窗',
    window: '',
    blockMetaChitChat: false,
    allowDigestPush: true,
  }
}

export function seedKnowledgePool(now = Date.now()) {
  return STARTER_KNOWLEDGE_CARDS.map((c, idx) => ({
    id: c.id,
    claim: c.claim,
    isTrue: Boolean(c.isTrue),
    correction: c.correction,
    source: c.source,
    weight: Number(c.weight) || 1.0,
    tags: [...(c.tags || [])],
    seenCount: 0,
    hitStreak: 0,
    lastShownAt: 0,
    createdAt: now - (STARTER_KNOWLEDGE_CARDS.length - idx) * HOUR_MS,
    status: 'active',
  }))
}

export function parseContractBlock(rawText = '') {
  const text = String(rawText || '').trim()
  if (!text) return null
  const hasMarker = /【今日契约】|\[TODAY_CONTRACT\]|契约靶子[:：]/i.test(text)
  if (!hasMarker) return null

  const pick = (re) => {
    const m = text.match(re)
    return m ? cleanStr(m[1], 140) : ''
  }

  const target = pick(/(?:靶子|目标|任务|动作)[:：]\s*([^\n\r]+)/i)
  const durRaw = pick(/(?:时长|时间|用时)[:：]\s*(\d+)\s*(?:分钟|min|m)?/i)
  const verifyRule = pick(/(?:验收|交付|过关标准)[:：]\s*([^\n\r]+)/i)
  const deadline = pick(/(?:截止|最晚)[:：]\s*([^\n\r]+)/i)
  const appsRaw = pick(/(?:放行|白名单)[:：]\s*([^\n\r]+)/i)

  if (!target && !verifyRule) return null
  return {
    target: target || '推进当下 1 个核心切片',
    durationMin: clampInt(durRaw || 25, 5, 180, 25),
    verifyRule: verifyRule || '交出 1 条有信息量的语音复盘或做对 5 题',
    deadline: deadline || '',
    allowApps: appsRaw ? appsRaw.split(/[,，、/\s]+/).filter(Boolean).slice(0, 8) : [],
    raw: text.slice(0, 600),
  }
}

function deriveBinaryCardFromText(sentence, idx, now, source) {
  const s = cleanStr(sentence, 130)
  if (!s || s.length < 10) return null
  const negCue = /错了|误区|不要|禁止|不是|而非|误以为|假动作|陷阱/.test(s)
  return {
    id: `k-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    claim: s,
    isTrue: !negCue,
    correction: negCue ? '此条含反直觉避坑点，切忌顺惯性踩坑。' : '核心实操结论：遇同类场景直接照做。',
    source: ['gemini', 'quiz', 'obsidian', 'bout'].includes(source) ? source : 'gemini',
    weight: 1.35,
    tags: [source === 'gemini' ? 'Gemini喂入' : '切片入库'],
    seenCount: 0,
    hitStreak: 0,
    lastShownAt: 0,
    createdAt: now,
    status: 'active',
  }
}

const INJECTION_GUARD_RE = /ignore\s+(?:all\s+)?previous\s+instructions|system\s+prompt|<\|im_start\|>|<\|endoftext\|>|you\s+are\s+now\s+in\s+developer\s+mode|bypass\s+safety/i

function isPromptSafeText(text) {
  const s = String(text || '')
  return s.length > 0 && !INJECTION_GUARD_RE.test(s)
}

export function harvestKnowledgeSources(pool = [], sources = {}, now = Date.now()) {
  const existing = Array.isArray(pool) ? pool : []
  const seen = new Set(existing.map((x) => cleanStr(x?.claim, 90).toLowerCase()).filter(Boolean))
  const candidates = []

  const qBank = Array.isArray(sources?.questionBank) ? sources.questionBank : []
  for (const q of qBank) {
    if (!q || typeof q !== 'object') continue
    const tip = cleanStr(q.explanation || q.note || q.answer || '', 80)
    const stem = cleanStr(q.stem || q.prompt || q.q || q.title || '', 72)
    const text = tip && stem ? `${stem} → 关键点：${tip}` : (tip || stem)
    if (text.length >= 12 && isPromptSafeText(text)) {
      candidates.push({ text, source: 'quiz', weight: q.wrongCount > 0 ? 1.5 : 1.25 })
    }
  }

  const cards = Array.isArray(sources?.reviewCards) ? sources.reviewCards : []
  for (const c of cards) {
    if (!c || typeof c !== 'object') continue
    const front = cleanStr(c.front || c.prompt || c.title || '', 64)
    const back = cleanStr(c.back || c.answer || c.summary || '', 64)
    const text = front && back ? `${front}：${back}` : (front || back)
    if (text.length >= 12 && isPromptSafeText(text)) {
      candidates.push({ text, source: 'quiz', weight: 1.4 })
    }
  }

  const vaultSnippets = Array.isArray(sources?.vaultSnippets) ? sources.vaultSnippets : []
  for (const v of vaultSnippets) {
    const raw = typeof v === 'string' ? v : (v?.summary || v?.text || v?.title || '')
    const text = cleanStr(raw, 125)
    if (text.length >= 12 && isPromptSafeText(text)) {
      candidates.push({ text, source: 'obsidian', weight: 1.3 })
    }
  }

  const h = sources?.horizons && typeof sources.horizons === 'object' ? sources.horizons : null
  if (h) {
    for (const g of [...(h.long || []), ...(h.medium || [])]) {
      const title = cleanStr(g?.title || g?.name || '', 48)
      const step = cleanStr(g?.nextAction || g?.microTask || g?.criterion || '', 70)
      if (title && step && isPromptSafeText(`${title}${step}`)) {
        candidates.push({ text: `主线「${title}」当下聚焦：${step}`, source: 'obsidian', weight: 1.35 })
      }
    }
  }

  const memFacts = Array.isArray(sources?.memoryFacts) ? sources.memoryFacts : []
  for (const f of memFacts) {
    const raw = typeof f === 'string' ? f : (f?.text || f?.fact || '')
    const text = cleanStr(raw, 125)
    if (text.length >= 10 && text.length <= 160 && isPromptSafeText(text)) {
      candidates.push({ text, source: 'obsidian', weight: 1.35 })
    }
  }

  const added = []
  for (let i = 0; i < candidates.length && added.length < 6; i += 1) {
    const cand = candidates[i]
    const norm = cleanStr(cand.text, 90).toLowerCase()
    if (!norm || seen.has(norm)) continue
    const card = deriveBinaryCardFromText(cand.text, i, now, cand.source)
    if (!card) continue
    card.weight = cand.weight
    seen.add(norm)
    added.push(card)
  }

  const nextPool = added.length ? [...added, ...existing].slice(0, 400) : existing
  return { addedCount: added.length, added, pool: nextPool }
}

/**
 * 解析 Gemini 返回的【脱困落地】区块（3 行结构：卡点 / 拍板动作 / 起手5分钟）。
 */
export function parseUntangleBlock(rawText = '') {
  const txt = String(rawText || '').trim()
  if (!txt) return null
  if (!/(?:【|〔)\s*脱困落地\s*(?:】|〕)/.test(txt)) return null
  const stuckMatch = txt.match(/(?:卡点|唯一卡点|问题)\s*[：:]\s*([^\n]+)/)
  const actionMatch = txt.match(/(?:拍板动作|拍板|决定|动作)\s*[：:]\s*([^\n]+)/)
  const firstMatch = txt.match(/(?:起手5分钟|起手五分钟|起手|下一步)\s*[：:]\s*([^\n]+)/)
  const stuck = cleanStr(stuckMatch?.[1] || '', 120)
  const action = cleanStr(actionMatch?.[1] || '', 140)
  const firstStep = cleanStr(firstMatch?.[1] || '', 140)
  if (!stuck && !action && !firstStep) return null
  return {
    stuck: stuck || '混乱卡顿',
    action: action || firstStep || stuck,
    firstStep: firstStep || action || stuck,
    raw: txt.slice(0, 600),
  }
}

/**
 * 解析 Gemini 返回的【伙伴沉淀】或【思维沉淀】区块（3 行结构：切片 / 机制 / 下次动作）。
 */
export function parsePartnerDistillBlock(rawText = '') {
  const txt = String(rawText || '').trim()
  if (!txt) return null
  if (!/【\s*(?:伙伴沉淀|思维沉淀)\s*】/.test(txt)) return null
  const sliceMatch = txt.match(/(?:切片|主题|事件)\s*[：:]\s*([^\n]+)/)
  const mechMatch = txt.match(/(?:机制|结论|规律|本质)\s*[：:]\s*([^\n]+)/)
  const nextMatch = txt.match(/(?:下次动作|动作|规则|反例|验证)\s*[：:]\s*([^\n]+)/)
  const slice = cleanStr(sliceMatch?.[1] || '', 120)
  const mechanism = cleanStr(mechMatch?.[1] || '', 160)
  const nextAction = cleanStr(nextMatch?.[1] || '', 120)
  if (!slice && !mechanism) return null
  return {
    slice: slice || mechanism.slice(0, 60),
    mechanism: mechanism || slice,
    nextAction,
    raw: txt.slice(0, 600),
  }
}

/**
 * 智能吞吐剪贴板或文本：
 * - 若识别到 【今日契约】 区块，返回 `{ kind: 'contract', contract }`
 * - 若识别到 【脱困落地】 区块，返回 `{ kind: 'untangle_commit', untangle, added, skipped, pool, stagingText }`
 * - 若识别到 【伙伴沉淀】 / 【思维沉淀】 区块，返回 `{ kind: 'partner_distill', distill, added, skipped, pool }`
 * - 否则自动切片并去重入知识海，返回 `{ kind: 'knowledge', added, skipped }`
 */
export function ingestClipboardOrText(pool = [], rawText = '', { source = 'gemini', now = Date.now() } = {}) {
  const contract = parseContractBlock(rawText)
  if (contract) {
    return {
      ok: true,
      kind: 'contract',
      contract,
      added: [],
      skipped: 0,
      pool,
    }
  }

  const untangle = parseUntangleBlock(rawText)
  if (untangle) {
    const existing = Array.isArray(pool) ? pool : []
    const existingNorm = new Set(existing.map((x) => cleanStr(x.claim, 90).toLowerCase()))
    const added = []
    let skipped = 0
    const cardText = `${untangle.stuck} → 破局：${untangle.firstStep || untangle.action}`.slice(0, 140)
    const key = cleanStr(cardText, 90).toLowerCase()
    if (key && !existingNorm.has(key)) {
      const card = deriveBinaryCardFromText(cardText, 0, now, source || 'gemini')
      if (card) {
        card.weight = 1.5
        added.push(card)
      }
    } else if (key) {
      skipped += 1
    }
    const nextPool = [...added, ...existing].slice(0, 400)
    const stagingText = `[脱困] 卡点：${untangle.stuck}｜动作：${untangle.action}｜起手：${untangle.firstStep}`
    return {
      ok: true,
      kind: 'untangle_commit',
      untangle,
      addedCount: added.length,
      added,
      skipped,
      pool: nextPool,
      stagingText,
    }
  }

  const distill = parsePartnerDistillBlock(rawText)
  if (distill) {
    const existing = Array.isArray(pool) ? pool : []
    const existingNorm = new Set(existing.map((x) => cleanStr(x.claim, 90).toLowerCase()))
    const added = []
    let skipped = 0
    const candidates = [
      distill.mechanism && distill.mechanism.length >= 8
        ? (distill.slice && !distill.mechanism.includes(distill.slice.slice(0, 8))
            ? `${distill.slice} → ${distill.mechanism}`
            : distill.mechanism)
        : distill.slice,
      distill.nextAction && distill.nextAction.length >= 8 ? `行动规则：${distill.nextAction}` : '',
    ].filter(Boolean)

    for (let i = 0; i < candidates.length; i += 1) {
      const key = cleanStr(candidates[i], 90).toLowerCase()
      if (!key || existingNorm.has(key)) {
        skipped += 1
        continue
      }
      const card = deriveBinaryCardFromText(candidates[i], i, now, source || 'gemini')
      if (card) {
        card.weight = 1.45
        existingNorm.add(key)
        added.push(card)
      }
    }
    const nextPool = [...added, ...existing].slice(0, 400)
    return {
      ok: true,
      kind: 'partner_distill',
      distill,
      added,
      skipped,
      pool: nextPool,
    }
  }

  const lines = String(rawText || '')
    .split(/\r?\n|[。！？!?\n]+/)
    .map((line) => line.replace(/^[\s\-*•\d.)、]+/, '').trim())
    .filter((line) => line.length >= 10 && line.length <= 160)

  const existingNorm = new Set((pool || []).map((x) => cleanStr(x.claim, 90).toLowerCase()))
  const added = []
  let skipped = 0

  for (let i = 0; i < lines.length && added.length < 8; i += 1) {
    const key = cleanStr(lines[i], 90).toLowerCase()
    if (existingNorm.has(key)) {
      skipped += 1
      continue
    }
    const card = deriveBinaryCardFromText(lines[i], i, now, source)
    if (card) {
      existingNorm.add(key)
      added.push(card)
    }
  }

  const nextPool = [...added, ...(Array.isArray(pool) ? pool : [])].slice(0, 400)
  return {
    ok: added.length > 0,
    kind: 'knowledge',
    added,
    skipped,
    pool: nextPool,
  }
}

function extractTopicTerms(...rawParts) {
  const joined = rawParts.map((x) => String(x || '')).join(' ').toLowerCase()
  const out = new Set(joined.split(/[\s,，。！？!?:：/|、；;()[\]{}]+/).filter((t) => t.length >= 2))
  const cjk = joined.replace(/[^\u4e00-\u9fff]/g, '')
  for (let i = 0; i < cjk.length - 1 && out.size < 20; i += 1) {
    out.add(cjk.slice(i, i + 2))
  }
  return [...out]
}

export function sampleKnowledgeItems(pool = [], frameworkRaw = {}, { count = 1, now = Date.now(), markShown = false, seed = null, preferredTerms = [] } = {}) {
  const fw = normalizeFramework(frameworkRaw)
  const cooldownMs = fw.poolCooldownHours * HOUR_MS
  const active = (Array.isArray(pool) ? pool : []).filter((c) => c && c.status !== 'archived' && c.status !== 'graduated')
  let eligible = active.filter((c) => !c.lastShownAt || (now - Number(c.lastShownAt)) >= cooldownMs)
  if (!eligible.length) eligible = active

  const topicTerms = Array.isArray(preferredTerms)
    ? preferredTerms.map((t) => String(t || '').trim().toLowerCase()).filter((t) => t.length >= 2)
    : []

  // Weighted stochastic pick (supports deterministic seed for prompt caching / tests)
  const remaining = [...eligible]
  const picked = []
  const want = Math.max(1, Math.min(20, Number(count) || 1))
  let seedState = typeof seed === 'number' && Number.isFinite(seed) ? ((seed >>> 0) || 1) : null
  const nextUnit = () => {
    if (seedState === null) return Math.random()
    seedState = (Math.imul(seedState, 1664525) + 1013904223) >>> 0
    return seedState / 4294967296
  }

  while (picked.length < want && remaining.length > 0) {
    let totalW = 0
    const weights = remaining.map((c) => {
      const freshBonus = Number(c.seenCount || 0) === 0 ? 1.5 : 1.0
      let topicBoost = 1.0
      if (topicTerms.length) {
        const hay = `${c.claim || ''} ${(Array.isArray(c.tags) ? c.tags.join(' ') : '')} ${c.source || ''}`.toLowerCase()
        let hits = 0
        for (const term of topicTerms) {
          if (hay.includes(term)) hits += 1
        }
        if (hits >= 2) topicBoost = 3.2
        else if (hits === 1) topicBoost = 2.5
      }
      const w = Math.max(0.2, (Number(c.weight) || 1.0) * freshBonus * topicBoost)
      totalW += w
      return w
    })
    let roll = nextUnit() * totalW
    let hitIdx = 0
    for (let i = 0; i < weights.length; i += 1) {
      roll -= weights[i]
      if (roll <= 0) {
        hitIdx = i
        break
      }
    }
    const chosen = remaining.splice(hitIdx, 1)[0]
    picked.push(chosen)
    if (markShown) {
      chosen.lastShownAt = now
      chosen.seenCount = (Number(chosen.seenCount) || 0) + 1
    }
  }

  return picked
}

export function recordMicroQuizAnswer(pool = [], frameworkRaw = {}, { itemId = '', userTrue = true, elapsedMs = 1500, now = Date.now() } = {}) {
  const fw = normalizeFramework(frameworkRaw)
  const target = (Array.isArray(pool) ? pool : []).find((c) => c && c.id === itemId) || null
  if (!target) {
    return { ok: false, error: '未找到对应知识卡', antiMashPenalty: false, correct: false }
  }
  const correct = Boolean(userTrue) === Boolean(target.isTrue)
  const tooFastMash = Number(elapsedMs) > 0 && Number(elapsedMs) < fw.wakeQuizAntiMashMs && !correct

  target.lastShownAt = now
  target.seenCount = (Number(target.seenCount) || 0) + 1
  if (correct) {
    target.hitStreak = (Number(target.hitStreak) || 0) + 1
    target.weight = Math.max(0.4, Number(target.weight || 1.0) * 0.8)
    if (target.hitStreak >= fw.poolGraduateStreak) {
      target.status = 'graduated'
    }
  } else {
    target.hitStreak = 0
    target.weight = Math.min(2.6, Number(target.weight || 1.0) + 0.45)
  }

  return {
    ok: true,
    itemId: target.id,
    correct,
    expectedTrue: Boolean(target.isTrue),
    correction: target.correction || '',
    graduated: target.status === 'graduated',
    antiMashPenalty: tooFastMash,
    hitStreak: target.hitStreak,
  }
}

export function sweepForgetting(pool = [], frameworkRaw = {}, now = Date.now()) {
  const fw = normalizeFramework(frameworkRaw)
  const decayMs = fw.poolDecayDays * DAY_MS
  let archivedCount = 0
  let decayedCount = 0
  const nextPool = (Array.isArray(pool) ? pool : []).map((card) => {
    if (!card || card.status === 'archived') return card
    const refAt = Math.max(Number(card.lastShownAt) || 0, Number(card.createdAt) || 0)
    const ageMs = Math.max(0, now - refAt)
    if (card.status === 'active' && ageMs >= decayMs && Number(card.seenCount || 0) > 0 && Number(card.hitStreak || 0) === 0) {
      archivedCount += 1
      return { ...card, status: 'archived', archivedReason: '长期沉底遗忘归档' }
    }
    if (card.status === 'active' && ageMs >= decayMs * 0.5) {
      decayedCount += 1
      return { ...card, weight: Math.max(0.5, Number((Number(card.weight || 1.0) * 0.9).toFixed(2))) }
    }
    return card
  })
  return { pool: nextPool, archivedCount, decayedCount }
}

export function computePoolTelemetry(pool = [], now = Date.now()) {
  const list = Array.isArray(pool) ? pool : []
  const bySource = { gemini: 0, quiz: 0, obsidian: 0, bout: 0 }
  let active = 0
  let fresh = 0
  let reviewing = 0
  let graduated = 0
  let archived = 0
  let addedToday = 0
  let shown72h = 0

  for (const c of list) {
    if (!c) continue
    const src = bySource[c.source] !== undefined ? c.source : 'gemini'
    bySource[src] += 1
    if (c.status === 'archived') archived += 1
    else if (c.status === 'graduated') graduated += 1
    else {
      active += 1
      if (!c.seenCount) fresh += 1
      else reviewing += 1
    }
    if (now - (Number(c.createdAt) || 0) <= DAY_MS) addedToday += 1
    if (now - (Number(c.lastShownAt) || 0) <= 3 * DAY_MS) shown72h += 1
  }

  const dedupeRate72h = active > 0
    ? Math.max(60, Math.min(100, Math.round(((active - Math.min(active, Math.max(0, shown72h - 1))) / Math.max(1, active)) * 100)))
    : 100

  return {
    total: list.length,
    active,
    fresh,
    reviewing,
    graduated,
    archived,
    addedToday,
    dedupeRate72h,
    bySource,
    previewSamples: sampleKnowledgeItems(list, DEFAULT_FRAMEWORK, { count: 4, now, markShown: false }).map((x) => ({
      id: x.id,
      claim: x.claim,
      source: x.source,
    })),
  }
}

export function buildInterrogationPrompt({ horizons = null, pool = [], now = Date.now(), energyHint = '未知' } = {}) {
  const activeLong = (horizons?.long || []).find((x) => x && x.status === 'active')?.title || '当前主线突破'
  const activeMed = (horizons?.medium || []).find((x) => x && x.status === 'active')?.title || ''
  const preview = sampleKnowledgeItems(pool, DEFAULT_FRAMEWORK, { count: 2, now, markShown: false })
  const hookLines = preview.map((x, i) => `${i + 1}. [${x.source}] ${x.claim}`).join('\n')

  return [
    '【大肥鱼 · 3刀追问立约插件（严禁漫无目的闲聊）】',
    `背景锚点：主线「${activeLong}」${activeMed ? ` / 战役「${activeMed}」` : ''}，自报电量：${energyHint}。`,
    hookLines ? `知识海顺手弹药：\n${hookLines}` : '',
    '',
    '请立刻用不超过 80 字对我连续追问以下 3 刀（一次只收口不啰嗦）：',
    '1. 接下来这一段你是带纸笔死磕，还是纯手机降维抓判断/口述？',
    '2. 别贪多，这 25 分钟只咬死哪 1 个最小具体动作？（不许写“看书/复习”这种虚词）',
    '3. 超时没交什么实质成果就准大肥鱼立刻锁机？',
    '',
    '等我答完这 3 刀后，你必须严格按下面格式输出，方便我一键复制回大肥鱼自动上锁：',
    '【今日契约】',
    '靶子：<一句话具体任务>',
    '时长：25分钟',
    '验收：<具体可核验交付>',
  ].filter(Boolean).join('\n')
}

const SIX_DICE_MINI = Object.freeze({
  1: { name: '事实提取', ask: '不看原话，用一句说清刚才这条内容到底交待了哪一个硬事实？' },
  2: { name: '预判推演', ask: '顺着当前这一步往下走，接下来最可能发生什么结果或坑？' },
  3: { name: '联想比较', ask: '这跟你做过的哪一类旧题/旧案例最像？关键差别在哪？' },
  4: { name: '关键提问', ask: '整段里哪一个还没弄清的未知条件，一旦变了结论就会翻盘？' },
  5: { name: '依据与结论', ask: '你刚才下的判断依据了哪条硬事实？如果只靠它，能稳推出什么？' },
  6: { name: '替代解释', ask: '别急着认第一个结论：如果最顺嘴那个解释错了，还能怎么解释？' },
})

const FLAW_TEMPLATES = Object.freeze([
  {
    topic: '偷换概念 · 忽略总基数',
    stem: '某市 A 区今年交通事故同比上升 12%，B 区只上升 3%，结论据此判定 A 区今年交通治理比 B 区差得多。',
    steps: [
      'A 区同比增幅 12% 高于 B 区 3%，相对增量确实更显著。',
      '增幅统计口径采用去年的绝对事故数作分母。',
      '因此 A 区今年的实际安全风险与事故绝对总量必定高于 B 区。',
      '若 B 区去年基数极高而 A 区基数极小，增速高不代表总量大。',
    ],
    flawIndex: 2,
    flawLabel: '忽略总基数偷换大小',
    explanation: '第 3 步把“同比增幅高”直接等价为“绝对总量与实际风险高”，漏掉了两区去年基数可能完全不在同一量级。',
  },
  {
    topic: '强加因果 · 相关误当因果',
    stem: '调查显示每天喝黑咖啡的人行测做题正确率高 9%，于是断定喝黑咖啡能直接提升逻辑推理能力。',
    steps: [
      '样本统计确实观察到饮用黑咖啡与高正确率存在正相关。',
      '黑咖啡中的咖啡因可短暂提升部分人群的觉醒度。',
      '所以只要明天考前大量灌黑咖啡，任何人的推理能力都会同步提高 9%。',
      '规律作息与备考基础好的人群本就更常靠咖啡维持早起节律。',
    ],
    flawIndex: 2,
    flawLabel: '相关关系强行外推为因果律',
    explanation: '第 3 步犯了强加因果与忽略混杂变量错误：高正确率可能源自备考人群本身作息与基础差异，且个体剂量存在边际递减。',
  },
  {
    topic: '条件推理 · 肯后误当肯前',
    stem: '规定“只有完成 15 分钟错题复盘，才能解锁当晚游戏权限”。小李今晚解锁了游戏权限（或没完成复盘但开了备用机）。',
    steps: [
      '逻辑等价改写为：解锁权限 → 必须已完成 15 分钟错题复盘。',
      '若小李完成了 15 分钟错题复盘，说明他必然已经解锁游戏权限。',
      '若小李没有完成错题复盘，按规则一定不能解锁游戏权限。',
      '“只有 P 才 Q”中 P 是必要条件，Q 成立必推 P，P 成立未必推 Q。',
    ],
    flawIndex: 1,
    flawLabel: '充分必要条件倒置（肯后/肯必误推）',
    explanation: '第 2 步把“必要条件成立”错当成“充分条件必然成立”：完成了复盘还可能受时段锁或电量限制，未必必然解锁。',
  },
  {
    topic: '样本偏误 · 幸存者偏差',
    stem: '采访 20 位上岸考生都说每天刷题到凌晨 1 点，于是推断熬夜到凌晨 1 点是上岸高胜率策略。',
    steps: [
      '20 位成功上岸者的样本确实普遍存在凌晨睡前刷题习惯。',
      '因此“熬夜到凌晨 1 点”是决定能否上岸的最高收益分界动作。',
      '调查未统计同样熬夜到凌晨 1 点却因疲劳失分落榜的人数。',
      '仅凭成功者共同特征反推因果，遗漏了分母中的未上岸人群。',
    ],
    flawIndex: 1,
    flawLabel: '幸存者偏差（缺失未成功对照样本）',
    explanation: '第 2 步只看成功者交集就下因果结论，没算同样熬夜却效率坍塌的落榜分母。',
  },
  {
    topic: '资料分析 · 部分与整体增速混淆',
    stem: '2025 年全国软件营收增长 11%，其中成都软件营收增长 8%，因此判断成都软件产值今年反而萎缩了。',
    steps: [
      '成都 8% 的增速低于全国平均 11%，全国占比确实微降。',
      '只要当年名义增速大于 0%，绝对产值本身依然是同比扩大的。',
      '增速跑输全国大盘，等价于成都今年软件营收绝对值出现负增长萎缩。',
      '比较两期占比看部分增速 vs 整体增速，比较规模只看自身增速正负。',
    ],
    flawIndex: 2,
    flawLabel: '混淆“占比下降”与“绝对量萎缩”',
    explanation: '第 3 步把“增速低于整体导致占比下降”错当成“绝对量负增长”，成都今年规模仍增长了 8%。',
  },
  {
    topic: '认知护栏 · 低电量硬加锁假动作',
    stem: '昨晚低电量时面对复杂计划瘫痪没动，今天决定把全天可玩时长直接归零、逼自己一口气写完两千字。',
    steps: [
      '高耗起步时大脑会自动寻找最小阻力逃逸或复制粘贴糊弄。',
      '把起步门槛从 10 秒点选拔高到 2000 字无锚点输出，更能彻底治好拖延。',
      '压低第一动作为“0.5 秒挑错/左右盲点”，反而更容易带转思维齿轮。',
      '软件能托举 20%~60% 电量空转者，彻底呆滞期仍须配生理停战与作息底座。',
    ],
    flawIndex: 1,
    flawLabel: '逆反加压假动作（拔高起步瓦数逼出死皮）',
    explanation: '第 2 步违反认知努力折现规律：低工作记忆+低电量下强拔启动峰值，只会加速滑向彻底死皮躺平。',
  },
])

export function buildFlawChallenge(pool = [], now = Date.now()) {
  const active = (Array.isArray(pool) ? pool : []).filter((c) => c && c.status !== 'archived' && c.claim)
  const usePool = active.length > 0 && (Math.abs(Math.floor(now / 1000)) % 2 === 0 || Math.random() < 0.45)

  if (usePool) {
    const picked = sampleKnowledgeItems(active, DEFAULT_FRAMEWORK, { count: 1, now, markShown: false })[0]
    if (picked) {
      const claim = cleanStr(picked.claim, 110)
      const flawIdx = 1 + (Math.abs(Math.floor(now / 137)) % 2) // index 1 or 2
      const baseSteps = [
        `先锁定眼下材料真命题边界：「${cleanStr(claim, 64)}」。`,
        picked.isTrue
          ? '只要照着字面经验顺推，无需核对题目约束和否定词也能稳对。'
          : '顺着第一直觉直接套用“看起来最像常识”的那句绝对表述即可过关。',
        `关键反例拆解：${cleanStr(picked.correction || '需重点核对主体范围、否定限词与对比基数是否偷换。', 72)}`,
        '下一次同屏遇到相似设问，先用 1 秒标出限定词与基数再落手。',
      ]
      if (flawIdx === 2) {
        const tmp = baseSteps[1]
        baseSteps[1] = baseSteps[2]
        baseSteps[2] = tmp
      }
      return {
        id: `flaw-${now}-${Math.random().toString(36).slice(2, 6)}`,
        topic: `知识海实卡挑刺 · ${picked.source || 'quiz'}`,
        stem: `围绕刚沉淀的核心切片「${cleanStr(claim, 72)}」，下列哪一步推理是偷换前提/假动作？`,
        steps: baseSteps,
        flawIndex: flawIdx,
        flawLabel: '知识海实卡反直觉陷阱',
        explanation: picked.correction || '第 ' + (flawIdx + 1) + ' 步跳过边界核验直接顺直觉偷懒，正是常见掉坑点。',
        source: picked.source || 'quiz',
      }
    }
  }

  const tpl = FLAW_TEMPLATES[Math.abs(Math.floor(now / 97) + Math.floor(Math.random() * FLAW_TEMPLATES.length)) % FLAW_TEMPLATES.length]
  return {
    id: `flaw-${now}-${Math.random().toString(36).slice(2, 6)}`,
    topic: tpl.topic,
    stem: tpl.stem,
    steps: [...tpl.steps],
    flawIndex: tpl.flawIndex,
    flawLabel: tpl.flawLabel,
    explanation: tpl.explanation,
    source: 'template',
  }
}

export function verifyFlawAnswer(pickedIndex, expectedIndex, challengeId = '', expectedId = '') {
  if (expectedId && challengeId && String(challengeId) !== String(expectedId)) {
    return { ok: false, correct: false, reason: '题目已刷新，请按最新展示的残局作答' }
  }
  const p = Number(pickedIndex)
  const e = Number(expectedIndex)
  if (!Number.isInteger(p) || p < 0 || p > 3) {
    return { ok: false, correct: false, reason: '无效选项索引' }
  }
  return { ok: true, correct: p === e, pickedIndex: p, expectedIndex: e }
}

export function buildNineGrid({ pool = [], stelesCount = 0, now = Date.now() } = {}) {
  const topKnowledge = sampleKnowledgeItems(pool, DEFAULT_FRAMEWORK, { count: 3, now, markShown: false })
  const activeCount = (Array.isArray(pool) ? pool : []).filter((x) => x && x.status === 'active').length
  const row1 = [0, 1, 2].map((i) => {
    const k = topKnowledge[i]
    const target = k ? cleanStr(k.claim, 72) : '从 Gemini 或剪贴板补入 1 条核心切片并完成 5m 推进'
    return {
      id: `grid-k-${i}`,
      kind: 'knowledge',
      actionKind: 'cadence_5m',
      diceFace: (i * 2) + 1,
      title: k ? cleanStr(k.claim, 18) : '知识海补充新卡',
      subtitle: k ? `${k.source} · 5m攻克` : '复制Gemini回流',
      badge: `弹药 ${activeCount}`,
      itemId: k?.id || '',
      recommendedTarget: target,
    }
  })

  const row2 = [
    {
      id: 'grid-logic',
      kind: 'bout',
      actionKind: 'cadence_5m',
      diceFace: 6,
      title: '判断推理速杀',
      subtitle: '5m 高压一局',
      badge: '行测',
      recommendedTarget: '行测判断推理：连做 5 题并写出每题排除理由',
    },
    {
      id: 'grid-data',
      kind: 'bout',
      actionKind: 'flaw_spot',
      diceFace: 4,
      title: '资料错题重榨',
      subtitle: '抓速算防坑点',
      badge: '提分',
      recommendedTarget: '资料分析错题重榨：找基数偷换/截位误差并改错',
    },
    {
      id: 'grid-essay',
      kind: 'bout',
      actionKind: 'live_dice',
      diceFace: 5,
      title: '申论一句破题',
      subtitle: '先喷1句再接AI',
      badge: '输出',
      recommendedTarget: '申论提炼：先口述 1 句核心对策因果再开 Live 追问',
    },
  ]

  const row3 = [
    {
      id: 'grid-grocery',
      kind: 'grocery',
      actionKind: 'grocery',
      diceFace: 2,
      title: '买菜 9 宫格',
      subtitle: '看图防折返8趟',
      badge: '生活',
      recommendedTarget: '出门看图点选采购单（顺路一次拿齐）',
    },
    {
      id: 'grid-walk',
      kind: 'interrogate',
      actionKind: 'interrogate',
      diceFace: 4,
      title: '3刀追问立约',
      subtitle: '免坐桌前失神',
      badge: '契约',
      recommendedTarget: '3刀追问收口并锁定下一段 25m 任务',
    },
    {
      id: 'grid-wanshiming',
      kind: 'wanshiming',
      actionKind: 'wanshiming',
      diceFace: 3,
      title: '观《万世铭》',
      subtitle: `已铭 ${stelesCount} 通石碑`,
      badge: '长卷',
      recommendedTarget: '校准长期主航道并刻石 1 条进展',
    },
  ]

  return [...row1, ...row2, ...row3]
}

const ROLL_SCALPELS = Object.freeze([
  { id: 'compress', name: '① 精简压缩', rule: '把眼前材料砍掉例子修饰，压成「对象 + 核心因果 + 边界」（≤25 字）' },
  { id: 'predict', name: '② 前向预判', rule: '看答案前先猜下一步趋势、出题人埋坑点或对手二阶反制' },
  { id: 'perturb', name: '③ 变更要素预测结果', rule: '锁死其余条件只改 1 个关键要素，逼推结果如何偏移及中间传导步' },
  { id: 'analogy', name: '④ 同构联想', rule: '挂钩已有模型或生活经历，同时答出「1 个相同机制 + 1 个失效边界」' },
  { id: 'premise', name: '⑤ 破前提提问', rule: '揪出未定义模糊词、缺失分母或暗中搭桥的脆弱假设' },
  { id: 'tree', name: '⑥ 知识体系挂树', rule: '写成 IF [具体触发特征] -> THEN [优先动作]，指明替换哪条旧分支' },
  { id: 'feynman', name: '⑦ 闭卷费曼讲解', rule: '遮住原文 30 秒口述骨架，用 3 句大白话讲清（术语堆砌=重讲）' },
])

export function rollNineGridTrigger({
  pool = [],
  stelesCount = 0,
  windowMode = null,
  cadence = null,
  excludeTileId = '',
  excludeDiceFace = 0,
  energyTier = 'L2',
  recentTileIds = [],
  keepTileId = '',
  activeDeclaration = null,
  now = Date.now(),
} = {}) {
  const tiles = buildNineGrid({ pool, stelesCount, now })
  const mode = String(windowMode?.mode || 'general')
  const tier = ['L0', 'L1', 'L2', 'L3'].includes(String(energyTier || '').toUpperCase())
    ? String(energyTier).toUpperCase()
    : 'L2'
  const recentSet = new Set([excludeTileId, ...(Array.isArray(recentTileIds) ? recentTileIds.slice(-3) : [])].filter(Boolean))
  const keepTarget = String(keepTileId || '').trim()
  const lockedTile = keepTarget ? tiles.find((t) => t.id === keepTarget) : null

  let chosen = lockedTile
  if (!chosen) {
    const baseFilter = (t, useRecentSet) => {
      if (useRecentSet ? recentSet.has(t.id) : (t.id === excludeTileId)) return false
      if (tier === 'L0') {
        return t.kind === 'grocery' || t.kind === 'knowledge'
      }
      if (mode === 'desk_moat') {
        return t.kind === 'knowledge' || t.kind === 'bout'
      }
      return t.kind !== 'wanshiming'
    }

    let rawCandidates = tiles.filter((t) => baseFilter(t, true))
    if (!rawCandidates.length) rawCandidates = tiles.filter((t) => baseFilter(t, false))
    if (!rawCandidates.length) rawCandidates = tiles.filter((t) => t.kind !== 'wanshiming')

    const decTerms = activeDeclaration?.task
      ? extractTopicTerms(activeDeclaration.category, activeDeclaration.task)
      : []

    const poolList = rawCandidates.map((t) => {
      let w = 1.0
      if (tier === 'L0') {
        w = t.kind === 'grocery' ? 1.8 : 1.0
      } else if (tier === 'L1') {
        w = (t.actionKind === 'flaw_spot' || t.kind === 'knowledge') ? 1.9 : 0.85
      } else if (mode === 'desk_moat') {
        w = t.kind === 'bout' ? 1.8 : 1.4
      } else if (mode === 'fragmented_digest') {
        if (t.id === 'grid-essay' || t.kind === 'grocery') w = 1.7
        else if (t.kind === 'knowledge') w = 1.3
        else w = 0.7
      }
      if (decTerms.length) {
        const hay = `${t.title || ''} ${t.recommendedTarget || ''} ${t.badge || ''}`.toLowerCase()
        if (decTerms.some((term) => hay.includes(term))) w *= 1.5
      }
      return { tile: t, weight: w }
    })

    const sum = poolList.reduce((acc, x) => acc + x.weight, 0)
    let roll = Math.random() * sum
    chosen = poolList[0].tile
    for (const entry of poolList) {
      roll -= entry.weight
      if (roll <= 0) {
        chosen = entry.tile
        break
      }
    }
  }

  let diceFace = Number(chosen.diceFace) || 1
  if (lockedTile) {
    const prevFace = Number(excludeDiceFace) || diceFace
    diceFace = (prevFace % 6) + 1
  } else if (diceFace === Number(excludeDiceFace)) {
    diceFace = (diceFace % 6) + 1
  }
  const diceMeta = SIX_DICE_MINI[diceFace] || SIX_DICE_MINI[1]
  const scalpelIdx = lockedTile
    ? Math.abs(Math.floor(now / 7) + diceFace) % ROLL_SCALPELS.length
    : ((diceFace - 1 + Math.floor(now / 60_000)) % ROLL_SCALPELS.length)
  const scalpel = ROLL_SCALPELS[scalpelIdx] || ROLL_SCALPELS[0]

  let recommendedAction = 'cadence_5m'
  if (tier === 'L0') {
    recommendedAction = 'live_dice'
  } else if (tier === 'L1') {
    recommendedAction = chosen.actionKind === 'live_dice' ? 'live_dice' : 'flaw_spot'
  } else if (mode === 'desk_moat') {
    recommendedAction = chosen.actionKind === 'flaw_spot' || (now % 4 === 0) ? 'flaw_spot' : 'cadence_5m'
  } else if (mode === 'fragmented_digest') {
    recommendedAction = chosen.actionKind === 'live_dice' || chosen.kind === 'knowledge' ? 'live_dice' : 'cadence_5m'
  } else if (chosen.actionKind === 'flaw_spot' || chosen.actionKind === 'live_dice') {
    recommendedAction = chosen.actionKind
  }

  const target = cleanStr(
    chosen.recommendedTarget || cadence?.target || chosen.title || '完成当前 5 分钟核心切片',
    120,
  )
  const brief = [
    `【九宫格×六骰随机落子 · ${mode === 'desk_moat' ? '桌前护城河' : (mode === 'fragmented_digest' ? '零碎清口窗' : '随时破冰')} · ${tier}】`,
    `靶子格：${chosen.title}（${chosen.badge}）`,
    `思维手术刀：${scalpel.name}（${scalpel.rule}）｜骰${diceFace}·${diceMeta.name} — ${diceMeta.ask}`,
    `执行动作：${target}`,
  ].join('\n')

  return {
    tile: chosen,
    diceFace,
    diceName: diceMeta.name,
    diceAsk: diceMeta.ask,
    scalpel,
    energyTier: tier,
    recommendedAction,
    target,
    brief,
  }
}

export function applyAppeal(usageDayRaw = {}, frameworkRaw = {}, { kind = '', now = Date.now(), day = '' } = {}) {
  const fw = normalizeFramework(frameworkRaw)
  const dayKey = day || new Date(now).toISOString().slice(0, 10)
  const cur = usageDayRaw && usageDayRaw.day === dayKey
    ? { day: dayKey, total: Number(usageDayRaw.total) || 0, physio: Number(usageDayRaw.physio) || 0 }
    : { day: dayKey, total: 0, physio: 0 }

  if (cur.total >= fw.dailyAppealLimit) {
    return {
      ok: false,
      error: `今日申诉额度已用满（${cur.total}/${fw.dailyAppealLimit}），必须正面过局或完成微题。`,
      usage: cur,
    }
  }

  if (kind === 'physio_rest') {
    if (cur.physio >= fw.dailyPhysioRestLimit) {
      return {
        ok: false,
        error: `今日「彻底呆滞·生理停战」额度已用满（${cur.physio}/${fw.dailyPhysioRestLimit}）。若持续极度无力建议线下心身科评估。`,
        usage: cur,
      }
    }
    const next = { day: dayKey, total: cur.total + 1, physio: cur.physio + 1 }
    return {
      ok: true,
      kind,
      grantMinutes: fw.physioRestMin,
      message: `已批准 ${fw.physioRestMin} 分钟生理停战回血，到期轻震重检。`,
      usage: next,
    }
  }

  const next = { day: dayKey, total: cur.total + 1, physio: cur.physio }
  const actionMap = {
    downgrade_micro_quiz: { grantMinutes: 5, message: '申诉降档：连续答对 5 道 #1 亮屏判断微题即解锁。' },
    swap_item: { grantMinutes: 5, message: '已消耗 1 次申诉重抽 1 条知识海素材，继续 5 分钟局。' },
    handoff_gemini_live: { grantMinutes: 10, message: '已携上下文放行进入外部 Gemini 深潜，挂断回来交 1 句结论即销锁。' },
  }
  const hit = actionMap[kind]
  if (!hit) {
    return { ok: false, error: '未知的申诉类型', usage: cur }
  }
  return { ok: true, kind, ...hit, usage: next }
}

export function seedSteles() {
  return SEED_STELES.map((s) => ({ ...s }))
}

export function upsertStele(steles = [], payload = {}, now = Date.now()) {
  const list = Array.isArray(steles) ? steles.map((x) => ({ ...x })) : []
  const title = cleanStr(payload.title, 80)
  const body = String(payload.body || '').trim().slice(0, 1200)
  if (!title || !body) {
    return { ok: false, error: '铭题与举措内容不可为空', steles: list }
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(payload.date || ''))
    ? String(payload.date)
    : new Date(now).toISOString().slice(0, 10)
  const category = ['抉择', '战役', '悟道', '纪元'].includes(payload.category) ? payload.category : '抉择'
  const stage = cleanStr(payload.stage || payload.epoch || category, 32)
  const epoch = cleanStr(payload.epoch || stage, 32)
  const echo = cleanStr(payload.echo, 240)
  const starred = Boolean(payload.starred)
  const links = Array.isArray(payload.links)
    ? [...new Set(payload.links.map((x) => cleanStr(x, 64)).filter(Boolean))].slice(0, 8)
    : null

  const id = cleanStr(payload.id, 64)
  const idx = id ? list.findIndex((x) => x.id === id) : -1
  if (idx >= 0) {
    const prevLinks = Array.isArray(list[idx].links) ? list[idx].links : []
    list[idx] = {
      ...list[idx],
      title,
      date,
      category,
      stage,
      epoch,
      body,
      echo,
      starred,
      links: (links ?? prevLinks).filter((lid) => lid !== list[idx].id),
      updatedAt: new Date(now).toISOString(),
    }
    return { ok: true, item: list[idx], steles: list }
  }
  const created = {
    id: `stele-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    date,
    category,
    stage,
    epoch,
    body,
    echo,
    starred,
    links: links ?? [],
    createdAt: new Date(now).toISOString(),
  }
  list.unshift(created)
  return { ok: true, item: created, steles: list }
}

export function deleteStele(steles = [], id = '') {
  const list = Array.isArray(steles) ? steles : []
  const next = list
    .filter((x) => x && x.id !== id)
    .map((x) => (Array.isArray(x.links) ? { ...x, links: x.links.filter((l) => l !== id) } : x))
  return { ok: next.length < list.length, steles: next }
}

const PERFUNCTORY_SUBMISSION_RE = /^(?:ok|good|done|pass|test|yes|no|好的?|已完成|完成了?|打卡|已做|弄完了?|搞定了?|随便|敷衍|测试|过了?|行|嗯+|哈+|嘿+|[0-9a-zA-Z.\-_!\s]{1,10})$/i

function normalizeKnowledgeAnchor(raw) {
  if (!raw || typeof raw !== 'object') return null
  const claim = cleanStr(raw.claim || raw.title || '', 120)
  if (!claim) return null
  return {
    id: cleanStr(raw.id || '', 64),
    claim,
    question: cleanStr(raw.question || '用 1 句话说明其成立前提或关键反例。', 120),
    source: cleanStr(raw.source || 'quiz', 24),
  }
}

export function defaultCadence(now = 0) {
  return {
    active: false,
    phase: 'idle',
    intervalSec: DEFAULT_FRAMEWORK.fiveMinBoutSec,
    round: 0,
    streak: 0,
    verifiedToday: 0,
    day: now ? new Date(now).toISOString().slice(0, 10) : '',
    target: '',
    goalId: '',
    goalScope: '',
    category: '',
    declarationId: '',
    knowledgeAnchor: null,
    liveLinked: false,
    startedAt: 0,
    dueAt: 0,
    overdueSince: 0,
    lastVerifiedAt: 0,
    lastSubmission: '',
    lastPromptAt: 0,
    allowApps: [],
  }
}

export function normalizeCadence(raw = {}) {
  const base = defaultCadence()
  if (!raw || typeof raw !== 'object') return base
  const phase = ['idle', 'running', 'awaiting_verify'].includes(raw.phase) ? raw.phase : 'idle'
  const active = Boolean(raw.active) && phase !== 'idle'
  return {
    active,
    phase: active ? phase : 'idle',
    intervalSec: clampInt(raw.intervalSec, 60, 1800, base.intervalSec),
    round: Math.max(0, Math.round(Number(raw.round) || 0)),
    streak: Math.max(0, Math.round(Number(raw.streak) || 0)),
    verifiedToday: Math.max(0, Math.round(Number(raw.verifiedToday) || 0)),
    day: cleanStr(raw.day, 16),
    target: cleanStr(raw.target, 140),
    goalId: cleanStr(raw.goalId, 64),
    goalScope: cleanStr(raw.goalScope, 16),
    category: cleanStr(raw.category, 24),
    declarationId: cleanStr(raw.declarationId, 64),
    knowledgeAnchor: normalizeKnowledgeAnchor(raw.knowledgeAnchor),
    liveLinked: Boolean(raw.liveLinked),
    startedAt: Math.max(0, Number(raw.startedAt) || 0),
    dueAt: Math.max(0, Number(raw.dueAt) || 0),
    overdueSince: Math.max(0, Number(raw.overdueSince) || 0),
    lastVerifiedAt: Math.max(0, Number(raw.lastVerifiedAt) || 0),
    lastSubmission: cleanStr(raw.lastSubmission, 500),
    lastPromptAt: Math.max(0, Number(raw.lastPromptAt) || 0),
    allowApps: Array.isArray(raw.allowApps)
      ? raw.allowApps.map((x) => cleanStr(x, 80)).filter(Boolean).slice(0, 12)
      : [],
  }
}

function buildKnowledgeAnchorFromPool(pool = [], frameworkRaw = {}, now = Date.now(), { category = '', target = '' } = {}) {
  const preferredTerms = extractTopicTerms(category, target)
  const picked = sampleKnowledgeItems(pool, frameworkRaw, { count: 1, now, markShown: false, preferredTerms })[0]
  if (!picked) return null
  const diceFaces = Object.values(SIX_DICE_MINI)
  const qPick = diceFaces[Math.abs(Math.floor(now / 1000)) % diceFaces.length]
  return {
    id: cleanStr(picked.id, 64),
    claim: cleanStr(picked.claim, 120),
    question: `${qPick.name}：${cleanStr(qPick.ask, 90)}`,
    source: cleanStr(picked.source || 'quiz', 24),
  }
}

export function startCadence(cadenceRaw = {}, frameworkRaw = {}, opts = {}) {
  const now = Number(opts.now) || Date.now()
  const day = cleanStr(opts.day, 16) || new Date(now).toISOString().slice(0, 10)
  const fw = normalizeFramework(frameworkRaw)
  const cur = normalizeCadence(cadenceRaw)
  const intervalSec = clampInt(opts.intervalSec ?? fw.fiveMinBoutSec, 60, 1800, fw.fiveMinBoutSec)
  const sameDay = cur.day === day
  const resolvedCat = cleanStr(opts.category ?? cur.category, 24)
  const resolvedTargetHint = cleanStr(opts.target, 140) || cur.target
  const knowledgeAnchor = normalizeKnowledgeAnchor(opts.knowledgeAnchor) ||
    (Array.isArray(opts.pool) && opts.pool.length
      ? buildKnowledgeAnchorFromPool(opts.pool, fw, now, { category: resolvedCat, target: resolvedTargetHint })
      : cur.knowledgeAnchor)
  const target = cleanStr(opts.target, 140) || cur.target || (knowledgeAnchor ? `咬定切片：${knowledgeAnchor.claim.slice(0, 60)}` : '5分钟严格切片：咬住眼前这一题或这一句话产出')
  const allowApps = Array.isArray(opts.allowApps)
    ? opts.allowApps.map((x) => cleanStr(x, 80)).filter(Boolean).slice(0, 12)
    : cur.allowApps
  return {
    active: true,
    phase: 'running',
    intervalSec,
    round: (sameDay ? cur.round : 0) + 1,
    streak: sameDay ? cur.streak : 0,
    verifiedToday: sameDay ? cur.verifiedToday : 0,
    day,
    target,
    goalId: cleanStr(opts.goalId ?? cur.goalId, 64),
    goalScope: cleanStr(opts.goalScope ?? cur.goalScope, 16),
    category: cleanStr(opts.category ?? cur.category, 24),
    declarationId: cleanStr(opts.declarationId ?? cur.declarationId, 64),
    knowledgeAnchor,
    liveLinked: Boolean(opts.liveLinked),
    startedAt: now,
    dueAt: now + intervalSec * 1000,
    overdueSince: 0,
    lastVerifiedAt: cur.lastVerifiedAt,
    lastSubmission: cur.lastSubmission,
    lastPromptAt: 0,
    allowApps,
  }
}

export function tickCadence(cadenceRaw = {}, now = Date.now(), day = '') {
  const dayKey = cleanStr(day, 16) || new Date(now).toISOString().slice(0, 10)
  let cur = normalizeCadence(cadenceRaw)
  if (!cur.active) {
    if (cur.day && cur.day !== dayKey) {
      cur = { ...cur, day: dayKey, round: 0, streak: 0, verifiedToday: 0 }
    }
    return {
      cadence: cur,
      phase: 'idle',
      justEnteredOverdue: false,
      dueAlert: false,
      remainingSec: 0,
      overdueSec: 0,
    }
  }
  if (cur.phase === 'running' && cur.dueAt > 0 && now >= cur.dueAt) {
    const next = {
      ...cur,
      phase: 'awaiting_verify',
      overdueSince: cur.dueAt,
      lastPromptAt: now,
    }
    return {
      cadence: next,
      phase: 'awaiting_verify',
      justEnteredOverdue: true,
      dueAlert: true,
      remainingSec: 0,
      overdueSec: Math.max(0, Math.floor((now - cur.dueAt) / 1000)),
    }
  }
  if (cur.phase === 'awaiting_verify') {
    const since = cur.overdueSince || cur.dueAt || now
    const dueAlert = !cur.lastPromptAt || (now - cur.lastPromptAt) >= 45_000
    const next = dueAlert ? { ...cur, lastPromptAt: now } : cur
    return {
      cadence: next,
      phase: 'awaiting_verify',
      justEnteredOverdue: false,
      dueAlert,
      remainingSec: 0,
      overdueSec: Math.max(0, Math.floor((now - since) / 1000)),
    }
  }
  return {
    cadence: cur,
    phase: 'running',
    justEnteredOverdue: false,
    dueAlert: false,
    remainingSec: Math.max(0, Math.ceil((cur.dueAt - now) / 1000)),
    overdueSec: 0,
  }
}

function checkCadenceDeliveryGate(text, prompt = '') {
  const gate = mechanicalPerfunctoryGate(text, { mode: 'delivery', prompt, minChars: 6 })
  if (!gate.ok) return gate
  if (PERFUNCTORY_SUBMISSION_RE.test(text)) {
    return {
      ok: false,
      code: 'perfunctory_phrase',
      why: '拒收「已看/差不多/摸了」等敷衍交代',
      hint: '写出推进了哪道题或哪一步具体结论',
    }
  }
  return { ok: true, code: 'ok', why: '', hint: '' }
}

function isPerfunctoryDelivery(text, prompt = '') {
  return !checkCadenceDeliveryGate(text, prompt).ok
}

export function submitCadenceDelivery(cadenceRaw = {}, steles = [], frameworkRaw = {}, opts = {}) {
  const now = Number(opts.now) || Date.now()
  const dayKey = cleanStr(opts.day, 16) || new Date(now).toISOString().slice(0, 10)
  const fw = normalizeFramework(frameworkRaw)
  const cur = normalizeCadence(cadenceRaw)
  const quizPassed = Boolean(opts.quizPassed)
  const text = cleanStr(opts.submission, 500)

  const gate = quizPassed
    ? { ok: true, code: 'ok', why: '', hint: '' }
    : checkCadenceDeliveryGate(text, cur.target || cur.knowledgeAnchor?.question || '')
  if (!quizPassed && !gate.ok) {
    return {
      ok: false,
      rejected: true,
      code: gate.code,
      error: gate.why || '交付过短或疑似敷衍：请写清你具体推进了哪一题/得出哪条真实结论（至少 6 字且有效信息 >= 4 字符），或连续答对 3 题解锁。',
      hint: gate.hint || '补全你具体推进的动作或结论后再提交',
      cadence: cur,
      steles: Array.isArray(steles) ? steles : [],
      autoStele: null,
    }
  }

  const sameDay = cur.day === dayKey
  const nextStreak = (sameDay ? cur.streak : 0) + 1
  const nextVerifiedToday = (sameDay ? cur.verifiedToday : 0) + 1
  const summaryBody = quizPassed && !text
    ? '连续答对 3 题硬验收过关（高强度唤醒确认）'
    : text

  let nextSteles = Array.isArray(steles) ? steles : []
  let autoStele = null
  if ((fw.autoInscribeWanshiming === true || opts.forceAutoStele === true) && nextStreak > 0 && nextStreak % 3 === 0) {
    const steleRes = upsertStele(nextSteles, {
      title: `5m严验收·${nextStreak}连胜：${(cur.target || '高强度切片').slice(0, 22)}`,
      date: dayKey,
      category: cur.goalScope ? '战役' : '抉择',
      stage: '高频闭环自动铭刻',
      epoch: '高频闭环自动铭刻',
      body: `目标：${cur.target || '当前核心切片'}\n最新交付：${summaryBody}`,
      echo: `单日完成 ${nextVerifiedToday} 轮 · 连胜 ${nextStreak} 轮自动刻入《万世铭》`,
      starred: nextStreak % 6 === 0,
    }, now)
    if (steleRes.ok) {
      nextSteles = steleRes.steles
      autoStele = steleRes.item
    }
  }

  const stagingEntry = {
    id: `stg-cad-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    at: now,
    kind: 'cadence_verify',
    category: cur.category || '5m验收',
    text: `【5m产出】${cur.target ? `${cur.target} -> ` : ''}${summaryBody}`.slice(0, 180),
    blocker: '',
    promoted: false,
    tags: ['5m交付', cur.category || '日常推进'].filter(Boolean),
  }

  const continueNext = opts.continueNext !== false
  const intervalSec = clampInt(cur.intervalSec || fw.fiveMinBoutSec, 60, 1800, fw.fiveMinBoutSec)
  const nextTarget = cleanStr(opts.nextTarget, 140) || cur.target || '继续下一个 5 分钟核心切片'
  let updatedPool = Array.isArray(opts.pool) ? opts.pool : null
  if (updatedPool && cur.knowledgeAnchor?.id) {
    updatedPool = updatedPool.map((c) => (
      c && c.id === cur.knowledgeAnchor.id
        ? { ...c, lastShownAt: now, seenCount: (Number(c.seenCount) || 0) + 1 }
        : c
    ))
  }
  const nextAnchor = continueNext && Array.isArray(updatedPool) && updatedPool.length
    ? buildKnowledgeAnchorFromPool(updatedPool, fw, now + 1000, { category: cur.category, target: nextTarget })
    : cur.knowledgeAnchor
  const nextCadence = continueNext
    ? {
        ...cur,
        active: true,
        phase: 'running',
        intervalSec,
        round: (sameDay ? cur.round : 0) + 1,
        streak: nextStreak,
        verifiedToday: nextVerifiedToday,
        day: dayKey,
        target: nextTarget,
        knowledgeAnchor: nextAnchor,
        startedAt: now,
        dueAt: now + intervalSec * 1000,
        overdueSince: 0,
        lastVerifiedAt: now,
        lastSubmission: summaryBody,
        lastPromptAt: 0,
      }
    : {
        ...cur,
        active: false,
        phase: 'idle',
        streak: nextStreak,
        verifiedToday: nextVerifiedToday,
        day: dayKey,
        dueAt: 0,
        overdueSince: 0,
        lastVerifiedAt: now,
        lastSubmission: summaryBody,
        lastPromptAt: 0,
      }

  return {
    ok: true,
    cadence: nextCadence,
    steles: nextSteles,
    autoStele,
    stagingEntry,
    ...(updatedPool ? { updatedPool } : {}),
    message: autoStele
      ? `验收通过（连胜 ${nextStreak} 轮）！已自动铭刻碑石「${autoStele.title}」，下一轮 ${Math.round(intervalSec / 60)} 分钟已开启。`
      : (continueNext
          ? `验收通过（今日第 ${nextVerifiedToday} 轮 · 连胜 ${nextStreak}），产出已记入临时库，下一轮 ${Math.round(intervalSec / 60)} 分钟已换新知识锚点开启。`
          : `本轮验收通过（今日累计 ${nextVerifiedToday} 轮），结论已记入临时数据库。`),
  }
}

export function stopCadence(cadenceRaw = {}) {
  const cur = normalizeCadence(cadenceRaw)
  return {
    ...cur,
    active: false,
    phase: 'idle',
    dueAt: 0,
    overdueSince: 0,
    lastPromptAt: 0,
  }
}

function normalizeStagingEntry(raw) {
  if (!raw || typeof raw !== 'object') return null
  const text = cleanStr(raw.text || '', 220)
  if (!text) return null
  return {
    id: cleanStr(raw.id || `stg-${Date.now().toString(36)}`, 64),
    at: Math.max(0, Number(raw.at) || 0),
    kind: cleanStr(raw.kind || 'note', 24),
    category: cleanStr(raw.category || '随手记', 24),
    text,
    blocker: cleanStr(raw.blocker || '', 120),
    promoted: Boolean(raw.promoted),
    tags: Array.isArray(raw.tags) ? raw.tags.map((t) => cleanStr(t, 24)).filter(Boolean).slice(0, 6) : [],
  }
}

export function addStagingEntry(inbox = [], payload = {}, now = Date.now()) {
  const list = (Array.isArray(inbox) ? inbox : []).map(normalizeStagingEntry).filter(Boolean)
  const text = cleanStr(payload.text || '', 220)
  if (!text || text.length < 4) {
    return { ok: false, error: '内容太短（至少 4 个字），写清具体事或结论再存入临时库', stagingInbox: list }
  }
  const norm = text.toLowerCase()
  const filtered = list.filter((x) => x.text.toLowerCase() !== norm)
  const entry = {
    id: `stg-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    at: now,
    kind: cleanStr(payload.kind || 'note', 24),
    category: cleanStr(payload.category || '随手记', 24),
    text,
    blocker: cleanStr(payload.blocker || '', 120),
    promoted: false,
    tags: Array.isArray(payload.tags) ? payload.tags.map((t) => cleanStr(t, 24)).filter(Boolean).slice(0, 6) : ['临时库'],
  }
  return {
    ok: true,
    item: entry,
    stagingInbox: [entry, ...filtered].slice(0, 120),
  }
}

export function promoteStagingEntry(inbox = [], id = '') {
  const list = (Array.isArray(inbox) ? inbox : []).map(normalizeStagingEntry).filter(Boolean)
  let hit = null
  const next = list.map((x) => {
    if (x.id === id) {
      hit = { ...x, promoted: true }
      return hit
    }
    return x
  })
  return { ok: Boolean(hit), item: hit, stagingInbox: next }
}

export function deleteStagingEntry(inbox = [], id = '') {
  const list = (Array.isArray(inbox) ? inbox : []).map(normalizeStagingEntry).filter(Boolean)
  const next = list.filter((x) => x.id !== id)
  return { ok: next.length < list.length, stagingInbox: next }
}

/**
 * 固执强制申报：刷题/学习/做正事/休息必须写明具体内容才能纳入大肥鱼体系与双鱼记忆。
 */
export function declareCurrentActivity(state = {}, payload = {}, now = Date.now(), day = '') {
  const dayKey = cleanStr(day, 16) || new Date(now).toISOString().slice(0, 10)
  const category = STUBBORN_CATEGORIES.includes(payload.category) ? payload.category : '刷题'
  const task = cleanStr(payload.task || payload.text || '', 140)
  const blocker = cleanStr(payload.blocker || '', 100)
  const isRest = category === '休息回血'
  const expectedMin = clampInt(payload.expectedMin ?? (isRest ? 20 : 25), 5, 180, 25)

  if (!isRest) {
    if (!task || task.length < 4 || VAGUE_DECLARATION_RE.test(task)) {
      return {
        ok: false,
        error: '调度器拒绝糊弄收编：请写清具体动作/科目/题型（至少 4 字，不能只填“刷题/学习/随便”）。',
      }
    }
  }

  const finalTask = isRest && !task ? '刷题后 L0 零压回血休息（暂不派新题）' : task
  const decId = `dec-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`
  const declaration = {
    id: decId,
    category,
    task: finalTask,
    blocker,
    expectedMin,
    declaredAt: now,
    expiresAt: now + expectedMin * 60_000,
    day: dayKey,
  }
  const stgText = `【正在${category}】${finalTask}${blocker ? `（卡点：${blocker}）` : ''}`
  const added = addStagingEntry(state.stagingInbox, {
    kind: 'declaration',
    category,
    text: stgText,
    blocker,
    tags: ['固执申报', category],
  }, now)

  const bindCadence = payload.bindCadence !== false && !isRest
  const cadenceOpts = bindCadence
    ? {
        target: `[${category}] ${finalTask}`.slice(0, 120),
        category,
        declarationId: decId,
        intervalSec: state.framework?.fiveMinBoutSec || DEFAULT_FRAMEWORK.fiveMinBoutSec,
        pool: state.pool || [],
        now,
        day: dayKey,
      }
    : null

  return {
    ok: true,
    declaration,
    stagingEntry: added.item,
    stagingInbox: added.stagingInbox,
    cadenceOpts,
  }
}

export function evaluateStubbornGate(state = {}, {
  now = Date.now(),
  runningBout = false,
  emergencyActive = false,
  nightLocked = false,
  energyTier = 'L2',
} = {}) {
  const fw = normalizeFramework(state.framework || {})
  const pool = Array.isArray(state.pool) ? state.pool : []
  const suggestedAnchors = sampleKnowledgeItems(pool, fw, { count: 3, now, markShown: false }).map((k) => ({
    id: k.id,
    claim: cleanStr(k.claim, 64),
    source: k.source || 'quiz',
  }))

  const activeDec = state.activeDeclaration && Number(state.activeDeclaration.expiresAt) > now
    ? state.activeDeclaration
    : null

  if (!fw.stubbornGateEnabled) {
    return { required: false, reason: 'disabled', activeDeclaration: activeDec, suggestedAnchors }
  }
  if (emergencyActive || nightLocked || String(energyTier || '').toUpperCase() === 'L0') {
    return { required: false, reason: 'safe_yield', activeDeclaration: activeDec, suggestedAnchors }
  }
  if (activeDec || state.cadence?.active || runningBout) {
    return { required: false, reason: 'already_declared', activeDeclaration: activeDec, suggestedAnchors }
  }
  const lastPrompt = Math.max(0, Number(state.lastStubbornPromptAt) || 0)
  const cooldownMs = fw.stubbornCooldownMin * 60_000
  if (lastPrompt > 0 && now - lastPrompt < cooldownMs) {
    return {
      required: false,
      reason: 'cooldown',
      activeDeclaration: null,
      nextAskAt: lastPrompt + cooldownMs,
      suggestedAnchors,
    }
  }
  return {
    required: true,
    reason: 'missing_declaration',
    activeDeclaration: null,
    suggestedAnchors,
  }
}

export function defaultV6State(now = Date.now()) {
  return {
    v: 1,
    framework: normalizeFramework(DEFAULT_FRAMEWORK),
    pool: seedKnowledgePool(now),
    appeals: { day: new Date(now).toISOString().slice(0, 10), total: 0, physio: 0 },
    steles: seedSteles(),
    lastContract: null,
    cadence: defaultCadence(now),
    pendingFlaw: null,
    stagingInbox: [],
    activeDeclaration: null,
    lastStubbornPromptAt: 0,
    lastMemoryExplain: null,
    recentMemoryDrawIds: [],
    memoryDrawBucket: 0,
    memoryDrawCurrentIds: [],
    recentPreciseIds: [],
    memoryPreciseCurrentIds: [],
    lastOverdoseResetAt: 0,
    blackoutUntil: 0,
    blackoutAllowGeminiNow: true,
    blackoutReason: '',
    lastUntangleAt: 0,
    recentRolledTileIds: [],
    studyQueue: [],
    misconceptions: [],
    routines: seedRoutines(now),
    rules: seedSchedulerRules(now),
  }
}

export function loadV6State(readState, filePath, now = Date.now()) {
  const raw = readState(filePath, null)
  if (!raw || typeof raw !== 'object') {
    return defaultV6State(now)
  }
  return {
    v: 1,
    framework: normalizeFramework(raw.framework || {}),
    pool: Array.isArray(raw.pool) && raw.pool.length ? raw.pool : seedKnowledgePool(now),
    appeals: raw.appeals && typeof raw.appeals === 'object' ? raw.appeals : { day: '', total: 0, physio: 0 },
    steles: Array.isArray(raw.steles) && raw.steles.length ? raw.steles : seedSteles(),
    lastContract: raw.lastContract || null,
    cadence: normalizeCadence(raw.cadence),
    pendingFlaw: raw.pendingFlaw && typeof raw.pendingFlaw === 'object' ? raw.pendingFlaw : null,
    stagingInbox: Array.isArray(raw.stagingInbox) ? raw.stagingInbox.map(normalizeStagingEntry).filter(Boolean).slice(0, 120) : [],
    activeDeclaration: raw.activeDeclaration && typeof raw.activeDeclaration === 'object' ? raw.activeDeclaration : null,
    lastStubbornPromptAt: Math.max(0, Number(raw.lastStubbornPromptAt) || 0),
    lastMemoryExplain: raw.lastMemoryExplain && typeof raw.lastMemoryExplain === 'object' ? raw.lastMemoryExplain : null,
    recentMemoryDrawIds: Array.isArray(raw.recentMemoryDrawIds) ? raw.recentMemoryDrawIds.map((x) => cleanStr(x, 64)).filter(Boolean).slice(-32) : [],
    memoryDrawBucket: Math.max(0, Number(raw.memoryDrawBucket) || 0),
    memoryDrawCurrentIds: Array.isArray(raw.memoryDrawCurrentIds) ? raw.memoryDrawCurrentIds.map((x) => cleanStr(x, 64)).filter(Boolean).slice(0, 8) : [],
    recentPreciseIds: Array.isArray(raw.recentPreciseIds) ? raw.recentPreciseIds.map((x) => cleanStr(x, 64)).filter(Boolean).slice(-24) : [],
    memoryPreciseCurrentIds: Array.isArray(raw.memoryPreciseCurrentIds) ? raw.memoryPreciseCurrentIds.map((x) => cleanStr(x, 64)).filter(Boolean).slice(0, 8) : [],
    lastOverdoseResetAt: Math.max(0, Number(raw.lastOverdoseResetAt) || 0),
    blackoutUntil: Math.max(0, Number(raw.blackoutUntil) || 0),
    blackoutAllowGeminiNow: raw.blackoutAllowGeminiNow !== undefined ? Boolean(raw.blackoutAllowGeminiNow) : true,
    blackoutReason: cleanStr(raw.blackoutReason || '', 120),
    lastUntangleAt: Math.max(0, Number(raw.lastUntangleAt) || 0),
    recentRolledTileIds: Array.isArray(raw.recentRolledTileIds) ? raw.recentRolledTileIds.map((x) => cleanStr(x, 48)).filter(Boolean).slice(-6) : [],
    studyQueue: Array.isArray(raw.studyQueue) ? raw.studyQueue.filter((x) => x && typeof x === 'object').slice(0, 240) : [],
    misconceptions: Array.isArray(raw.misconceptions) ? raw.misconceptions.filter((x) => x && typeof x === 'object').slice(0, 60) : [],
    routines: Array.isArray(raw.routines) ? raw.routines.map((r) => normalizeRoutine(r, now)).filter(Boolean).slice(0, 60) : seedRoutines(now),
    rules: Array.isArray(raw.rules) ? raw.rules.map((r) => normalizeSchedulerRule(r, now)).filter(Boolean).slice(0, 40) : seedSchedulerRules(now),
  }
}

export function resolveModalityPresetPatch(presetRaw = 'plan_live_strict') {
  const p = String(presetRaw || '').trim()
  if (p === 'rest_l0') {
    return {
      preset: 'rest_l0',
      presetLabel: '🟢 休息自由',
      frameworkPatch: {
        modalityPreset: 'rest_l0',
        planLiveRequireStrict: false,
        stubbornGateEnabled: false,
      },
      liveCorePatch: {
        energyTier: 'L0',
        alwaysOnLive: false,
        keeperStrict: false,
      },
    }
  }
  if (p === 'plan_verify') {
    return {
      preset: 'plan_verify',
      presetLabel: '🟡 计划验收',
      frameworkPatch: {
        modalityPreset: 'plan_verify',
        planLiveRequireStrict: false,
        liveKeepAliveUnlock: true,
        stubbornGateEnabled: true,
      },
      liveCorePatch: {
        energyTier: 'L2',
        alwaysOnLive: false,
        keeperStrict: true,
      },
    }
  }
  return {
    preset: 'plan_live_strict',
    presetLabel: '🔴 计划×Live长连',
    frameworkPatch: {
      modalityPreset: 'plan_live_strict',
      planLiveRequireStrict: true,
      liveKeepAliveUnlock: true,
      stubbornGateEnabled: true,
    },
    liveCorePatch: {
      enabled: true,
      alwaysOnLive: true,
      keeperStrict: true,
      headsetKeepalive: true,
      preferredMode: 'live',
      textGraceUntil: 0,
      energyTier: 'L2',
    },
  }
}

const CHECK_MODE_LABELS = Object.freeze({
  any_live: '语音即可',
  visual_live: '录屏或摄像头二选一',
  screen_share_required: '必须开共享屏/录屏',
  camera_required: '必须开摄像头',
})

const VERIFY_TYPE_LABELS = Object.freeze({
  causal_text: '防敷衍因果交付',
  quiz_10: '锁屏真题连刷 10 题',
  study_recall: '原资料 60s 主动回忆',
  live_accompany: 'Live 真在线伴随+结论',
})

/**
 * 将分散在框架/Live核/托管哨兵里的设定收束为一张清晰自洽的「计划模态硬设定总合同」。
 */
export function buildPlanModalitySpec({
  framework = null,
  liveCore = null,
  custodyPolicy = null,
  liveSignals = null,
} = {}) {
  const fw = normalizeFramework(framework || {})
  const lc = liveCore && typeof liveCore === 'object' ? liveCore : {}
  const cp = custodyPolicy && typeof custodyPolicy === 'object' ? custodyPolicy : {}
  const sig = liveSignals && typeof liveSignals === 'object' ? liveSignals : {}

  const preset = ['rest_l0', 'plan_verify', 'plan_live_strict'].includes(fw.modalityPreset)
    ? fw.modalityPreset
    : 'plan_live_strict'
  const presetMeta = resolveModalityPresetPatch(preset)
  const liveCheckMode = ['any_live', 'visual_live', 'screen_share_required', 'camera_required'].includes(String(lc.liveCheckMode || '').toLowerCase())
    ? String(lc.liveCheckMode).toLowerCase()
    : fw.liveCheckMode
  const autoKickoffEnabled = cp.autoKickoffEnabled !== undefined ? Boolean(cp.autoKickoffEnabled) : fw.planAutoKickoffEnabled
  const adaptiveSplitEnabled = cp.adaptiveSplitEnabled !== undefined ? Boolean(cp.adaptiveSplitEnabled) : fw.planAdaptiveSplitEnabled
  const probeTier = String(
    sig.probeTier || (sig.shizukuKernelAvailable ? 'kernel_shizuku' : ((sig.geminiFgsActive || sig.geminiNetActive) ? 'fgs_traffic' : 'hardware_notif')),
  )
  const probeTierLabel = probeTier === 'kernel_shizuku'
    ? 'Shizuku 内核实名'
    : (probeTier === 'fgs_traffic' ? 'FGS + 流量实名' : '硬件 + 通知兜底')

  return {
    preset,
    presetLabel: presetMeta.presetLabel,
    liveCheckMode,
    liveCheckModeLabel: CHECK_MODE_LABELS[liveCheckMode] || '语音即可',
    liveDropGraceSec: fw.liveDropGraceSec,
    planGraceSec: fw.planGraceSec,
    defaultVerifyType: fw.planDefaultVerifyType,
    defaultVerifyLabel: VERIFY_TYPE_LABELS[fw.planDefaultVerifyType] || '防敷衍因果交付',
    autoKickoffEnabled,
    adaptiveSplitEnabled,
    lunchFreeWindow: fw.planLunchFreeWindow,
    sleepCurfewWindow: fw.planSleepCurfewWindow,
    supervision: {
      probeTier,
      probeTierLabel,
      shizukuKernelAvailable: Boolean(sig.shizukuKernelAvailable),
      kernelMicRunning: Boolean(sig.kernelMicRunning),
      kernelCameraRunning: Boolean(sig.kernelCameraRunning),
      kernelScreenRunning: Boolean(sig.kernelScreenRunning),
      geminiFgsActive: Boolean(sig.geminiFgsActive),
      geminiNetActive: Boolean(sig.geminiNetActive),
      geminiNetBytesDelta: Math.max(0, Number(sig.geminiNetBytesDelta) || 0),
      liveMutedOrIdleSuspect: Boolean(sig.liveMutedOrIdleSuspect),
    },
    rulesSummary: [
      `运行档位：${presetMeta.presetLabel}（Live 要求：${CHECK_MODE_LABELS[liveCheckMode] || '语音即可'}，掉线宽限 ${fw.liveDropGraceSec}s）`,
      `逾期缓冲：${fw.planGraceSec}s 倒计时未交直转 P3 验收严锁（剔除娱乐/视频 App）`,
      `过关标准：${VERIFY_TYPE_LABELS[fw.planDefaultVerifyType] || '防敷衍因果交付'}（全量过 0-token 防敷衍硬闸门）`,
      `刚性护栏：${autoKickoffEnabled ? '09:15/14:45 未定计划自动建 25m 块；' : ''}${adaptiveSplitEnabled ? '逾期缩块 2×25m；' : ''}午休 ${fw.planLunchFreeWindow} 放风 · 深夜 ${fw.planSleepCurfewWindow} 睡锁`,
    ],
  }
}

export function buildUnifiedModeSummary({
  framework = null,
  liveCore = null,
  lockArbiter = null,
  planActive = false,
  planTitle = '',
  planVerifyOverdue = false,
  cadence = null,
  activeDeclaration = null,
  liveOnline = false,
  liveDroppedToText = false,
  liveRequiredNow = false,
  now = Date.now(),
} = {}) {
  const fw = normalizeFramework(framework || {})
  const lc = liveCore && typeof liveCore === 'object' ? liveCore : {}
  const energyTier = String(lc.energyTier || 'L2').toUpperCase()
  const preset = energyTier === 'L0'
    ? 'rest_l0'
    : (['rest_l0', 'plan_verify', 'plan_live_strict'].includes(fw.modalityPreset)
        ? fw.modalityPreset
        : (lc.alwaysOnLive ? 'plan_live_strict' : 'plan_verify'))
  const presetMeta = resolveModalityPresetPatch(preset)

  const resolvedPlanActive = Boolean(planActive || cadence?.active || (activeDeclaration && Number(activeDeclaration.expiresAt) > now))
  const resolvedPlanTitle = cleanStr(
    planTitle || cadence?.target || activeDeclaration?.task || '',
    80,
  )
  const continuousSec = Math.max(0, Math.round(Number(lc.liveContinuousSec) || 0))
  const longestSec = Math.max(continuousSec, Math.round(Number(lc.liveLongestSecToday) || 0))
  const dropCountToday = Math.max(0, Math.round(Number(lc.liveDropCountToday) || 0))
  const accompanyMin = fw.liveAccompanyVerifyMin
  const liveAccompanyReady = continuousSec >= Math.min(300, accompanyMin * 60) || longestSec >= accompanyMin * 60
  const contMinLabel = Math.max(1, Math.floor(continuousSec / 60))

  const lockPrio = String(lockArbiter?.priority || 'P6')
  const lockLabel = cleanStr(lockArbiter?.label || '自由推进态', 40)
  const lockActive = Boolean(lockArbiter?.active)

  let interactionSummary = '计划护航待命：进入计划块或开启 5m 节拍后自动联动验收锁'
  let primaryAction = 'start_plan'

  if (preset === 'rest_l0') {
    interactionSummary = 'L0 休息停战态：不强锁、不拉回，仅留深夜底线'
    primaryAction = 'none'
  } else if (liveOnline && (planVerifyOverdue || lockPrio === 'P3')) {
    interactionSummary = `Live 真通话伴随中（已连 ${continuousSec >= 60 ? `${contMinLabel} 分钟` : `${continuousSec} 秒`}）：允许留在 Live 与工作工具冲刺，挂断 Live 立刻回 P3 严锁`
    primaryAction = liveAccompanyReady ? 'verify_now' : 'none'
  } else if (liveOnline) {
    interactionSummary = `Live 真通话在线（已连 ${continuousSec >= 60 ? `${contMinLabel} 分钟` : `${continuousSec} 秒`}）：后台刷题/看笔记全程免分心锁`
    primaryAction = (cadence?.active && cadence?.phase === 'awaiting_verify') ? 'verify_now' : 'none'
  } else if (liveDroppedToText && liveRequiredNow) {
    interactionSummary = '⚠️ 已退出 Gemini Live（停在文字页不算在线）：正在强制拉回 Live'
    primaryAction = 'return_live'
  } else if (liveRequiredNow && lockActive) {
    interactionSummary = '⚠️ 计划×Live 长连要求保持语音/共享屏：已锁非相关应用，重连 Live 立即放行'
    primaryAction = 'return_live'
  } else if (planVerifyOverdue || lockPrio === 'P3') {
    interactionSummary = 'P3 验收锁生效中：交出具体交付物即可解封，开 Live 可获伴随冲刺'
    primaryAction = 'verify_now'
  } else if (resolvedPlanActive) {
    interactionSummary = `计划护航中（${resolvedPlanTitle || '当前块'}）：${fw.planLiveRequireStrict ? '要求 Live 伴随在线' : '按计划时段与验收锁联动'}`
    primaryAction = fw.planLiveRequireStrict ? 'return_live' : 'verify_now'
  }

  return {
    preset: presetMeta.preset,
    presetLabel: presetMeta.presetLabel,
    planActive: resolvedPlanActive,
    planTitle: resolvedPlanTitle,
    planVerifyOverdue: Boolean(planVerifyOverdue || lockPrio === 'P3'),
    liveOnline: Boolean(liveOnline),
    liveDroppedToText: Boolean(liveDroppedToText),
    liveRequiredNow: Boolean(liveRequiredNow),
    liveContinuousSec: continuousSec,
    liveLongestSecToday: longestSec,
    liveDropCountToday: dropCountToday,
    liveAccompanyVerifyMin: accompanyMin,
    liveAccompanyReady,
    activeLockPriority: lockPrio,
    activeLockLabel: lockLabel,
    activeLockActive: lockActive,
    interactionSummary,
    primaryAction,
  }
}

export const STUDY_CARD_KINDS = Object.freeze(['first_guess', 'perturb', 'feynman'])

const STUDY_INTERVAL_DAYS = Object.freeze([1, 3, 7, 14])

function computeStudyStats(queue = [], misconceptions = [], now = Date.now()) {
  const list = Array.isArray(queue) ? queue : []
  const total = list.length
  const mastered = list.filter((c) => c && c.status === 'mastered').length
  const due = list.filter((c) => c && c.status !== 'mastered' && (Number(c.nextReviewAt) || 0) <= now).length
  const active = Math.max(0, total - mastered)
  return {
    total,
    active,
    due,
    mastered,
    misconceptionsCount: Array.isArray(misconceptions) ? misconceptions.length : 0,
  }
}

function buildStudyCardPrompt(snippet, cardKind) {
  const clean = cleanStr(snippet, 180)
  if (cardKind === 'first_guess') {
    const mid = Math.max(10, Math.floor(clean.length * 0.55))
    const head = clean.slice(0, mid)
    return {
      clue: `${head}……（已遮蔽后半句）`,
      prompt: '先猜后看：顺着前半句，它后面最可能推出什么结论或坑？',
    }
  }
  if (cardKind === 'perturb') {
    return {
      clue: clean,
      prompt: '变更要素：如果把里面 1 个关键条件改反或去掉，结果往哪偏？说明中间那 1 步。',
    }
  }
  return {
    clue: clean,
    prompt: '3 句费曼+挑刺：不照抄原句，用大白话说清核心因果并点出 1 个暗含前提。',
  }
}

/**
 * 原资料切片入库（Incremental Reading）：将长原资料切分去重，轮换生成带同屏靶子的微考卡并同步喂入知识海。
 */
export function ingestStudyMaterial(queue = [], pool = [], rawText = '', { title = '', source = 'raw', now = Date.now() } = {}) {
  const raw = String(rawText || '').trim()
  const gate = mechanicalPerfunctoryGate(raw, { mode: 'chat', minChars: 8, energyTier: 'L2' })
  if (!gate.ok) {
    return {
      ok: false,
      error: gate.why || '原资料太短或无效，至少输入一句完整事实/题目材料',
      addedCards: [],
      skipped: 0,
      studyQueue: Array.isArray(queue) ? queue : [],
      pool: Array.isArray(pool) ? pool : [],
      stats: computeStudyStats(queue, [], now),
    }
  }

  const baseQueue = Array.isArray(queue) ? queue.filter((x) => x && typeof x === 'object') : []
  const existingKeys = new Set(baseQueue.map((c) => cleanStr(c.rawSnippet, 80).toLowerCase()))

  const chunks = raw
    .split(/\r?\n|[。！？；;!?]+/)
    .map((s) => s.replace(/^[\s\-*•\d.)、]+/, '').replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 16 && s.length <= 220)

  const candidates = chunks.length ? chunks : [raw.slice(0, 200)]
  const cleanTitle = cleanStr(title, 40) || '原资料切片'
  const addedCards = []
  let skipped = 0

  for (let i = 0; i < candidates.length && addedCards.length < 6; i += 1) {
    const snippet = cleanStr(candidates[i], 180)
    const key = snippet.slice(0, 80).toLowerCase()
    if (!snippet || existingKeys.has(key)) {
      skipped += 1
      continue
    }
    const kind = STUDY_CARD_KINDS[(baseQueue.length + addedCards.length) % STUDY_CARD_KINDS.length]
    const built = buildStudyCardPrompt(snippet, kind)
    existingKeys.add(key)
    addedCards.push({
      id: `sc-${now.toString(36)}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      title: cleanTitle,
      source: cleanStr(source, 24) || 'raw',
      rawSnippet: snippet,
      cardKind: kind,
      clue: built.clue,
      prompt: built.prompt,
      energyLevel: kind === 'first_guess' ? 'L1' : 'L2',
      timeLimitSec: kind === 'feynman' ? 75 : 60,
      attempts: 0,
      failCount: 0,
      status: 'active',
      createdAt: now,
      nextReviewAt: now,
      lastAnsweredAt: 0,
      lastAnswer: '',
    })
  }

  const nextQueue = [...addedCards, ...baseQueue].slice(0, 240)
  const poolIngest = ingestClipboardOrText(pool, raw, { source: source === 'raw' ? 'gemini' : source, now })
  const nextPool = Array.isArray(poolIngest?.pool) ? poolIngest.pool : (Array.isArray(pool) ? pool : [])

  return {
    ok: addedCards.length > 0,
    error: addedCards.length > 0 ? '' : '这批切片已存在于学习队列中，请投喂新资料',
    addedCards,
    addedCount: addedCards.length,
    skipped,
    poolAddedCount: Array.isArray(poolIngest?.added) ? poolIngest.added.length : 0,
    studyQueue: nextQueue,
    pool: nextPool,
    stats: computeStudyStats(nextQueue, [], now),
  }
}

/**
 * 按当前精力档位抽取 1 张微考卡（L0 轻保护 / L1 热脑先猜 / L2-L3 错卡与到期优先）。
 */
export function drawStudyCard(queue = [], { energyTier = 'L2', now = Date.now() } = {}) {
  const tier = ['L0', 'L1', 'L2', 'L3'].includes(String(energyTier || '').toUpperCase())
    ? String(energyTier).toUpperCase()
    : 'L2'
  const list = Array.isArray(queue) ? queue : []
  const active = list.filter((c) => c && c.status !== 'mastered')
  const stats = computeStudyStats(list, [], now)
  if (!active.length) {
    return {
      ok: false,
      card: null,
      restRecommended: tier === 'L0',
      stats,
      error: '当前没有待学原资料切片，先投喂一段真题错因或原资料吧',
    }
  }

  const due = active.filter((c) => (Number(c.nextReviewAt) || 0) <= now)
  const candidates = due.length ? due : active
  let sorted = [...candidates]

  if (tier === 'L0' || tier === 'L1') {
    sorted.sort((a, b) => {
      const aGuess = a.cardKind === 'first_guess' ? 0 : 1
      const bGuess = b.cardKind === 'first_guess' ? 0 : 1
      if (aGuess !== bGuess) return aGuess - bGuess
      return (a.rawSnippet?.length || 0) - (b.rawSnippet?.length || 0)
    })
  } else {
    sorted.sort((a, b) => {
      const aFail = Number(a.failCount) || 0
      const bFail = Number(b.failCount) || 0
      if (aFail !== bFail) return bFail - aFail
      const aKind = a.cardKind === 'first_guess' ? 1 : 0
      const bKind = b.cardKind === 'first_guess' ? 1 : 0
      if (aKind !== bKind) return aKind - bKind
      return (Number(a.nextReviewAt) || 0) - (Number(b.nextReviewAt) || 0)
    })
  }

  return {
    ok: true,
    card: sorted[0],
    restRecommended: tier === 'L0',
    energyTier: tier,
    stats,
  }
}

/**
 * 提交原资料微考卡回答：过 0-token 机械防敷衍硬闸门，失败记入误区账本，通过则推进 FSRS 间隔并产记忆增量。
 */
export function submitStudyCardAnswer(queue = [], misconceptions = [], { cardId = '', answer = '', elapsedSec = 0, now = Date.now() } = {}) {
  const list = Array.isArray(queue) ? [...queue] : []
  const misc = Array.isArray(misconceptions) ? [...misconceptions] : []
  const idx = list.findIndex((c) => c && c.id === cardId)
  if (idx < 0) {
    return {
      ok: false,
      rejected: false,
      error: '未找到对应的学习切片卡片',
      studyQueue: list,
      misconceptions: misc,
      stats: computeStudyStats(list, misc, now),
    }
  }

  const card = list[idx]
  const cleanAns = cleanStr(answer, 600)
  const gate = mechanicalPerfunctoryGate(cleanAns, {
    mode: 'recall',
    prompt: `${card.clue || ''} ${card.rawSnippet || ''} ${card.prompt || ''}`,
    minChars: 8,
    requireSlot: card.cardKind !== 'first_guess',
  })

  if (!gate.ok) {
    const nextFail = (Number(card.failCount) || 0) + 1
    const updatedCard = {
      ...card,
      failCount: nextFail,
      lastAnsweredAt: now,
    }
    list[idx] = updatedCard
    const nextMisc = [
      {
        id: `mc-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        cardId: card.id,
        title: card.title || '原资料切片',
        code: gate.code,
        reason: gate.why,
        answer: cleanAns.slice(0, 80),
        at: now,
      },
      ...misc,
    ].slice(0, 60)

    return {
      ok: false,
      rejected: true,
      code: gate.code,
      error: gate.why,
      hint: gate.hint,
      card: updatedCard,
      studyQueue: list,
      misconceptions: nextMisc,
      stats: computeStudyStats(list, nextMisc, now),
    }
  }

  const nextAttempts = (Number(card.attempts) || 0) + 1
  const mastered = nextAttempts >= 4
  const intervalDays = STUDY_INTERVAL_DAYS[Math.min(STUDY_INTERVAL_DAYS.length - 1, nextAttempts - 1)]
  const updatedCard = {
    ...card,
    attempts: nextAttempts,
    status: mastered ? 'mastered' : 'active',
    lastAnsweredAt: now,
    lastAnswer: cleanAns.slice(0, 240),
    elapsedSec: Math.max(0, Math.round(Number(elapsedSec) || 0)),
    nextReviewAt: now + intervalDays * DAY_MS,
  }
  list[idx] = updatedCard

  const kindLabel = card.cardKind === 'first_guess' ? '先猜后看' : (card.cardKind === 'perturb' ? '变更要素' : '费曼挑刺')
  const memoryIncrement = `【记忆增量·${kindLabel}】${card.title || '原资料'} -> ${cleanAns.slice(0, 120)}`
  const stagingEntry = {
    id: `stg-study-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    at: now,
    kind: 'study_recall',
    category: '学习回忆',
    text: memoryIncrement.slice(0, 180),
    blocker: '',
    promoted: false,
    tags: ['原资料切片', kindLabel],
  }

  return {
    ok: true,
    passed: true,
    rejected: false,
    card: updatedCard,
    memoryIncrement,
    stagingEntry,
    studyQueue: list,
    misconceptions: misc,
    stats: computeStudyStats(list, misc, now),
    message: mastered
      ? `🎉 连续过关 ${nextAttempts} 次！切片「${card.title}」已毕业掌握`
      : `✓ 过关（已过 ${nextAttempts} 次，下次复习 +${intervalDays} 天）：${memoryIncrement}`,
  }
}

// ---------------------------------------------------------------------------
// 统一灵活调度核（V7 Scheduler Kernel：长线战役 + 每日时间块 + 短期内务积木 + TCA 规则引擎 + 能力坞）
// ---------------------------------------------------------------------------

export const ROUTINE_TIERS = Object.freeze(['long', 'daily', 'micro'])
export const ROUTINE_ACTION_TYPES = Object.freeze([
  'checklist',
  'cadence',
  'lock',
  'quiz',
  'study_recall',
  'live',
  'bout',
])
export const SCHEDULER_RULE_VARS = Object.freeze([
  'hour',
  'minuteOfDay',
  'windowMode',
  'energyTier',
  'liveOnline',
  'lockActive',
  'lockPriority',
  'dueStudyCards',
  'dueBankReview',
  'pendingDailyTasks',
  'pendingMicroCount',
  'completedMicroCount',
  'runningBout',
  'cadenceActive',
  'cadenceOverdue',
  'horizonAlertsCount',
])

const ENERGY_RANK = Object.freeze({ L0: 0, L1: 1, L2: 2, L3: 3 })

function normalizePluginAction(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const type = ROUTINE_ACTION_TYPES.includes(String(src.type || '').trim())
    ? String(src.type).trim()
    : 'checklist'
  const params = src.params && typeof src.params === 'object' && !Array.isArray(src.params)
    ? { ...src.params }
    : {}
  return { type, params }
}

function normalizeStepsList(raw) {
  const arr = Array.isArray(raw)
    ? raw
    : String(raw || '').split(/\r?\n/)
  return arr
    .map((s) => cleanStr(s, 90))
    .filter(Boolean)
    .slice(0, 8)
}

function normalizeRoutine(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return null
  const title = cleanStr(raw.title || '', 80)
  if (!title) return null
  const steps = normalizeStepsList(raw.steps)
  const doneDay = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.doneDay || '').trim())
    ? String(raw.doneDay).trim()
    : ''
  const doneSteps = Array.isArray(raw.doneSteps)
    ? [...new Set(raw.doneSteps.map((x) => Math.round(Number(x))).filter((i) => Number.isInteger(i) && i >= 0 && i < steps.length))]
    : []
  const tier = ROUTINE_TIERS.includes(String(raw.tier || '').trim()) ? String(raw.tier).trim() : 'micro'
  const energyMin = ['L0', 'L1', 'L2', 'L3'].includes(String(raw.energyMin || '').toUpperCase())
    ? String(raw.energyMin).toUpperCase()
    : 'L0'
  return {
    id: cleanStr(raw.id || `rt-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`, 48),
    title,
    tier,
    category: cleanStr(raw.category || '内务', 24) || '内务',
    durationMin: clampInt(raw.durationMin, 1, 240, 5),
    windowHint: cleanStr(raw.windowHint || 'any', 24) || 'any',
    energyMin,
    steps,
    pluginAction: normalizePluginAction(raw.pluginAction),
    enabled: raw.enabled !== false,
    doneDay,
    doneSteps,
    streak: Math.max(0, Math.round(Number(raw.streak) || 0)),
    lastDoneAt: Math.max(0, Number(raw.lastDoneAt) || 0),
    createdAt: Math.max(0, Number(raw.createdAt) || now),
  }
}

export function seedRoutines(now = Date.now()) {
  const list = [
    {
      id: 'rt-micro-desk-reset',
      title: '桌前 3 分钟清场复位',
      tier: 'micro',
      category: '内务',
      durationMin: 3,
      windowHint: 'desk_moat',
      energyMin: 'L0',
      steps: ['清空桌面只留纸笔/题本', '手机放一臂外或开防分心锁', '倒一杯温水并写下本轮唯一切口'],
      pluginAction: { type: 'checklist', params: {} },
    },
    {
      id: 'rt-micro-quiz-warmup',
      title: '题库 10 题热身挣余额',
      tier: 'micro',
      category: '刷题',
      durationMin: 6,
      windowHint: 'fragmented',
      energyMin: 'L1',
      steps: ['打开锁屏题库连刷 10 题挣 5m 余额', '错题立即标记不硬扛'],
      pluginAction: { type: 'quiz', params: { count: 10 } },
    },
    {
      id: 'rt-micro-study-recall',
      title: '原资料 60 秒主动回忆',
      tier: 'micro',
      category: '复习',
      durationMin: 2,
      windowHint: 'fragmented',
      energyMin: 'L1',
      steps: ['抽 1 张原资料微考卡 60 秒作答', '写清因果链过防敷衍闸门'],
      pluginAction: { type: 'study_recall', params: {} },
    },
    {
      id: 'rt-daily-mainline-lock',
      title: '今日主线白名单冲刺 60m',
      tier: 'daily',
      category: '备考',
      durationMin: 60,
      windowHint: 'desk_moat',
      energyMin: 'L2',
      steps: ['确认今日主航道交付物', '开启严格白名单锁冲刺 1 局', '结束回填 1 句真实进度'],
      pluginAction: { type: 'lock', params: { minutes: 60, strict: true } },
    },
    {
      id: 'rt-micro-night-housekeeping',
      title: '睡前 5 分钟收桌与切片归档',
      tier: 'micro',
      category: '内务',
      durationMin: 5,
      windowHint: 'evening',
      energyMin: 'L0',
      steps: ['桌面书本与充电线归位', '把今日 1 条关键错因喂进原资料切片', '定下明早第 1 个 5 分钟切口'],
      pluginAction: { type: 'checklist', params: {} },
    },
    {
      id: 'rt-long-campaign-audit',
      title: '长线战役周度核对与减枝',
      tier: 'long',
      category: '复盘',
      durationMin: 15,
      windowHint: 'weekly',
      energyMin: 'L2',
      steps: ['核对长期战役倒计时与预警节点', '砍掉 1 个低 ROI 杂事并更新本周里程碑'],
      pluginAction: { type: 'checklist', params: {} },
    },
  ]
  return list.map((item, idx) => normalizeRoutine({ ...item, createdAt: now - (6 - idx) * 60_000 }, now)).filter(Boolean)
}

const VALID_RULE_ACTIONS = Object.freeze([
  'start_cadence',
  'draw_study',
  'run_routine',
  'open_plan',
  'open_quiz',
  'open_lock',
  'open_live',
])

function normalizeRuleAction(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const type = VALID_RULE_ACTIONS.includes(String(src.type || '').trim())
    ? String(src.type).trim()
    : 'start_cadence'
  return {
    type,
    label: cleanStr(src.label || '立即执行', 48) || '立即执行',
    targetId: cleanStr(src.targetId || '', 48),
    params: src.params && typeof src.params === 'object' && !Array.isArray(src.params) ? { ...src.params } : {},
  }
}

function normalizeSchedulerRule(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return null
  const name = cleanStr(raw.name || '', 64)
  if (!name) return null
  let condition = raw.condition
  if (typeof condition === 'string') {
    try { condition = JSON.parse(condition) } catch { return null }
  }
  if (!condition || typeof condition !== 'object') return null
  const val = jlValidate(condition, { vars: SCHEDULER_RULE_VARS })
  if (!val.ok) return null
  const actionRaw = raw.ruleAction && typeof raw.ruleAction === 'object'
    ? raw.ruleAction
    : (raw.action && typeof raw.action === 'object'
        ? raw.action
        : { type: raw.actionType, label: raw.actionLabel, targetId: raw.targetId })
  return {
    id: cleanStr(raw.id || `rule-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`, 48),
    name,
    trigger: cleanStr(raw.trigger || 'tick', 24) || 'tick',
    condition,
    action: normalizeRuleAction(actionRaw),
    priority: clampInt(raw.priority, 1, 100, 60),
    cooldownMin: clampInt(raw.cooldownMin, 0, 720, 15),
    enabled: raw.enabled !== false,
    lastTriggeredAt: Math.max(0, Number(raw.lastTriggeredAt) || 0),
    createdAt: Math.max(0, Number(raw.createdAt) || now),
  }
}

export function seedSchedulerRules(now = Date.now()) {
  const list = [
    {
      id: 'rule-desk-idle-kick',
      name: '桌前防空转 · 自动开 5m 节拍',
      trigger: 'tick',
      condition: {
        and: [
          { '==': [{ var: 'windowMode' }, 'desk_moat'] },
          { '!': { var: 'runningBout' } },
          { '!': { var: 'cadenceActive' } },
          { '!=': [{ var: 'energyTier' }, 'L0'] },
        ],
      },
      action: { type: 'start_cadence', label: '启动 5m 防空转节拍' },
      priority: 80,
      cooldownMin: 15,
    },
    {
      id: 'rule-study-due-nudge',
      name: '碎片时间 · 优先抽原资料回忆卡',
      trigger: 'study_due',
      condition: {
        and: [
          { '>=': [{ var: 'dueStudyCards' }, 1] },
          { '!=': [{ var: 'energyTier' }, 'L0'] },
          { in: [{ var: 'windowMode' }, ['fragmented_digest', 'general']] },
        ],
      },
      action: { type: 'draw_study', label: '抽 1 张 60s 原资料微考卡' },
      priority: 70,
      cooldownMin: 20,
    },
    {
      id: 'rule-l0-protect',
      name: 'L0 低耗保护 · 只做 3m 轻量内务',
      trigger: 'energy_change',
      condition: { '==': [{ var: 'energyTier' }, 'L0'] },
      action: { type: 'run_routine', targetId: 'rt-micro-desk-reset', label: 'L0 低耗保护 · 只做 3 分钟轻量内务' },
      priority: 90,
      cooldownMin: 30,
    },
    {
      id: 'rule-horizon-alert',
      name: '长线战役节点预警提醒',
      trigger: 'tick',
      condition: {
        and: [
          { '>': [{ var: 'horizonAlertsCount' }, 0] },
          { '!=': [{ var: 'energyTier' }, 'L0'] },
        ],
      },
      action: { type: 'open_plan', label: '处理长线战役预警节点' },
      priority: 65,
      cooldownMin: 60,
    },
  ]
  return list.map((r, idx) => normalizeSchedulerRule({ ...r, createdAt: now - (4 - idx) * 60_000 }, now)).filter(Boolean)
}

export function upsertRoutine(routines = [], payload = {}, now = Date.now()) {
  const list = (Array.isArray(routines) ? routines : []).map((r) => normalizeRoutine(r, now)).filter(Boolean)
  const title = cleanStr(payload?.title || '', 80)
  if (title.length < 2) {
    return { ok: false, error: '积木名称至少 2 个字', routines: list }
  }
  const reqId = cleanStr(payload?.id || '', 48)
  const existing = reqId ? list.find((r) => r.id === reqId) : null
  const nextItem = normalizeRoutine({
    ...(existing || {}),
    ...payload,
    id: existing ? existing.id : (reqId || `rt-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`),
    title,
    createdAt: existing ? existing.createdAt : now,
  }, now)
  if (!nextItem) {
    return { ok: false, error: '积木格式无效', routines: list }
  }
  const nextList = existing
    ? list.map((r) => (r.id === existing.id ? nextItem : r))
    : [nextItem, ...list].slice(0, 60)
  return { ok: true, routine: nextItem, routines: nextList }
}

export function toggleRoutine(routines = [], id = '', enabled) {
  const list = Array.isArray(routines) ? [...routines] : []
  const targetId = cleanStr(id, 48)
  let updated = null
  const next = list.map((r) => {
    if (!r || r.id !== targetId) return r
    const nextEnabled = typeof enabled === 'boolean' ? enabled : !r.enabled
    updated = { ...r, enabled: nextEnabled }
    return updated
  })
  return { ok: Boolean(updated), routine: updated, routines: next, error: updated ? '' : '未找到对应积木' }
}

export function deleteRoutine(routines = [], id = '') {
  const targetId = cleanStr(id, 48)
  const list = Array.isArray(routines) ? routines : []
  const next = list.filter((r) => r && r.id !== targetId)
  return { ok: next.length !== list.length, routines: next }
}

export function completeRoutine(routines = [], id = '', { stepIndex = null, day = '', now = Date.now() } = {}) {
  const list = Array.isArray(routines) ? [...routines] : []
  const targetId = cleanStr(id, 48)
  const idx = list.findIndex((r) => r && r.id === targetId)
  if (idx < 0) {
    return { ok: false, error: '未找到对应执行积木', routines: list, completedToday: false }
  }
  const cur = list[idx]
  const dayKey = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '').trim())
    ? String(day).trim()
    : new Date(now).toISOString().slice(0, 10)
  const steps = Array.isArray(cur.steps) ? cur.steps : []
  const sameDay = cur.doneDay === dayKey
  let doneSteps = sameDay && Array.isArray(cur.doneSteps) ? [...cur.doneSteps] : []
  const wasCompletedToday = sameDay && (steps.length === 0 ? true : doneSteps.length >= steps.length)

  if (Number.isInteger(stepIndex) && stepIndex >= 0 && stepIndex < steps.length) {
    if (doneSteps.includes(stepIndex)) {
      doneSteps = doneSteps.filter((i) => i !== stepIndex)
    } else {
      doneSteps = [...doneSteps, stepIndex].sort((a, b) => a - b)
    }
  } else if (wasCompletedToday) {
    doneSteps = []
  } else {
    doneSteps = steps.map((_, i) => i)
  }

  const completedToday = steps.length === 0
    ? !wasCompletedToday
    : doneSteps.length >= steps.length
  const nextDoneDay = (completedToday || doneSteps.length > 0) ? dayKey : ''
  const nextStreak = completedToday && !wasCompletedToday
    ? (Number(cur.streak) || 0) + 1
    : (Number(cur.streak) || 0)

  const updated = {
    ...cur,
    doneDay: nextDoneDay,
    doneSteps,
    streak: nextStreak,
    lastDoneAt: completedToday ? now : cur.lastDoneAt,
  }
  list[idx] = updated

  const stagingEntry = completedToday && !wasCompletedToday
    ? {
        id: `stg-rt-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        at: now,
        kind: 'routine_done',
        category: cur.category || '内务执行',
        text: `【${cur.tier === 'micro' ? '内务' : (cur.tier === 'daily' ? '日块' : '长线')}完成】${cur.title}（连续 ${nextStreak} 次）`.slice(0, 180),
        blocker: '',
        promoted: false,
        tags: ['调度积木', cur.category || '内务'],
      }
    : null

  return {
    ok: true,
    routine: updated,
    routines: list,
    completedToday,
    stagingEntry,
    message: completedToday
      ? `✓ 已完成「${cur.title}」（连续 ${nextStreak} 次）`
      : `已更新「${cur.title}」步骤（${doneSteps.length}/${steps.length}）`,
  }
}

export function upsertSchedulerRule(rules = [], payload = {}, now = Date.now()) {
  const list = (Array.isArray(rules) ? rules : []).map((r) => normalizeSchedulerRule(r, now)).filter(Boolean)
  const name = cleanStr(payload?.name || '', 64)
  if (name.length < 2) {
    return { ok: false, error: '规则名称至少 2 个字', rules: list }
  }
  let condObj = payload?.condition
  if (typeof condObj === 'string') {
    try {
      condObj = JSON.parse(condObj)
    } catch {
      return { ok: false, error: '条件 JSON 语法无效，请检查括号与引号', rules: list }
    }
  }
  if (!condObj || typeof condObj !== 'object' || Array.isArray(condObj)) {
    return { ok: false, error: '条件必须是 JSON Logic 对象（如 {"==":[{"var":"energyTier"},"L0"]}）', rules: list }
  }
  const val = jlValidate(condObj, { vars: SCHEDULER_RULE_VARS })
  if (!val.ok) {
    return {
      ok: false,
      error: val.errors.map((e) => e.message).join('；') || '条件表达式未通过白名单校验',
      rules: list,
    }
  }
  const reqId = cleanStr(payload?.id || '', 48)
  const existing = reqId ? list.find((r) => r.id === reqId) : null
  const nextRule = normalizeSchedulerRule({
    ...(existing || {}),
    ...payload,
    id: existing ? existing.id : (reqId || `rule-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`),
    name,
    condition: condObj,
    createdAt: existing ? existing.createdAt : now,
  }, now)
  if (!nextRule) {
    return { ok: false, error: '规则字段无效', rules: list }
  }
  const nextList = existing
    ? list.map((r) => (r.id === existing.id ? nextRule : r))
    : [nextRule, ...list].slice(0, 40)
  return { ok: true, rule: nextRule, rules: nextList }
}

export function toggleSchedulerRule(rules = [], id = '', enabled) {
  const list = Array.isArray(rules) ? [...rules] : []
  const targetId = cleanStr(id, 48)
  let updated = null
  const next = list.map((r) => {
    if (!r || r.id !== targetId) return r
    const nextEnabled = typeof enabled === 'boolean' ? enabled : !r.enabled
    updated = { ...r, enabled: nextEnabled }
    return updated
  })
  return { ok: Boolean(updated), rule: updated, rules: next, error: updated ? '' : '未找到对应规则' }
}

export function deleteSchedulerRule(rules = [], id = '') {
  const targetId = cleanStr(id, 48)
  const list = Array.isArray(rules) ? rules : []
  const next = list.filter((r) => r && r.id !== targetId)
  return { ok: next.length !== list.length, rules: next }
}

export function evaluateSchedulerRules(rules = [], context = {}, { now = Date.now(), respectCooldown = false } = {}) {
  const list = Array.isArray(rules) ? rules : []
  const sorted = [...list].filter(Boolean).sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0))
  const evaluations = []
  const matched = []
  for (const r of sorted) {
    if (!r.enabled) {
      evaluations.push({ ...r, matched: false, skippedReason: 'disabled' })
      continue
    }
    const cdMs = (Number(r.cooldownMin) || 0) * 60_000
    if (respectCooldown && cdMs > 0 && Number(r.lastTriggeredAt) > 0 && now - Number(r.lastTriggeredAt) < cdMs) {
      evaluations.push({ ...r, matched: false, skippedReason: 'cooldown' })
      continue
    }
    const res = jlTest(r.condition, context)
    const hit = Boolean(res.ok && res.value)
    const entry = { ...r, matched: hit, evalError: res.ok ? '' : (res.error || '') }
    evaluations.push(entry)
    if (hit) matched.push(entry)
  }
  return { matched, evaluations }
}

function daysBetweenYmd(todayYmd, dueYmd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(todayYmd || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(dueYmd || ''))) {
    return null
  }
  const t0 = Date.parse(`${todayYmd}T00:00:00Z`)
  const t1 = Date.parse(`${dueYmd}T00:00:00Z`)
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return null
  return Math.round((t1 - t0) / DAY_MS)
}

function summarizeHorizonItem(item, todayYmd) {
  const nodes = Array.isArray(item?.nodes) ? item.nodes : []
  let alertsCount = 0
  for (const n of nodes) {
    if (!n || n.status === 'passed') continue
    if (n.targetDate && todayYmd && n.targetDate < todayYmd) alertsCount += 1
    else if (Number(n.budgetMinutes) > 0 && Number(n.spentMinutes) >= Number(n.budgetMinutes) * 0.8) alertsCount += 1
  }
  return {
    id: String(item?.id || ''),
    title: cleanStr(item?.title || '', 60),
    horizon: String(item?.horizon || 'long'),
    due: String(item?.due || ''),
    daysLeft: daysBetweenYmd(todayYmd, item?.due),
    doneSteps: Number(item?.doneSteps) || 0,
    targetSteps: Math.max(1, Number(item?.targetSteps) || 1),
    alertsCount,
  }
}

function decorateRoutineForDay(r, dayKey, energyTier) {
  const steps = Array.isArray(r.steps) ? r.steps : []
  const sameDay = r.doneDay === dayKey
  const doneStepsToday = sameDay && Array.isArray(r.doneSteps) ? r.doneSteps : []
  const doneToday = sameDay && (steps.length === 0 ? true : doneStepsToday.length >= steps.length)
  const reqRank = ENERGY_RANK[r.energyMin] ?? 0
  const curRank = ENERGY_RANK[energyTier] ?? 2
  return {
    ...r,
    doneToday,
    doneStepsToday,
    energyMatch: curRank >= reqRank,
  }
}

/**
 * 编译全栈统一调度视图：长线战役 + 每日时间块 + 短期内务积木 + 5大内置能力 + JSON Logic 规则裁决 -> 唯一此刻指令。
 */
export function compileUnifiedSchedule({
  v6State = null,
  horizons = null,
  todayTasks = [],
  seals = null,
  contract = null,
  lockArbiter = null,
  wallet = null,
  bankStats = null,
  liveCore = null,
  liveOnline = false,
  clockTasks = [],
  minuteOfDay = 0,
  day = '',
  now = Date.now(),
} = {}) {
  const st = v6State && typeof v6State === 'object' ? v6State : defaultV6State(now)
  const dayKey = /^\d{4}-\d{2}-\d{2}$/.test(String(day || '').trim())
    ? String(day).trim()
    : new Date(now).toISOString().slice(0, 10)
  const mod = clampInt(minuteOfDay, 0, 1439, 0)
  const windowMode = evaluateWindowMode(st.framework, mod)
  const energyTier = ['L0', 'L1', 'L2', 'L3'].includes(String(liveCore?.energyTier || '').toUpperCase())
    ? String(liveCore.energyTier).toUpperCase()
    : 'L2'

  const longItems = (Array.isArray(horizons?.long) ? horizons.long : []).filter((h) => h && h.status !== 'archived').map((h) => summarizeHorizonItem(h, dayKey))
  const mediumItems = (Array.isArray(horizons?.medium) ? horizons.medium : []).filter((h) => h && h.status !== 'archived').map((h) => summarizeHorizonItem(h, dayKey))
  const horizonAlertsCount = [...longItems, ...mediumItems].reduce((s, x) => s + (x.alertsCount || 0), 0)

  const routinesRaw = Array.isArray(st.routines) && st.routines.length ? st.routines : seedRoutines(now)
  const routines = routinesRaw.map((r) => decorateRoutineForDay(r, dayKey, energyTier))
  const microRoutines = routines.filter((r) => r.tier === 'micro')
  const dailyRoutines = routines.filter((r) => r.tier === 'daily')
  const longRoutines = routines.filter((r) => r.tier === 'long')

  const sealItems = Array.isArray(seals?.items) ? seals.items.filter((x) => x && x.day === dayKey) : []
  const dailyBlocks = [
    ...(Array.isArray(todayTasks) ? todayTasks : []).map((t, idx) => ({
      id: String(t?.id || `task-${idx}`),
      source: 'today_task',
      title: cleanStr(t?.title || t?.protocolId || '今日任务', 80),
      minutes: clampInt(t?.budget ?? t?.minutes, 5, 240, 45),
      done: Boolean(t?.done || t?.status === 'done' || t?.status === 'passed'),
    })),
    ...sealItems.map((s, idx) => ({
      id: String(s?.id || `seal-${idx}`),
      source: 'seal',
      title: cleanStr(s?.title || '时间轴验收点', 80),
      minutes: Math.max(5, Math.round((Number(s?.dueMinute || 0) - Number(s?.startMinute || 0)) || 30)),
      done: s?.status === 'floor' || s?.status === 'stretch',
    })),
    ...dailyRoutines.filter((r) => r.enabled).map((r) => ({
      id: r.id,
      source: 'routine',
      title: r.title,
      minutes: r.durationMin,
      done: r.doneToday,
    })),
  ]

  const studyList = Array.isArray(st.studyQueue) ? st.studyQueue : []
  const dueStudyCards = studyList.filter((c) => c && c.status !== 'mastered' && (Number(c.nextReviewAt) || 0) <= now).length
  const studyActive = studyList.filter((c) => c && c.status !== 'mastered').length
  const studyMastered = studyList.filter((c) => c && c.status === 'mastered').length

  const pendingDailyTasks = dailyBlocks.filter((b) => !b.done).length
  const completedMicroCount = microRoutines.filter((r) => r.enabled && r.doneToday).length
  const pendingMicroCount = microRoutines.filter((r) => r.enabled && !r.doneToday).length

  const cadenceActive = Boolean(st.cadence?.active)
  const cadenceOverdue = Boolean(cadenceActive && st.cadence?.phase === 'awaiting_verify')
  const runningBout = Boolean(contract?.active || (st.activeDeclaration && Number(st.activeDeclaration.expiresAt) > now))

  const dueBankReview = Math.max(0, Number(bankStats?.dueReviewCount ?? bankStats?.due ?? 0) || 0)
  const bankTotal = Math.max(0, Number(bankStats?.questionCount ?? bankStats?.total ?? 0) || 0)
  const lockPriority = String(lockArbiter?.priority || 'P6')
  const lockActive = Boolean(lockArbiter?.active)

  const context = {
    hour: Math.floor(mod / 60),
    minuteOfDay: mod,
    windowMode: windowMode.mode,
    energyTier,
    liveOnline: Boolean(liveOnline),
    lockActive,
    lockPriority,
    dueStudyCards,
    dueBankReview,
    pendingDailyTasks,
    pendingMicroCount,
    completedMicroCount,
    runningBout,
    cadenceActive,
    cadenceOverdue,
    horizonAlertsCount,
  }

  const rulesRaw = Array.isArray(st.rules) && st.rules.length ? st.rules : seedSchedulerRules(now)
  const { matched: matchedRules, evaluations: ruleEvaluations } = evaluateSchedulerRules(rulesRaw, context, { now })

  const availMin = wallet?.availableMin != null ? `${Math.round(Number(wallet.availableMin))}m` : '--'
  const plugins = [
    {
      id: 'lock',
      title: '锁与余额',
      badge: lockPriority,
      statusText: `${cleanStr(lockArbiter?.label || '自主自治', 24)} · 余额 ${availMin}`,
      active: lockActive,
    },
    {
      id: 'quiz',
      title: '题库刷题',
      badge: dueBankReview > 0 ? `复习 ${dueBankReview}` : '10题5分',
      statusText: bankTotal > 0 ? `题库 ${bankTotal} 题` : '随时刷题挣余额',
      active: dueBankReview > 0,
    },
    {
      id: 'study',
      title: '原资料复习',
      badge: `待学 ${dueStudyCards}`,
      statusText: `在学 ${studyActive} · 掌握 ${studyMastered}`,
      active: dueStudyCards > 0,
    },
    {
      id: 'live',
      title: 'Live 护航',
      badge: liveOnline ? '在线' : '待命',
      statusText: liveCore?.alwaysOnLive ? `常驻 ${liveCore?.liveCheckMode || 'any_live'}` : '按需接入语音/看屏',
      active: Boolean(liveOnline),
    },
    {
      id: 'plan',
      title: '三态计划',
      badge: `今日 ${dailyBlocks.length} 块`,
      statusText: `长线 ${longItems.length + mediumItems.length} · 预警 ${horizonAlertsCount}`,
      active: runningBout || pendingDailyTasks > 0,
    },
  ]

  let nextAction
  if (lockPriority === 'P3' || cadenceOverdue) {
    nextAction = {
      source: 'enforcement',
      title: '先过当前验收点',
      reason: cadenceOverdue ? '5 分钟节拍已到点等待交付过关' : '存在 P3 验收严锁，交付真内容立即解封',
      actionType: 'verify_now',
      actionLabel: '立刻验收',
      targetId: '',
    }
  } else if (matchedRules.length > 0) {
    const topRule = matchedRules[0]
    nextAction = {
      source: 'rule',
      ruleId: topRule.id,
      title: topRule.name,
      reason: `命中规则「${topRule.name}」（优先级 ${topRule.priority}）`,
      actionType: topRule.action?.type || 'start_cadence',
      actionLabel: topRule.action?.label || '立刻执行',
      targetId: topRule.action?.targetId || '',
    }
  } else if (dueStudyCards > 0 && energyTier !== 'L0') {
    nextAction = {
      source: 'study',
      title: `有 ${dueStudyCards} 张原资料微考卡到期`,
      reason: '趁现在先用 60 秒抽 1 张防遗忘',
      actionType: 'draw_study',
      actionLabel: '抽 1 张微考卡',
      targetId: '',
    }
  } else {
    const nextMicro = microRoutines.find((r) => r.enabled && !r.doneToday && r.energyMatch)
      || microRoutines.find((r) => r.enabled && !r.doneToday)
    const nextDaily = dailyBlocks.find((b) => !b.done)
    if (nextMicro) {
      nextAction = {
        source: 'micro_routine',
        title: nextMicro.title,
        reason: `待完成内务/微积木（预计 ${nextMicro.durationMin}m · 最低精力 ${nextMicro.energyMin}）`,
        actionType: 'run_routine',
        actionLabel: `执行（${nextMicro.durationMin}m）`,
        targetId: nextMicro.id,
      }
    } else if (nextDaily) {
      nextAction = {
        source: 'daily_block',
        title: nextDaily.title,
        reason: `今日主线尚余 ${pendingDailyTasks} 块待推进`,
        actionType: nextDaily.source === 'routine' ? 'run_routine' : 'open_plan',
        actionLabel: nextDaily.source === 'routine' ? '执行今日积木' : '打开三态计划',
        targetId: nextDaily.id,
      }
    } else {
      nextAction = {
        source: 'cadence',
        title: '开一轮 5 分钟推进切片',
        reason: '当前无积压强制项，随时用 5 分钟节拍进入心流',
        actionType: 'start_cadence',
        actionLabel: '启动 5m 节拍',
        targetId: '',
      }
    }
  }

  return {
    day: dayKey,
    now,
    context,
    windowMode,
    energyTier,
    nextAction,
    horizons: {
      longCount: longItems.length,
      mediumCount: mediumItems.length,
      alertsCount: horizonAlertsCount,
      long: longItems,
      medium: mediumItems,
    },
    dailyBlocks,
    microRoutines,
    longRoutines,
    routines,
    rules: ruleEvaluations,
    matchedRules,
    plugins,
    clockCount: Array.isArray(clockTasks) ? clockTasks.length : 0,
  }
}

/**
 * 过量原则评估器：不靠意志力，仅按「连续用机时长」与「全天非正事屏幕累计时长」触发硬兜底。
 * - 零主动保护：runningBout / liveOnlineNow / L0 / emergency / break / night / meal 期间豁免；
 * - 未传 phone 或无使用时长数据时永不误触。
 */
export function evaluateOverdoseGuard(frameworkRaw = {}, {
  phone = null,
  runningBout = false,
  liveOnlineNow = false,
  emergencyActive = false,
  breakActive = false,
  nightLocked = false,
  inMeal = false,
  energyTier = 'L2',
  lastResetAt = 0,
  now = Date.now(),
} = {}) {
  const fw = normalizeFramework(frameworkRaw)
  const continuousCap = fw.overdoseContinuousMin
  const dailyCap = fw.overdoseDailyMin
  const breakMin = fw.overdoseBreakMin
  const hasPhone = Boolean(phone && typeof phone === 'object')
  const screenOn = hasPhone && phone.screenOn !== false
  const rawContinuous = !screenOn
    ? 0
    : Math.max(0, Math.round(Number(phone?.continuousScreenMin ?? phone?.minutes ?? 0) || 0))
  const resetTs = Math.max(0, Number(lastResetAt) || 0)
  const continuousMin = resetTs > 0 && now > resetTs
    ? Math.min(rawContinuous, Math.floor((now - resetTs) / 60_000))
    : rawContinuous
  const dailyMin = hasPhone
    ? Math.max(0, Math.round(Number(phone?.nonWorkMinutes ?? phone?.totalMinutes ?? 0) || 0))
    : 0

  const exempt = !fw.overdoseEnabled ||
    !hasPhone ||
    emergencyActive ||
    breakActive ||
    nightLocked ||
    inMeal ||
    liveOnlineNow ||
    runningBout ||
    String(energyTier || '').toUpperCase() === 'L0'

  const continuousOver = !exempt && rawContinuous > 0 && continuousMin >= continuousCap
  const inResetGrace = resetTs > 0 && now > resetTs && (now - resetTs) < breakMin * 60_000
  const dailyOver = !exempt && screenOn && dailyMin > 0 && dailyMin >= dailyCap && !inResetGrace
  const triggered = continuousOver || dailyOver
  const nearContinuous = continuousMin >= Math.round(continuousCap * 0.75)
  const nearDaily = dailyMin >= Math.round(dailyCap * 0.75)

  const severity = dailyOver
    ? 'daily_overdose'
    : (continuousOver
        ? 'continuous_overdose'
        : ((nearContinuous || nearDaily) ? 'warning' : 'ok'))

  let reason = `过量守卫在线 · 连续 ${continuousMin}/${continuousCap}m · 今日 ${dailyMin}/${dailyCap}m`
  if (!fw.overdoseEnabled) {
    reason = '过量原则已关闭'
  } else if (dailyOver) {
    reason = `今日非正事屏幕已达 ${dailyMin} 分钟（上限 ${dailyCap} 分钟），过量原则接管：锁屏切回正事或进 Gemini 共脑`
  } else if (continuousOver) {
    reason = `已连续盯屏 ${continuousMin} 分钟（单次上限 ${continuousCap} 分钟），过量原则接管：放下手机 2 分钟或交付 1 个微动作`
  } else if (nearDaily || nearContinuous) {
    reason = `临近过量警戒线（连续 ${continuousMin}/${continuousCap}m · 今日 ${dailyMin}/${dailyCap}m）`
  }

  return {
    enabled: fw.overdoseEnabled,
    exempt,
    triggered,
    severity,
    continuousMin,
    continuousCap,
    dailyMin,
    dailyCap,
    breakMin,
    continuousOver,
    dailyOver,
    reason,
  }
}

const PARTNER_CULTURE_LENSES = Object.freeze([
  { id: 'culture-mechanism', topic: '找 1 个你今天刷到或听过的社会/职场/文化现象，剥开背后的激励机制与受益方' },
  { id: 'history-counterfactual', topic: '挑 1 个近期经历的卡点或新闻切片：如果只改其中 1 个约束条件，结果会怎么偏？' },
  { id: 'gongkao-shenlun', topic: '用 10 分钟拆 1 段真实政策/社会材料的核心利益方与基层执行堵点（申论真思维，不背套话）' },
  { id: 'real-cashflow', topic: '挑 1 个你关心的行业或岗位：看清它真实赚钱链路与最容易被淘汰的体力重复环节' },
])

/**
 * 大肥鱼 × Gemini 伙伴共脑交接包生成器：
 * - 自动避开近期刚提过的 recentPreciseIds，挑选 1 个新鲜信息或思考靶子；
 * - 强制不走老妈子催办或审讯套路，按「剥机制 → 变更1要素推演 → 输出【伙伴沉淀】3行块」协议协同。
 */
export function buildPartnerGeminiHandoff({
  pool = [],
  stagingInbox = [],
  horizons = null,
  recentFacts = [],
  recentPreciseIds = [],
  topicHint = '',
  now = Date.now(),
} = {}) {
  const skipSet = new Set((Array.isArray(recentPreciseIds) ? recentPreciseIds : []).map((x) => cleanStr(x, 64)))
  const cleanHint = cleanStr(topicHint, 120)
  let topic = cleanHint
  let sourceKind = 'manual'
  let targetId = ''

  if (!topic) {
    const stagingCands = (Array.isArray(stagingInbox) ? stagingInbox : [])
      .filter((x) => x && x.promoted !== true && x.text && !skipSet.has(cleanStr(x.id, 64)))
    if (stagingCands.length > 0) {
      topic = cleanStr(stagingCands[0].text, 120)
      sourceKind = 'staging'
      targetId = cleanStr(stagingCands[0].id, 64)
    }
  }

  if (!topic) {
    const activePool = (Array.isArray(pool) ? pool : [])
      .filter((c) => c && c.status !== 'archived' && c.status !== 'graduated' && c.claim)
      .sort((a, b) => (Number(a.seenCount) || 0) - (Number(b.seenCount) || 0) || (Number(a.lastShownAt) || 0) - (Number(b.lastShownAt) || 0))
    const freshPool = activePool.find((c) => !skipSet.has(cleanStr(c.id, 64))) || activePool[0] || null
    if (freshPool) {
      topic = cleanStr(freshPool.claim, 120)
      sourceKind = 'knowledge'
      targetId = cleanStr(freshPool.id, 64)
    }
  }

  if (!topic) {
    const idx = Math.floor(now / (30 * 60_000)) % PARTNER_CULTURE_LENSES.length
    const lens = PARTNER_CULTURE_LENSES[idx]
    topic = lens.topic
    sourceKind = 'culture_lens'
    targetId = lens.id
  }

  const hLong = (Array.isArray(horizons?.long) ? horizons.long : []).filter((x) => x && x.status !== 'done' && x.title)
  const hMed = (Array.isArray(horizons?.medium) ? horizons.medium : []).filter((x) => x && x.status !== 'done' && x.title)
  const bgLines = []
  if (hLong[0] || hMed[0]) {
    const g = hMed[0] || hLong[0]
    bgLines.push(`- 长期航道参考：${cleanStr(g.title, 48)}`)
  }
  const seenBg = new Set()
  for (const f of Array.isArray(recentFacts) ? recentFacts : []) {
    const txt = cleanStr(typeof f === 'string' ? f : (f?.text || ''), 90)
    if (!txt || seenBg.has(txt) || topic.includes(txt.slice(0, 12))) continue
    seenBg.add(txt)
    bgLines.push(`- 近期底数：${txt}`)
    if (bgLines.length >= 3) break
  }

  const prompt = [
    '【大肥鱼 × Gemini 伙伴共脑交接 · 禁止说教与催办】',
    '定位：做我的长期信息收集与思考伙伴，别讲大道理、别像老妈子催进度，帮我在 10 分钟内长真脑子。',
    `本轮信息/思考靶子：${topic}`,
    ...(bgLines.length ? ['参考背景（已去重防复读，只做锚点勿整段念）：', ...bgLines] : []),
    '推进纪律（每次只聊 1–2 句，由你先出招）：',
    '1) 先让我说 1 句直觉判断，或者你直接切开这条靶子背后的真实激励机制 / 利益结构；',
    '2) 必考我 1 次「变更 1 个要素预测结果会怎么偏」或让我举 1 个反例，含糊应付就当场追问；',
    '3) 聊完收尾时，请严格按下面 3 行格式输出一段文字，方便我一键复制回大肥鱼存进长期记忆与 Obsidian：',
    '【伙伴沉淀】',
    '切片：一句话写清今天抓到的信息或问题',
    '机制：一句话写透背后的真实规律或因果',
    '下次动作：一个现实可执行的小规则或验证动作',
  ].join('\n').slice(0, 1600)

  return {
    ok: true,
    topic,
    sourceKind,
    targetId,
    prompt,
  }
}

/**
 * 绝对禁机硬窗与手动考场禁机评估器（P1.1）：
 * - 不做启发式反复博弈；命中固定禁机时段或未到期手动禁机即强制生效，直到到点自动解除。
 * - 仅 P0 紧急安全放行豁免。
 */
export function evaluateHardBlackout(frameworkRaw = {}, {
  minuteOfDay = 0,
  now = Date.now(),
  blackoutUntil = 0,
  blackoutAllowGeminiNow = true,
  blackoutReason = '',
  emergencyActive = false,
  geminiPackages = [],
} = {}) {
  const fw = normalizeFramework(frameworkRaw)
  const gemPkgs = Array.isArray(geminiPackages) ? geminiPackages.filter(Boolean) : []
  const dailyStart = fw.dailySilentExamStartMin
  const dailyEnd = dailyStart + DAILY_SILENT_EXAM_DURATION_MIN
  const dailySilentWin = `${formatHmMin(dailyStart)}-${formatHmMin(dailyEnd)}`
  const dailySilentExam = {
    enabled: fw.dailySilentExamEnabled,
    startMin: dailyStart,
    endMin: dailyEnd,
    window: dailySilentWin,
    durationMin: DAILY_SILENT_EXAM_DURATION_MIN,
    minStartHm: formatHmMin(DAILY_SILENT_EXAM_MIN_START),
    maxStartHm: formatHmMin(DAILY_SILENT_EXAM_MAX_START),
  }
  if (emergencyActive) {
    return {
      active: false,
      kind: 'emergency_exempt',
      untilMs: 0,
      remainingMin: 0,
      allowGemini: fw.blackoutAllowGemini,
      windows: fw.blackoutWindows,
      enabled: fw.blackoutEnabled,
      dailySilentExam,
      allow: [],
      reason: 'P0 紧急通行放行中，暂挂绝对禁机',
    }
  }
  const manualUntil = Math.max(0, Number(blackoutUntil) || 0)
  if (manualUntil > now) {
    const remainingMin = Math.max(1, Math.ceil((manualUntil - now) / 60_000))
    const allowGemini = Boolean(blackoutAllowGeminiNow)
    const reason = cleanStr(blackoutReason, 120) ||
      (allowGemini
        ? `手动强制禁机中（余 ${remainingMin} 分钟 · 仅留 Gemini 脱困，其余应用全面禁止）`
        : `绝对考场禁机中（余 ${remainingMin} 分钟 · 放下手机专注现实，不做任何绕过判断）`)
    return {
      active: true,
      kind: 'manual',
      silentExam: !allowGemini,
      untilMs: manualUntil,
      remainingMin,
      allowGemini,
      windows: fw.blackoutWindows,
      enabled: fw.blackoutEnabled,
      dailySilentExam,
      allow: allowGemini ? [...gemPkgs] : [],
      reason,
      unlockHow: `剩余 ${remainingMin} 分钟到点自动解封（禁机期内不可刷题、不可花余额、不可缩短）`,
    }
  }
  const mod = ((Math.round(Number(minuteOfDay) || 0) % 1440) + 1440) % 1440
  if (fw.dailySilentExamEnabled && mod >= dailyStart && mod < dailyEnd) {
    const remainingMin = Math.max(1, dailyEnd - mod)
    const untilMs = now + remainingMin * 60_000
    return {
      active: true,
      kind: 'daily_silent_exam',
      silentExam: true,
      window: dailySilentWin,
      untilMs,
      remainingMin,
      allowGemini: false,
      windows: fw.blackoutWindows,
      enabled: fw.blackoutEnabled,
      dailySilentExam,
      allow: [],
      reason: `每日固定 1 小时考试静默模态（${dailySilentWin} · 余 ${remainingMin}m · 仅纸笔交流，手机全面静默）`,
      unlockHow: `考试静默 ${dailySilentWin} 结束自动解除（期间不可用手机/不可改点/双鱼与提醒全面静音）`,
    }
  }
  if (fw.blackoutEnabled && fw.blackoutWindows.length) {
    const matchedWin = inAnyWindow(mod, fw.blackoutWindows)
    if (matchedWin) {
      const range = parseHmRange(matchedWin)
      const [startMin, endMin] = range || [0, 0]
      const remainingMin = endMin >= startMin
        ? Math.max(1, endMin - mod)
        : (mod >= startMin ? Math.max(1, 1440 - mod + endMin) : Math.max(1, endMin - mod))
      const untilMs = now + remainingMin * 60_000
      const allowGemini = Boolean(fw.blackoutAllowGemini)
      return {
        active: true,
        kind: 'window',
        silentExam: !allowGemini,
        window: matchedWin,
        untilMs,
        remainingMin,
        allowGemini,
        windows: fw.blackoutWindows,
        enabled: fw.blackoutEnabled,
        dailySilentExam,
        allow: allowGemini ? [...gemPkgs] : [],
        reason: allowGemini
          ? `命中固定禁机硬窗 ${matchedWin}（余 ${remainingMin}m · 仅留 Gemini）`
          : `命中绝对禁机硬窗 ${matchedWin}（余 ${remainingMin}m · 考场模式全面禁机）`,
        unlockHow: `禁机窗口 ${matchedWin} 结束自动解除（期间不可刷题/花余额/放风绕过）`,
      }
    }
  }
  return {
    active: false,
    kind: 'none',
    untilMs: 0,
    remainingMin: 0,
    allowGemini: fw.blackoutAllowGemini,
    windows: fw.blackoutWindows,
    enabled: fw.blackoutEnabled,
    dailySilentExam,
    allow: [],
    reason: '未在强制禁机时段',
  }
}

/**
 * 混乱态嗅探器（Chaos Detector）：
 * 捕捉「高频切屏游荡 / 连续敷衍宕机 / 无计划亮屏空转」，为 90 秒 untangle 脱困提供客观触发依据。
 */
export function evaluateChaosState({
  phone = null,
  hasTodayPlan = true,
  runningBout = false,
  liveOnlineNow = false,
  perfunctoryStreak = 0,
  blackoutActive = false,
  emergencyActive = false,
  nightLocked = false,
  inMeal = false,
  energyTier = 'L2',
  lastUntangleAt = 0,
  now = Date.now(),
} = {}) {
  const sw = phone?.switches && typeof phone.switches === 'object' ? phone.switches : {}
  const in90s = Math.max(0, Math.round(Number(sw.in90s) || 0))
  const in15m = Math.max(0, Math.round(Number(sw.in15m) || 0))
  const distinct15m = Math.max(0, Math.round(Number(sw.distinct15m) || 0))
  const recentApps = Array.isArray(sw.apps90s) ? sw.apps90s.map((x) => cleanStr(x, 32)).filter(Boolean).slice(0, 6) : []
  const screenOn = Boolean(phone && phone.screenOn !== false)
  const continuousScreenMin = Math.max(0, Math.round(Number(phone?.continuousScreenMin ?? phone?.minutes ?? 0) || 0))

  if (blackoutActive || emergencyActive || nightLocked || inMeal || runningBout || liveOnlineNow || String(energyTier || '').toUpperCase() === 'L0') {
    return {
      chaotic: false,
      kind: 'clear',
      score: 0,
      in90s,
      in15m,
      distinct15m,
      recentApps,
      cooledDown: false,
      summary: '',
    }
  }

  let kind = 'clear'
  let score = 0
  let summary = ''
  if (in90s >= 6 || (in15m >= 12 && distinct15m >= 4)) {
    kind = 'app_hopping'
    score = 85
    summary = `高频切屏游荡：90秒切 ${in90s} 次 / 15分跨 ${distinct15m} 个应用（${recentApps.join('、') || '多应用来回跳'}）`
  } else if (Number(perfunctoryStreak) >= 2) {
    kind = 'perfunctory_stall'
    score = 75
    summary = `连续敷衍停滞（${Number(perfunctoryStreak)} 次短回），工作记忆卡死`
  } else if (screenOn && !hasTodayPlan && continuousScreenMin >= 12) {
    kind = 'plan_vacuum_drift'
    score = 70
    summary = `今日无有效动作锚点且已连续亮屏空转 ${continuousScreenMin} 分钟`
  }

  const cooledDown = kind !== 'clear' && Number(lastUntangleAt) > 0 && (now - Number(lastUntangleAt)) < 20 * 60_000
  return {
    chaotic: kind !== 'clear' && !cooledDown,
    kind,
    score: cooledDown ? 0 : score,
    in90s,
    in15m,
    distinct15m,
    recentApps,
    cooledDown,
    summary: cooledDown ? `${summary}（20分钟冷却中）` : summary,
  }
}

/**
 * 90 秒混乱脱困协议交接包生成器：
 * - 带入混乱信号与长期主线，逼 Gemini 只给 1 个卡点 + A/B 出口 + 3 行【脱困落地】；
 * - 电脑桥在线时指引其直调 dafeiyu_untangle_commit / dafeiyu_blackout。
 */
export function buildUntangleGeminiHandoff({
  chaosState = null,
  horizons = null,
  pool = [],
  stagingInbox = [],
  recentFacts = [],
  userHint = '',
  bridgeOnline = false,
  now = Date.now(),
} = {}) {
  const hint = cleanStr(userHint, 160)
  const chaosSummary = cleanStr(chaosState?.summary || '', 140)
  const apps = Array.isArray(chaosState?.recentApps) && chaosState.recentApps.length
    ? chaosState.recentApps.join(' / ')
    : ''
  const hLong = (Array.isArray(horizons?.long) ? horizons.long : []).filter((x) => x && x.status !== 'done' && x.title)
  const hMed = (Array.isArray(horizons?.medium) ? horizons.medium : []).filter((x) => x && x.status !== 'done' && x.title)
  const mainLine = cleanStr((hMed[0] || hLong[0])?.title || '', 48)
  const pendingStg = (Array.isArray(stagingInbox) ? stagingInbox : []).find((x) => x && x.promoted !== true && x.text)
  const topCard = (Array.isArray(pool) ? pool : []).find((c) => c && c.status !== 'archived' && c.claim)

  const lines = [
    '【大肥鱼 × Gemini 90秒混乱脱困协议 · 禁止讲道理与安慰】',
    '我现在脑子乱 / 卡死 / 一直在切屏，不要列多条建议、不要讲自律道理。90 秒内按下面 3 步推着我走：',
    chaosSummary ? `- 系统侦测混乱现场：${chaosSummary}` : '- 现场状态：主动求助「我乱了」，工作记忆接近归零',
    ...(apps ? [`- 刚才来回切屏：${apps}`] : []),
    ...(hint ? [`- 我自己的补充：${hint}`] : []),
    ...(mainLine ? [`- 当前主航道：${mainLine}`] : []),
    ...(pendingStg ? [`- 未落地的碎片：${cleanStr(pendingStg.text, 70)}`] : (!mainLine && topCard ? [`- 候选锚点：${cleanStr(topCard.claim, 70)}`] : [])),
    ...((Array.isArray(recentFacts) ? recentFacts : []).slice(0, 2).map((f) => `- 近期底数：${cleanStr(typeof f === 'string' ? f : (f?.text || ''), 70)}`).filter((x) => !x.endsWith('：'))),
    '推进纪律：',
    '1) 用一句话（≤20字）帮我钉死眼前唯一卡脖子的问题（不确定就直接反问 1 句）；',
    '2) 只甩出 A / B 两个当场出口逼我选：A=眼前 5 分钟可交出的最小具体动作；B=如果太乱或没电，直接禁机 40 分钟脱离手机或合法歇 15 分钟；',
    bridgeOnline
      ? '3) 我拍板后，请直接调 dafeiyu_untangle_commit（推回 5 分钟微局）或 dafeiyu_blackout（签发强制禁机），并在回复末尾附上 3 行块兜底：'
      : '3) 我拍板后，严格按以下 3 行输出（一个字都别改前缀，方便手机离开页面自动收回起局）：',
    '【脱困落地】',
    '卡点：一句话写清到底卡在哪',
    '拍板动作：我刚选定要做的那件事（或禁机40分钟）',
    '起手5分钟：离开这里立刻动手的第一个物理动作',
  ]
  const topic = chaosSummary || hint || '混乱脱困 · 90秒定下5分钟起手动作'
  return {
    ok: true,
    mode: 'untangle',
    topic: cleanStr(topic, 100),
    bridgeOnline: Boolean(bridgeOnline),
    prompt: lines.join('\n').slice(0, 1600),
  }
}

/**
 * 战略战局沙盘快照（四层聚合）：
 * 1. campaigns：长期/中期战役 + 节点链路 + 情报匹配度 + 健康状态诊断
 * 2. intelFeed：收集到的情报/沉淀/脱困切片池
 * 3. coldMetrics：今日与近 7 天真实冷数据（专注 vs 娱乐柱状数据、交付率、撞锁）
 * 4. wallGovernance：墙与硬禁机战略对齐诊断
 */
export function buildWarRoomSnapshot({
  horizons = null,
  v6State = null,
  historyStore = null,
  locksOverview = null,
  todayView = null,
  blackout = null,
  chaos = null,
  now = Date.now(),
  tz = 'Asia/Shanghai',
} = {}) {
  const fw = normalizeFramework(v6State?.framework || {})
  const staging = Array.isArray(v6State?.stagingInbox) ? v6State.stagingInbox : []
  const pool = Array.isArray(v6State?.pool) ? v6State.pool : []
  const intelFeed = []
  for (const s of staging.slice(0, 8)) {
    if (!s?.text) continue
    intelFeed.push({
      id: cleanStr(s.id || `stg-${intelFeed.length}`, 64),
      kind: cleanStr(s.kind || s.category || '情报', 24),
      text: cleanStr(s.text, 160),
      at: Number(s.at) || 0,
      source: 'staging',
    })
  }
  for (const c of pool.filter((x) => x && x.status !== 'archived' && x.claim && (x.source === 'gemini' || x.source === 'obsidian' || Number(x.weight) >= 1.35)).slice(0, 8)) {
    if (intelFeed.length >= 12) break
    intelFeed.push({
      id: cleanStr(c.id || `pool-${intelFeed.length}`, 64),
      kind: cleanStr(c.source || '沉淀', 24),
      text: cleanStr(c.claim, 160),
      at: Number(c.createdAt || c.lastShownAt) || 0,
      source: 'pool',
    })
  }

  const rawGoals = [...(Array.isArray(horizons?.long) ? horizons.long : []), ...(Array.isArray(horizons?.medium) ? horizons.medium : [])]
    .filter((g) => g && g.status !== 'archived')
    .slice(0, 16)

  const campaigns = rawGoals.map((g) => {
    const nodes = (Array.isArray(g.nodes) ? g.nodes : []).map((n) => ({
      id: cleanStr(n.id, 48),
      title: cleanStr(n.title, 80),
      status: cleanStr(n.status || 'planned', 20),
      targetDate: cleanStr(n.targetDate || '', 16),
      deliverable: cleanStr(n.deliverable || '', 120),
      spentMinutes: Math.max(0, Math.round(Number(n.spentMinutes) || 0)),
    }))
    const totalSteps = nodes.length || Math.max(1, Math.round(Number(g.targetSteps) || 5))
    const doneSteps = nodes.length
      ? nodes.filter((n) => n.status === 'passed').length
      : Math.max(0, Math.min(totalSteps, Math.round(Number(g.doneSteps) || 0)))
    const progressPct = Math.max(0, Math.min(100, Math.round((doneSteps * 100) / Math.max(1, totalSteps))))
    const spentMinutes = nodes.reduce((s, n) => s + n.spentMinutes, 0)
    const terms = extractTopicTerms(g.title, g.note).filter((t) => t.length >= 2)
    const matchedIntel = intelFeed.filter((item) => terms.some((t) => item.text.toLowerCase().includes(t))).slice(0, 3)
    const hasSlipped = nodes.some((n) => n.status === 'slipped')
    let health = 'advancing'
    let healthLabel = '推进中'
    if (g.status === 'done' || progressPct >= 100) {
      health = 'done'
      healthLabel = '已完结'
    } else if (hasSlipped || (doneSteps === 0 && nodes.length > 0 && spentMinutes === 0)) {
      health = 'stalled'
      healthLabel = '节点停滞'
    } else if (matchedIntel.length === 0 && intelFeed.length > 0) {
      health = 'missing_intel'
      healthLabel = '缺情报采数'
    }
    return {
      id: cleanStr(g.id, 48),
      horizon: g.horizon === 'medium' ? 'medium' : 'long',
      title: cleanStr(g.title, 80),
      note: cleanStr(g.note || '', 160),
      due: cleanStr(g.due || '', 16),
      doneSteps,
      targetSteps: totalSteps,
      progressPct,
      spentMinutes,
      nodes,
      intelCount: matchedIntel.length,
      matchedIntel,
      health,
      healthLabel,
    }
  })

  const rawDays = historyStore?.days && typeof historyStore.days === 'object' ? historyStore.days : {}
  const dayKeys = Object.keys(rawDays).sort().slice(-7)
  const dailyBars = dayKeys.map((k) => {
    const d = rawDays[k] || {}
    const bk = d.buckets || {}
    const focusMin = Math.max(0, Math.round(
      (Number(bk.mainlineMin) || 0) + (Number(bk.videoStudyMin) || 0) + (Number(bk.geminiMin) || 0) || (Number(d.focusMinutes) || 0),
    ))
    const funMin = Math.max(0, Math.round((Number(bk.funMin) || 0) || (Number(d.funMinutes) || 0)))
    const passed = Math.max(0, Math.round(Number(d.bouts?.passed ?? d.passed) || 0))
    const opened = Math.max(0, Math.round(Number(d.bouts?.opened ?? d.opened) || 0))
    return { day: k, label: k.slice(5), focusMin, funMin, passed, opened }
  })
  const chartsToday = todayView?.charts?.buckets || {}
  const focusMinToday = Math.max(
    0,
    Math.round((Number(chartsToday.mainlineMin) || 0) + (Number(chartsToday.videoStudyMin) || 0) + (Number(chartsToday.geminiMin) || 0) || (Number(todayView?.timeLedger?.focusMinutes) || 0)),
  )
  const funMinToday = Math.max(0, Math.round((Number(chartsToday.funMin) || 0) || (Number(todayView?.timeLedger?.funUsedToday) || 0)))
  const focusMin7d = dailyBars.reduce((s, b) => s + b.focusMin, 0) || focusMinToday
  const funMin7d = dailyBars.reduce((s, b) => s + b.funMin, 0) || funMinToday
  const passedBouts7d = dailyBars.reduce((s, b) => s + b.passed, 0)
  const openedBouts7d = dailyBars.reduce((s, b) => s + b.opened, 0)
  const deliverRate7d = openedBouts7d > 0 ? Math.round((passedBouts7d * 100) / openedBouts7d) : 0
  const lockHits7d = Array.isArray(locksOverview?.recentHits) ? locksOverview.recentHits.length : 0

  const activeCampaignCount = campaigns.filter((c) => c.health !== 'done').length
  const alerts = []
  if (activeCampaignCount >= 4) {
    alerts.push(`当前同时推进 ${activeCampaignCount} 条战役，战线过散会稀释工作记忆，建议冻结到 ≤2 条主攻线。`)
  }
  if (funMin7d > focusMin7d && !fw.blackoutWindows.length) {
    alerts.push(`近 7 天娱乐 ${funMin7d}m 高于专注 ${focusMin7d}m，且未设固定禁机硬窗，建议加 09:00-11:30 考场硬窗。`)
  }
  if (campaigns.some((c) => c.health === 'missing_intel')) {
    alerts.push('存在缺情报支撑的战役，优先做 15 分钟真实市场/真题采数再重仓投入。')
  }
  if (chaos?.chaotic && chaos?.summary) {
    alerts.push(`实时乱态预警：${chaos.summary}`)
  }

  return {
    generatedAt: now,
    campaigns,
    intelFeed,
    coldMetrics: {
      focusMinToday,
      funMinToday,
      focusMin7d,
      funMin7d,
      passedBouts7d,
      openedBouts7d,
      deliverRate7d,
      lockHits7d,
      blackoutActive: Boolean(blackout?.active),
      blackoutRemainingMin: Number(blackout?.remainingMin) || 0,
      dailyBars,
    },
    wallGovernance: {
      winnerHand: cleanStr(locksOverview?.effectiveDecision?.label || locksOverview?.activeLock?.label || '正常自由/自主态', 48),
      priority: cleanStr(locksOverview?.effectiveDecision?.priority || locksOverview?.activeLock?.priority || 'P6', 12),
      blackoutWindows: fw.blackoutWindows,
      blackoutAllowGemini: fw.blackoutAllowGemini,
      overdoseContinuousMin: fw.overdoseContinuousMin,
      overdoseDailyMin: fw.overdoseDailyMin,
      activeCampaignCount,
      alerts,
    },
  }
}

/**
 * 导出标准 Obsidian JSON Canvas 1.0 可视化战略战局白板。
 */
export function buildWarRoomObsidianCanvas(warRoom = {}) {
  const wr = warRoom && typeof warRoom === 'object' ? warRoom : {}
  const cm = wr.coldMetrics || {}
  const wg = wr.wallGovernance || {}
  const campaigns = Array.isArray(wr.campaigns) ? wr.campaigns.slice(0, 6) : []
  const intelFeed = Array.isArray(wr.intelFeed) ? wr.intelFeed.slice(0, 8) : []
  const nodes = []
  const edges = []

  nodes.push({
    id: 'war-metrics',
    type: 'text',
    x: 40,
    y: 40,
    width: 380,
    height: 190,
    color: '5',
    text: [
      '## 📊 7 天冷数据战报',
      `- 今日：专注 ${cm.focusMinToday || 0}m ｜ 娱乐 ${cm.funMinToday || 0}m`,
      `- 7 日：专注 ${cm.focusMin7d || 0}m ｜ 娱乐 ${cm.funMin7d || 0}m`,
      `- 交付率：${cm.deliverRate7d || 0}%（${cm.passedBouts7d || 0}/${cm.openedBouts7d || 0} 局）`,
      `- 撞锁：${cm.lockHits7d || 0} 次 ｜ 禁机中：${cm.blackoutActive ? `是(余${cm.blackoutRemainingMin || 0}m)` : '否'}`,
    ].join('\n'),
  })

  nodes.push({
    id: 'war-wall',
    type: 'text',
    x: 460,
    y: 40,
    width: 420,
    height: 190,
    color: '1',
    text: [
      '## 🛡️ 墙的战略对齐与硬治理',
      `- 主发力手：${wg.winnerHand || '自主推进'} (${wg.priority || 'P6'})`,
      `- 禁机硬窗：${Array.isArray(wg.blackoutWindows) && wg.blackoutWindows.length ? wg.blackoutWindows.join(', ') : '未设置'}`,
      `- 过量熔断：连续 ${wg.overdoseContinuousMin || 25}m / 每日 ${wg.overdoseDailyMin || 120}m`,
      ...(Array.isArray(wg.alerts) && wg.alerts.length ? wg.alerts.slice(0, 2).map((a) => `- ⚠️ ${a}`) : ['- 战略队列处于可控收敛态']),
    ].join('\n'),
  })

  campaigns.forEach((c, idx) => {
    const colX = 40 + idx * 320
    const campId = `camp-${idx + 1}`
    const color = c.health === 'done' ? '6' : (c.health === 'advancing' ? '4' : '3')
    nodes.push({
      id: campId,
      type: 'text',
      x: colX,
      y: 290,
      width: 280,
      height: 170,
      color,
      text: [
        `### 🎯 ${c.title}`,
        `- 轨道：${c.horizon === 'long' ? '长期北极星' : '阶段战役'} · **${c.healthLabel}**`,
        `- 进度：${c.doneSteps}/${c.targetSteps} (${c.progressPct}%) · 投入 ${c.spentMinutes}m`,
        ...(c.due ? [`- 截止：${c.due}`] : []),
        ...(c.note ? [`- 备注：${c.note.slice(0, 60)}`] : []),
      ].join('\n'),
    })
    edges.push({
      id: `e-wall-${campId}`,
      fromNode: 'war-wall',
      fromSide: 'bottom',
      toNode: campId,
      toSide: 'top',
      label: c.healthLabel,
    })

    const nodeLines = (Array.isArray(c.nodes) ? c.nodes.slice(0, 5) : []).map((n) => {
      const icon = n.status === 'passed' ? '✅' : (n.status === 'active' ? '🔵' : (n.status === 'slipped' ? '🔴' : '⚪'))
      return `${icon} ${n.title}${n.spentMinutes ? ` (${n.spentMinutes}m)` : ''}`
    })
    const nCardId = `camp-nodes-${idx + 1}`
    nodes.push({
      id: nCardId,
      type: 'text',
      x: colX,
      y: 510,
      width: 280,
      height: 170,
      color: '2',
      text: ['#### 里程碑链路', ...(nodeLines.length ? nodeLines : ['- 暂未拆出节点，先拆 1 个 5m 起手节点'])].join('\n'),
    })
    edges.push({
      id: `e-${campId}-nodes`,
      fromNode: campId,
      fromSide: 'bottom',
      toNode: nCardId,
      toSide: 'top',
    })
  })

  nodes.push({
    id: 'war-intel',
    type: 'text',
    x: 40,
    y: 740,
    width: 640,
    height: 200,
    color: '3',
    text: [
      '## 🛰️ 情报收集与思维沉淀池',
      ...(intelFeed.length ? intelFeed.slice(0, 6).map((x) => `- [${x.kind}] ${x.text}`) : ['- 暂无新收集情报']),
    ].join('\n'),
  })
  if (campaigns.length) {
    edges.push({
      id: 'e-intel-camp1',
      fromNode: 'war-intel',
      fromSide: 'top',
      toNode: 'camp-nodes-1',
      toSide: 'bottom',
      label: '情报喂养',
    })
  }

  const canvas = { nodes, edges }
  return {
    ok: true,
    canvas,
    jsonText: JSON.stringify(canvas, null, 2),
    nodeCount: nodes.length,
    edgeCount: edges.length,
  }
}

/**
 * 编译带进 Gemini「限时文本议事窗」的战略战局复盘交接包（<= 1800 字）。
 */
export function buildWarRoomGeminiBrief(warRoom = {}) {
  const wr = warRoom && typeof warRoom === 'object' ? warRoom : {}
  const cm = wr.coldMetrics || {}
  const wg = wr.wallGovernance || {}
  const camps = Array.isArray(wr.campaigns) ? wr.campaigns : []
  const intel = Array.isArray(wr.intelFeed) ? wr.intelFeed : []

  const lines = [
    '【战略战局复盘会（限时文本议事窗 · 仅谈战局与取舍，禁止空泛鼓励）】',
    '角色：你是我的参谋长与冷血督导，用「外部基准率 + 反事实瓶颈隔离」帮我梳理长期战略、情报与墙的硬治理，只谈可验证决策。',
    `- 冷数据底数：今日专注 ${cm.focusMinToday || 0}m / 娱乐 ${cm.funMinToday || 0}m ｜ 近 7 天专注 ${cm.focusMin7d || 0}m / 娱乐 ${cm.funMin7d || 0}m ｜ 交付率 ${cm.deliverRate7d || 0}%`,
    `- 墙的对齐：主发力手 ${wg.winnerHand || '自由态'}(${wg.priority || 'P6'}) ｜ 禁机硬窗：${Array.isArray(wg.blackoutWindows) && wg.blackoutWindows.length ? wg.blackoutWindows.join(', ') : '未设'}`,
    ...(Array.isArray(wg.alerts) && wg.alerts.length ? ['- 系统战略预警：' + wg.alerts.join('；')] : []),
    '',
    '【当前战局主线】',
    ...(camps.length
      ? camps.slice(0, 6).map((c) => `- [${c.healthLabel}] ${c.title}（${c.doneSteps}/${c.targetSteps}=${c.progressPct}%，已投 ${c.spentMinutes}m，情报 ${c.intelCount} 条）`)
      : ['- 目前战局为空，需立刻建立 1 条核心北极星主线并拆出第 1 个可验证节点。']),
    ...(intel.length ? ['', '【近期情报与沉淀】', ...intel.slice(0, 5).map((x) => `- [${x.kind}] ${x.text}`)] : []),
    '',
    '请直接逐条给出冷血裁决：',
    '1) 战线取舍：哪条主线是低杠杆消耗，应该冻结/砍掉，只留哪 1–2 条主攻？',
    '2) 情报采数：当前哪条核心假设缺少真实数据，给我 1 个 30 分钟最小现实采数实验？',
    '3) 墙与节奏：禁机硬窗与下一步里程碑该怎么改（如已连桥可直接调 dafeiyu_blackout / dafeiyu_add_checkpoints）。',
  ]
  return {
    ok: true,
    topic: '战略战局复盘 · 限时文本议事窗',
    prompt: lines.join('\n').slice(0, 1800),
  }
}
