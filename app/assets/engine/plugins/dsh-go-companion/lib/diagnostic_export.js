/**
 * 零自律 72h 实证诊断导出引擎（Diagnostic Export）。
 *
 * 自动汇总手机本地真实运行账本（ledger.jsonl + live_core + 门禁拦截 + 四部门流转 + 题库/验收产出），
 * 生成可直接发给 AI 分析或存入 Obsidian 的结构化 Markdown + JSON 诊断包，用户无需手工记日记。
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEPT_LABELS } from './departments.js'
import { DEFAULT_TZ, hm as zoneHm, ymd as zoneYmd } from './tz.js'

function num(v, d = 0) {
  const n = Number(v)
  return Number.isFinite(n) ? n : d
}

function pct(part, total) {
  if (!total || total <= 0) return '0%'
  return `${Math.round((part / total) * 100)}%`
}

function topEntries(mapObj, limit = 8) {
  return Object.entries(mapObj || {})
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
}

/**
 * 汇总最近 N 天真实行为与系统运行指标，返回结构化 metrics + Markdown 报告。
 */
export function buildDiagnosticExport({
  now = Date.now(),
  days = 3,
  tz = DEFAULT_TZ,
  ledgerEntries = [],
  liveCoreState = null,
  locksOverview = null,
  bankStats = null,
  planState = null,
  historyStore = null,
  phone = null,
  capabilities = null,
  kbDir = '',
} = {}) {
  const ts = num(now, Date.now())
  const windowDays = Math.max(1, Math.min(14, Math.round(num(days, 3))))
  const since = ts - windowDays * 24 * 3_600_000
  const entries = (Array.isArray(ledgerEntries) ? ledgerEntries : []).filter((e) => e && num(e.at, 0) >= since)

  const liveSessions = []
  let igniteCount = 0
  let earlyBailoutCount = 0
  let headsetWakeCount = 0
  let switchToLiveCount = 0
  let switchToTextCount = 0
  let clipboardFeedCount = 0
  let relayCheckpointCount = 0
  let relayQuizCount = 0
  let relayRecapCount = 0
  let autopilotCount = 0
  const yieldReasons = {}
  const deptCounts = {
    'dept:collect': 0,
    'dept:strategize': 0,
    'dept:dispatch': 0,
    'dept:govern': 0,
  }
  const blockedByApp = {}
  let quizTotal = 0
  let quizCorrect = 0

  for (const e of entries) {
    const st = String(e.state || '')
    if (st === 'live-session-end') {
      liveSessions.push({
        at: num(e.at),
        durationSec: Math.max(0, Math.round(num(e.durationSec))),
        screenOn: e.screenOn !== false,
        headsetConnected: Boolean(e.headsetConnected),
        frontPkg: String(e.frontPkg || ''),
        earlyBailout: Boolean(e.earlyBailout),
      })
    } else if (st === 'live-core-ignite') {
      igniteCount++
      if (e.reason === 'live_early_bailout') earlyBailoutCount++
      if (e.reason === 'headset_live_dropped') headsetWakeCount++
      if (e.hasCustomFeed) clipboardFeedCount++
      if (e.department && deptCounts[e.department] !== undefined) deptCounts[e.department]++
    } else if (st === 'live-core-switch') {
      if (e.mode === 'text') switchToTextCount++
      else switchToLiveCount++
      if (e.hasCustomFeed) clipboardFeedCount++
      if (e.department && deptCounts[e.department] !== undefined) deptCounts[e.department]++
    } else if (st === 'live-core-yield') {
      const r = String(e.reason || 'unknown')
      yieldReasons[r] = (yieldReasons[r] || 0) + 1
    } else if (st === 'live-core-relay') {
      if (e.mode === 'checkpoint_25m') relayCheckpointCount++
      else if (e.mode === 'quiz_only') relayQuizCount++
      else relayRecapCount++
    } else if (st === 'live-core-autopilot') {
      autopilotCount++
    } else if (st === 'department-switch') {
      if (e.to && deptCounts[e.to] !== undefined) deptCounts[e.to]++
    } else if (st === 'bank-quiz-answer' || st === 'quiz-solved') {
      quizTotal++
      if (e.correct !== false && e.ok !== false) quizCorrect++
    } else if (st.includes('intercept') || st.includes('block') || st.includes('lock-hit') || st === 'emergency-exit') {
      const pkg = String(e.pkg || e.app || e.packageName || 'unknown').trim()
      if (pkg) blockedByApp[pkg] = (blockedByApp[pkg] || 0) + 1
    }
  }

  // Also include recent lock hits from locksOverview if available
  const recentHits = Array.isArray(locksOverview?.recentHits) ? locksOverview.recentHits : []
  for (const h of recentHits) {
    const pkg = String(h?.pkg || h?.app || h?.label || '').trim()
    if (pkg) blockedByApp[pkg] = (blockedByApp[pkg] || 0) + 1
  }

  const totalDur = liveSessions.reduce((s, x) => s + x.durationSec, 0)
  const avgDurationSec = liveSessions.length ? Math.round(totalDur / liveSessions.length) : 0
  const maxDurationSec = liveSessions.reduce((m, x) => Math.max(m, x.durationSec), 0)
  const shortDropCount = liveSessions.filter((x) => x.durationSec > 0 && x.durationSec < 45).length
  const screenOffDropCount = liveSessions.filter((x) => !x.screenOn).length
  const headsetDropCount = liveSessions.filter((x) => x.headsetConnected).length

  const seals = Array.isArray(planState?.seals) ? planState.seals : []
  const sealsDone = seals.filter((s) => s?.status === 'done' || s?.passed).length
  const todayDay = zoneYmd(ts, tz)
  const todayHm = zoneHm(ts, tz).replace(':', '')
  const filename = `${todayDay}_${todayHm}_${windowDays * 24}h实证诊断包.md`

  const activeDept = liveCoreState?.lastDepartment || null
  const caps = capabilities && typeof capabilities === 'object' ? capabilities : {
    a11y: Boolean(phone?.a11yConnected),
    shizuku: Boolean(phone?.shizukuReady),
  }
  const dayHist = historyStore?.days && typeof historyStore.days === 'object'
    ? Object.values(historyStore.days).slice(-windowDays)
    : []
  const geminiMinsWindow = dayHist.reduce((s, d) => s + Math.max(0, num(d?.geminiMinutes)), 0)
    || Math.max(0, num(phone?.geminiMinutesToday))

  const metrics = {
    generatedAt: ts,
    day: todayDay,
    windowDays,
    totalLedgerEntries: entries.length,
    live: {
      sessionsRecorded: liveSessions.length,
      avgDurationSec,
      maxDurationSec,
      shortDropCount,
      screenOffDropCount,
      headsetDropCount,
      igniteCount,
      earlyBailoutCount: Math.max(earlyBailoutCount, num(liveCoreState?.earlyBailoutCount)),
      headsetWakeCount,
      switchToLiveCount,
      switchToTextCount,
      clipboardFeedCount,
      relayCheckpointCount,
      relayQuizCount,
      relayRecapCount,
      autopilotCount,
      alwaysOnLive: Boolean(liveCoreState?.alwaysOnLive),
      energyTier: String(liveCoreState?.energyTier || 'L2'),
      headsetKeepalive: liveCoreState?.headsetKeepalive !== false,
      yieldReasons,
    },
    departments: {
      counts: deptCounts,
      active: activeDept ? { id: activeDept.id, label: activeDept.label, nextLabel: activeDept.nextLabel } : null,
    },
    output: {
      quizTotal: Math.max(quizTotal, num(bankStats?.todayAnswered)),
      quizCorrect,
      quizAccuracy: pct(quizCorrect, quizTotal),
      sealsDone,
      sealsTotal: seals.length,
      geminiMinutesWindow: geminiMinsWindow,
      funLeftMin: num(locksOverview?.wallet?.availableMin, 0),
    },
    locks: {
      activePriority: String(locksOverview?.activeLock?.priority || 'P6'),
      activeLabel: String(locksOverview?.activeLock?.label || '正常放行'),
      topBlockedApps: topEntries(blockedByApp, 8),
    },
    capabilities: caps,
  }

  const lines = [
    `# 大肥鱼 × Gemini Live ${windowDays * 24}h 实证诊断包（${todayDay} ${zoneHm(ts, tz)}）`,
    '',
    '> 用途：零自律自动埋点汇总，直接发给 AI 做反事实瓶颈排查（无需手工回忆）。',
    '',
    '## 1. Gemini Live 连麦存活与断线真相',
    `- 常驻护航：\`${metrics.live.alwaysOnLive ? '开启' : '关闭'}\` ｜ 当前能量挡：\`${metrics.live.energyTier}\` ｜ 息屏耳机保活：\`${metrics.live.headsetKeepalive ? '开启' : '关闭'}\``,
    `- 记录到真实连麦会话：\`${metrics.live.sessionsRecorded}\` 次（平均 \`${avgDurationSec}s\`，最长 \`${maxDurationSec}s\`，不足 45s 秒退 \`${shortDropCount}\` 次）`,
    `- 息屏中断：\`${screenOffDropCount}\` 次 ｜ 蓝牙/耳机态中断：\`${headsetDropCount}\` 次 ｜ 耳机唤醒播报：\`${headsetWakeCount}\` 次`,
    `- 主动动作分布：自动/手动点火 \`${igniteCount}\` 次 ｜ 切 Live \`${switchToLiveCount}\` 次 ｜ 切文本 \`${switchToTextCount}\` 次 ｜ 剪贴板直喂 \`${clipboardFeedCount}\` 次 ｜ 全自动托管开局 \`${autopilotCount}\` 次`,
    `- 挂断接力转化：25m 验收点 \`${relayCheckpointCount}\` 次 ｜ 20m 纯刷题舱 \`${relayQuizCount}\` 次 ｜ 仅复盘 \`${relayRecapCount}\` 次`,
    ...(topEntries(yieldReasons, 5).length
      ? [`- 自动让路原因 Top：${topEntries(yieldReasons, 5).map(([k, v]) => `${k}(${v})`).join('、')}`]
      : []),
    '',
    '## 2. 四部门自动齿轮流转',
    `- 当前值班部门：${activeDept ? `**${activeDept.label}**（下一跳：${activeDept.nextLabel}）` : '待自动路由'}`,
    `- 窗口期流转次数：${Object.entries(deptCounts).map(([k, v]) => `${DEPT_LABELS[k] || k}=${v}`).join(' ｜ ')}`,
    '',
    '## 3. 门禁误锁与底层权限体检',
    `- 当前锁裁决：\`${metrics.locks.activePriority}\` · ${metrics.locks.activeLabel}`,
    `- 权限状态：${Object.entries(caps).map(([k, v]) => `${k}=${v ? 'OK' : 'OFF'}`).join(' ｜ ')}`,
    ...(metrics.locks.topBlockedApps.length
      ? [`- 高频拦截/退出应用 Top（排查误锁）：${metrics.locks.topBlockedApps.map(([pkg, c]) => `\`${pkg}\`×${c}`).join('、')}`]
      : ['- 高频拦截应用：近窗口无误锁或高频拦截记录']),
    '',
    '## 4. 实际产出底盘',
    `- 刷题：\`${metrics.output.quizTotal}\` 题（账本正确率 \`${metrics.output.quizAccuracy}\`）`,
    `- 今日验收点：\`${sealsDone} / ${seals.length}\` 完成 ｜ 窗口期 Gemini 沟通 \`${metrics.output.geminiMinutesWindow}\` 分钟 ｜ 可用娱乐余额 \`${metrics.output.funLeftMin}\` 分钟`,
    '',
    '```json',
    JSON.stringify(metrics, null, 2),
    '```',
  ]

  const markdown = lines.join('\n')
  let obsidianPath = ''
  if (kbDir && typeof kbDir === 'string' && kbDir.trim()) {
    try {
      const dir = join(kbDir.trim(), '诊断导出')
      mkdirSync(dir, { recursive: true })
      obsidianPath = join(dir, filename)
      writeFileSync(obsidianPath, markdown, 'utf8')
    } catch {
      obsidianPath = ''
    }
  }

  return {
    ok: true,
    filename,
    obsidianPath,
    metrics,
    markdown,
  }
}

function clampArr(v, max) {
  return Array.isArray(v) ? v.slice(0, max) : []
}

function normStrKey(s) {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

/**
 * 汇总全量可迁移档案（防重装/更新丢失记录）：
 * 包含三层战略主线、V6 知识海/碑铭/暂存/习惯/规则/错题队列、365天历史摘要与关键个人事实。
 */
export function buildPortableArchive({
  now = Date.now(),
  tz = DEFAULT_TZ,
  horizons = null,
  v6State = null,
  historyStore = null,
  covenant = null,
  reviewState = null,
  liveCoreState = null,
  memoryFacts = [],
  locksOverview = null,
} = {}) {
  const ts = num(now, Date.now())
  const day = zoneYmd(ts, tz)
  const longGoals = clampArr(horizons?.long, 24)
  const mediumGoals = clampArr(horizons?.medium, 40)
  const rawDays = historyStore?.days && typeof historyStore.days === 'object' ? historyStore.days : {}
  const dayKeys = Object.keys(rawDays).sort().slice(-90)
  const days = {}
  let focusMin7d = 0
  let funMin7d = 0
  let passed7d = 0
  let opened7d = 0
  const recentKeys = new Set(dayKeys.slice(-7))
  for (const k of dayKeys) {
    const d = rawDays[k]
    if (!d || typeof d !== 'object') continue
    days[k] = d
    if (recentKeys.has(k)) {
      const bk = d.buckets || {}
      focusMin7d += Math.max(0, num(bk.mainlineMin) + num(bk.videoStudyMin) + num(bk.geminiMin) + num(d.focusMinutes))
      funMin7d += Math.max(0, num(bk.funMin) + num(d.funMinutes))
      passed7d += Math.max(0, num(d.bouts?.passed ?? d.passed))
      opened7d += Math.max(0, num(d.bouts?.opened ?? d.opened))
    }
  }
  const factsClean = clampArr(memoryFacts, 80)
    .map((f) => (typeof f === 'string'
      ? { text: f.trim().slice(0, 220), kind: 'fact', pinned: 0 }
      : {
          text: String(f?.text || f?.fact || '').trim().slice(0, 220),
          kind: String(f?.kind || 'fact').slice(0, 24),
          pinned: f?.pinned ? 1 : 0,
          tags: clampArr(f?.tags, 6),
        }))
    .filter((f) => f.text.length >= 2)

  return {
    format: 'dafeiyu_portable_archive',
    version: 1,
    exportedAt: ts,
    day,
    statsSummary: {
      focusMin7d,
      funMin7d,
      passed7d,
      opened7d,
      deliverRate7d: opened7d > 0 ? Math.round((passed7d * 100) / opened7d) : 0,
      lockPriority: String(locksOverview?.activeLock?.priority || 'P6'),
    },
    horizons: { long: longGoals, medium: mediumGoals },
    v6: v6State && typeof v6State === 'object'
      ? {
          framework: v6State.framework || {},
          pool: clampArr(v6State.pool, 160),
          steles: clampArr(v6State.steles, 60),
          stagingInbox: clampArr(v6State.stagingInbox, 80),
          routines: clampArr(v6State.routines, 40),
          rules: clampArr(v6State.rules, 40),
          studyQueue: clampArr(v6State.studyQueue, 120),
          misconceptions: clampArr(v6State.misconceptions, 40),
        }
      : {},
    history: { v: 1, days },
    covenant: covenant && typeof covenant === 'object' ? { rules: clampArr(covenant.rules, 40) } : null,
    review: reviewState && typeof reviewState === 'object' ? { cards: clampArr(reviewState.cards, 120) } : null,
    liveCore: liveCoreState && typeof liveCoreState === 'object'
      ? { energyTier: liveCoreState.energyTier || 'L2', liveCheckMode: liveCoreState.liveCheckMode || 'any_live', alwaysOnLive: Boolean(liveCoreState.alwaysOnLive) }
      : null,
    memoryFacts: factsClean,
  }
}

/**
 * 编译可直接发给 Gemini 接续记忆、同时支持回导到新装 App 的结构化长期档案文本（<= 3200 字）。
 */
export function buildGeminiHandoffArchiveText(archive = {}) {
  const a = archive && typeof archive === 'object' ? archive : {}
  const st = a.statsSummary || {}
  const fw = a.v6?.framework || {}
  const goals = [...(a.horizons?.long || []), ...(a.horizons?.medium || [])]
  const goalLines = goals.slice(0, 12).map((g) => {
    const scope = g.horizon === 'long' ? 'long' : 'medium'
    const nodes = Array.isArray(g.nodes) ? g.nodes.slice(0, 4).map((n) => `${n.title}(${n.status})`).join('、') : ''
    return `- [${scope}] ${String(g.title || '').slice(0, 60)}（${num(g.doneSteps)}/${num(g.targetSteps, 1)}${g.due ? ` · 截止 ${g.due}` : ''}）${nodes ? `｜节点：${nodes}` : ''}`
  })
  const facts = clampArr(a.memoryFacts, 16).map((f) => `- ${String(f?.text || f || '').slice(0, 140)}`).filter((x) => x.length > 3)
  const stg = clampArr(a.v6?.stagingInbox, 10).map((s) => `- ${String(s?.text || s || '').slice(0, 120)}`).filter((x) => x.length > 3)
  const steles = clampArr(a.v6?.steles, 6).map((s) => `- 「${String(s?.title || '').slice(0, 48)}」${String(s?.body || '').slice(0, 90)}`).filter((x) => x.length > 5)

  return [
    '【大肥鱼长期档案交接 v1】',
    `导出日期：${a.day || zoneYmd(Date.now())}（请记住或原样保存，后续可直接粘贴回大肥鱼恢复记录）`,
    `[核心战绩] 近7天专注 ${num(st.focusMin7d)}m / 娱乐 ${num(st.funMin7d)}m / 完成局 ${num(st.passed7d)}/${num(st.opened7d)}（兑现率 ${num(st.deliverRate7d)}%）`,
    `[硬治理底线] 禁机窗：${Array.isArray(fw.blackoutWindows) && fw.blackoutWindows.length ? fw.blackoutWindows.join(',') : '未设'}｜过量上限：连续 ${num(fw.overdoseContinuousMin, 25)}m / 今日 ${num(fw.overdoseDailyMin, 120)}m`,
    '[长期战局]',
    ...(goalLines.length ? goalLines : ['- 暂无已建主线目标']),
    '[核心规律与个人底数]',
    ...(facts.length ? facts : ['- 暂无历史个人事实']),
    ...(steles.length ? ['[万世铭铁律]', ...steles] : []),
    ...(stg.length ? ['[近期沉淀与卡点]', ...stg] : []),
  ].join('\n').slice(0, 3200)
}

/**
 * 解析 JSON 全量备份或【大肥鱼长期档案交接 v1】文本。
 */
export function parsePortableArchiveInput(rawText = '') {
  const txt = String(rawText || '').trim()
  if (!txt) return { ok: false, error: '导入内容为空' }

  const jsonStart = txt.indexOf('{')
  const jsonEnd = txt.lastIndexOf('}')
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      const obj = JSON.parse(txt.slice(jsonStart, jsonEnd + 1))
      if (obj && typeof obj === 'object' && (obj.format === 'dafeiyu_portable_archive' || obj.horizons || obj.v6 || obj.memoryFacts)) {
        return { ok: true, mode: 'json', data: obj }
      }
    } catch {
      // fall through to memo parser
    }
  }

  if (/【\s*大肥鱼长期档案交接/.test(txt)) {
    const longGoals = []
    const mediumGoals = []
    const memoryFacts = []
    const stagingInbox = []
    const frameworkPatch = {}
    let section = ''
    for (const rawLine of txt.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line) continue
      if (line.startsWith('[长期战局]')) { section = 'goals'; continue }
      if (line.startsWith('[核心规律与个人底数]')) { section = 'facts'; continue }
      if (line.startsWith('[近期沉淀与卡点]')) { section = 'staging'; continue }
      if (line.startsWith('[万世铭铁律]')) { section = 'steles'; continue }
      if (line.startsWith('[硬治理底线]')) {
        const bw = line.match(/禁机窗[：:]\s*([^｜|]+)/)
        if (bw && bw[1] && !/未设/.test(bw[1])) {
          frameworkPatch.blackoutWindows = bw[1].split(/[,，]/).map((s) => s.trim()).filter(Boolean)
        }
        const oc = line.match(/连续\s*(\d+)m/)
        const od = line.match(/今日\s*(\d+)m/)
        if (oc) frameworkPatch.overdoseContinuousMin = Number(oc[1])
        if (od) frameworkPatch.overdoseDailyMin = Number(od[1])
        section = ''
        continue
      }
      if (!line.startsWith('-')) continue
      const body = line.replace(/^-\s*/, '').trim()
      if (!body || /^暂无/.test(body)) continue
      if (section === 'goals') {
        const m = body.match(/^\[(long|medium)\]\s*([^（(|｜]+)/)
        const horizon = m ? m[1] : 'long'
        const title = (m ? m[2] : body).trim().slice(0, 80)
        const progM = body.match(/（(\d+)\/(\d+)/)
        const dueM = body.match(/截止\s*(\d{4}-\d{2}-\d{2})/)
        const g = {
          id: `imp-${horizon}-${longGoals.length + mediumGoals.length + 1}`,
          horizon,
          title,
          doneSteps: progM ? Number(progM[1]) : 0,
          targetSteps: progM ? Math.max(1, Number(progM[2])) : 5,
          due: dueM ? dueM[1] : '',
          status: 'active',
        }
        if (horizon === 'medium') mediumGoals.push(g)
        else longGoals.push(g)
      } else if (section === 'facts' || section === 'steles') {
        memoryFacts.push({ text: body.slice(0, 200), kind: 'fact', pinned: section === 'steles' ? 1 : 0, tags: ['档案恢复'] })
      } else if (section === 'staging') {
        stagingInbox.push({ category: '档案恢复', kind: 'import', text: body.slice(0, 180), tags: ['档案恢复'] })
      }
    }
    if (longGoals.length || mediumGoals.length || memoryFacts.length || stagingInbox.length || Object.keys(frameworkPatch).length) {
      return {
        ok: true,
        mode: 'gemini_memo',
        data: {
          horizons: { long: longGoals, medium: mediumGoals },
          v6: { framework: frameworkPatch, stagingInbox },
          memoryFacts,
        },
      }
    }
  }

  return { ok: false, error: '未识别到有效的大肥鱼 JSON 备份或【大肥鱼长期档案交接 v1】文本' }
}

/**
 * 将解析后的备份无损去重合并进当前运行态，绝不粗暴覆盖新产生的记录。
 */
export function mergeArchiveIntoState({
  currentHorizons = null,
  currentV6 = null,
  currentHistory = null,
  parsedArchive = null,
  now = Date.now(),
} = {}) {
  const src = parsedArchive?.data && typeof parsedArchive.data === 'object' ? parsedArchive.data : (parsedArchive || {})
  const curH = {
    long: Array.isArray(currentHorizons?.long) ? [...currentHorizons.long] : [],
    medium: Array.isArray(currentHorizons?.medium) ? [...currentHorizons.medium] : [],
  }
  const mergeGoalList = (target, incoming, horizon) => {
    const seenIds = new Set(target.map((x) => String(x?.id || '')))
    const seenTitles = new Set(target.map((x) => normStrKey(x?.title)))
    let added = 0
    for (const g of Array.isArray(incoming) ? incoming : []) {
      if (!g || !g.title) continue
      const gid = String(g.id || `imp-${horizon}-${now}-${added}`)
      const tkey = normStrKey(g.title)
      if ((gid && seenIds.has(gid)) || (tkey && seenTitles.has(tkey))) continue
      seenIds.add(gid)
      seenTitles.add(tkey)
      target.push({ ...g, id: gid, horizon })
      added += 1
    }
    return added
  }
  const goalsAdded =
    mergeGoalList(curH.long, src.horizons?.long, 'long') +
    mergeGoalList(curH.medium, src.horizons?.medium, 'medium')

  const curV = currentV6 && typeof currentV6 === 'object' ? { ...currentV6 } : {}
  const srcV = src.v6 && typeof src.v6 === 'object' ? src.v6 : {}
  if (srcV.framework && typeof srcV.framework === 'object') {
    curV.framework = { ...(curV.framework || {}), ...srcV.framework }
  }
  const mergeByKey = (curArr, incArr, keyFn, limit) => {
    const out = Array.isArray(curArr) ? [...curArr] : []
    const seen = new Set(out.map((x) => normStrKey(keyFn(x))).filter(Boolean))
    let added = 0
    for (const item of Array.isArray(incArr) ? incArr : []) {
      const k = normStrKey(keyFn(item))
      if (!k || seen.has(k)) continue
      seen.add(k)
      out.push(item)
      added += 1
    }
    return { items: out.slice(0, limit), added }
  }
  const poolM = mergeByKey(curV.pool, srcV.pool, (x) => x?.claim, 400)
  const stelesM = mergeByKey(curV.steles, srcV.steles, (x) => x?.title, 80)
  const stgM = mergeByKey(curV.stagingInbox, srcV.stagingInbox, (x) => x?.text, 120)
  const rtnM = mergeByKey(curV.routines, srcV.routines, (x) => x?.title, 60)
  const rulM = mergeByKey(curV.rules, srcV.rules, (x) => x?.name || x?.id, 40)
  const sqM = mergeByKey(curV.studyQueue, srcV.studyQueue, (x) => x?.claim || x?.prompt, 240)
  curV.pool = poolM.items
  curV.steles = stelesM.items
  curV.stagingInbox = stgM.items
  curV.routines = rtnM.items
  curV.rules = rulM.items
  curV.studyQueue = sqM.items

  const curDays = currentHistory?.days && typeof currentHistory.days === 'object' ? { ...currentHistory.days } : {}
  const srcDays = src.history?.days && typeof src.history.days === 'object' ? src.history.days : {}
  let daysAdded = 0
  for (const [k, v] of Object.entries(srcDays)) {
    if (!curDays[k] && v && typeof v === 'object') {
      curDays[k] = { ...v, day: k }
      daysAdded += 1
    }
  }
  const nextHistory = { v: 1, days: curDays }

  const memoryFacts = clampArr(src.memoryFacts, 80)
    .map((f) => (typeof f === 'string'
      ? { text: f.trim(), kind: 'fact', importance: 3, pinned: 0, tags: ['档案恢复'] }
      : {
          text: String(f?.text || '').trim(),
          kind: String(f?.kind || 'fact'),
          importance: Number(f?.importance) || 3,
          pinned: f?.pinned ? 1 : 0,
          tags: clampArr(f?.tags, 6),
        }))
    .filter((f) => f.text.length >= 2)

  return {
    horizons: curH,
    v6: curV,
    history: nextHistory,
    memoryFacts,
    counts: {
      goalsAdded,
      poolAdded: poolM.added,
      stelesAdded: stelesM.added,
      stagingAdded: stgM.added,
      daysAdded,
      factsAdded: memoryFacts.length,
    },
  }
}
