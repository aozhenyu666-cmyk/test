import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  addToHardIssuePool,
  applyLowEnergyFallbackGate,
  buildDfyBriefText,
  detectFrozenComplexTasks,
  distillL3PersonaBrief,
  drawProactiveTargetCard,
  evaluateEvidenceSubmission,
  extractObsidianChecklistGaps,
  parseDfyPlanBlock,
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

test('V5 Spine: DFY_BRIEF/PLAN protocol, 48h freeze, anti-replay photo/fluff verifier, and fallback anti-arbitrage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dfy-v5-spine-'))
  try {
    const store = new Map()
    const now = 1733232000000
    const routes = createCompanyRoutes({
      readState: (f, def) => (store.has(f) ? JSON.parse(store.get(f)) : def),
      writeJson: (f, v) => store.set(f, JSON.stringify(v)),
      stateFile: (n) => join(dir, n),
      record: () => {},
      home: () => dir,
      zoneOr: (z) => z || 'Asia/Shanghai',
      config: { timeZone: 'Asia/Shanghai' },
      loadHorizons: () => ({
        long: [{
          id: 'h-1',
          title: '考公上岸',
          status: 'active',
          nodes: [{ id: 'n-old', title: '申论大作文框架', status: 'active', updatedAt: now - 50 * 3_600_000 }],
        }],
        medium: [],
      }),
    })

    // 1. Add hard issue & check 48h frozen detection + export_dfy_brief
    const hi = routes.toolkitRoute({ action: 'hard_issue_add', text: '母亲住院医保异地备案不知道先打哪个电话' })
    assert.equal(hi.ok, true)
    const briefRes = routes.toolkitRoute({
      action: 'export_dfy_brief',
      analyticsSummary: { focusMin: 90, geminiMin: 20, videoMin: 30, funMin: 25 },
      now,
    })
    assert.equal(briefRes.ok, true)
    assert.equal(briefRes.frozenCount, 1)
    assert.equal(briefRes.hardIssueCount, 1)
    assert.ok(briefRes.briefText.includes('【DFY_BRIEF】'))
    assert.ok(briefRes.briefText.includes('母亲住院医保异地备案'))
    assert.ok(briefRes.briefText.includes('停滞50h'))

    // 2. Parse fenced 【DFY_PLAN】 + import_dfy_plan + dedupe replay
    const planRaw = [
      '说明废话...',
      '【DFY_PLAN】',
      '```json',
      JSON.stringify({
        plan_id: '20261204-AM',
        pre_silence_min: 3,
        blocks: [
          {
            id: 'b1',
            title: '资料分析纸质15题',
            duration_min: 40,
            whitelist_apps: ['com.google.android.apps.bard'],
            artifact_type: 'photo',
            pass_criteria: '拍到15题作答及红笔订正',
            low_energy_fallback: { title: '保底3题', duration_min: 15, pass_criteria: '3题+1红笔' },
            reward_pass_min: 15,
          },
        ],
        commute_prompt: '骑车复盘混增公式',
      }),
      '```',
      '【/DFY_PLAN】',
    ].join('\n')

    const parsed = parseDfyPlanBlock(planRaw)
    assert.equal(parsed.ok, true)
    assert.equal(parsed.plan.pre_silence_min, 3)

    const imp1 = routes.toolkitRoute({ action: 'import_dfy_plan', rawText: planRaw })
    assert.equal(imp1.ok, true)
    assert.equal(imp1.importedCount, 1)
    const impDup = routes.toolkitRoute({ action: 'import_dfy_plan', rawText: planRaw })
    assert.equal(impDup.ok, false)

    // 3. Anti-replay photo (SHA-256 & aHash <=5), blurry_retry non-rejection, fluff rejection
    const v1 = routes.toolkitRoute({
      action: 'verify_hard_evidence',
      artifactType: 'photo',
      photoSha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      photoAhash: '000000000000ffff',
      vlmResult: { pass: true },
      rewardPassMin: 15,
    })
    assert.equal(v1.ok, true)
    assert.equal(v1.verdict.grantedPassMin, 15)

    const vReplaySha = routes.toolkitRoute({
      action: 'verify_hard_evidence',
      artifactType: 'photo',
      photoSha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      vlmResult: { pass: true },
    })
    assert.equal(vReplaySha.ok, false)
    assert.ok(vReplaySha.verdict.reason.includes('duplicate_photo'))

    const vReplayAhash = routes.toolkitRoute({
      action: 'verify_hard_evidence',
      artifactType: 'photo',
      photoSha256: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      photoAhash: '000000000000fffe', // Hamming distance 1 <= 5
      vlmResult: { pass: true },
    })
    assert.equal(vReplayAhash.ok, false)
    assert.ok(vReplayAhash.verdict.reason.includes('duplicate_photo'))

    const vBlurry = routes.toolkitRoute({
      action: 'verify_hard_evidence',
      artifactType: 'photo',
      photoSha256: 'cccccccccccccccccccccccccccccccc',
      photoAhash: 'ffff000000000000',
      vlmResult: { blurry_retry: true },
    })
    assert.equal(vBlurry.ok, false)
    assert.equal(vBlurry.verdict.blurryRetry, true)
    assert.equal(vBlurry.verdict.countAsRejection, false)

    const vFluff = evaluateEvidenceSubmission({
      artifactType: 'voice',
      voiceSummary: '我学习了',
      breakpointText: '嗯',
    })
    assert.equal(vFluff.pass, false)
    assert.ok(vFluff.followUpQuestion.length > 5)

    // 4. Low-energy fallback gate: 1st ok (reward <= 5m), consecutive 2nd blocked, pass normal unlocks 2nd, 3rd blocked
    const fb1 = routes.toolkitRoute({ action: 'trigger_low_energy_fallback', blockId: 'b1' })
    assert.equal(fb1.ok, true)
    const fbConsec = routes.toolkitRoute({ action: 'trigger_low_energy_fallback', blockId: 'b2' })
    assert.equal(fbConsec.ok, false)
    assert.ok(fbConsec.error.includes('forbidden_consecutive'))

    const fbEv = routes.toolkitRoute({
      action: 'verify_hard_evidence',
      artifactType: 'photo',
      photoSha256: 'dddddddddddddddddddddddddddddddd',
      photoAhash: '1111222233334444',
      vlmResult: { pass: true },
      isFallback: true,
      rewardPassMin: 15,
    })
    assert.equal(fbEv.ok, true)
    assert.equal(fbEv.verdict.grantedPassMin, 5)

    const normPass = routes.toolkitRoute({
      action: 'verify_hard_evidence',
      artifactType: 'voice',
      voiceSummary: '做完15道资料分析并打通社保局窗口确认备案周期3工作日',
      breakpointText: '卡在第14题混合增长率速算，下次先复算这题',
      isFallback: false,
    })
    assert.equal(normPass.ok, true)

    const fb2 = routes.toolkitRoute({ action: 'trigger_low_energy_fallback', blockId: 'b3' })
    assert.equal(fb2.ok, true)
    const capCheck = applyLowEnergyFallbackGate(
      { fallbackLedger: { day: '2024-12-03', count: 2, lastBlockWasFallback: false } },
      { now },
    )
    assert.equal(capCheck.ok, false)
    assert.ok(capCheck.reason.includes('daily_cap_reached'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
