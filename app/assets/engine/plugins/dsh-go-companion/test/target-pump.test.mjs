import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  distillL3PersonaBrief,
  drawProactiveTargetCard,
  extractObsidianChecklistGaps,
} from '../lib/daily_os_toolkit.js'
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

    // Phase D: Obsidian checklist gap scanning + L3 <= 800-char profile distillation
    const checklistDir = join(dir, '清单')
    mkdirSync(checklistDir, { recursive: true })
    writeFileSync(join(checklistDir, '医保报销.md'), '- [x] 带身份证\n- [ ] 核查异地就医备案截止日\n- [ ] 确认缴费累计年限\n', 'utf8')
    const l3Res = routes.toolkitRoute({
      action: 'distill_l3_profile',
      vaultPath: dir,
      analyticsSummary: { focusMin: 95, geminiMin: 22, videoMin: 40, funMin: 15 },
      recentCaptures: ['今天完成资料分析复盘'],
      now: 1733232000000,
    })
    assert.equal(l3Res.ok, true)
    assert.ok(l3Res.charCount <= 800 && l3Res.charCount > 40)
    assert.ok(l3Res.profileText.includes('考公上岸'))
    assert.ok(l3Res.savedPath.endsWith('画像_L3.md'))
    assert.ok(readFileSync(l3Res.savedPath, 'utf8').includes('L3画像'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Phase D: checklist gap extraction, nightly 5-bucket summary, and <=800 L3 distillation', () => {
  const gaps = extractObsidianChecklistGaps([
    { name: '社保清单.md', content: '- [x] 已完成项\n- [ ] 核查母亲养老补缴窗口\n* [ ] 打印参保明细\n' },
  ])
  assert.equal(gaps.length, 2)
  assert.equal(gaps[0].title, '核查母亲养老补缴窗口')
  assert.equal(gaps[0].pendingCount, 2)

  let foundChecklistGap = false
  for (let s = 0; s < 80; s += 1) {
    const card = drawProactiveTargetCard({
      trigger: 'unlock',
      obsidianChecklistGaps: gaps,
      seed: s * 0.53 + 1,
      now: 1733232000000 + s * 1000,
    })
    if (card.kind === 'risk_gap' && card.body.includes('清单《社保清单.md》待查 2 项')) {
      foundChecklistGap = true
      break
    }
  }
  assert.ok(foundChecklistGap, 'expected risk_gap card to cite Obsidian checklist gap')

  const nightly = drawProactiveTargetCard({
    trigger: 'nightly_review',
    analyticsSummary: { focusMin: 120, geminiMin: 35, videoMin: 45, funMin: 18 },
    dagBoard: { readyQueue: [{ id: 't-1', title: '申论立意定稿' }] },
    now: 1733232000000,
  })
  assert.ok(nightly.body.includes('主线 120m'))
  assert.ok(nightly.body.includes('Gemini共脑 35m'))
  assert.ok(nightly.body.includes('视频提炼 45m'))
  assert.ok(nightly.body.includes('娱乐 18m'))

  const l3Long = distillL3PersonaBrief({
    energyLevel: 'low',
    horizons: {
      long: Array.from({ length: 5 }, (_, i) => ({
        title: `超长长期战役目标名称_${i}_需要大量细节支撑_${'字'.repeat(30)}`,
        status: 'active',
        nodes: [{ title: '下一步核心里程碑节点' }],
      })),
    },
    analyticsSummary: { focusMin: 60, geminiMin: 15, videoMin: 30, funMin: 10 },
    recentCaptures: Array.from({ length: 5 }, (_, i) => `最近记录内容_${i}_${'测'.repeat(40)}`),
    maxChars: 800,
  })
  assert.ok(l3Long.length <= 800, `expected <=800 chars, got ${l3Long.length}`)
  assert.ok(l3Long.includes('残血'))
})
