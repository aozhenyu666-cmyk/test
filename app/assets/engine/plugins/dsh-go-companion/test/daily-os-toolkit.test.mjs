import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import { apply } from '../lib/index.js'
import { appendLedger, readLedger } from '../lib/ledger.js'

function setupTempEnv() {
  const home = mkdtempSync(join(tmpdir(), 'dsh-toolkit-'))
  const oldHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  const memDir = join(home, 'fish-memory')
  mkdirSync(memDir, { recursive: true })
  const db = new DatabaseSync(join(memDir, 'fish-memory.sqlite'))
  db.exec(
    'CREATE TABLE topics (id TEXT PRIMARY KEY, scope TEXT, title TEXT, detail TEXT, status TEXT, priority INTEGER, opened_at INTEGER, updated_at INTEGER, last_touch_at INTEGER, next_ask_at INTEGER, attempts INTEGER, due_at INTEGER, closed_at INTEGER, reason TEXT)',
  )
  db.exec(
    'CREATE TABLE facts (id TEXT PRIMARY KEY, scope TEXT, text TEXT, importance INTEGER, pinned INTEGER, updated_at INTEGER, status TEXT)',
  )
  db.exec('CREATE TABLE episodes (id TEXT PRIMARY KEY, scope TEXT, text TEXT, tags TEXT, at INTEGER)')
  db.close()

  const cfgDir = join(home, 'companion')
  mkdirSync(cfgDir, { recursive: true })
  writeFileSync(join(cfgDir, 'v6-state.json'), JSON.stringify({ v: 1, framework: { dailySilentExamEnabled: false } }))

  return {
    home,
    restore() {
      if (oldHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = oldHome
      rmSync(home, { recursive: true, force: true })
    },
  }
}

function makeFakeAgent(id, title, registeredTools, promptInjects) {
  const agent = {
    id,
    title,
    status: 'idle',
    inbox: { hasPending: false },
    followup() {},
    ctx: {
      systemPrompt: {
        context(spec) {
          promptInjects.push({ id, spec })
          return () => {}
        },
      },
      tools: {
        register(tool) {
          registeredTools.set(`${id}:${tool.name}`, tool)
          return () => registeredTools.delete(`${id}:${tool.name}`)
        },
      },
    },
  }
  return agent
}

function makeHost({ agentsList }) {
  let handler
  const sessionEventHandlers = []
  const ctx = {
    get(name) {
      if (name === 'agents') {
        return {
          get: (id) => agentsList.find((a) => a.id === id) || null,
          roots: () => agentsList,
          list: () => agentsList,
        }
      }
      if (name === 'connection') return { requestRejection: () => undefined }
      if (name === 'sessionController') return { resolveAgent: async ({ sessionId }) => ({ agent: agentsList.find((a) => a.id === sessionId) || agentsList[0] }) }
      if (name === 'workspaceRegistry') return { archivedSessionIds: [] }
      return undefined
    },
    on(eventName, cb) {
      if (eventName === 'session/event') sessionEventHandlers.push(cb)
      return () => {}
    },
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
  return { handler, sessionEventHandlers }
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

test('Toolkit: all 12 capabilities, controlled holiday expiry/lock, and proactive brief ack', async () => {
  const env = setupTempEnv()
  try {
    const tools = new Map()
    const prompts = []
    const fishSmall = makeFakeAgent('fish-small', '🐠 小鱼·鱼丸（陪跑与提醒）', tools, prompts)
    const fishBig = makeFakeAgent('fish-big', '🐋 大鱼·鲸澜（总控调度）', tools, prompts)
    const { handler } = makeHost({ agentsList: [fishSmall, fishBig] })

    await call(handler, 'POST', '/dsh-go-companion/v1/config', {
      sessionId: 'fish-small',
      strategistSessionId: 'fish-big',
    })

    // 1. Catalog returns 12 capabilities
    const cat = await call(handler, 'GET', '/dsh-go-companion/v1/toolkit')
    assert.equal(cat.status, 200)
    assert.equal(cat.body.capabilities.length, 12)

    // 2. Empty folderId DAG task upsert + Micro step breaker
    const taskRes = await call(handler, 'POST', '/dsh-go-companion/v1/dag', {
      action: 'upsert_task',
      title: '完成申论大作文提纲',
      leaseMinutes: 25,
    })
    assert.equal(taskRes.body.ok, true)
    const createdTaskId = taskRes.body.task.id
    assert.ok(taskRes.body.task.folderId)

    const breaker = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'micro_step_breaker',
      taskId: createdTaskId,
    })
    assert.equal(breaker.body.ok, true)
    assert.ok(breaker.body.starterTask?.id)
    assert.ok(breaker.body.followTask?.id)

    // 3. Morning boot brief + applyToDag
    const brief = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'morning_boot_brief',
      applyToDag: true,
    })
    assert.equal(brief.body.ok, true)
    assert.ok(Array.isArray(brief.body.steps))
    assert.ok(brief.body.focusStep?.id)

    // 4. Energy chronotype map
    const chrono = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', { action: 'energy_chronotype_map' })
    assert.equal(chrono.body.ok, true)
    assert.ok(Array.isArray(chrono.body.chronotype.slots))

    // 5. Feynman micro drill + answer grading
    const drill = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', { action: 'feynman_micro_drill' })
    assert.equal(drill.body.ok, true)
    const cardId = drill.body.card?.id
    if (cardId) {
      const graded = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
        action: 'feynman_micro_drill',
        cardId,
        answer: '因为基准率代表1000个同类样本底数，避免被单一故事骗到',
        grade: 3,
      })
      assert.equal(graded.body.ok, true)
      assert.ok(graded.body.rewardEarned > 0)
    }

    // 6. Anti-drift redflag check
    const redflag = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'anti_drift_redflag_check',
      topic: '闲鱼私聊先款买内部资料',
      prepaidPrivateChat: true,
      estimatedCostYuan: 500,
    })
    assert.equal(redflag.body.ok, true)
    assert.equal(redflag.body.check?.verdict, 'STOP')

    // 7. Context checklist runner (hospital triage)
    const chk = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'context_checklist_runner',
      templateId: 'tpl-medical-triage',
      importToSelfOs: true,
    })
    assert.equal(chk.body.ok, true)

    // 8. Habit streak shield + Life risk defuser + Inspiration triage
    const hab = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'habit_streak_shield',
      title: '22:30电脑物理合盖',
    })
    assert.equal(hab.body.ok, true)

    const risk = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'life_risk_defuser',
    })
    assert.equal(risk.body.ok, true)

    const insp = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'inspiration_triage_inbox',
      text: '顺手记录一个行测错题点',
    })
    assert.equal(insp.body.ok, true)

    // 9. Deadline backwards planner + Nightly auto review
    const ddl = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', { action: 'deadline_backwards_planner' })
    assert.equal(ddl.body.ok, true)

    const nightly = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'nightly_auto_review',
      reflection: '今天先做2分钟起步，明显减少畏难拖延',
    })
    assert.equal(nightly.body.ok, true)

    // 10. Practice domain/problem creation (fixed in SelfOs engine)
    const dom = await call(handler, 'POST', '/dsh-go-companion/v1/self-os', {
      action: 'practice_upsert',
      entityType: 'domain',
      title: '家人就医突发核查',
      summary: '直连主管医生问清诊断与转院窗口',
    })
    assert.equal(dom.body.ok, true)

    // 11. Controlled holiday valve: short reason rejected, valid reason activates & releases locks, expiry/end re-locks
    const badHoliday = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'controlled_holiday_valve',
      kind: 'rest_30m',
      reason: '累了',
    })
    assert.equal(badHoliday.body.ok, false)

    const nowMs = Date.now()
    const goodHoliday = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'controlled_holiday_valve',
      kind: 'rest_30m',
      reason: '陪同家人看病需要临时缓一缓处理医嘱',
      now: nowMs,
    })
    assert.equal(goodHoliday.body.ok, true)
    assert.equal(goodHoliday.body.active?.kind, 'rest_30m')

    // /plan reflects controlledHoliday & emergencyPass during holiday
    const planDuring = await call(handler, 'POST', '/dsh-go-companion/v1/plan', {
      phone: { app: 'com.tencent.mm', screenOn: true },
    })
    assert.equal(planDuring.body.controlledHoliday?.active, true)
    assert.equal(planDuring.body.emergencyPass?.active, true)

    // End holiday -> lock state resumes cleanly
    const endHoliday = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'controlled_holiday_valve',
      subAction: 'end',
    })
    assert.equal(endHoliday.body.ok, true)
    const planAfter = await call(handler, 'POST', '/dsh-go-companion/v1/plan', {
      phone: { app: 'com.tencent.mm', screenOn: true },
    })
    assert.equal(planAfter.body.controlledHoliday, null)

    // 12. Proactive brief push + /plan visibility + ack
    const pushRes = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'proactive_brief_push',
      speaker: '🐋 大鱼·鲸澜',
      headline: '先推今天这一步',
      body: '先把申论提纲做2分钟物理起步',
      nextStepTitle: '写下第一段论点',
      mandatory: true,
      suggestLive: true,
    })
    assert.equal(pushRes.body.ok, true)
    const briefId = pushRes.body.brief.id

    const planWithBrief = await call(handler, 'POST', '/dsh-go-companion/v1/plan', {
      phone: { app: 'com.tencent.mm', screenOn: true },
    })
    assert.equal(planWithBrief.body.unifiedBrief?.id, briefId)

    const ackRes = await call(handler, 'POST', '/dsh-go-companion/v1/toolkit', {
      action: 'ack_proactive_brief',
      id: briefId,
    })
    assert.equal(ackRes.body.ok, true)
    const planAcked = await call(handler, 'POST', '/dsh-go-companion/v1/plan', {
      phone: { app: 'com.tencent.mm', screenOn: true },
    })
    assert.equal(planAcked.body.unifiedBrief, null)
  } finally {
    env.restore()
  }
})

test('Fish session physical isolation + readable names + direct fish_* conversation tools', async () => {
  const env = setupTempEnv()
  try {
    const tools = new Map()
    const prompts = []
    const fishSmall = makeFakeAgent('fish-small', '🐠 小鱼·鱼丸（陪跑与提醒）', tools, prompts)
    const fishBig = makeFakeAgent('fish-big', '🐋 大鱼·鲸澜（总控调度）', tools, prompts)
    const normalChat = makeFakeAgent('normal-chat-1', '普通日常对话', tools, prompts)
    const { handler, sessionEventHandlers } = makeHost({ agentsList: [fishSmall, fishBig, normalChat] })

    await call(handler, 'POST', '/dsh-go-companion/v1/config', {
      sessionId: 'fish-small',
      strategistSessionId: 'fish-big',
    })

    // Ordinary chat never receives fish tools or fish persona prompt
    assert.equal(tools.has('normal-chat-1:fish_toolkit_run'), false)
    assert.equal(prompts.some((p) => p.id === 'normal-chat-1'), false)

    // Both fishes receive direct fish_* tools
    for (const fid of ['fish-small', 'fish-big']) {
      for (const toolName of ['fish_dag_control', 'fish_self_os_control', 'fish_toolkit_run', 'fish_proactive_brief']) {
        assert.equal(tools.has(`${fid}:${toolName}`), true, `${fid} missing ${toolName}`)
      }
    }

    // Only strategist gets grant_targeted_pass, and Chinese alias resolves cleanly
    assert.equal(tools.has('fish-small:grant_targeted_pass'), false)
    assert.equal(tools.has('fish-big:grant_targeted_pass'), true)
    const tpOut = await tools.get('fish-big:grant_targeted_pass').execute({
      app: 'B站',
      minutes: 45,
      reason: '只看行测资料分析第3节网课',
    })
    assert.equal(tpOut.ok, true)
    assert.equal(tpOut.pass.pkg, 'tv.danmaku.bili')
    assert.equal(tpOut.pass.minutes, 30)

    // Invoke fish_dag_control & fish_toolkit_run directly via strategist tool
    const dagOut = await tools.get('fish-big:fish_dag_control').execute({
      action: 'upsert_task',
      title: '大鱼直接创建的主线任务',
      leaseMinutes: 20,
    })
    assert.equal(JSON.parse(JSON.stringify(dagOut)).ok ?? dagOut.ok, true)

    const tkOut = await tools.get('fish-small:fish_toolkit_run').execute({
      action: 'anti_drift_redflag_check',
      topic: '换个全新笔记软件',
      unrelatedToMainline: true,
    })
    assert.equal(tkOut.ok, true)

    // Physical fence: firing session/event for normalChat does NOT write reply ledger entries
    const beforeCount = readLedger(env.home, 100).length
    for (const h of sessionEventHandlers) {
      h({
        session: { id: 'normal-chat-1' },
        event: { type: 'message.user', text: '我在普通对话聊天，不要混进两条鱼' },
      })
    }
    const afterEntries = readLedger(env.home, 100)
    assert.equal(afterEntries.length, beforeCount)

    // Status exposes readable titles & boundRoles
    const st = await call(handler, 'GET', '/dsh-go-companion/v1/status')
    assert.equal(st.body.companionSessionName, '🐠 小鱼·鱼丸（陪跑与提醒）')
    assert.equal(st.body.strategistSessionName, '🐋 大鱼·鲸澜（总控调度）')
    const byId = Object.fromEntries(st.body.agents.map((a) => [a.id, a]))
    assert.equal(byId['fish-small'].boundRole, 'companion')
    assert.equal(byId['fish-big'].boundRole, 'strategist')
    assert.equal(byId['normal-chat-1'].boundRole, null)
  } finally {
    env.restore()
  }
})

test('ledger.js tail-read cache stays consistent across appendLedger writes', () => {
  const env = setupTempEnv()
  try {
    for (let i = 0; i < 60; i++) {
      appendLedger(env.home, { state: 'tick', idx: i, note: 'padding-'.repeat(40), at: 1000 + i })
    }
    const r1 = readLedger(env.home, 10)
    assert.equal(r1.length, 10)
    assert.equal(r1[9].idx, 59)

    appendLedger(env.home, { state: 'tick', idx: 60, note: 'fresh', at: 2000 })
    const r2 = readLedger(env.home, 5)
    assert.equal(r2.length, 5)
    assert.equal(r2[4].idx, 60)
  } finally {
    env.restore()
  }
})
