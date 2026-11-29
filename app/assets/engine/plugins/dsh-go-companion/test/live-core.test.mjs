import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { apply, setStatePin } from '../lib/index.js'
import { LIVE_CORE_DEFAULTS, LIVE_DICE_FACES, buildLiveCoreAtlas, buildLiveCoreBrief, buildSisterFeed, evaluateLiveCore, formatLiveCoreHistory, isLiveSignalsSatisfied, trackLiveContinuity } from '../lib/live_core.js'

const TZ = 'Asia/Shanghai'
const SIS = 'session-sis'
const BIG = 'session-big'

function agentOf(id) {
  const sent = []
  const tools = {}
  return {
    id,
    status: 'idle',
    inbox: { hasPending: false },
    config: { provider: 'test', model: 'test-model' },
    sent,
    tools,
    followup(m) { sent.push(m) },
    ctx: {
      systemPrompt: { context() { return () => {} } },
      tools: { register(def) { tools[def.name] = def; return () => { delete tools[def.name] } } },
    },
  }
}

function host(agents, state = 'brain') {
  let handler
  const ctx = {
    get(n) {
      if (n === 'agents') return { get: (id) => agents[id], roots: () => Object.values(agents), list: () => Object.values(agents) }
      if (n === 'connection') return { requestRejection: () => undefined }
      if (n === 'sessionController') return { resolveAgent: async ({ sessionId }) => ({ agent: agents[sessionId || SIS] }) }
      if (n === 'workspaceRegistry') return { archivedSessionIds: [] }
      return undefined
    },
    tools: { register() { return () => {} } },
    on() {},
    inject(_d, cb) { cb({ webServer: { register(r) { handler = r.handler } }, effect(f) { f() } }) },
    effect(f) { f() },
  }
  setStatePin(state)
  apply(ctx)
  return () => handler
}

async function call(handler, method, path, body) {
  const raw = body === undefined ? '' : JSON.stringify(body)
  const req = Readable.from(raw ? [Buffer.from(raw)] : [])
  req.method = method
  req.url = `/dsh-go-companion/v1${path}`
  req.headers = raw ? { 'content-type': 'application/json' } : {}
  let statusCode = 0
  let out = ''
  const res = {
    writeHead(s) { statusCode = s },
    end(s) { out = String(s || '') },
  }
  await handler(req, res)
  return { status: statusCode, body: out ? JSON.parse(out) : null }
}

async function withHome(fn) {
  const root = mkdtempSync(join(tmpdir(), 'companion-livecore-'))
  const companionDir = join(root, 'companion')
  mkdirSync(join(root, 'plugins', 'dsh-go-companion'), { recursive: true })
  mkdirSync(join(root, 'fish-memory'), { recursive: true })
  mkdirSync(companionDir, { recursive: true })
  writeFileSync(join(companionDir, 'config.json'), JSON.stringify({
    sessionId: SIS,
    strategistSessionId: BIG,
    timeZone: TZ,
  }))
  const prevHome = process.env.DSH_HOME
  const prevTz = process.env.TZ
  process.env.DSH_HOME = root
  process.env.TZ = TZ
  try {
    await fn(root, companionDir)
  } finally {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    if (prevTz === undefined) delete process.env.TZ
    else process.env.TZ = prevTz
    try {
      rmSync(root, { recursive: true, force: true })
    } catch {
      // Windows SQLite handle cleanup grace
    }
  }
}

test('LiveCore-1: 严格让路闸门在 P0/P1/P1.2/计划模态/刷题学习/已连麦时全部静默让路且零影子锁', () => {
  const now = 1_700_100_000_000
  const basePhone = { app: 'com.bbk.launcher2', label: '桌面', minutes: 6, screenOn: true, fun: false }

  const rEmergency = evaluateLiveCore({ now, phone: basePhone, arbiter: { priority: 'P0', source: 'EMERGENCY_SUSPEND' } })
  assert.equal(rEmergency.triggered, false)
  assert.equal(rEmergency.reason, 'emergency')

  const rNight = evaluateLiveCore({ now, phone: basePhone, arbiter: { priority: 'P1', source: 'NIGHT_CURFEW' } })
  assert.equal(rNight.triggered, false)
  assert.equal(rNight.reason, 'sleeping')

  const rBreak = evaluateLiveCore({ now, phone: basePhone, arbiter: { priority: 'P1.2', source: 'SISTER_BREAK' } })
  assert.equal(rBreak.triggered, false)
  assert.equal(rBreak.reason, 'break')

  const rModal = evaluateLiveCore({ now, phone: basePhone, arbiter: { priority: 'P4', source: 'DAY_WORK_WALL' }, planModal: { active: true } })
  assert.equal(rModal.triggered, false)
  assert.equal(rModal.reason, 'plan_modal_priority')

  const rQuiz = evaluateLiveCore({ now, phone: basePhone, arbiter: { priority: 'P4', source: 'DAY_WORK_WALL' }, runningQuiz: true })
  assert.equal(rQuiz.triggered, false)
  assert.equal(rQuiz.reason, 'active_study_or_quiz')

  const rWork = evaluateLiveCore({ now, phone: { app: 'com.fenbi.android.solar', label: '粉笔', minutes: 4, screenOn: true }, fgTier: 'work', arbiter: { priority: 'P4', source: 'DAY_WORK_WALL' } })
  assert.equal(rWork.triggered, false)
  assert.equal(rWork.reason, 'active_study_or_quiz')

  const rLive = evaluateLiveCore({ now, phone: { ...basePhone, geminiVoiceActive: true }, inGemini: true })
  assert.equal(rLive.triggered, false)
  assert.equal(rLive.reason, 'live_running')
  assert.equal(rLive.nextState.lastVoiceActiveAt, now)
})

test('LiveCore-2: 白天 18 点前常规锁下闲逛或听歌未学习 -> 点火 gaze_ignite_under_lock 并推 geminiAutoPull', async (tc) => {
  const T_1500 = Date.UTC(2026, 10, 24, 7, 0, 0) // 15:00 Asia/Shanghai
  tc.mock.timers.enable({ apis: ['Date'], now: T_1500 })
  try {
    await withHome(async () => {
      const h = host({ [SIS]: agentOf(SIS), [BIG]: agentOf(BIG) })
      await call(h(), 'POST', '/plan-modality', {
        action: 'confirm_plan_modal',
        blocks: [{ id: 'b1', slot: 'evening', startMin: 19 * 60, endMin: 19 * 60 + 25, title: '夜考复盘', deliverable: '写15字摘要', lockMode: 'verify' }],
      })

      const planRes = (await call(h(), 'POST', '/plan', {
        timeZone: TZ,
        phone: {
          app: 'com.bbk.launcher2',
          label: '桌面',
          minutes: 4,
          screenOn: true,
          mediaPlaying: true,
          screenText: '桌面第 2 页 · 微信未读 1',
        },
      })).body

      assert.equal(planRes.liveCore.triggered, true)
      assert.equal(planRes.liveCore.reason, 'gaze_ignite_under_lock')
      assert.equal(planRes.geminiAutoPull?.triggered, true)
      assert.equal(planRes.geminiAutoPull?.reason, 'gaze_ignite_under_lock')
      assert.equal(planRes.geminiAutoPull?.autoClickLive, true)
      assert.equal(planRes.geminiAutoPull?.requestScreenShare, true)
      assert.match(planRes.geminiAutoPull?.brief || '', /【禁聊体系死命令】/)
      assert.match(planRes.geminiAutoPull?.brief || '', /【复盘】/)
    })
  } finally {
    tc.mock.timers.reset()
  }
})

test('LiveCore-3: Live 中途断开 2 分钟无回执自动重拉 live_reengage，但切回刷题学习时静默让路', () => {
  const t0 = 1_700_200_000_000
  const s1 = evaluateLiveCore({
    now: t0,
    phone: { app: 'com.google.android.apps.bard', label: 'Gemini', minutes: 2, screenOn: true, geminiVoiceActive: true },
    inGemini: true,
  })
  assert.equal(s1.reason, 'live_running')

  // 2 分钟后退到桌面且未交复盘 -> 触发 live_reengage
  const tDrop = t0 + LIVE_CORE_DEFAULTS.reengageMinDropMs + 30_000
  const sDrop = evaluateLiveCore({
    now: tDrop,
    state: s1.nextState,
    phone: { app: 'com.bbk.launcher2', label: '桌面', minutes: 2, screenOn: true, geminiVoiceActive: false },
    inGemini: false,
  })
  assert.equal(sDrop.triggered, true)
  assert.equal(sDrop.reason, 'live_reengage')
  assert.equal(sDrop.action, 'reengage')

  // 若退出 Live 后直接去刷题，则严守让路闸门不打扰
  const sStudyAfterDrop = evaluateLiveCore({
    now: tDrop,
    state: s1.nextState,
    phone: { app: 'com.fenbi.android.solar', label: '粉笔', minutes: 1, screenOn: true, geminiVoiceActive: false },
    fgTier: 'work',
    runningQuiz: true,
  })
  assert.equal(sStudyAfterDrop.triggered, false)
  assert.equal(sStudyAfterDrop.reason, 'active_study_or_quiz')
})

test('LiveCore-4: 6 面骰子与笔记/错题/设定/MCP/屏幕共享融合剧本 + GET/POST /live-core 全流程', async (tc) => {
  assert.equal(LIVE_DICE_FACES.length, 6)
  const brief = buildLiveCoreBrief({
    dice: LIVE_DICE_FACES[3], // 微抄写盯盘
    anchor: {
      sourceLabel: '错题本',
      topic: '判断推理·削弱论证',
      prompt: '某产品称喝黑咖啡可防脂肪肝，指出最直接削弱项',
      answerKey: '另有他因：常喝者运动与作息更自律',
    },
    settingText: '# Gemini 设定\n- 严禁温柔敷衍，直接追问漏洞。',
    phone: { label: '哔哩哔哩', app: 'tv.danmaku.bili', minutes: 7, screenText: '首页推荐 · 搞笑视频合集', mediaPlaying: true, headsetConnected: true },
    vaultSnippets: [{ title: '模块A画像', snippet: '低带宽需立刻降维为具体抄写或小题' }],
    commitments: ['晚8点前完成判断推理20题'],
    recap: { summary: '刚拆完加强论证', next: '立刻练削弱论证' },
    bridge: true,
    wantScreenShare: true,
  })
  assert.ok(brief.startsWith('【禁聊体系死命令】'))
  assert.ok(brief.includes('严禁温柔敷衍'))
  assert.ok(brief.includes('共享屏幕'))
  assert.ok(brief.includes('微抄写盯盘'))
  assert.ok(brief.includes('错题本'))
  assert.ok(brief.includes('模块A画像'))
  assert.ok(brief.includes('dafeiyu_today'))
  assert.ok(brief.includes('dafeiyu_submit_receipt'))
  assert.ok(brief.includes('【复盘】'))
  assert.ok(brief.length <= 2800)

  const T_1430 = Date.UTC(2026, 10, 24, 6, 30, 0)
  tc.mock.timers.enable({ apis: ['Date'], now: T_1430 })
  try {
    await withHome(async () => {
      const h = host({ [SIS]: agentOf(SIS), [BIG]: agentOf(BIG) })
      const cfg = (await call(h(), 'POST', '/live-core', {
        action: 'set_config',
        wantScreenShare: true,
        autoReengage: true,
        autoCooldownMin: 15,
      })).body
      assert.equal(cfg.ok, true)
      assert.equal(cfg.wantScreenShare, true)
      assert.equal(cfg.autoCooldownMs, 15 * 60_000)

      const rolled = (await call(h(), 'POST', '/live-core', { action: 'roll_dice', diceHint: 6 })).body
      assert.equal(rolled.ok, true)
      assert.equal(rolled.dice.face, 6)
      assert.equal(rolled.payload.requestScreenShare, true)
      assert.match(rolled.payload.brief, /25m 接力立契/)

      const got = (await call(h(), 'GET', '/live-core')).body
      assert.equal(got.ok, true)
      assert.equal(got.dice.face, 6)

      const today = (await call(h(), 'GET', '/today')).body
      assert.equal(today.liveCore?.dice?.face, 6)

      const muted = (await call(h(), 'POST', '/live-core', { action: 'mute', minutes: 20 })).body
      assert.equal(muted.ok, true)
      assert.equal(muted.muted, true)
    })
  } finally {
    tc.mock.timers.reset()
  }
})

test('LiveCore-5: 连刷 5 题泄压阀 + 历史记录过滤 + 功能图谱 4 支柱 + P0-P6 梯子', () => {
  const now = Date.UTC(2026, 10, 24, 7, 30, 0) // 15:30 Asia/Shanghai
  const relief = evaluateLiveCore({
    now,
    phone: { app: 'com.bbk.launcher2', label: '桌面', minutes: 4, screenOn: true, fun: false },
    arbiter: { priority: 'P4', source: 'DAY_WORK_WALL' },
    recentQuizAnswers: 5,
  })
  assert.equal(relief.triggered, false)
  assert.equal(relief.reason, 'quiz_relief_valve')
  assert.equal(relief.phase, 'yielded_quiz_relief')
  assert.equal(relief.nextState.mutedUntil, now + LIVE_CORE_DEFAULTS.muteDurationMs)
  assert.equal(relief.nextState.quizReliefCount, 1)

  const sampleLedger = [
    { state: 'live-core-ignite', at: now - 50_000, action: 'ignite', reason: 'gaze_ignite_under_lock', diceFace: 2, anchorId: 'v-1' },
    { state: 'live-core-yield', at: now - 30_000, reason: 'quiz_relief_valve', phase: 'yielded_quiz_relief' },
    { state: 'live-core-mute', at: now - 20_000, minutes: 20 },
    { state: 'live-core-relay', at: now - 10_000, mode: 'checkpoint_25m', next: '完成判断推理 15 题', minutes: 25 },
    { state: 'reverse-capsule', at: now - 5_000, mode: 'quiz_only', minutes: 20 },
  ]
  const allHist = formatLiveCoreHistory(sampleLedger, { tz: TZ })
  assert.equal(allHist.length, 5)
  assert.equal(allHist[0].kind, 'capsule')
  const onlyIgnite = formatLiveCoreHistory(sampleLedger, { filter: 'ignite', tz: TZ })
  assert.equal(onlyIgnite.length, 1)
  assert.match(onlyIgnite[0].title, /笔记翻旧账/)
  const onlyYield = formatLiveCoreHistory(sampleLedger, { filter: 'yield', tz: TZ })
  assert.equal(onlyYield.length, 2)
  assert.match(onlyYield[1].title, /连刷 5 题/)
  const onlyRelay = formatLiveCoreHistory(sampleLedger, { filter: 'relay', tz: TZ })
  assert.equal(onlyRelay.length, 2)

  const atlas = buildLiveCoreAtlas({
    now,
    liveCore: { enabled: true, phase: 'ignited', dice: LIVE_DICE_FACES[1] },
    arbiter: { active: true, priority: 'P4', label: '白天防分心锁' },
    bridgeHealthy: true,
    capabilities: { a11y: true, shizuku: false },
    todayStats: { quizAnsweredToday: 8, liveMinutesToday: 14 },
    history: allHist,
    tz: TZ,
  })
  assert.equal(atlas.pipeline.length, 4)
  assert.equal(atlas.pillars.length, 4)
  assert.deepEqual(atlas.pillars.map((p) => p.id), ['ignite', 'locks', 'plan', 'quiz'])
  assert.equal(atlas.lockLadder.length, 6)
  assert.equal(atlas.todayMetrics.ignites, 1)
  assert.equal(atlas.todayMetrics.yields, 2)
  assert.equal(atlas.todayMetrics.relays, 1)
  assert.equal(atlas.todayMetrics.capsules, 1)
  assert.equal(atlas.todayMetrics.quizAnsweredToday, 8)
})

test('LiveCore-6: POST /live-core commit_relay (25m 验收点 + 20m 纯刷题舱) 与 GET /live-core 返回完整图谱和记录', async (tc) => {
  const T_1500 = Date.UTC(2026, 10, 24, 7, 0, 0)
  tc.mock.timers.enable({ apis: ['Date'], now: T_1500 })
  try {
    await withHome(async () => {
      const h = host({ [SIS]: agentOf(SIS), [BIG]: agentOf(BIG) })
      await call(h(), 'POST', '/live-core', { action: 'roll_dice', diceHint: 1 })

      const cp = (await call(h(), 'POST', '/live-core', {
        action: 'commit_relay',
        mode: 'checkpoint_25m',
        minutes: 25,
        summary: '拆清削弱论证他因漏洞',
        next: '刷 15 道削弱真题并复盘',
      })).body
      assert.equal(cp.ok, true)
      assert.equal(cp.relay.mode, 'checkpoint_25m')
      assert.equal(cp.relay.checkpointResult.ok, true)
      assert.equal(cp.relay.checkpointResult.added.length, 1)

      const quizCap = (await call(h(), 'POST', '/live-core', {
        action: 'commit_relay',
        mode: 'quiz_only',
        minutes: 20,
        next: 'Pure 20m Quiz Relay',
      })).body
      assert.equal(quizCap.ok, true)
      assert.equal(quizCap.relay.mode, 'quiz_only')
      assert.equal(quizCap.relay.capsuleResult.ok, true)
      assert.equal(quizCap.relay.capsuleResult.mode, 'quiz_only')

      const atlasRes = (await call(h(), 'GET', '/live-core?filter=relay')).body
      assert.equal(atlasRes.ok, true)
      assert.equal(atlasRes.atlas.pillars.length, 4)
      assert.ok(atlasRes.history.length >= 2)
      assert.equal(atlasRes.atlas.todayMetrics.relays, 2)
      assert.equal(atlasRes.atlas.todayMetrics.capsules, 1)
    })
  } finally {
    tc.mock.timers.reset()
  }
})

test('LiveCore-7: alwaysOnLive 严格防秒退（15s 触发 live_early_bailout + urgent）与文本保护窗 switch_mode', async (tc) => {
  const T_1510 = Date.UTC(2026, 10, 24, 7, 10, 0)
  tc.mock.timers.enable({ apis: ['Date'], now: T_1510 })
  try {
    const bailout = evaluateLiveCore({
      now: T_1510,
      state: {
        enabled: true,
        alwaysOnLive: true,
        keeperStrict: true,
        lastVoiceActiveAt: T_1510 - 16_000,
        lastVoiceDropHandledAt: 0,
        receiptSinceLastLive: false,
      },
      phone: { app: 'com.bbk.launcher2', label: '桌面', minutes: 1, screenOn: true, geminiVoiceActive: false, lastLiveDurationSec: 18 },
      recentQuizzes: [{ topic: '数量关系', stem: '工程问题合作效率差计算', wrong: true }],
      experiences: ['昨天拆穿了自己刷视频逃避推导的老毛病'],
    })
    assert.equal(bailout.triggered, true)
    assert.equal(bailout.reason, 'live_early_bailout')
    assert.equal(bailout.urgent, true)
    assert.equal(bailout.nextState.earlyBailoutCount, 1)
    assert.match(bailout.brief, /双鱼实时喂料/)
    assert.match(bailout.brief, /工程问题合作效率差计算/)
    assert.match(bailout.brief, /昨天拆穿了自己刷视频逃避推导/)

    const feed = buildSisterFeed({
      recentQuizzes: [{ topic: '判断推理', stem: '论证削弱之另有他因', wrong: true }],
      experiences: ['晨间立誓先啃硬骨头'],
    })
    assert.equal(feed.quizzes.length, 1)
    assert.equal(feed.experiences.length, 1)

    await withHome(async () => {
      const h = host({ [SIS]: agentOf(SIS), [BIG]: agentOf(BIG) })
      const cfg = (await call(h(), 'POST', '/live-core', { action: 'set_config', alwaysOnLive: true, keeperStrict: true })).body
      assert.equal(cfg.alwaysOnLive, true)

      const toText = (await call(h(), 'POST', '/live-core', { action: 'switch_mode', mode: 'text', minutes: 15 })).body
      assert.equal(toText.ok, true)
      assert.equal(toText.preferredMode, 'text')
      assert.equal(toText.textGraceActive, true)
      assert.equal(toText.payload.autoClickLive, false)
      assert.equal(toText.payload.requestScreenShare, false)
      assert.match(toText.payload.brief, /Gemini 文本模式衔接与 MCP 沉淀剧本/)

      const blockedDuringGrace = evaluateLiveCore({
        now: T_1510 + 10_000,
        state: toText.liveCore,
        inGemini: true,
        phone: { app: 'com.google.android.apps.bard', label: 'Gemini', minutes: 2, screenOn: true, geminiVoiceActive: false },
      })
      assert.equal(blockedDuringGrace.triggered, false)
      assert.equal(blockedDuringGrace.reason, 'text_mode_grace')
      assert.equal(blockedDuringGrace.phase, 'text_mode')

      const toLive = (await call(h(), 'POST', '/live-core', { action: 'switch_mode', mode: 'live' })).body
      assert.equal(toLive.ok, true)
      assert.equal(toLive.preferredMode, 'live')
      assert.equal(toLive.textGraceActive, false)
      assert.equal(toLive.payload.autoClickLive, true)
      assert.equal(toLive.payload.requestScreenShare, true)
    })
  } finally {
    tc.mock.timers.reset()
  }
})

test('LiveCore-8: L0 休息剧本 + customFeed 剪贴板投喂 + 息屏戴耳机掉麦语音唤醒 + 白名单即时同步', async (tc) => {
  const T_1600 = Date.UTC(2026, 10, 24, 8, 0, 0)
  tc.mock.timers.enable({ apis: ['Date'], now: T_1600 })
  try {
    const briefL0 = buildLiveCoreBrief({
      energyTier: 'L0',
      customFeed: 'https://example.com/news 新政策规定外卖平台须公开抽成比例',
    })
    assert.match(briefL0, /L0 刷题后零压休息模式/)
    assert.match(briefL0, /变更要素预测结果/)
    assert.match(briefL0, /外卖平台须公开抽成比例/)

    const headsetDrop = evaluateLiveCore({
      now: T_1600,
      state: {
        enabled: true,
        alwaysOnLive: true,
        headsetKeepalive: true,
        lastVoiceActiveAt: T_1600 - 25_000,
        lastVoiceDropHandledAt: 0,
      },
      phone: { screenOn: false, headsetConnected: true, geminiVoiceActive: false },
    })
    assert.equal(headsetDrop.triggered, true)
    assert.equal(headsetDrop.reason, 'headset_live_dropped')
    assert.equal(headsetDrop.voiceOnly, true)
    assert.equal(headsetDrop.autoClickLive, false)

    await withHome(async () => {
      const h = host({ [SIS]: agentOf(SIS), [BIG]: agentOf(BIG) })
      await call(h(), 'POST', '/live-core', { action: 'set_config', energyTier: 'L1', headsetKeepalive: true })
      const clipLive = (await call(h(), 'POST', '/live-core', {
        action: 'switch_mode',
        mode: 'live',
        customFeed: '刚复制的思维卡片：为什么沉没成本要归零？',
      })).body
      assert.equal(clipLive.ok, true)
      assert.equal(clipLive.energyTier, 'L1')
      assert.match(clipLive.payload.brief, /用户即时投喂素材/)
      assert.match(clipLive.payload.brief, /为什么沉没成本要归零/)
      assert.ok(clipLive.activeDepartment?.label)
    })
  } finally {
    tc.mock.timers.reset()
  }
})

test('LiveCore-9: 四部门自动路由 + 红旗防骗预警 + 1 键全自动托管今日 + 72h 实证诊断包导出', async (tc) => {
  const T_1500 = Date.UTC(2026, 10, 25, 7, 0, 0) // 15:00 Asia/Shanghai
  tc.mock.timers.enable({ apis: ['Date'], now: T_1500 })
  try {
    const scamBrief = buildLiveCoreBrief({
      energyTier: 'L2',
      customFeed: '闲鱼卖家说先付定金私聊微信，限时优惠不退不换',
    })
    assert.match(scamBrief, /信息收集部/)
    assert.match(scamBrief, /红旗防骗预警/)

    await withHome(async () => {
      const h = host({ [SIS]: agentOf(SIS), [BIG]: agentOf(BIG) })
      const auto = (await call(h(), 'POST', '/live-core', { action: 'autopilot_ignite' })).body
      assert.equal(auto.ok, true)
      assert.equal(auto.alwaysOnLive, true)
      assert.equal(auto.keeperStrict, true)
      assert.equal(auto.headsetKeepalive, true)
      assert.ok(auto.autopilot?.addedCount >= 1)
      assert.ok(auto.activeDepartment?.label)

      const logged = (await call(h(), 'POST', '/live-core', {
        action: 'log_session_end',
        durationSec: 185,
        screenOn: false,
        headsetConnected: true,
        frontPkg: 'com.google.android.googlequicksearchbox',
      })).body
      assert.equal(logged.ok, true)

      const diag = (await call(h(), 'POST', '/live-core', {
        action: 'export_diagnostic',
        days: 3,
      })).body
      assert.equal(diag.ok, true)
      assert.match(diag.filename, /72h实证诊断包\.md$/)
      assert.equal(diag.metrics.live.sessionsRecorded, 1)
      assert.equal(diag.metrics.live.avgDurationSec, 185)
      assert.equal(diag.metrics.live.screenOffDropCount, 1)
      assert.equal(diag.metrics.live.autopilotCount, 1)
      assert.match(diag.markdown, /72h 实证诊断包/)
      assert.match(diag.markdown, /四部门自动齿轮流转/)
    })
  } finally {
    tc.mock.timers.reset()
  }
})

test('LiveCore-10: alwaysOnLive 严守下在 Gemini 文字页掉出语音超 15s 自动直拉 Live (directLive=true)', () => {
  const t0 = Date.UTC(2026, 10, 27, 7, 20, 0)
  const droppedInText = evaluateLiveCore({
    now: t0,
    state: {
      enabled: true,
      alwaysOnLive: true,
      keeperStrict: true,
      lastVoiceActiveAt: t0 - 18_000,
      lastVoiceDropHandledAt: 0,
      lastIgniteAt: t0 - 25_000,
      receiptSinceLastLive: false,
    },
    inGemini: true,
    phone: {
      app: 'com.google.android.apps.bard',
      label: 'Gemini',
      minutes: 2,
      screenOn: true,
      geminiVoiceActive: false,
      lastLiveDurationSec: 22,
    },
  })
  assert.equal(droppedInText.triggered, true)
  assert.equal(droppedInText.reason, 'live_dropped_to_text')
  assert.equal(droppedInText.directLive, true)
  assert.equal(droppedInText.payload.directLive, true)
})

test('LiveCore-11: v6Context 固执申报与 5m 知识锚点作为第一优先级灌入 Live 简报与口令', () => {
  const now = Date.UTC(2026, 10, 28, 1, 30, 0)
  const ev = evaluateLiveCore({
    now,
    state: {
      enabled: true,
      alwaysOnLive: true,
      keeperStrict: true,
      lastVoiceActiveAt: now - 20_000,
      lastVoiceDropHandledAt: 0,
      lastIgniteAt: now - 30_000,
      receiptSinceLastLive: false,
    },
    inGemini: true,
    phone: {
      app: 'com.google.android.apps.bard',
      label: 'Gemini',
      minutes: 1,
      screenOn: true,
      geminiVoiceActive: false,
      lastLiveDurationSec: 25,
    },
    v6Context: {
      activeDeclaration: {
        category: '刷题',
        task: '粉笔资料分析混合增长率15题',
        blocker: '总忘记偏向基期量大的一方',
      },
      cadence: {
        active: true,
        round: 2,
        target: '资料分析混合增长率15题',
        knowledgeAnchor: {
          claim: '混合增长率居中但不正中，更靠近基期权重更大的一端。',
          question: '不看原文说出混合增长率偏向哪一端？',
        },
      },
      recentStaging: [{ text: '昨天卡在两期比重差值正负号判断' }],
    },
  })
  assert.equal(ev.triggered, true)
  assert.match(ev.brief, /当下已申报靶子与 5m 知识锚点（第一优先级）/)
  assert.match(ev.brief, /粉笔资料分析混合增长率15题/)
  assert.match(ev.brief, /混合增长率居中但不正中/)
  assert.match(ev.voiceLine, /粉笔资料分析混合增长率15题/)
})

test('LiveCore-12: trackLiveContinuity 累计连麦时长与掉出计数 + planModalityStrict 在 Gemini 文字页强抓 live_dropped_to_text', () => {
  const t0 = Date.UTC(2026, 10, 28, 2, 0, 0)
  const day = '2026-11-28'
  const c1 = trackLiveContinuity({ alwaysOnLive: false, liveContinuousDay: day }, { now: t0, day, liveOnlineNow: true })
  assert.ok(c1.liveStreakStartedAt > 0)
  const c2 = trackLiveContinuity(c1, { now: t0 + 180_000, day, liveOnlineNow: true })
  assert.equal(c2.liveContinuousSec, 180)
  assert.equal(c2.liveLongestSecToday, 180)
  const c3 = trackLiveContinuity({ ...c2, lastVoiceActiveAt: t0 + 180_000 }, { now: t0 + 220_000, day, liveOnlineNow: false, graceMs: 25_000 })
  assert.equal(c3.liveContinuousSec, 0)
  assert.equal(c3.liveLongestSecToday, 180)
  assert.equal(c3.liveDropCountToday, 1)

  const ev = evaluateLiveCore({
    now: t0 + 240_000,
    planModalityStrict: true,
    state: {
      enabled: true,
      alwaysOnLive: false,
      keeperStrict: true,
      lastVoiceActiveAt: t0 + 180_000,
      lastVoiceDropHandledAt: 0,
      lastIgniteAt: t0,
      receiptSinceLastLive: false,
      textGraceUntil: 0,
    },
    inGemini: true,
    phone: {
      app: 'com.google.android.apps.bard',
      label: 'Gemini',
      minutes: 2,
      screenOn: true,
      geminiVoiceActive: false,
      lastLiveDurationSec: 180,
    },
  })
  assert.equal(ev.triggered, true)
  assert.equal(ev.reason, 'live_dropped_to_text')
  assert.equal(ev.urgent, true)
  assert.equal(ev.directLive, true)
})

test('LiveCore-13: isLiveSignalsSatisfied 与 liveCheckMode(screen_share_required / camera_required) 强抓与缺画面强制拉回', () => {
  const voiceOnly = {
    voiceLiveActive: true,
    liveOnline: true,
    screenShareActive: false,
    cameraLiveActive: false,
  }
  assert.equal(isLiveSignalsSatisfied(voiceOnly, 'any_live').online, true)
  const missingScreen = isLiveSignalsSatisfied(voiceOnly, 'screen_share_required')
  assert.equal(missingScreen.online, false)
  assert.equal(missingScreen.voiceOnlyMissingVisual, true)

  const withScreen = isLiveSignalsSatisfied({ ...voiceOnly, screenCastNotifActive: true }, 'screen_share_required')
  assert.equal(withScreen.online, true)
  assert.equal(withScreen.voiceOnlyMissingVisual, false)

  const now = Date.UTC(2026, 10, 28, 3, 0, 0)
  const ev = evaluateLiveCore({
    now,
    state: {
      enabled: true,
      alwaysOnLive: true,
      keeperStrict: true,
      liveCheckMode: 'camera_required',
      wantCamera: true,
      lastVoiceActiveAt: now - 30_000,
    },
    inGemini: true,
    phone: {
      app: 'com.google.android.apps.bard',
      label: 'Gemini',
      screenOn: true,
      geminiVoiceActive: true,
      liveSignals: voiceOnly,
    },
  })
  assert.equal(ev.triggered, true)
  assert.equal(ev.reason, 'live_missing_visual')
  assert.equal(ev.requestCamera, true)
})

test('LiveCore-14: Shizuku 内核实名、静音挂机拦截与 FGS+流量心跳三级兜底', () => {
  // Shizuku 内核实名确认：仅有旧通知但内核占麦/录屏/摄像头全 false -> 判离线且标记 suspect
  const mutedRes = isLiveSignalsSatisfied({
    shizukuKernelAvailable: true,
    kernelMicRunning: false,
    kernelCameraRunning: false,
    kernelScreenRunning: false,
    geminiNotifActive: true,
    liveMutedOrIdleSuspect: true,
    probeTier: 'kernel_shizuku',
  }, 'any_live')
  assert.equal(mutedRes.online, false)
  assert.equal(mutedRes.liveMutedOrIdleSuspect, true)
  assert.equal(mutedRes.probeTier, 'kernel_shizuku')

  // Shizuku 内核确认 PROJECT_MEDIA running -> 直接过 screen_share_required
  const kernelScreen = isLiveSignalsSatisfied({
    shizukuKernelAvailable: true,
    kernelScreenRunning: true,
    probeTier: 'kernel_shizuku',
  }, 'screen_share_required')
  assert.equal(kernelScreen.online, true)
  assert.equal(kernelScreen.screenShare, true)

  // 无 Shizuku 时靠 FGS 实名 + 流量心跳判定在线
  const fgsFallback = isLiveSignalsSatisfied({
    shizukuKernelAvailable: false,
    geminiFgsActive: true,
    geminiNetActive: true,
    probeTier: 'fgs_traffic',
  }, 'any_live')
  assert.equal(fgsFallback.online, true)
  assert.equal(fgsFallback.probeTier, 'fgs_traffic')
  assert.equal(fgsFallback.liveMutedOrIdleSuspect, false)
})
