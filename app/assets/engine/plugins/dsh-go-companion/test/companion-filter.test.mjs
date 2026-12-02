import test from 'node:test'
import assert from 'node:assert/strict'

import { filterCompanionBlocks, sanitizeCompanionContextText } from '../lib/context.js'
import { ALL_TOOLS, MAX_TOOLS_PER_STATE, STATE_TABLE } from '../lib/machine.js'
import { companionChatText } from '../lib/roles.js'

test('machine.js keeps <= 10 top-level tools per state and prunes dead stance tools', () => {
  assert.equal(MAX_TOOLS_PER_STATE, 10)
  for (const row of STATE_TABLE) {
    assert.ok(row.tools.length <= 10, `${row.id} exceeded 10 tools: ${row.tools.length}`)
  }
  assert.equal(ALL_TOOLS.includes('take_stance'), false)
  assert.equal(ALL_TOOLS.includes('revise_stance'), false)
})

test('companionChatText enforces A/B 2-minute micro-step rule and zero guilt talk', () => {
  const txt = companionChatText({})
  assert.match(txt, /A \/ B 微小动作二选一/)
  assert.match(txt, /不提任何拦截、违规、逾期或扣罚记录/)
})

test('filterCompanionBlocks strips all violation, intercept, overdue & withdrawal leaks', () => {
  const dirty = [
    { id: 'persona', layer: 'constraint', priority: 100, text: '你是鱼丸\n正常日常对话\nintercept-hit com.ss.android.ugc.aweme' },
    { id: 'telemetry', layer: 'content', priority: 9, text: '今日推进 20 分钟\nblocked-open 抖音\nP3验收锁拦截 1 项\noverdue check failed\ndisarm count 2' },
    { id: 'telemetry-contradiction', layer: 'state', priority: 72, text: '言行矛盾审计' },
    { id: 'withdrawal', layer: 'state', priority: 70, text: '冷静撤回期' },
  ]
  const clean = filterCompanionBlocks(dirty)
  assert.equal(clean.some((b) => b.id === 'telemetry-contradiction'), false)
  assert.equal(clean.some((b) => b.id === 'withdrawal'), false)
  const joined = clean.map((b) => b.text).join('\n')
  assert.match(joined, /正常日常对话/)
  assert.match(joined, /今日推进 20 分钟/)
  for (const forbidden of ['intercept-hit', 'blocked-open', 'P3验收锁', 'overdue', 'disarm']) {
    assert.equal(joined.includes(forbidden), false, `leaked ${forbidden} into companion context`)
  }
  assert.equal(sanitizeCompanionContextText('普通一句\nescalation tier L2\n好呀'), '普通一句\n好呀')
})
