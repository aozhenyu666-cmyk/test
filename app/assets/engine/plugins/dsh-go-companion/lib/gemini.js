// dsh-go-companion · Gemini Live 搭桥
//
// 他有 Gemini App（Pro），Live 能实时语音、看屏幕——这是鱼丸 / 鲸澜做不到的高频（DSH 一句话两三秒）。
// 但 Gemini 是封闭 App：拿不到他的设定、计划、记忆，也不会把聊过的东西交回来。这里补两头：
//   去：gemini_live 生成一段"给 Gemini 的背景"（他是谁、这次干嘛、怎么盯他、结束怎么复盘），
//       姐妹用手机工具写进剪贴板、打开 Gemini，能点就替他粘贴发出再点 Live。
//   回：连麦结束后，姐姐在后台屏打开 Gemini 读回那段对话（找【复盘】），gemini_log 存进笔记库，
//       两人之后的每一轮都看得到。
// 连麦期间：他在 Gemini 里就不发球；中途跑去娱乐 App 照拒绝模式锁（锁的界面由手机端负责）。

export const GEMINI_PACKAGES = ['com.google.android.apps.bard', 'com.google.android.googlequicksearchbox']

import { hm, md, ymd } from './tz.js'
import { RECEIPT_FORMAT, settingLines } from './trigger.js'

export const GEMINI_MODES = {
  study: '学习陪练：围绕主题提问、让他讲给你听、抽查他是不是真懂，讲错了直接指出。',
  think: '共脑：帮他把这件事想清楚——反问、摆出两三个选项、逼他给出判断和理由。',
  partner: '伙伴共脑（信息收集与文化/现实机制思考）：不搞审讯也不催进度，围绕眼下这 1 条真实信息或思考靶子帮我剥开底层机制、举反例或做「变更 1 个要素预测结果」；聊完用【伙伴沉淀】3 行格式（切片/机制/下次动作）收尾，方便大肥鱼一键收回记忆。',
  untangle: '混乱脱困（90秒推进）：他现在脑子乱/高频切屏/不知道干嘛。严禁讲道理、严禁安慰、严禁列超过2条建议。90秒内只做3步：①一句话点出唯一卡点（≤20字）；②给出 A/B 两个当场可执行出口（A=眼前5分钟最小动作，B=若真没电或太乱，直接签发40分钟强制禁机或15分钟合法休整）；③拍板后严格输出3行【脱困落地】（卡点/拍板动作/起手5分钟），若连着大肥鱼工具则直接调 dafeiyu_untangle_commit 或 dafeiyu_blackout。',
  interrogate: '审讯：他刚才在摸鱼被抓了。先问他刚才在干嘛、为什么，再逼他说现在要做什么、几点前做完；语气硬，不接受"等会儿""差不多"。',
  // 2026-11-20 主动点火：正向口吻。
  plan: '定今天的时间轴：他今天还没开局。两分钟内帮他把接下来要做的定死——每件写清交什么、几点开始、几点前交、保底多少；先定第一件，定完让他马上动手，别展开聊。',
  receipt: '要回执：刚才这件事说到哪了？逼他按格式说清结论、下一步、几点前；说不清就追问到说清为止，不聊别的。',
}

export function geminiMode(raw) {
  return GEMINI_MODES[raw] ? raw : 'think'
}

/** 给 Gemini 的背景（写给 Gemini 看，他会粘贴进 Gemini 再开 Live）。 */
export function geminiBrief({ owner = '他', topic = '', minutes = 30, mode = 'think', about = [], commitments = [], recap = null, gear = null, setting = '', context = [], bridge = false } = {}) {
  const m = geminiMode(mode)
  const lines = [
    '【给 Gemini 的背景，读完只回一句"收到，开始吧"】',
    '接下来 ' + minutes + ' 分钟你是' + owner + '的语音搭档，他会开 Live 跟你说话。',
    '这次要做：' + (String(topic).trim() || '他手上最要紧的那件事') + '。',
    '方式：' + GEMINI_MODES[m],
  ]
  // 2026-11-18 触发器：他自己的设定（笔记库 Gemini设定.md）+ 代码读得到的当下事实，放在最前面。
  const set = settingLines(setting)
  if (set.length) {
    lines.push('你的设定（他写的，照做）：')
    for (const l of set) lines.push('- ' + l)
  }
  const ctx = (Array.isArray(context) ? context : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 8)
  if (ctx.length) {
    lines.push('现在的情况（DSH 读到的事实）：')
    for (const l of ctx) lines.push('- ' + l.slice(0, 160))
  }
  const facts = about.map((x) => String(x).trim()).filter(Boolean).slice(0, 8)
  if (facts.length) {
    lines.push('关于他（别复述，用上就行）：')
    for (const f of facts) lines.push('- ' + f.slice(0, 160))
  }
  if (commitments.length) {
    lines.push('他答应过还没做完的：')
    for (const c of commitments.slice(0, 3)) lines.push('- ' + String(c).slice(0, 160))
  }
  if (gear) lines.push('他现在在忙：' + gear + '。')
  if (recap?.summary) lines.push('上次跟你连麦的复盘：' + String(recap.summary).slice(0, 200) + (recap.next ? '；说好的下一步：' + String(recap.next).slice(0, 120) : ''))
  // 2026-11-20 Gemini 桥：他在 Gemini 里装了「大肥鱼」自定义应用，手机最近同步过——工具能用，就别靠口头回执。
  if (bridge) {
    lines.push(
      '你连着「大肥鱼」应用（手机刚同步过）：',
      '- 开聊先调 dafeiyu_today，看他今天的时间轴验收点和进度再说话。',
      '- 他说定了要做什么、几点前交，用 dafeiyu_add_checkpoints 写进去（只能加，不能改小）。',
      '- 结束时用 dafeiyu_submit_receipt 交回执：至少问 2 个问题、带上他的原话回答再判「过」；用了工具就不用再口头念回执格式。',
    )
  }
  lines.push(
    '规则：',
    '- 每次只说一两句，口语，像连麦，不要长篇大论、不要列清单。',
    '- 禁聊方法论/找地方/情绪/自律体系；遇没纸笔直接降维考口头判断推理、言语或申论立意，第一秒就从真题开考。',
    '- 你来推进：他沉默、跑题、含糊（"差不多""应该吧"）就追问到具体，把他拉回主题。',
    '- 他说想去玩、想休息、要走：先问为什么，理由站不住就不同意，告诉他还剩多少时间。',
    '- 每过 10 分钟用一句"到现在为止：……"小结一次。',
    '- 时间到、他说结束或说「出回执」时，按这个格式说一段（一项都别省，几点前要写具体钟点）：' + RECEIPT_FORMAT,
  )
  return lines.join('\n').slice(0, bridge ? 3000 : 2600)
}

/** 走神：同一个娱乐 App 坐够这么久，才值得把他从里面拉出来。 */
export const DRIFT_DWELL_MIN = 10
/** 一天最多拉几次（第四轮 R4-6 定的边界，不跟着节奏配置走）。 */
export const DRIFT_MAX_PER_DAY = 2
/** 拉进去审多久。 */
export const DRIFT_MINUTES = 15

/**
 * 走神强拉（第四轮 R4-6）：他标着忙时，人却在娱乐 App 里坐着——直接开一场审讯式 Gemini Live。
 * 边界（文档 L137-139）：只在白天、忙时（= 在做正事）、同一个娱乐 App 坐够 dwellMin 分钟；
 * 深夜、吃饭、放风、已经开着连麦、今天拉够两次、管控关掉，一律不拉。
 * @returns {{app, label, dwell, topic, minutes, mode}|null}
 */
export function driftPull({ phone, now = Date.now(), day = 0, gear, busyWhat = '', night = null, meal = null,
  onBreak = false, session = null, pulls = [], dwellMin = DRIFT_DWELL_MIN } = {}) {
  if (!phone?.app || !phone.fun) return null
  if (gear !== 'busy') return null
  if (night) return null
  if (meal) return null
  if (onBreak) return null
  if (session) return null
  const dwell = Math.max(0, Math.round(Number(phone.minutes) || 0))
  if (dwell < Math.max(5, Math.round(Number(dwellMin) || DRIFT_DWELL_MIN))) return null
  const today = (Array.isArray(pulls) ? pulls : []).filter((p) => Number(p?.at) >= Number(day) && Number(p?.at) <= Number(now))
  if (today.length >= DRIFT_MAX_PER_DAY) return null
  const label = String(phone.label || phone.app)
  const what = String(busyWhat || '该做的事').slice(0, 20)
  return {
    app: phone.app,
    label,
    dwell,
    // 审讯的靶子就是他刚才干的事，别让他含糊过去。
    topic: '先解释刚才为什么刷' + label + ' ' + dwell + ' 分钟，再回去接着' + what,
    minutes: DRIFT_MINUTES,
    mode: 'interrogate',
  }
}

/** 交给模型的下一步（tool 结果里）。 */
export function geminiSteps() {
  return [
    '1. mcp__phone__clipboard set=上面的背景全文',
    '2. mcp__phone__open app=Gemini（打不开再试 com.google.android.apps.bard）',
    '3. 能读屏就替他做完：mcp__phone__screen 找到输入框，mcp__phone__type 粘贴背景发出去，再点 Live 按钮；做不了就一句话告诉他"背景在剪贴板，粘贴发出去再点 Live"。',
    '4. 跟他说一句这场连麦要干嘛、多久，然后就别打扰他了。',
  ].join('\n')
}

/** 他在 Gemini 里吗。 */
export function inGemini(phone, packages = GEMINI_PACKAGES) {
  return Boolean(phone?.app && phone.screenOn !== false && packages.includes(phone.app))
}

/**
 * 每次 /plan 更新一次连麦状态（state 存在 companion/gemini.json）：
 *   inSince / lastInAt：这一段待在 Gemini 里从什么时候到什么时候（手机带来的停留分钟数校准开头）。
 *   session：gemini_live 开的那一场（topic / mode / until）。
 * 返回 { state, inside, recap, left }：
 *   recap：该把刚才那段读回来了（在 Gemini 里待了 ≥5 分钟、出来 ≥3 分钟、这一段还没复盘、一小时内）。
 *   left：开着的那一场还没到点他就出来了（出来 ≥2 分钟）。
 */
export function trackGemini(state, phone, now, packages = GEMINI_PACKAGES) {
  const s = { ...(state || {}) }
  const inside = inGemini(phone, packages)
  if (inside) {
    const minutes = Math.max(0, Number(phone.minutes) || 0)
    const continuing = Number(s.lastInAt) > 0 && now - Number(s.lastInAt) < 5 * 60_000
    s.inSince = continuing ? Number(s.inSince) || now : now - minutes * 60_000
    s.lastInAt = now
  }
  const session = s.session && Number(s.session.until) > now ? s.session : null
  if (s.session && !session) s.session = { ...s.session, ended: true }
  const stretch = Number(s.lastInAt) - Number(s.inSince)
  const out = now - Number(s.lastInAt)
  const recap = !inside && Number(s.lastInAt) > 0 && stretch >= 5 * 60_000 && out >= 3 * 60_000 && out < 60 * 60_000 &&
    Number(s.recappedFor) !== Number(s.inSince) && !session
  const left = !inside && Boolean(session) && Number(s.lastInAt) >= Number(session.startedAt) && out >= 2 * 60_000 &&
    now - (Number(s.nagAt) || 0) >= 5 * 60_000
  return { state: s, inside, recap, left, session }
}

/** 一条复盘写成 markdown（追加进笔记库 Gemini/日期.md）。 */
export function recapMarkdown(r, at) {
  const when = Number(at) || Date.now()
  const t = ymd(when) + ' ' + hm(when)
  const lines = ['', '## ' + t + (r.topic ? ' · ' + r.topic : ''), '', '- 做了什么：' + r.summary]
  if (r.conclusion) lines.push('- 结论：' + r.conclusion)
  if (r.stuck) lines.push('- 卡在哪：' + r.stuck)
  if (r.next) lines.push('- 下一步：' + r.next + (r.due ? '（' + r.due + ' 前）' : ''))
  if (r.evidence) lines.push('- 证据：' + r.evidence)
  if (r.receipt === false) lines.push('- ⚠ 没有完整回执：这场记为无产出')
  for (const q of r.quotes || []) lines.push('> ' + String(q).slice(0, 200))
  return lines.join('\n') + '\n'
}

/** 拼进两人的聊天人设：最近一次连麦复盘 + 正在进行的那一场。 */
export function geminiLines(state, now = Date.now()) {
  const s = state || {}
  const lines = []
  if (s.session && Number(s.session.until) > now) {
    lines.push('他正在跟 Gemini 连麦（' + (s.session.topic || '没说主题') + '，还剩约 ' + Math.max(1, Math.round((s.session.until - now) / 60_000)) + ' 分钟）：他来找你就让他回去接着连。')
  }
  const r = Array.isArray(s.recaps) ? s.recaps[s.recaps.length - 1] : null
  if (r && now - Number(r.at) < 3 * 86_400_000) {
    lines.push('他最近一次跟 Gemini 连麦（' + md(Number(r.at)) + ' ' + hm(Number(r.at)) + (r.topic ? '，' + r.topic : '') + '）：' +
      String(r.summary).slice(0, 200) + (r.stuck ? '；卡在：' + String(r.stuck).slice(0, 80) : '') + (r.next ? '；下一步：' + String(r.next).slice(0, 80) : '') + '。可以接着这个话题。')
  }
  return lines
}

/**
 * 4.5 Gemini 温和折算纯记录函数：
 * 不发硬踢券、不设卡拦截，仅按今日回执统计估算学习时长与无回执时长。
 */
export function computeGeminiGentleAccounting({ geminiMinutesToday = 0, receiptsToday = [], floorMetToday = false } = {}) {
  const totalMin = Math.max(0, Math.round(Number(geminiMinutesToday) || 0))
  const list = Array.isArray(receiptsToday) ? receiptsToday : []
  let rawReceiptMin = 0
  let receiptCount = 0
  for (const r of list) {
    if (!r || typeof r !== 'object') continue
    const v = String(r.verdict || '').toLowerCase().trim()
    if (v === 'pass') {
      receiptCount += 1
      const est = Number(r.minutes)
      rawReceiptMin += Number.isFinite(est) && est > 0 ? Math.round(est) : 20
    } else if (v === 'partial') {
      receiptCount += 1
      const est = Number(r.minutes)
      rawReceiptMin += Number.isFinite(est) && est > 0 ? Math.round(est) : 10
    }
  }
  const withReceiptMin = Math.min(totalMin, Math.max(0, rawReceiptMin))
  const unreceiptedMin = Math.max(0, totalMin - withReceiptMin)
  const freeMode = floorMetToday === true
  const summaryLine = freeMode
    ? `今日保底已达标 · Gemini 自由探索中（已用 ${totalMin}m）`
    : `今日 Gemini 共 ${totalMin}m（有回执学习约 ${withReceiptMin}m · 无回执 ${unreceiptedMin}m）`
  return {
    totalMin,
    withReceiptMin,
    unreceiptedMin,
    receiptCount,
    freeMode,
    summaryLine,
  }
}
