import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addAchievement,
  applyWorkspaceConfig,
  BIWEEKLY_RADAR_ITEMS,
  buildRiskDefusalPlaybookText,
  checkinHabit,
  defaultSelfOsState,
  scanLifeRiskRadar,
  upsertHabit,
  upsertPracticeEntity,
  upsertPrepChecklist,
} from '../lib/self_os_engine.js'
import { parseGeminiPlaybook } from '../lib/dag_engine.js'

test('workspaceConfig one-tap preset switches hide features without deleting state', () => {
  let st = defaultSelfOsState(1000)
  st = addAchievement(st, { title: '打通国考资料分析一轮' }, 2000).state
  const minRes = applyWorkspaceConfig(st, { preset: 'minimal' }, 3000)
  assert.equal(minRes.ok, true)
  assert.equal(minRes.enabledFeatures.length, 5)
  assert.equal(minRes.state.achievements.length, 1)

  const cabRes = applyWorkspaceConfig(minRes.state, { preset: 'cabinet' }, 4000)
  assert.equal(cabRes.enabledFeatures.length, 15)
})

test('practice hierarchy enforces placement and solution parent cycle checks', () => {
  let st = defaultSelfOsState(1000)
  const p = upsertPracticeEntity(st, 'problem', { domainId: 'dom-exam', title: '资料分析计算慢' }, 2000)
  assert.equal(p.ok, true)
  st = p.state

  const badProb = upsertPracticeEntity(st, 'problem', { domainId: 'missing-domain', title: 'x' }, 2000)
  assert.equal(badProb.ok, false)
  assert.equal(badProb.error, 'INVALID_PROBLEM_DOMAIN')

  const s1 = upsertPracticeEntity(st, 'solution', { id: 'sol-1', problemId: p.entity.id, title: '截位直除' }, 3000)
  assert.equal(s1.ok, true)
  st = s1.state

  const s2 = upsertPracticeEntity(st, 'solution', { id: 'sol-2', problemId: p.entity.id, parentId: 'sol-1', title: '百化分强化' }, 4000)
  assert.equal(s2.ok, true)
  st = s2.state

  // Cycle check: sol-1 parent -> sol-2
  const cyc = upsertPracticeEntity(st, 'solution', { id: 'sol-1', problemId: p.entity.id, parentId: 'sol-2', title: '截位直除' }, 5000)
  assert.equal(cyc.ok, false)
  assert.equal(cyc.error, 'CYCLE')
})

test('habits record rule version history and lifeRiskDesk builds 3-step Mother Social Security playbook', () => {
  let st = defaultSelfOsState(1000)
  const h1 = upsertHabit(st, { id: 'hab-1', title: '每天核心刷题', rule: '每天 30 分钟' }, 2000)
  const h2 = upsertHabit(h1.state, { id: 'hab-1', rule: '残血 3 分钟保底' }, 3000)
  assert.equal(h2.habit.ruleVersions.length, 2)
  const chk = checkinHabit(h2.state, { habitId: 'hab-1', day: '2026-12-01' }, 4000)
  assert.equal(chk.habit.logs['2026-12-01'], 1)

  const scanned = scanLifeRiskRadar(chk.state, { pickedIds: ['radar-docs'] }, 5000)
  assert.equal(scanned.added.length, 1)

  const playbook = buildRiskDefusalPlaybookText('母亲社保核查', 30000)
  const parsed = parseGeminiPlaybook(playbook, { track: 'risk_desk' })
  assert.equal(parsed.ok, true)
  assert.equal(parsed.tasks.length, 3)
  assert.equal(parsed.edges.length, 2)

  const medPlaybook = buildRiskDefusalPlaybookText('爷爷住院转院指征与一手信息核查', 80000)
  const medParsed = parseGeminiPlaybook(medPlaybook, { track: 'risk_desk' })
  assert.equal(medParsed.ok, true)
  assert.equal(medParsed.tasks.length, 3)
  assert.equal(medParsed.edges.length, 2)
  assert.ok(BIWEEKLY_RADAR_ITEMS.some((it) => it.id === 'radar-family-medical'))

  // PrepChecklist CRUD
  const createdCl = upsertPrepChecklist(scanned.state, { title: '考场核验包', addItemLabel: '准考证+身份证' }, 6000)
  assert.equal(createdCl.ok, true)
  assert.equal(createdCl.checklist.items.length, 1)
  const addedItem = upsertPrepChecklist(createdCl.state, { checklistId: createdCl.checklist.id, addItemLabel: '2B铅笔+橡皮' }, 7000)
  assert.equal(addedItem.checklist.items.length, 2)
})
