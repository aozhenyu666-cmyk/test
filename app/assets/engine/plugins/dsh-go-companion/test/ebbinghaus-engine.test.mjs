import test from 'node:test'
import assert from 'node:assert/strict'

import {
  EBBINGHAUS_STEPS_MS,
  WEAK_TAG,
  cleanEbbinghausState,
  createEbbinghausItem,
  defaultEbbinghausState,
  deleteEbbinghausItem,
  listEbbinghausItems,
  reviewEbbinghausItem,
  updateEbbinghausItem,
} from '../lib/ebbinghaus_engine.js'

test('Mnemo Ebbinghaus enforces 20m/12h/1d/2d/4d/7d/15d schedule and 4-state feedback', () => {
  const t0 = 1_700_000_000_000
  assert.deepEqual(EBBINGHAUS_STEPS_MS, [
    20 * 60_000,
    12 * 3_600_000,
    86_400_000,
    2 * 86_400_000,
    4 * 86_400_000,
    7 * 86_400_000,
    15 * 86_400_000,
  ])

  let st = defaultEbbinghausState(t0)
  const c1 = createEbbinghausItem(st, {
    title: '行政执法三项制度',
    content: '公示制度、全过程记录制度、重大执法决定法制审核制度',
    tags: ['申论', '依法行政'],
    dueNow: true,
  }, t0)
  assert.equal(c1.ok, true)
  st = c1.state
  const id = c1.item.id

  // 1) fuzzy adds 薄弱 tag and regresses/keeps step
  const rFuzzy = reviewEbbinghausItem(st, { id, feedback: 'fuzzy' }, t0 + 1000)
  assert.equal(rFuzzy.ok, true)
  assert.equal(rFuzzy.isWeak, true)
  assert.equal(rFuzzy.item.tags.includes(WEAK_TAG), true)
  st = rFuzzy.state

  // 2) forgotten resets to stage 0 (20m) & keeps 薄弱
  const rForgot = reviewEbbinghausItem(st, { id, feedback: 'forgotten' }, t0 + 2000)
  assert.equal(rForgot.item.stageIndex, 0)
  assert.equal(rForgot.item.stageLabel, '20分')
  assert.equal(rForgot.item.nextReviewAt, t0 + 2000 + EBBINGHAUS_STEPS_MS[0])
  st = rForgot.state

  // 3) skipped defers 2h without incrementing reviewCount or changing stage
  const prevCount = st.items[0].reviewCount
  const rSkip = reviewEbbinghausItem(st, { id, feedback: 'skipped' }, t0 + 3000)
  assert.equal(rSkip.item.reviewCount, prevCount)
  assert.equal(rSkip.item.nextReviewAt, t0 + 3000 + 2 * 3_600_000)
  st = rSkip.state

  // 4) 2 consecutive remembered clears 薄弱 tag & advances stage
  const rRem1 = reviewEbbinghausItem(st, { id, feedback: 'remembered' }, t0 + 4000)
  assert.equal(rRem1.item.stageIndex, 1)
  assert.equal(rRem1.item.tags.includes(WEAK_TAG), true)
  const rRem2 = reviewEbbinghausItem(rRem1.state, { id, feedback: 'remembered' }, t0 + 5000)
  assert.equal(rRem2.item.stageIndex, 2)
  assert.equal(rRem2.item.tags.includes(WEAK_TAG), false)
})

test('listEbbinghausItems supports overdue carry-forward, tag counts, keyword search & CRUD', () => {
  const t0 = 1_700_000_000_000
  let st = cleanEbbinghausState(null, t0)
  const a = createEbbinghausItem(st, { title: '基期倍数公式', content: 'A/(1+a) / (B/(1+b))', tags: ['资料分析'], dueNow: true }, t0)
  const b = createEbbinghausItem(a.state, { title: '冗余无关词条', content: '测试文本', tags: ['常识'], dueNow: false }, t0)
  st = b.state

  const listed = listEbbinghausItems(st, { tag: '资料分析', q: '基期', now: t0 + 60_000 })
  assert.equal(listed.items.length, 1)
  assert.equal(listed.tagCounts['资料分析'], 1)
  assert.equal(listed.tagCounts['常识'], 1)
  assert.ok(listed.dueQueue.some((x) => x.id === a.item.id))

  const up = updateEbbinghausItem(st, { id: a.item.id, title: '基期倍数与隔年增长率' }, t0 + 70_000)
  assert.equal(up.item.title, '基期倍数与隔年增长率')

  const del = deleteEbbinghausItem(up.state, { id: b.item.id }, t0 + 80_000)
  assert.equal(del.state.items.length, 1)
})
