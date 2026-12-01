import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'

import { WORK_DEFAULT, TASK_APP_SCOPES, tierOf } from '../lib/app_tiers.js'
import { isNeverLockPkg } from '../lib/never_lock.js'
import { buildLockDecision, decideApp } from '../lib/lock_decision.js'
import { computeUnifiedLockArbiter } from '../lib/unified_arbiter.js'
import {
  DAILY_SILENT_EXAM_DEFAULT_START,
  evaluateHardBlackout,
  normalizeFramework,
  validateDailySilentExamStart,
} from '../lib/v6_engine.js'
import { apply, setStatePin } from '../lib/index.js'

const PREFIX = '/dsh-go-companion/v1'
const SIS = 'session-sis'
const BIG = 'session-big'
const TZ = 'Asia/Shanghai'

function agentOf(id) {
  return {
    id,
    status: 'idle',
    inbox: { hasPending: false },
    sent: [],
    followup(m) { this.sent.push(m) },
    ctx: {
      systemPrompt: { context() { return () => {} } },
      tools: { register() { return () => {} } },
    },
  }
}

function host(agents) {
  let handler
  const ctx = {
    get(name) {
      if (name === 'agents') return { get: (id) => agents[id], roots: () => Object.values(agents), list: () => Object.values(agents) }
      if (name === 'connection') return { requestRejection: () => undefined }
      if (name === 'sessionController') return { resolveAgent: async (id) => ({ agent: agents[id] }) }
      if (name === 'workspaceRegistry') return { archivedSessionIds: [] }
      return undefined
    },
    tools: { register() { return () => {} } },
    on() {},
    inject(_d, cb) {
      cb({ webServer: { register(r) { handler = r.handler } }, effect(fn) { fn() } })
    },
    effect(fn) { fn() },
  }
  setStatePin('standby')
  apply(ctx)
  return () => handler
}

function call(handler, path, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  req.method = 'POST'
  req.url = PREFIX + path
  req.headers = { 'content-type': 'application/json' }
  const res = {
    statusCode: 0,
    text: '',
    writeHead(s) { this.statusCode = s },
    end(c) { this.text = c ? String(c) : '' },
  }
  return Promise.resolve(handler(req, res)).then(() => ({
    status: res.statusCode,
    body: res.text ? JSON.parse(res.text) : null,
  }))
}

async function withHome(fn) {
  const home = mkdtempSync(join(tmpdir(), 'dsh-exam-wl-'))
  const old = process.env.DSH_HOME
  process.env.DSH_HOME = home
  mkdirSync(join(home, 'companion'), { recursive: true })
  writeFileSync(
    join(home, 'companion', 'config.json'),
    JSON.stringify({ sessionId: SIS, strategistSessionId: BIG, quietStart: 12, quietEnd: 12, timeZone: TZ }),
  )
  try {
    return await fn(home)
  } finally {
    if (old === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = old
    try { rmSync(home, { recursive: true, force: true }) } catch {}
  }
}

test('每日固定 1 小时考试静默模态：默认 12:00-13:00，严禁设在 23:00-07:00 / 24 点后', () => {
  const fw = normalizeFramework({})
  assert.equal(fw.dailySilentExamEnabled, true)
  assert.equal(fw.dailySilentExamStartMin, DAILY_SILENT_EXAM_DEFAULT_START)

  const hitNoon = evaluateHardBlackout(fw, { minuteOfDay: 12 * 60 + 20, now: 1_764_500_000_000 })
  assert.equal(hitNoon.active, true)
  assert.equal(hitNoon.kind, 'daily_silent_exam')
  assert.equal(hitNoon.silentExam, true)
  assert.equal(hitNoon.allowGemini, false)
  assert.deepEqual(hitNoon.allow, [])
  assert.equal(hitNoon.window, '12:00-13:00')

  const validAfternoon = validateDailySilentExamStart('14:30')
  assert.equal(validAfternoon.ok, true)
  assert.equal(validAfternoon.window, '14:30-15:30')

  for (const bad of ['23:00', '23:30', '00:00', '02:00', '06:30', '22:01', 1350, 30]) {
    const r = validateDailySilentExamStart(bad)
    assert.equal(r.ok, false, `expected reject for ${bad}`)
    assert.equal(r.error, 'sleep-window-forbidden')
  }

  const arb = computeUnifiedLockArbiter({ hardBlackout: hitNoon, now: 1_764_500_000_000 })
  assert.equal(arb.priority, 'P1.1')
  assert.equal(arb.source, 'HARD_BLACKOUT')
  const dec = buildLockDecision({ arbiter: arb, now: 1_764_500_000_000 })
  assert.equal(dec.mode, 'allowlist')
  assert.deepEqual(dec.allow, [])
})

test('自由态娱乐需报备用途（玩什么）且粉笔等刷题 App 与语锚Live默认放行', () => {
  assert.equal(isNeverLockPkg('io.github.ccch1mneyyy.dsh_app.fish.live'), true)
  assert.equal(isNeverLockPkg('io.github.ccch1mneyyy.dsh_app.fish'), true)
  assert.ok(WORK_DEFAULT.includes('com.fenbi.android.servant'))
  assert.ok(WORK_DEFAULT.includes('com.fenbi.android.solar'))
  assert.ok(WORK_DEFAULT.includes('com.fenbi.android.leo'))
  assert.ok(WORK_DEFAULT.includes('com.huatu.handclass'))
  assert.ok(TASK_APP_SCOPES.exam.packages.includes('com.fenbi.android.servant'))
  assert.equal(tierOf('com.fenbi.android.servant'), 'work')

  const now = 1_764_500_000_000
  const installed = [
    { pkg: 'com.fenbi.android.servant', label: '粉笔' },
    { pkg: 'tv.danmaku.bili', label: 'B站' },
    { pkg: 'com.ss.android.ugc.aweme', label: '抖音' },
  ]
  const tf = (pkg, label) => tierOf(pkg, { label, overrides: { 'tv.danmaku.bili': 'fun' } })

  const deniedNoReport = buildLockDecision({
    arbiter: { priority: 'P6', source: 'AUTONOMY_RELAXED', label: '自由态' },
    installed,
    tierOf: tf,
    quota: { funLeft: 30, funOut: false, gameOut: false },
    requireFunReport: true,
    spendPass: null,
    now,
  })
  assert.equal(deniedNoReport.mode, 'free')
  assert.equal(decideApp(deniedNoReport, 'com.ss.android.ugc.aweme').lock, true)
  assert.equal(decideApp(deniedNoReport, 'com.fenbi.android.servant').lock, false)

  const allowedWithPass = buildLockDecision({
    arbiter: { priority: 'P6', source: 'AUTONOMY_RELAXED', label: '自由态' },
    installed,
    tierOf: tf,
    quota: { funLeft: 30, funOut: false, gameOut: false },
    requireFunReport: true,
    spendPass: { until: now + 15 * 60_000, what: 'B站看科技视频' },
    now,
  })
  assert.equal(decideApp(allowedWithPass, 'tv.danmaku.bili').lock, false)
  assert.equal(decideApp(allowedWithPass, 'com.ss.android.ugc.aweme').lock, false)
})

test('HTTP 路由：4 个自定义白名单名额 + 每日静默时段禁止深夜 + 娱乐报备 what + 基础积分', async (tc) => {
  const WORK_10AM = Date.UTC(2026, 10, 23, 2, 0, 0) // 10:00 Asia/Shanghai
  tc.mock.timers.enable({ apis: ['Date'], now: WORK_10AM })
  try {
    await withHome(async () => {
      const h = host({ [SIS]: agentOf(SIS), [BIG]: agentOf(BIG) })

      // 1) 4 个名额放行，第 5 个被拒
      const ok4 = (await call(h(), '/bouts', {
        action: 'set_default_allow',
        allow: ['com.fenbi.android.servant', 'md.obsidian', 'com.tencent.mm', 'com.huatu.handclass'],
      })).body
      assert.equal(ok4.ok, true)
      assert.equal(ok4.maxSlots, 4)
      assert.equal(ok4.defaultAllow.length, 4)

      const tooMany = (await call(h(), '/bouts', {
        action: 'set_default_allow',
        allow: ['com.fenbi.android.servant', 'md.obsidian', 'com.tencent.mm', 'com.huatu.handclass', 'com.ichi2.anki'],
      })).body
      assert.equal(tooMany.ok, false)
      assert.equal(tooMany.error, 'too-many-slots')

      const rejectFun = (await call(h(), '/bouts', {
        action: 'set_default_allow',
        allow: ['com.ss.android.ugc.aweme'],
      })).body
      assert.equal(rejectFun.ok, false)
      assert.equal(rejectFun.error, 'fun-not-allowed')

      // 2) 每日静默时段拒绝深夜（如 00:30 / 23:00）
      const nightBad = (await call(h(), '/v6', { action: 'daily_silent_exam_set', startHm: '23:00' })).body
      assert.equal(nightBad.ok, false)
      assert.equal(nightBad.error, 'sleep-window-forbidden')

      const dayGood = (await call(h(), '/v6', { action: 'daily_silent_exam_set', startHm: '15:00' })).body
      assert.equal(dayGood.ok, true)
      assert.equal(dayGood.dailySilentExam.window, '15:00-16:00')

      // 3) 自带每日基础 30 积分，可报备用途花费
      const ov = (await call(h(), '/seals', { action: 'locks_overview' })).body
      assert.equal(ov.locksOverview.wallet.baseFunMin, 30)
      assert.ok(ov.locksOverview.wallet.availableMin >= 30)

      const spent = (await call(h(), '/seals', {
        action: 'spend',
        minutes: 15,
        what: 'B站看时政解读',
        reason: '刚刷完一套资料分析，看会儿视频',
      })).body
      assert.equal(spent.ok, true)
      assert.equal(spent.what, 'B站看时政解读')
    })
  } finally {
    tc.mock.timers.reset()
  }
})
