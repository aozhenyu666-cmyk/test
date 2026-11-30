import test from 'node:test'
import assert from 'node:assert/strict'

import { buildLiveCoreBrief, LIVE_DICE_FACES } from '../lib/live_core.js'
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
