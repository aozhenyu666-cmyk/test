import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classifyPcActivity, collectAndPush, summarizeHeartbeat } from '../sync.mjs'

test('M4.3: classifyPcActivity 准确区分编码/文档/学习视频/纯娱乐/AFK', () => {
  assert.equal(classifyPcActivity('Code.exe', 'index.js - repo', 'not-afk'), 'coding')
  assert.equal(classifyPcActivity('Obsidian.exe', '认知笔记', 'not-afk'), 'docs')
  assert.equal(classifyPcActivity('chrome.exe', 'Distributed Systems docs & arxiv paper', 'not-afk'), 'research')
  assert.equal(classifyPcActivity('bilibili.exe', '算法与源码拆解 tutorial', 'not-afk'), 'study_video')
  assert.equal(classifyPcActivity('bilibili.exe', '搞笑鬼畜合集', 'not-afk'), 'entertainment')
  assert.equal(classifyPcActivity('Code.exe', 'index.js', 'afk'), 'afk')
})

test('M4.3: summarizeHeartbeat 与 collectAndPush 聚合最近活跃事件并推送伴侣端点', async () => {
  const now = Date.parse('2026-11-14T10:00:00Z')
  const summary = summarizeHeartbeat({
    now,
    afkEvents: [{ timestamp: '2026-11-14T09:58:00Z', duration: 120, data: { status: 'not-afk' } }],
    windowEvents: [
      { timestamp: '2026-11-14T09:57:00Z', duration: 300, data: { app: 'Code.exe', title: 'protocol.js' } },
      { timestamp: '2026-11-14T09:50:00Z', duration: 180, data: { app: 'bilibili.exe', title: '综艺摸鱼' } },
    ],
  })
  assert.equal(summary.isAfk, false)
  assert.equal(summary.category, 'coding')
  assert.equal(summary.focusMinutes, 5)
  assert.equal(summary.entertainmentMinutes, 3)

  const posted = []
  const fakeFetch = async (url, init = {}) => {
    if (url.endsWith('/api/0/buckets/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          'aw-watcher-window_pc': { id: 'aw-watcher-window_pc' },
          'aw-watcher-afk_pc': { id: 'aw-watcher-afk_pc' },
        }),
      }
    }
    if (url.includes('/aw-watcher-window_pc/events')) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ timestamp: '2026-11-14T09:57:00Z', duration: 600, data: { app: 'Obsidian.exe', title: '周复盘' } }],
      }
    }
    if (url.includes('/aw-watcher-afk_pc/events')) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ timestamp: '2026-11-14T09:59:00Z', duration: 60, data: { status: 'not-afk' } }],
      }
    }
    if (url === 'http://100.64.0.12:3000/dsh-go-companion/v1/event') {
      posted.push(JSON.parse(init.body))
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    }
    return { ok: false, status: 404, json: async () => ({}) }
  }

  const tmp = mkdtempSync(join(tmpdir(), 'aw-sync-'))
  try {
    const outFile = join(tmp, 'hb.json')
    const r = await collectAndPush({
      awUrl: 'http://127.0.0.1:5600',
      companionUrl: 'http://100.64.0.12:3000/dsh-go-companion/v1/event',
      outFile,
      now,
      fetchFn: fakeFetch,
    })
    assert.equal(r.ok, true)
    assert.equal(r.pushed, true)
    assert.equal(posted.length, 1)
    assert.equal(posted[0].category, 'docs')
    assert.equal(posted[0].focusMinutes, 10)
    const disk = JSON.parse(readFileSync(outFile, 'utf8'))
    assert.equal(disk.activeApp, 'Obsidian.exe')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('Unified sync: AW + Patina + offline DeepTutor gracefully degrades to pc_unknown', async () => {
  const now = Date.parse('2026-12-02T09:00:00Z')
  const urls = []
  const fakeFetch = async (url, init = {}) => {
    urls.push(url)
    if (url.endsWith('/api/0/buckets/')) {
      return { ok: true, status: 200, json: async () => ({ 'aw-watcher-window_pc': {}, 'aw-watcher-afk_pc': {} }) }
    }
    if (url.includes('/events')) {
      return { ok: true, status: 200, json: async () => [] }
    }
    if (url.startsWith('http://100.64.0.12:3000/dsh-go-companion/v1/')) {
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    }
    // DeepTutor offline -> ECONNREFUSED
    throw new Error('connect ECONNREFUSED 127.0.0.1:3782')
  }

  const tmp = mkdtempSync(join(tmpdir(), 'aw-sync-unified-'))
  try {
    const patinaFile = join(tmp, 'patina.json')
    writeFileSync(patinaFile, JSON.stringify({
      day: '2026-12-02',
      records: [{ app: 'Obsidian.exe', title: '申论笔记', minutes: 45, audioActiveMinutes: 20 }],
    }))
    const res = await collectAndPush({
      awUrl: 'http://127.0.0.1:5600',
      companionUrl: 'http://100.64.0.12:3000/dsh-go-companion/v1/event',
      deepTutorUrl: 'http://127.0.0.1:3782',
      patinaExportPath: patinaFile,
      now,
      fetchFn: fakeFetch,
    })
    assert.equal(res.ok, true)
    assert.equal(res.pushed, true)
    assert.equal(res.patina.status, 'online')
    assert.equal(res.patina.pushed, true)
    assert.equal(res.patina.primaryMinutes, 45)
    assert.equal(res.patina.audioActiveMinutes, 20)
    assert.equal(res.deepTutor.status, 'pc_unknown')
    assert.equal(res.deepTutor.pushed, false)
    assert.ok(urls.includes('http://100.64.0.12:3000/dsh-go-companion/v1/pc-patina'))
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
