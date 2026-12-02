import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  STAGNANT_AGE_MS,
  addDailyCapture,
  appendObsidianL1Line,
  buildCaptureSummary,
  classifyCaptureKind,
  defaultDailyCaptureState,
  flushOfflineOutboxItems,
  recordRetroLog,
  resolveStagnantItem,
  setDailyMetrics,
} from '../lib/daily_capture.js'

test('SELF_OS zero-form capture, 3-second metrics clamping, retro_log credit & Obsidian L1 append', () => {
  const t0 = 1_700_000_000_000
  let st = defaultDailyCaptureState(t0)

  assert.equal(classifyCaptureKind('已完成资料分析 20 题'), 'chronicle')
  assert.equal(classifyCaptureKind('素材：基层执法三项制度案例'), 'raw')

  const cap = addDailyCapture(st, { text: '奶奶转院流程需要今天下午两点确认', tags: ['家庭', '紧急'] }, { now: t0 })
  assert.equal(cap.ok, true)
  st = cap.state

  // 3-second metrics clamp into 1..5
  const m = setDailyMetrics(st, { energy: 9, sleep: 0, mood: 4, focus: 5 }, { now: t0 })
  assert.equal(m.metrics.energy, 5)
  assert.equal(m.metrics.sleep, 1)
  assert.equal(m.metrics.mood, 4)
  assert.equal(m.metrics.focus, 5)
  st = m.state

  // retro_log credits break minutes and adds chronicle entry
  const retro = recordRetroLog(st, { title: '离线刷完资料 1 组', minutes: 45, evidence: '正确率 85%' }, { now: t0 + 1000 })
  assert.equal(retro.ok, true)
  assert.equal(retro.breakCreditMinutes, 15)
  st = retro.state

  // Idempotent offline outbox flush
  const flush1 = flushOfflineOutboxItems(st, [{ clientId: 'ob-1', kind: 'thought', text: '离线想法 1', at: t0 }])
  assert.equal(flush1.imported, 1)
  const flush2 = flushOfflineOutboxItems(flush1.state, [{ clientId: 'ob-1', kind: 'thought', text: '离线想法 1', at: t0 }])
  assert.equal(flush2.imported, 0)
  assert.equal(flush2.duplicates, 1)

  // Temp vault Obsidian L1 write check
  const vaultDir = mkdtempSync(join(tmpdir(), 'dsh-obs-l1-'))
  try {
    const obsRes = appendObsidianL1Line(vaultDir, { kind: 'chronicle', text: '完成申论提炼', tags: ['申论'], now: t0 })
    assert.equal(obsRes.written, true)
    const content = readFileSync(obsRes.path, 'utf8')
    assert.match(content, /\[纪事\] 完成申论提炼 #申论/)
  } finally {
    rmSync(vaultDir, { recursive: true, force: true })
  }
})

test('48h stagnation declutter detects idle tasks and handles 3 choices', () => {
  const t0 = 1_700_000_000_000
  const staleAt = t0 - STAGNANT_AGE_MS - 3_600_000
  let st = defaultDailyCaptureState(t0)
  const dagTasks = [
    { id: 't-stale', title: '未动的主线步骤', status: 'ready', updatedAt: staleAt },
    { id: 't-fresh', title: '今天刚加的步骤', status: 'ready', updatedAt: t0 - 10_000 },
  ]
  const s1 = buildCaptureSummary(st, { dagTasks, now: t0 })
  assert.equal(s1.stagnant.length, 1)
  assert.equal(s1.stagnant[0].id, 't-stale')

  const res = resolveStagnantItem(st, { id: 't-stale', choice: 'break_2m', now: t0 })
  assert.equal(res.ok, true)
  const s2 = buildCaptureSummary(res.state, { dagTasks, now: t0 + 1000 })
  assert.equal(s2.stagnant.length, 0)
})
