import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addDagEdge,
  cloneFolderTemplate,
  completeDagTaskVerified,
  defaultDagState,
  evaluateDagBoard,
  importGeminiPlaybookIntoDag,
  parseGeminiPlaybook,
  reduceEdges,
  startDagRunDock,
  upsertDagFolder,
  upsertDagTask,
  wouldCreateCycle,
} from '../lib/dag_engine.js'

test('reduceEdges removes transitive A->C when A->B->C exists and wouldCreateCycle blocks loops', () => {
  const reduced = reduceEdges([
    ['a', 'b'],
    ['b', 'c'],
    ['a', 'c'],
  ])
  assert.deepEqual(reduced, [
    ['a', 'b'],
    ['b', 'c'],
  ])
  const cyc = wouldCreateCycle(reduced, 'c', 'a')
  assert.equal(cyc.cycle, true)
  assert.deepEqual(cyc.path, ['a', 'b', 'c'])
})

test('evaluateDagBoard enforces progressive revealBody lock, effectiveDue bubbling, and dueAfterDays', () => {
  const now = Date.parse('2026-12-01T09:00:00+08:00')
  let st = defaultDagState(now)
  st = upsertDagFolder(st, { id: 'f1', name: '考公破局' }, now).state
  st = upsertDagTask(st, { id: 't1', folderId: 'f1', title: '查岗位表', revealBody: '第一步资料', rewardMinutes: 15 }, now).state
  st = upsertDagTask(st, { id: 't2', folderId: 'f1', title: '定岗提交', revealBody: '秘密核对项', dueDate: '2026-12-10', dueAfterDays: 3 }, now).state
  st = addDagEdge(st, 't1', 't2', now).state

  const b1 = evaluateDagBoard(st, { now, today: '2026-12-01' })
  const r1 = b1.tasks.find((t) => t.id === 't1')
  const r2 = b1.tasks.find((t) => t.id === 't2')
  assert.equal(r1.status, 'ready')
  assert.equal(r1.effectiveDue, '2026-12-10')
  assert.equal(r1.inheritedDue, true)
  assert.equal(r1.unlocksCount, 1)
  assert.equal(r2.status, 'waiting')
  assert.equal(r2.revealLocked, true)
  assert.ok(r2.visibleRevealBody.includes('解锁'))

  const done = completeDagTaskVerified(st, {
    taskId: 't1',
    evidenceSummary: '已导出岗位表并标红 3 个候选岗',
    breakpoint: '下次直接对比去年进面分',
    now,
  })
  assert.equal(done.ok, true)
  assert.equal(done.unlockedTasks.length, 1)
  assert.equal(done.unlockedTasks[0].id, 't2')

  const b2 = evaluateDagBoard(done.state, { now, today: '2026-12-01' })
  assert.equal(b2.tasks.find((t) => t.id === 't2').revealLocked, false)
  assert.equal(b2.tasks.find((t) => t.id === 't2').visibleRevealBody, '秘密核对项')
})

test('parseGeminiPlaybook supports parallel fork and merge DAG syntax', () => {
  const raw = [
    '【大肥鱼分析剧本】母亲社保核查',
    'Step 1 | 目标：向母亲要缴费记录 | 需调用：微信 15m | 奖励：+15m | 坡位：上坡',
    '揭示材料：复制3句微信发给妈妈',
    '思考验收：截图+城市名',
    'Step 2 | 目标：查本地最新补缴口径 | 需调用：浏览器,Gemini 20m | 奖励：+20m | 坡位：上坡',
    '揭示材料：只查官方人社局公告',
    'Step 3 | 目标：拨打 12333 电话核实 | 需调用：电话 10m | 奖励：+25m | 坡位：下坡 | 前置：Step 1, Step 2',
    '揭示材料：照念三句脚本',
  ].join('\n')

  const parsed = parseGeminiPlaybook(raw, { track: 'risk_desk', now: 1_764_500_000_000 })
  assert.equal(parsed.ok, true)
  assert.equal(parsed.tasks.length, 3)
  assert.deepEqual(parsed.tasks[0].allowApps, ['微信'])
  assert.equal(parsed.tasks[0].leaseMinutes, 15)
  assert.equal(parsed.edges.length, 2)

  const imp = importGeminiPlaybookIntoDag(defaultDagState(), raw)
  assert.equal(imp.ok, true)
  const clone = cloneFolderTemplate(imp.state, imp.folder.id, '二次模板')
  assert.equal(clone.ok, true)
  assert.equal(clone.tasks.length, 3)

  const started = startDagRunDock(imp.state, { taskId: imp.tasks[0].id, allowApps: ['com.tencent.mm'], leaseMinutes: 15 })
  assert.equal(started.ok, true)
  assert.ok(started.allowApps.includes('com.tencent.mm'))
})
