import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import { apply } from '../lib/index.js'

function makeHost({ home, agent }) {
  let handler
  const ctx = {
    get(name) {
      if (name === 'agents') return { get: () => agent, roots: () => [agent], list: () => [agent] }
      if (name === 'connection') return { requestRejection: () => undefined }
      if (name === 'sessionController') return { resolveAgent: async () => ({ agent }) }
      if (name === 'workspaceRegistry') return { archivedSessionIds: [] }
      return undefined
    },
    on() {},
    inject(_deps, cb) {
      cb({
        webServer: {
          register(route) {
            handler = route.handler
          },
        },
        effect(fn) {
          fn()
        },
      })
    },
    effect(fn) {
      fn()
    },
  }
  apply(ctx)
  return { handler }
}

function call(handler, method, path, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  req.method = method
  req.url = path
  req.headers = { 'content-type': 'application/json' }
  const res = {
    statusCode: 0,
    text: '',
    writeHead(status) {
      this.statusCode = status
    },
    end(chunk) {
      this.text = chunk ? String(chunk) : ''
    },
  }
  return Promise.resolve(handler(req, res)).then(() => ({
    status: res.statusCode,
    body: res.text ? JSON.parse(res.text) : null,
  }))
}

test('HTTP routes: /dag, /self-os, /company, /jit-lease, /deeptutor-receipt, /pc-patina integration', async () => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-co-http-'))
  const oldHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    const memDir = join(home, 'fish-memory')
    mkdirSync(memDir, { recursive: true })
    const db = new DatabaseSync(join(memDir, 'fish-memory.sqlite'))
    db.exec('CREATE TABLE topics (id TEXT PRIMARY KEY, scope TEXT, title TEXT, detail TEXT, status TEXT, priority INTEGER, opened_at INTEGER, updated_at INTEGER, last_touch_at INTEGER, next_ask_at INTEGER, attempts INTEGER, due_at INTEGER, closed_at INTEGER, reason TEXT)')
    db.exec('CREATE TABLE facts (id TEXT PRIMARY KEY, scope TEXT, text TEXT, importance INTEGER, pinned INTEGER, updated_at INTEGER, status TEXT)')
    db.exec('CREATE TABLE episodes (id TEXT PRIMARY KEY, scope TEXT, text TEXT, tags TEXT, at INTEGER)')
    db.close()

    const cfgDir = join(home, 'companion')
    mkdirSync(cfgDir, { recursive: true })
    writeFileSync(join(cfgDir, 'v6-state.json'), JSON.stringify({ v: 1, framework: { dailySilentExamEnabled: false } }))

    const agent = { id: 'sis-1', status: 'idle', inbox: { hasPending: false }, followup() {} }
    const { handler } = makeHost({ home, agent })

    // 1. Export Mother's Social Security risk playbook into DAG
    const exp = await call(handler, 'POST', '/dsh-go-companion/v1/self-os', { action: 'risk_export_dag', riskId: 'risk-mother-ss' })
    assert.equal(exp.status, 200)
    assert.equal(exp.body.ok, true)
    assert.equal(exp.body.tasks.length, 3)
    const step1Id = exp.body.tasks[0].id
    const step2Id = exp.body.tasks[1].id

    // 2. Toggle invincible brick + start point-to-point JIT lease on Step 1
    const brick = await call(handler, 'POST', '/dsh-go-companion/v1/jit-lease', { action: 'toggle_brick', enabled: true })
    assert.equal(brick.body.ok, true)
    assert.equal(brick.body.brick.invincibleBrick, true)

    const lease = await call(handler, 'POST', '/dsh-go-companion/v1/dag', {
      action: 'start_step_lease',
      taskId: step1Id,
      allowApps: ['com.tencent.mm'],
      leaseMinutes: 15,
    })
    assert.equal(lease.body.ok, true)
    assert.equal(lease.body.jitLease.active, true)

    // 3. Complete Step 1 via anti-perfunctory gate -> rejects "还行", accepts real summary
    const bad = await call(handler, 'POST', '/dsh-go-companion/v1/dag', {
      action: 'complete_verified',
      taskId: step1Id,
      evidenceSummary: '还行',
    })
    assert.equal(bad.body.ok, false)

    const good = await call(handler, 'POST', '/dsh-go-companion/v1/dag', {
      action: 'complete_verified',
      taskId: step1Id,
      rootCauseChoice: '已按预期拿到客观事实/结论',
      evidenceSummary: '妈妈发来电子社保卡截图，武汉灵活就业已缴9年',
      breakpoint: '查武汉补缴年限口径',
    })
    assert.equal(good.body.ok, true)
    assert.ok(good.body.rewardGranted > 0)

    // 4. DeepTutor receipt auto-completes Step 2 & CardLint ingests 1 card
    const dt = await call(handler, 'POST', '/dsh-go-companion/v1/deeptutor-receipt', {
      focusMinutes: 30,
      score: 88,
      passed: true,
      dagTaskId: step2Id,
      distilledCards: [{ front: '武汉灵活就业人员社保最低缴费年限是多少年', back: '累计满15年即可按月领养老金' }],
    })
    assert.equal(dt.body.ok, true)
    assert.equal(dt.body.cardsAccepted, 1)
    assert.equal(dt.body.completedTask.id, step2Id)

    // 5. Patina PC stats & Company Overview
    const pat = await call(handler, 'POST', '/dsh-go-companion/v1/pc-patina', {
      primaryMinutes: 60,
      secondaryMinutes: 15,
      entertainmentMinutes: 10,
      audioActiveMinutes: 30,
    })
    assert.equal(pat.body.ok, true)

    const co = await call(handler, 'GET', '/dsh-go-companion/v1/company')
    assert.equal(co.status, 200)
    assert.equal(co.body.ok, true)
    assert.equal(co.body.botBoard.length, 4)
    assert.ok(co.body.pnl7d.totals.primaryMin >= 60)

    // 6. prep_upsert & skills_manage create via HTTP routes
    const prep = await call(handler, 'POST', '/dsh-go-companion/v1/self-os', {
      action: 'prep_upsert',
      title: '模拟面试清单',
      addItemLabel: '星图项目亮点 3 句',
    })
    assert.equal(prep.body.ok, true)
    assert.equal(prep.body.checklist.items.length, 1)

    const sk = await call(handler, 'POST', '/dsh-go-companion/v1/company', {
      action: 'skills_manage',
      skillAction: 'create',
      name: '冷血止损核验',
      summary: '每当准备花 >30m 修工具时先验考公/求职收益',
      pinned: true,
    })
    assert.equal(sk.body.ok, true)
    assert.equal(sk.body.skill.name, '冷血止损核验')
  } finally {
    if (oldHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = oldHome
    rmSync(home, { recursive: true, force: true })
  }
})
