import test from 'node:test'
import assert from 'node:assert/strict'
import {
  checkCfoWipGate,
  computeTimePnL,
  evaluateShapeUpCampaigns,
  reconcileDrift,
} from '../lib/company_ops.js'
import {
  checkRollbackWatchdog,
  curateSkillsLifecycle,
  defaultPolicyState,
  evaluateAdaptivePolicy,
  mutatePolicy,
  updateSkillEntry,
} from '../lib/policy_state.js'
import { lintCard, lintBatch } from '../lib/card_lint.js'
import {
  computeUnifiedLockArbiter,
  evaluateDualPoolUnlock,
  validateStepSubmission,
} from '../lib/unified_arbiter.js'

test('CFO WIP cap, 7d Time P&L, Drift Reconciler & Shape Up Hill/Breaker', () => {
  const now = Date.parse('2026-12-01T12:00:00+08:00')
  const blocked = checkCfoWipGate({
    horizons: { long: [{ status: 'active' }, { status: 'active' }] },
    kind: 'long',
  })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.code, 'ERR_CFO_WIP_LONG_CAP')

  const pnl = computeTimePnL({
    dagBoard: {
      folders: [{ id: 'f1', name: '僵尸线', archived: false, updatedAt: now - 8 * 86_400_000 }],
      tasks: [{ id: 't1', folderId: 'f1', status: 'ready', spentMinutes: 25, updatedAt: now - 8 * 86_400_000 }],
    },
    ledgerEntries: [
      { state: 'quiz-pass', minutes: 40, at: now - 3600_000 },
      { state: 'breakglass', minutes: 30, at: now - 1800_000 },
    ],
    now,
  })
  assert.equal(pnl.zombieAlerts.length, 1)
  assert.ok(pnl.totals.mainlineSharePct < 50)
  assert.equal(pnl.totals.spentNotVerifiedMin, 25) // Tally rule: time spent != verified done

  const drift = reconcileDrift({ pnl7d: pnl, dagBoard: { tasks: [{ id: 't1', status: 'ready', updatedAt: now - 3 * 86_400_000 }], readyQueue: [{ id: 't1', title: '下一步' }] }, now })
  assert.equal(drift.drifting, true)
  assert.equal(drift.miscQuizMultiplier, 0.5)
  assert.equal(drift.mainlineStepMultiplier, 2.0)

  const camps = evaluateShapeUpCampaigns({
    folders: [{ id: 'f1', name: '专项攻坚', track: 'primary', appetiteMinutes: 100, externalDeadline: '2026-11-30' }],
    tasks: [{ id: 't1', folderId: 'f1', status: 'ready', hillPhase: 'uphill', spentMinutes: 120 }],
  }, { now })
  assert.equal(camps[0].circuitStatus, 'tripped')
})

test('Policy Safety Envelope, T+1 delay, Adaptive Downshift & 72h Rollback Watchdog', () => {
  const now = 1_764_500_000_000
  const st = defaultPolicyState(now)

  // User routine relaxation is deferred T+1
  const defRes = mutatePolicy(st, { actor: 'user', dailyFloorMinutes: 30, reason: '想改低', now })
  assert.equal(defRes.deferredT1, true)

  // Two Fish cannot violate 3m floor envelope
  const floorRes = mutatePolicy(st, { actor: 'two_fish', dailyFloorMinutes: 0, popupCooldownMinutes: 2, reason: 'extreme', now })
  assert.equal(floorRes.state.dailyFloorMinutes, 3)
  assert.equal(floorRes.state.popupCooldownMinutes, 15)

  // 2 consecutive miss days -> auto downshift to 15m
  const adapt = evaluateAdaptivePolicy(st, { consecutiveMissDays: 2, now })
  assert.equal(adapt.state.dailyFloorMinutes, 15)

  // Watchdog rolls back if pass rate plunges within 72h
  const mutWithBase = mutatePolicy(st, { actor: 'two_fish', dailyFloorMinutes: 20, baselinePassRate: 0.85, reason: 'test', now }).state
  const wd = checkRollbackWatchdog(mutWithBase, { currentPassRate: 0.4, now: now + 10_000 })
  assert.equal(wd.triggered, true)
  assert.equal(wd.state.dailyFloorMinutes, 60)
})

test('Clean-room Skill lifecycle (14d stale, 30d archived, pin, lock, rollback) & CardLint', () => {
  const now = 1_764_500_000_000
  let st = defaultPolicyState(now)
  const sk = st.skills.find((x) => !x.pinned)
  const after35d = curateSkillsLifecycle(st, { now: now + 35 * 86_400_000 })
  assert.equal(after35d.skills.find((x) => x.id === sk.id).status, 'archived')
  assert.equal(after35d.skills.find((x) => x.pinned).status, 'active')

  const rev1 = updateSkillEntry(st, { skillId: sk.id, action: 'revise', summary: '新规则 v2', now })
  assert.equal(rev1.ok, true)
  assert.equal(rev1.skill.currentRev, 2)
  const locked = updateSkillEntry(rev1.state, { skillId: sk.id, action: 'lock', now })
  const blocked = updateSkillEntry(locked.state, { skillId: sk.id, action: 'revise', summary: '强改', now })
  assert.equal(blocked.ok, false)

  // CardLint tests
  assert.equal(lintCard({ front: '什么是基期量', back: '作为参照基准的前一期数值' }).ok, true)
  assert.equal(lintCard({ front: '请列举申论写好大作文的原因有哪些', back: '多看新闻' }).issues.some((i) => i.code === 'VAGUE_SET_PROMPT'), true)
  assert.equal(lintCard({ front: '截位直除法保留三位有效数字怎么操作', back: '保留三位有效数字' }).issues.some((i) => i.code === 'PREFIX_ANSWER_LEAK'), true)
  const batch = lintBatch([
    { front: '测试卡A怎么算基期差', back: '先估后精' },
    { front: '测试卡A怎么算基期差啊', back: '重复卡' },
  ])
  assert.equal(batch.accepted.length, 1)
  assert.equal(batch.rejected.length, 1)
})

test('Point-to-Point JIT Lease, Invincible Brick, Dual-Pool Cap & Anti-Perfunctory Verifier', () => {
  const now = 1_764_500_000_000
  const jit = computeUnifiedLockArbiter({
    invincibleBrick: true,
    jitLease: { active: true, taskId: 't1', topic: '查社保', allow: ['com.tencent.mm'], until: now + 60_000 },
    now,
  })
  assert.equal(jit.priority, 'P2.5')
  assert.equal(jit.source, 'JIT_POINT_TO_POINT_LEASE')
  assert.ok(jit.allow.includes('com.tencent.mm'))

  const brick = computeUnifiedLockArbiter({ invincibleBrick: true, now })
  assert.equal(brick.priority, 'P4.5')
  assert.equal(brick.source, 'INVINCIBLE_BRICK_BASELINE')

  const badSub = validateStepSubmission({ text: '还行' })
  assert.equal(badSub.ok, false)
  assert.equal(badSub.code, 'ERR_PERFUNCTORY')
  const goodSub = validateStepSubmission({ rootCauseChoice: '已按预期拿到客观事实', text: '已拿到36个月流水' })
  assert.equal(goodSub.ok, true)

  const capped = evaluateDualPoolUnlock({ mainlineVerifiedToday: false, requestedMinutes: 25, poolBalanceMinutes: 30 })
  assert.equal(capped.ok, true)
  assert.equal(capped.grantMinutes, 10)
  assert.equal(capped.cappedByDualPool, true)

  // Skill create action
  const pol = defaultPolicyState(now)
  const created = updateSkillEntry(pol, {
    action: 'create',
    name: '行测资料分析三步速算',
    summary: '先看选项量级差，再决定截二位还是三位直除。',
    pinned: true,
    now,
  })
  assert.equal(created.ok, true)
  assert.equal(created.skill.currentRev, 1)
  assert.equal(created.state.skills.length, pol.skills.length + 1)
})
