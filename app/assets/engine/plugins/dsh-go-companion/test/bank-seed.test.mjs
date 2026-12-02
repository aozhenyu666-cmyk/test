import test from 'node:test'
import assert from 'node:assert/strict'

import { SEED_BANK_ID, SEED_QUESTIONS, buildSeedPool } from '../lib/bank_seed.js'
import { judgeQuizAnswer, pickNextQuizQuestion } from '../lib/bank_unlock.js'
import { createV4Hub } from '../lib/v4_hub.js'

test('bank_seed exposes 18 valid civil-service questions and powers empty-bank fallback', () => {
  assert.equal(SEED_QUESTIONS.length, 18)
  const pool = buildSeedPool()
  assert.equal(pool.length, 18)
  const ids = new Set(pool.map((x) => x.qid))
  assert.equal(ids.size, 18)

  // Empty catalog seamlessly falls back to built-in 18-question seed bank
  const picked = pickNextQuizQuestion({ banks: [] }, {})
  assert.equal(picked.ok, true)
  assert.equal(picked.usingSeedBank, true)
  assert.equal(picked.bankTotal, 18)
  assert.ok(picked.question?.id?.startsWith(SEED_BANK_ID))

  // Judging answer on seed question updates state cleanly
  const ans = SEED_QUESTIONS.find((q) => q.id === picked.question.id)?.答案
  const judged = judgeQuizAnswer({ banks: [] }, picked.state, {
    questionId: picked.question.id,
    answer: ans,
    now: 1_700_000_000_000,
  })
  assert.equal(judged.ok, true)
  assert.equal(judged.correct, true)
  assert.equal(judged.solved, 1)
})

test('custom bank supersedes seed fallback and import returns selfCheck summary', () => {
  const store = new Map()
  const hub = createV4Hub({
    stateFile: (n) => n,
    readState: (k, d) => store.get(k) ?? d,
    writeJson: (k, v) => store.set(k, v),
    home: () => '',
    notesDir: () => '',
    kbDir: () => '',
    getConfig: () => ({ timeZone: 'Asia/Shanghai', defaultAllow: ['md.obsidian'] }),
    getLastPhone: () => ({ today: [] }),
    getLastRolledDice: () => 0,
    appsOf: () => [],
    emergencyPackages: () => [],
    usageReportView: () => ({ rows: [], funMinutes: 0, totalMinutes: 0 }),
    readLedger: () => [],
    record: () => {},
    boutsGetRoute: () => ({ running: null, queue: [] }),
    planDayRoute: () => ({ plan: { items: [] }, recent: [] }),
    handoffRoute: () => ({ hasCognitiveOs: false, modelsCount: 0 }),
    dayString: () => '2026-12-02',
    zoneOr: (z) => z || 'Asia/Shanghai',
    presetRt: {},
    grantTempPass: () => {},
    toolOutput: {},
  })

  // Before import: status uses seed bank instead of empty error
  const before = hub.bankRoute({ action: 'status' })
  assert.equal(before.ok, true)
  assert.equal(before.usingSeedBank, true)
  assert.equal(before.bankTotal, 18)
  assert.ok(before.question?.stem)

  // Import custom question -> returns selfCheck & supersedes seed bank
  const imported = hub.bankRoute({
    action: 'import',
    name: '用户自建行测',
    text: '1. 自定义增长量题：现期220，增长率10%，则基期为？\nA. 180\nB. 200\nC. 210\nD. 220\n答案：B\n解析：220 / 1.1 = 200。',
  })
  assert.equal(imported.ok, true)
  assert.equal(imported.selfCheck?.ok, true)
  assert.equal(imported.selfCheck?.hasAnswer, true)
  assert.equal(imported.selfCheck?.hasAnalysis, true)
  assert.equal(imported.selfCheck?.optionsCount, 4)

  const after = hub.bankRoute({ action: 'status' })
  assert.equal(after.usingSeedBank, false)
  assert.equal(after.bankTotal, 1)
  assert.ok(String(after.question?.stem).includes('自定义增长量题'))
})
