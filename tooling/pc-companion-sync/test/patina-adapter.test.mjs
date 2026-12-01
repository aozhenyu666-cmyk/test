import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aggregatePatinaSnapshot, syncPatinaSafe } from '../patina_adapter.mjs'

test('aggregatePatinaSnapshot buckets primary, secondary, entertainment & audio active time', () => {
  const res = aggregatePatinaSnapshot([
    { app: 'Code.exe', domain: '', minutes: 50, category: 'work' },
    { app: 'chrome.exe', domain: 'bilibili.com', minutes: 20, audioActiveMinutes: 0 },
    { app: 'chrome.exe', domain: 'gongkao.gov.cn', minutes: 35, audioActiveMinutes: 30, category: 'audio_study' },
    { app: 'WeChat.exe', minutes: 10 },
  ], { day: '2026-12-01' })

  assert.equal(res.primaryMinutes, 85)
  assert.equal(res.entertainmentMinutes, 20)
  assert.equal(res.secondaryMinutes, 10)
  assert.equal(res.audioActiveMinutes, 30)
  assert.equal(res.day, '2026-12-01')
})

test('syncPatinaSafe degrades gracefully to pc_unknown when export file missing', async () => {
  const res = await syncPatinaSafe({ exportPath: 'Z:/definitely-missing-patina.json' })
  assert.equal(res.status, 'pc_unknown')
  assert.equal(res.pushed, false)
})

test('syncPatinaSafe reads export file and pushes to companion', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'patina-test-'))
  try {
    const file = join(dir, 'patina.json')
    writeFileSync(file, JSON.stringify({ day: '2026-12-01', records: [{ app: 'obsidian', minutes: 40 }] }))
    let body = null
    const res = await syncPatinaSafe({
      exportPath: file,
      companionUrl: 'http://127.0.0.1:19999/pc-patina',
      fetchFn: async (_u, init) => {
        body = JSON.parse(init.body)
        return { ok: true }
      },
    })
    assert.equal(res.status, 'online')
    assert.equal(res.pushed, true)
    assert.equal(body.primaryMinutes, 40)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
