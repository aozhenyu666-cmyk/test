// dsh-go-companion · 离线可用严格验收锁 HMAC-SHA256 动态校验码（与 Kotlin AcceptanceHmacPolicy 同构）

import { createHmac } from 'node:crypto'

export const ACCEPTANCE_WINDOW_MS = 30 * 60_000
export const ACCEPTANCE_DEFAULT_SECRET = 'dafeiyu-v4-offline-acceptance-salt-2026'

export function computeAcceptanceCode(taskId = 'strict-lock', windowIndex = 0, secret = ACCEPTANCE_DEFAULT_SECRET) {
  const cleanTask = String(taskId || '').trim() || 'strict-lock'
  const cleanSecret = String(secret || '').trim() || ACCEPTANCE_DEFAULT_SECRET
  const payload = `${cleanTask}:${windowIndex}`
  const digest = createHmac('sha256', cleanSecret).update(payload, 'utf8').digest()
  const raw =
    ((digest[0] & 0x7f) << 24) |
    ((digest[1] & 0xff) << 16) |
    ((digest[2] & 0xff) << 8) |
    (digest[3] & 0xff)
  return String(raw % 1_000_000).padStart(6, '0')
}

export function generateAcceptanceCode(taskId = 'strict-lock', now = Date.now(), secret = ACCEPTANCE_DEFAULT_SECRET) {
  return computeAcceptanceCode(taskId, Math.floor(now / ACCEPTANCE_WINDOW_MS), secret)
}

export function verifyAcceptanceCode(inputCode, taskId = 'strict-lock', now = Date.now(), secret = ACCEPTANCE_DEFAULT_SECRET) {
  const clean = String(inputCode || '').replace(/\s+/g, '').trim()
  if (!/^\d{6}$/.test(clean)) return false
  const win = Math.floor(now / ACCEPTANCE_WINDOW_MS)
  for (const delta of [-1, 0, 1]) {
    if (clean === computeAcceptanceCode(taskId, win + delta, secret)) return true
  }
  return false
}
