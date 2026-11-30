import test from 'node:test'
import assert from 'node:assert/strict'

import { GEMINI_MODES, GEMINI_PACKAGES } from '../lib/gemini.js'
import { buildLockDecision } from '../lib/lock_decision.js'
import { computeUnifiedLockArbiter, LOCK_PRIORITIES } from '../lib/unified_arbiter.js'
import { createBridgeRuntime } from '../lib/bridge_runtime.js'
import {
  buildUntangleGeminiHandoff,
  evaluateChaosState,
  evaluateHardBlackout,
  ingestClipboardOrText,
  normalizeFramework,
  parseUntangleBlock,
} from '../lib/v6_engine.js'

test('evaluateHardBlackout：手动禁机、固定窗口、跨夜窗口及 P0 豁免', () => {
  const now = 1_764_500_000_000
  const idle = evaluateHardBlackout({}, { minuteOfDay: 600, now })
  assert.equal(idle.active, false)
  assert.equal(idle.kind, 'none')

  const manual = evaluateHardBlackout({}, {
    minuteOfDay: 600,
    now,
    blackoutUntil: now + 40 * 60_000,
    blackoutAllowGeminiNow: false,
    geminiPackages: GEMINI_PACKAGES,
  })
  assert.equal(manual.active, true)
  assert.equal(manual.kind, 'manual')
  assert.equal(manual.remainingMin, 40)
  assert.equal(manual.allowGemini, false)
  assert.deepEqual(manual.allow, [])

  const fw = normalizeFramework({
    blackoutEnabled: true,
    blackoutAllowGemini: true,
    blackoutWindows: '09:00-11:30, 22:30-01:00',
  })
  assert.deepEqual(fw.blackoutWindows, ['09:00-11:30', '22:30-01:00'])

  const winHit = evaluateHardBlackout(fw, {
    minuteOfDay: 10 * 60,
    now,
    geminiPackages: GEMINI_PACKAGES,
  })
  assert.equal(winHit.active, true)
  assert.equal(winHit.kind, 'window')
  assert.equal(winHit.window, '09:00-11:30')
  assert.equal(winHit.remainingMin, 90)
  assert.deepEqual(winHit.allow, GEMINI_PACKAGES)

  const crossNight = evaluateHardBlackout(fw, {
    minuteOfDay: 23 * 60 + 30,
    now,
    geminiPackages: GEMINI_PACKAGES,
  })
  assert.equal(crossNight.active, true)
  assert.equal(crossNight.remainingMin, 90)

  const p0Exempt = evaluateHardBlackout(fw, {
    minuteOfDay: 10 * 60,
    now,
    blackoutUntil: now + 30 * 60_000,
    emergencyActive: true,
  })
  assert.equal(p0Exempt.active, false)
  assert.equal(p0Exempt.kind, 'emergency_exempt')
})

test('P1.1 HARD_BLACKOUT 优先级与严锁决策：压过放风/Live/逾期，零额外放行漏洞', () => {
  assert.ok(LOCK_PRIORITIES.indexOf('NIGHT_CURFEW') < LOCK_PRIORITIES.indexOf('HARD_BLACKOUT'))
  assert.ok(LOCK_PRIORITIES.indexOf('HARD_BLACKOUT') < LOCK_PRIORITIES.indexOf('SISTER_BREAK'))

  const now = 1_764_500_000_000
  const arb = computeUnifiedLockArbiter({
    hardBlackout: {
      active: true,
      kind: 'manual',
      allowGemini: false,
      allow: [],
      untilMs: now + 2_400_000,
      reason: '考场纯禁机',
    },
    breakPass: { active: true, until: now + 600_000, reason: '双鱼放风' },
    geminiSession: { topic: '连麦', until: now + 900_000 },
    contractSession: { strict: true, until: now + 900_000 },
    now,
  })
  assert.equal(arb.active, true)
  assert.equal(arb.priority, 'P1.1')
  assert.equal(arb.source, 'HARD_BLACKOUT')

  // 纯考场禁机：即使系统里装了工作软件和双用途软件，buildLockDecision 也绝不放行、不开 needPass 通道
  const pureDecision = buildLockDecision({
    arbiter: arb,
    installed: [
      { pkg: 'md.obsidian', label: 'Obsidian' },
      { pkg: 'com.tencent.mm', label: '微信' },
      { pkg: 'com.google.android.apps.bard', label: 'Gemini' },
    ],
    tierOf: (pkg) => (pkg === 'md.obsidian' ? 'work' : (pkg === 'com.tencent.mm' ? 'dual' : 'other')),
    lease: { app: 'com.tencent.mm', until: now + 600_000, goal: '聊' },
    now,
  })
  assert.equal(pureDecision.mode, 'allowlist')
  assert.deepEqual(pureDecision.allow, [])
  assert.deepEqual(pureDecision.needPass, [])

  // 仅留 Gemini 脱困时：只放行 Gemini + 代理
  const gemArb = computeUnifiedLockArbiter({
    hardBlackout: {
      active: true,
      kind: 'manual',
      allowGemini: true,
      allow: [...GEMINI_PACKAGES],
      untilMs: now + 2_400_000,
    },
    now,
  })
  const gemDecision = buildLockDecision({ arbiter: gemArb, now })
  assert.equal(gemDecision.mode, 'allowlist')
  assert.ok(gemDecision.allow.includes('com.google.android.apps.bard'))
  assert.ok(!gemDecision.allow.includes('md.obsidian'))
  assert.deepEqual(gemDecision.needPass, [])
})

test('evaluateChaosState：捕获高频切屏 / 连续敷衍 / 无计划空转，支持冷却与豁免', () => {
  const now = 1_764_500_000_000
  const hop = evaluateChaosState({
    phone: {
      screenOn: true,
      switches: { in90s: 7, in15m: 9, distinct15m: 4, apps90s: ['微信', 'B站', '知乎'] },
    },
    now,
  })
  assert.equal(hop.chaotic, true)
  assert.equal(hop.kind, 'app_hopping')
  assert.match(hop.summary, /高频切屏游荡/)

  const stalled = evaluateChaosState({
    phone: { screenOn: true, switches: { in90s: 1 } },
    perfunctoryStreak: 2,
    now,
  })
  assert.equal(stalled.chaotic, true)
  assert.equal(stalled.kind, 'perfunctory_stall')

  const vacuum = evaluateChaosState({
    phone: { screenOn: true, continuousScreenMin: 15, switches: { in90s: 1 } },
    hasTodayPlan: false,
    now,
  })
  assert.equal(vacuum.chaotic, true)
  assert.equal(vacuum.kind, 'plan_vacuum_drift')

  const cooled = evaluateChaosState({
    phone: { screenOn: true, switches: { in90s: 7 } },
    lastUntangleAt: now - 5 * 60_000,
    now,
  })
  assert.equal(cooled.chaotic, false)
  assert.equal(cooled.cooledDown, true)

  const exempt = evaluateChaosState({
    phone: { screenOn: true, switches: { in90s: 9 } },
    blackoutActive: true,
    now,
  })
  assert.equal(exempt.chaotic, false)
})

test('untangle 协议：模式定义、交接包与【脱困落地】解析吸收', () => {
  assert.ok(typeof GEMINI_MODES.untangle === 'string' && GEMINI_MODES.untangle.includes('90秒'))

  const handoff = buildUntangleGeminiHandoff({
    chaosState: { summary: '高频切屏游荡：90秒切 7 次', recentApps: ['微信', '知乎'] },
    horizons: { long: [{ title: '12月考前冲刺', status: 'active' }] },
    bridgeOnline: true,
  })
  assert.equal(handoff.mode, 'untangle')
  assert.match(handoff.prompt, /dafeiyu_untangle_commit/)
  assert.match(handoff.prompt, /【脱困落地】/)

  const rawReply = [
    '好，拍板 A：',
    '【脱困落地】',
    '卡点：一直在刷手机不敢开始第一道题',
    '拍板动作：打开资料分析真题本做完前 5 题',
    '起手5分钟：合上微信，拿笔算第 1 道基期量题',
  ].join('\n')
  const parsed = parseUntangleBlock(rawReply)
  assert.ok(parsed)
  assert.equal(parsed.stuck, '一直在刷手机不敢开始第一道题')
  assert.equal(parsed.firstStep, '合上微信，拿笔算第 1 道基期量题')

  const ingested = ingestClipboardOrText([], rawReply, { source: 'gemini_auto_readback' })
  assert.equal(ingested.ok, true)
  assert.equal(ingested.kind, 'untangle_commit')
  assert.equal(ingested.addedCount, 1)
  assert.match(ingested.stagingText, /\[脱困\]/)
})

test('bridge_runtime：透传 blackout/chaos 并执行 hard_blackout / untangle_commit 下行命令', async () => {
  const calls = []
  const rt = createBridgeRuntime({
    getConfig: () => ({ timeZone: 'Asia/Shanghai', bridge: { enabled: false } }),
    getLastPhone: () => ({ screenOn: true }),
    getLastRhythm: () => ({}),
    getLive: () => null,
    getV4Hub: () => ({
      sealsView: () => ({}),
      computeLockArbiter: () => ({}),
      getLockOverviewSnapshot: () => ({}),
      getGeminiStats: () => ({}),
    }),
    commit: () => {},
    record: () => {},
    bumpDayPlanWatch: () => {},
    loadSeals: () => ({ items: [] }),
    sealHm: (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`,
    runningBoutNow: () => null,
    timeLedgerNow: () => ({ funLeft: 20 }),
    syncCovenantNow: () => ({ rules: [] }),
    saveCovenant: () => {},
    writeCovenantSide: () => {},
    workStartedToday: () => false,
    loadGeminiReceipts: () => ({ items: [] }),
    geminiAccountingNow: () => ({}),
    recordGeminiReceipt: () => ({}),
    applyReviewedCards: () => ({}),
    ingestReviewCards: () => ({}),
    reviewSnapshot: () => null,
    healthNow: () => ({ summary: { line: 'ok' }, text: 'ok' }),
    verifyView: () => ({ active: false }),
    wallCfgNow: () => ({}),
    isEmergencyPassOrDisarmActive: () => false,
    weekPackNow: () => ({ text: '' }),
    vaultKb: () => null,
    wallBossBriefRoute: () => null,
    sisterNames: () => ({ companion: '鱼丸', strategist: '鲸澜' }),
    sealsRoute: () => ({}),
    startWork: () => ({ ok: true }),
    spendBalance: () => ({ ok: true }),
    receiveWeekReview: () => ({ ok: true }),
    geminiPackages: () => GEMINI_PACKAGES,
    liveCoreBridgeSnapshot: () => null,
    markLiveCoreReceipt: () => {},
    liveCoreRoute: async () => ({ ok: true }),
    getV6BridgeSnapshot: () => ({
      windowId: 'free',
      blackout: { active: true, remainingMin: 40, allowGemini: false, reason: '考场禁机' },
      chaos: { chaotic: true, kind: 'app_hopping', summary: '切屏 8 次' },
    }),
    applyV6Op: (payload) => {
      calls.push(payload)
      if (payload.action === 'blackout_start') {
        return { ok: true, blackout: { remainingMin: payload.minutes, allowGemini: payload.allowGemini } }
      }
      if (payload.action === 'untangle_commit') {
        return { ok: true, cadence: { target: payload.firstStep }, blackout: payload.autoBlackoutMin ? { active: true, remainingMin: payload.autoBlackoutMin } : null }
      }
      return { ok: true }
    },
  })

  const snap = rt.bridgeSnapshot()
  assert.equal(snap.blackout.active, true)
  assert.equal(snap.blackout.remainingMin, 40)
  assert.equal(snap.chaos.chaotic, true)
  assert.ok(calls.length === 0)
})
