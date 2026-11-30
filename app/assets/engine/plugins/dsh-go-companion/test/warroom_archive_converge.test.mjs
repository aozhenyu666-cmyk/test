import test from 'node:test'
import assert from 'node:assert/strict'

import { buildLiveCoreBrief, evaluateLiveCore, LIVE_DICE_FACES, updateLiveTextQuota } from '../lib/live_core.js'
import { geminiBrief } from '../lib/gemini.js'
import {
  buildGeminiHandoffArchiveText,
  buildPortableArchive,
  mergeArchiveIntoState,
  parsePortableArchiveInput,
} from '../lib/diagnostic_export.js'
import {
  buildWarRoomGeminiBrief,
  buildWarRoomObsidianCanvas,
  buildWarRoomSnapshot,
} from '../lib/v6_engine.js'

test('Live 模态收敛：去重设定、明晰严控语音态与限时15m文本议事窗边界', () => {
  const livePrompt = buildLiveCoreBrief({
    dice: LIVE_DICE_FACES[0],
    settingText: [
      '- 严禁陪聊方法论/情绪安抚或自律体系。',
      '- 他说「出回执」或者时间到：按回执格式说一段。',
      '- 严禁温柔敷衍，直接追问具体反例。',
    ].join('\n'),
    wantScreenShare: true,
    bridge: true,
  })
  assert.ok(livePrompt.startsWith('【禁聊体系死命令】'))
  assert.match(livePrompt, /【模态铁律】/)
  assert.match(livePrompt, /限开 15 分钟文本议事窗/)
  assert.match(livePrompt, /严禁温柔敷衍/)
  // 重复设定被过滤掉
  assert.ok(!livePrompt.includes('他说「出回执」或者时间到：按回执格式说一段'))
  assert.ok(livePrompt.length <= 2800)

  const textPrompt = buildLiveCoreBrief({
    dice: LIVE_DICE_FACES[5],
    targetMode: 'text',
    customFeed: '省考申论材料整理',
  })
  assert.ok(textPrompt.startsWith('【限时文本议事窗（15分钟到期自动回严控）】'))
  assert.match(textPrompt, /dafeiyu_war_room/)

  const gb = geminiBrief({
    topic: '判断推理',
    setting: '- 禁聊方法论，每次只说一两句\n- 严厉指出逻辑漏洞',
    bridge: true,
  })
  assert.match(gb, /默认严格语音 Live 态/)
  assert.match(gb, /严厉指出逻辑漏洞/)
  assert.ok(!gb.includes('- 禁聊方法论，每次只说一两句'))
})

test('全量记录导出/导入：JSON 与【大肥鱼长期档案交接 v1】双解析 + 无损合并', () => {
  const now = Date.UTC(2026, 10, 30, 5, 0, 0)
  const archive = buildPortableArchive({
    now,
    horizons: {
      long: [{ id: 'g1', horizon: 'long', title: '12月考公冲刺', doneSteps: 2, targetSteps: 6, due: '2026-12-20', nodes: [{ id: 'n1', title: '资料分析100题', status: 'passed', spentMinutes: 90 }] }],
      medium: [{ id: 'm1', horizon: 'medium', title: '申论大作文框架', doneSteps: 1, targetSteps: 4 }],
    },
    v6State: {
      framework: { blackoutWindows: ['09:00-11:30'], overdoseContinuousMin: 25, overdoseDailyMin: 120 },
      pool: [{ id: 'p1', claim: '基期量=现期/(1+r)', source: 'quiz', weight: 1.4 }],
      steles: [{ id: 's1', title: '不绕过硬锁', body: '到点执行' }],
      stagingInbox: [{ id: 'stg1', text: '资料分析计算速度待提速' }],
    },
    historyStore: {
      v: 1,
      days: {
        '2026-11-29': { buckets: { mainlineMin: 90, funMin: 20 }, bouts: { opened: 3, passed: 3 } },
      },
    },
    memoryFacts: [{ text: '物理隔绝手机后专注明显提升', pinned: 1 }],
  })
  assert.equal(archive.format, 'dafeiyu_portable_archive')
  assert.equal(archive.statsSummary.focusMin7d, 90)

  const memo = buildGeminiHandoffArchiveText(archive)
  assert.match(memo, /【大肥鱼长期档案交接 v1】/)
  assert.match(memo, /12月考公冲刺/)
  assert.match(memo, /09:00-11:30/)

  const pJson = parsePortableArchiveInput(JSON.stringify(archive))
  assert.equal(pJson.ok, true)
  assert.equal(pJson.mode, 'json')

  const pMemo = parsePortableArchiveInput(memo)
  assert.equal(pMemo.ok, true)
  assert.equal(pMemo.mode, 'gemini_memo')
  assert.ok(pMemo.data.horizons.long.some((x) => x.title.includes('12月考公冲刺')))
  assert.deepEqual(pMemo.data.v6.framework.blackoutWindows, ['09:00-11:30'])

  // 无损合并：新旧数据共存不丢
  const merged = mergeArchiveIntoState({
    currentHorizons: { long: [{ id: 'g-new', horizon: 'long', title: '当前新主线' }], medium: [] },
    currentV6: { pool: [{ id: 'p-new', claim: '当前新卡' }], steles: [], stagingInbox: [] },
    currentHistory: { v: 1, days: { '2026-11-30': { buckets: { mainlineMin: 40 } } } },
    parsedArchive: pJson,
    now,
  })
  assert.equal(merged.horizons.long.length, 2)
  assert.equal(merged.counts.goalsAdded, 2)
  assert.equal(merged.counts.poolAdded, 1)
  assert.equal(merged.counts.daysAdded, 1)
  assert.ok(merged.history.days['2026-11-29'])
  assert.ok(merged.history.days['2026-11-30'])
})

test('战略战局可视化：4层战局诊断 + Obsidian Canvas 1.0 + 战略复盘 Prompt', () => {
  const wr = buildWarRoomSnapshot({
    horizons: {
      long: [
        {
          id: 'g1',
          horizon: 'long',
          title: '资料分析提速战局',
          nodes: [
            { id: 'n1', title: '速算训练', status: 'passed', spentMinutes: 60 },
            { id: 'n2', title: '真题套卷', status: 'active', spentMinutes: 30 },
          ],
        },
        { id: 'g2', horizon: 'long', title: '缺情报新线', nodes: [] },
      ],
      medium: [],
    },
    v6State: {
      framework: { blackoutWindows: [], overdoseContinuousMin: 25, overdoseDailyMin: 120 },
      stagingInbox: [{ id: 'st1', category: '情报', text: '资料分析前5题耗时最长需要限6分钟' }],
      pool: [],
    },
    historyStore: {
      days: {
        '2026-11-28': { buckets: { mainlineMin: 20, funMin: 80 }, bouts: { opened: 2, passed: 1 } },
      },
    },
    locksOverview: { effectiveDecision: { label: '自主推进态', priority: 'P6' }, recentHits: [] },
    blackout: { active: false, remainingMin: 0 },
  })
  assert.equal(wr.campaigns.length, 2)
  assert.equal(wr.campaigns[0].intelCount, 1)
  assert.equal(wr.campaigns[0].health, 'advancing')
  assert.equal(wr.campaigns[1].health, 'missing_intel')
  assert.ok(wr.wallGovernance.alerts.some((a) => a.includes('固定禁机硬窗')))

  const cv = buildWarRoomObsidianCanvas(wr)
  assert.equal(cv.ok, true)
  const parsed = JSON.parse(cv.jsonText)
  assert.ok(Array.isArray(parsed.nodes) && parsed.nodes.length >= 5)
  assert.ok(Array.isArray(parsed.edges) && parsed.edges.length >= 4)

  const brief = buildWarRoomGeminiBrief(wr)
  assert.match(brief.prompt, /战略战局复盘会/)
  assert.match(brief.prompt, /资料分析提速战局/)
})

test('Live-Earned 文字额度：Live 实名 3:1 挣普通文字时间，静音挂机不计入，扣光后强退回 Live', () => {
  const t0 = Date.UTC(2026, 10, 30, 8, 0, 0)
  // 1. Live 真沟通 90 秒 -> 3:1 兑换 30 秒文字额度；第 2 轮加 90 秒 -> 累计 180 秒 Live = 60 秒文字额度
  const q1 = updateLiveTextQuota(
    { textQuotaFromLive: true, liveTextRatio: 3, liveQuotaDay: '2026-11-30', lastQuotaTickAt: t0 },
    { now: t0 + 90_000, day: '2026-11-30', liveOnlineNow: true, liveMutedOrIdleSuspect: false },
  )
  assert.equal(q1.liveEarnedSecToday, 90)
  assert.equal(q1.liveTextRemainingSec, 30)

  // 静音/挂机假在线：Live 秒数完全不涨
  const mutedTick = updateLiveTextQuota(
    { textQuotaFromLive: true, liveTextRatio: 3, ...q1 },
    { now: t0 + 180_000, day: '2026-11-30', liveOnlineNow: true, liveMutedOrIdleSuspect: true },
  )
  assert.equal(mutedTick.liveEarnedSecToday, 90)

  const q2 = updateLiveTextQuota(
    { textQuotaFromLive: true, liveTextRatio: 3, ...mutedTick },
    { now: t0 + 270_000, day: '2026-11-30', liveOnlineNow: true, liveMutedOrIdleSuspect: false },
  )
  assert.equal(q2.liveEarnedSecToday, 180)
  assert.equal(q2.liveTextRemainingSec, 60)

  // 2. 切入 Gemini 普通文字页消耗 60 秒 -> 额度归零，quotaExhausted=true 且 evaluateLiveCore 立刻撤销 textGraceUntil
  const spent = updateLiveTextQuota(
    { textQuotaFromLive: true, liveTextRatio: 3, ...q2, textGraceUntil: t0 + 600_000 },
    { now: t0 + 330_000, day: '2026-11-30', liveOnlineNow: false, inGeminiTextNow: true, textGraceActive: true },
  )
  assert.equal(spent.liveTextRemainingSec, 0)
  assert.equal(spent.quotaExhausted, true)

  const evicted = evaluateLiveCore({
    now: t0 + 330_000,
    inGemini: true,
    phone: { app: 'com.google.android.apps.bard', screenOn: true, geminiVoiceActive: false },
    state: {
      enabled: true,
      alwaysOnLive: true,
      keeperStrict: true,
      preferredMode: 'text',
      textGraceUntil: t0 + 600_000,
      textQuotaFromLive: true,
      liveTextRatio: 3,
      ...q2,
    },
  })
  assert.equal(evicted.nextState.textGraceUntil, 0)
  assert.equal(evicted.nextState.preferredMode, 'live')

  // 3. 跨日自动清零
  const nextDay = updateLiveTextQuota(
    { textQuotaFromLive: true, liveTextRatio: 3, ...q2 },
    { now: t0 + 24 * 3600_000, day: '2026-12-01', liveOnlineNow: false },
  )
  assert.equal(nextDay.liveEarnedSecToday, 0)
  assert.equal(nextDay.liveTextRemainingSec, 0)
})
