import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { drawProactiveTargetCard } from '../lib/daily_os_toolkit.js'
import { createCompanyRoutes } from '../lib/company_routes.js'

test('drawProactiveTargetCard covers deterministic directional triggers', () => {
  const fun = drawProactiveTargetCard({
    trigger: 'fun_intercept',
    targetPkg: 'tv.danmaku.bili',
    dagBoard: { readyQueue: [{ id: 't-1', title: '资料分析15题', unlockCount: 2 }] },
    now: 1733232000000,
  })
  assert.equal(fun.kind, 'fun_negotiate')
  assert.equal(fun.targetPkg, 'tv.danmaku.bili')
  assert.equal(fun.quickActions.length, 3)
  assert.ok(fun.geminiTextPrompt.includes('【脱困落地】'))

  const postLive = drawProactiveTargetCard({
    trigger: 'post_live',
    liveDurationSec: 185,
    liveClosingNote: '已理清社保缴费核查步骤',
    now: 1733232000000,
  })
  assert.equal(postLive.kind, 'post_live_handoff')
  assert.ok(postLive.headline.includes('3 分 5 秒'))
  assert.ok(postLive.body.includes('已理清社保缴费核查步骤'))

  const nightly = drawProactiveTargetCard({
    trigger: 'nightly_review',
    dagBoard: {
      tasks: [{ id: 'd-1', doneAt: 1733232000000 }],
      readyQueue: [{ id: 't-2', title: '申论大作文框架' }],
    },
    now: 1733232000000,
  })
  assert.equal(nightly.kind, 'nightly_summary')
  assert.ok(nightly.body.includes('申论大作文框架'))
})

test('drawProactiveTargetCard samples all 5 weighted random pools across seeds and handles low energy', () => {
  const seen = new Set()
  for (let s = 0; s < 120; s += 1) {
    const c = drawProactiveTargetCard({
      trigger: 'unlock',
      energyLevel: s % 2 === 0 ? 'normal' : 'low',
      dagBoard: { readyQueue: [{ id: 't-1', title: '行测错题复盘', unlockCount: 3 }] },
      selfOs: { lifeRiskDesk: { risks: [{ id: 'r-1', title: '母亲社保累计月数核实', linkedFolderId: '' }] } },
      seed: s * 0.37 + 1,
      now: 1733232000000 + s * 1000,
    })
    seen.add(c.kind)
    assert.ok(c.id.startsWith('pt-unlock-'))
    assert.ok(c.quickActions.length >= 1 && c.quickActions.length <= 3)
    assert.ok(c.geminiTextPrompt.length <= 300)
  }
  for (const k of ['micro_break', 'ebbinghaus_drill', 'risk_gap', 'daily_capture', 'bonus_rest']) {
    assert.ok(seen.has(k), `missing kind ${k} across weighted draws`)
  }
})

test('companyRoutes toolkitRoute supports energy_level and next_target_card', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dfy-pump-'))
  try {
    const store = new Map()
    const routes = createCompanyRoutes({
      readState: (f, def) => (store.has(f) ? JSON.parse(store.get(f)) : def),
      writeJson: (f, v) => store.set(f, JSON.stringify(v)),
      stateFile: (n) => join(dir, n),
      record: () => {},
      home: () => dir,
      zoneOr: (z) => z || 'Asia/Shanghai',
      config: { timeZone: 'Asia/Shanghai' },
      loadHorizons: () => ({
        long: [{ id: 'h-1', title: '考公上岸', status: 'active', nodes: [{ id: 'n-1', title: '数量关系专项', status: 'active' }] }],
        medium: [],
      }),
    })

    const eRes = routes.toolkitRoute({ action: 'energy_level', level: 'low' })
    assert.equal(eRes.ok, true)
    assert.equal(eRes.energyLevel, 'low')

    const cRes = routes.toolkitRoute({ action: 'next_target_card', trigger: 'unlock', seed: 1 })
    assert.equal(cRes.ok, true)
    assert.equal(cRes.energyLevel, 'low')
    assert.equal(cRes.card.energyLevel, 'low')
    assert.equal(cRes.brief.id, cRes.card.id)
    assert.ok(cRes.card.geminiTextPrompt.includes('残血低电量'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
