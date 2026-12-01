import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDeepTutorReceipt, distillWeakPointsToCards, syncDeepTutorSafe } from '../deeptutor_adapter.mjs'

test('syncDeepTutorSafe degrades gracefully to pc_unknown when offline', async () => {
  const res = await syncDeepTutorSafe({
    baseUrl: 'http://127.0.0.1:3782',
    fetchFn: async () => {
      throw new Error('ECONNREFUSED')
    },
  })
  assert.equal(res.ok, true)
  assert.equal(res.status, 'pc_unknown')
  assert.equal(res.payload.passed, false)
  assert.equal(res.pushed, false)
})

test('syncDeepTutorSafe collects snapshot, distills cards, and pushes receipt', async () => {
  const posted = []
  const fakeFetch = async (url, init = {}) => {
    if (url.endsWith('/api/health')) return { ok: true, json: async () => ({ status: 'ok' }) }
    if (url.includes('learning_journal')) {
      return {
        ok: true,
        json: async () => ({
          entries: [{ minutes: 45, score: 86, weakTopics: [{ topic: '基期倍数混淆', takeaway: 'A/B ÷ (1+a)/(1+b) 先判增长率差' }] }],
        }),
      }
    }
    if (url.includes('mastery_path')) {
      return { ok: true, json: async () => ({ latestScore: 86, weakTopics: [] }) }
    }
    if (url.includes('deeptutor-receipt')) {
      posted.push(JSON.parse(init.body))
      return { ok: true, json: async () => ({ ok: true }) }
    }
    return { ok: false }
  }

  const res = await syncDeepTutorSafe({
    baseUrl: 'http://127.0.0.1:3782',
    companionUrl: 'http://127.0.0.1:19999/deeptutor-receipt',
    dagTaskId: 'tsk-xingce-1',
    fetchFn: fakeFetch,
  })
  assert.equal(res.status, 'online')
  assert.equal(res.pushed, true)
  assert.equal(posted.length, 1)
  assert.equal(posted[0].dagTaskId, 'tsk-xingce-1')
  assert.equal(posted[0].passed, true)
  assert.equal(posted[0].distilledCards.length, 1)
  assert.ok(posted[0].distilledCards[0].front.length <= 140)
})

test('distillWeakPointsToCards enforces CardLint lengths', () => {
  const cards = distillWeakPointsToCards(['申论对策空泛'])
  assert.equal(cards.length, 1)
  assert.ok(cards[0].front.length <= 140)
  assert.ok(cards[0].back.length <= 120)
  const receipt = buildDeepTutorReceipt({ focusMinutes: 20, score: 50, weakTopics: ['申论对策空泛'] }, { dagTaskId: 't1' })
  assert.equal(receipt.passed, true)
})
