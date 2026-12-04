/**
 * dsh-go-companion · 公司制、NextTodo DAG、SELF OS 内阁、JIT 点对点租约 & PC DeepTutor/Patina 路由组装层
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildAnalyticsOverview } from './analytics_center.js'
import {
  addDagEdge,
  cleanDagState,
  cloneFolderTemplate,
  completeDagTaskVerified,
  defaultDagState,
  evaluateDagBoard,
  importGeminiPlaybookIntoDag,
  pauseOrStopDagRunDock,
  removeDagEdge,
  startDagRunDock,
  upsertDagFolder,
  upsertDagTask,
} from './dag_engine.js'
import {
  addAchievement,
  addJournalOrMetric,
  applyWorkspaceConfig,
  BIWEEKLY_RADAR_ITEMS,
  buildRiskDefusalPlaybookText,
  checkinHabit,
  cleanSelfOsState,
  defaultSelfOsState,
  scanLifeRiskRadar,
  togglePrepItem,
  upsertHabit,
  upsertImportantDay,
  upsertPracticeEntity,
  upsertPrepChecklist,
} from './self_os_engine.js'
import {
  buildBotBoard,
  buildWeeklyBoardroom,
  CFO_WIP_CAPS,
  checkCfoWipGate,
  computeTimePnL,
  evaluateShapeUpCampaigns,
  reconcileDrift,
} from './company_ops.js'
import {
  checkRollbackWatchdog,
  cleanPolicyState,
  curateSkillsLifecycle,
  defaultPolicyState,
  evaluateAdaptivePolicy,
  mutatePolicy,
  SAFETY_ENVELOPE,
  updateSkillEntry,
} from './policy_state.js'
import { lintBatch, lintCard } from './card_lint.js'
import { evaluateDualPoolUnlock, validateStepSubmission } from './unified_arbiter.js'
import { readLedger } from './ledger.js'
import { dayString } from './daily.js'
import { generateAcceptanceCode, verifyAcceptanceCode } from './acceptance_hmac.js'
import {
  cleanEbbinghausState,
  createEbbinghausItem,
  deleteEbbinghausItem,
  listEbbinghausItems,
  reviewEbbinghausItem,
  updateEbbinghausItem,
} from './ebbinghaus_engine.js'
import {
  addDailyCapture,
  appendObsidianL1Line,
  buildCaptureSummary,
  cleanDailyCaptureState,
  flushOfflineOutboxItems,
  recordRetroLog,
  resolveStagnantItem,
  setDailyMetrics,
} from './daily_capture.js'
import { PINNED_OBSIDIAN_VAULT, checkPinnedVaultHealth } from './vault_wall.js'
import {
  BUILTIN_CHECKLIST_TEMPLATES,
  TOOLKIT_CAPABILITIES,
  addToHardIssuePool,
  applyLowEnergyFallbackGate,
  buildDfyBriefText,
  buildMorningBriefAndSchedule,
  cleanEnergyLevel,
  cleanToolkitState,
  computeDeadlineBackwardsPlan,
  computeEnergyChronotype,
  defaultToolkitState,
  detectFrozenComplexTasks,
  distillL3PersonaBrief,
  drawProactiveTargetCard,
  endControlledHoliday,
  evaluateEvidenceSubmission,
  evaluateHolidayStatus,
  extractObsidianChecklistGaps,
  gradeFeynmanDrill,
  parseDfyPlanBlock,
  pickNextFeynmanDrill,
  requestControlledHoliday,
  requestTargetedPass,
  runAntiDriftRedflagCheck,
  runMicroStepBreaker,
  runNightlyAutoReview,
} from './daily_os_toolkit.js'

const clip = (v, max = 160) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max)

export function createCompanyRoutes({
  readState,
  writeJson,
  stateFile,
  record,
  home,
  zoneOr,
  config,
  loadHorizons,
  onSyncCards,
  onSyncStele,
  onCreditRetroTime,
  loadBankQuestions,
  readLegacyFunBalance,
} = {}) {
  const loadDag = (now = Date.now()) => cleanDagState(readState(stateFile('dag-board.json'), null), now)
  const saveDag = (st) => writeJson(stateFile('dag-board.json'), st)

  const loadSelfOs = (now = Date.now()) => cleanSelfOsState(readState(stateFile('self-os.json'), null), now)
  const saveSelfOs = (st) => writeJson(stateFile('self-os.json'), st)

  const loadEbbinghaus = (now = Date.now()) => cleanEbbinghausState(readState(stateFile('ebbinghaus-store.json'), null), now)
  const saveEbbinghaus = (st) => writeJson(stateFile('ebbinghaus-store.json'), st)

  const loadDailyCapture = (now = Date.now()) => cleanDailyCaptureState(readState(stateFile('daily-capture.json'), null), now)
  const saveDailyCapture = (st) => writeJson(stateFile('daily-capture.json'), st)

  const hasPolicyFile = () => Boolean(readState(stateFile('policy-state.json'), null))
  const loadPolicy = (now = Date.now()) => {
    const raw = readState(stateFile('policy-state.json'), null)
    if (!raw) {
      return { ...defaultPolicyState(now), invincibleBrick: false }
    }
    return cleanPolicyState(raw, now)
  }
  const savePolicy = (st) => writeJson(stateFile('policy-state.json'), st)

  const loadRewardState = (now = Date.now(), tz = 'Asia/Shanghai') => {
    const raw = readState(stateFile('reward-pool.json'), null) || {}
    const today = dayString(now, tz)
    const verifiedDays = raw.verifiedDays && typeof raw.verifiedDays === 'object' ? raw.verifiedDays : {}
    return {
      v: 1,
      balanceMinutes: Math.max(0, Math.round(Number(raw.balanceMinutes) || 0)),
      activePassUntil: Math.max(0, Number(raw.activePassUntil) || 0),
      mainlineVerifiedToday: Boolean(verifiedDays[today]),
      verifiedDays,
      patinaLogs: Array.isArray(raw.patinaLogs) ? raw.patinaLogs.slice(-60) : [],
      deepTutorReceipts: Array.isArray(raw.deepTutorReceipts) ? raw.deepTutorReceipts.slice(-60) : [],
    }
  }
  const saveRewardState = (st) => writeJson(stateFile('reward-pool.json'), st)

  function activeJitLeaseView(now = Date.now()) {
    const dag = loadDag(now)
    const rs = dag.runState
    if (!rs.activeTaskId || !rs.leaseUntilMs || rs.leaseUntilMs <= now) return null
    const t = dag.tasks.find((x) => x.id === rs.activeTaskId)
    return {
      active: true,
      taskId: rs.activeTaskId,
      topic: t?.title || '步骤推进',
      allow: rs.allowApps || [],
      until: rs.leaseUntilMs,
      why: `点对点 JIT 白名单（${t?.title || 'DAG 步骤'} · 仅放行声明工具）`,
    }
  }

  function activeBrickView(now = Date.now()) {
    const policy = loadPolicy(now)
    const rw = loadRewardState(now, zoneOr(config?.timeZone))
    return {
      invincibleBrick: hasPolicyFile() ? Boolean(policy.invincibleBrick) : false,
      earnedRewardUntil: rw.activePassUntil > now ? rw.activePassUntil : 0,
      balanceMinutes: rw.balanceMinutes,
      mainlineVerifiedToday: rw.mainlineVerifiedToday,
    }
  }

  function dagRoute(body = {}) {
    const b = body && typeof body === 'object' ? body : {}
    const now = Number(b.now) || Date.now()
    const tz = zoneOr(b.timeZone || config?.timeZone)
    const action = String(b.action || 'list').trim()
    let st = loadDag(now)

    if (action === 'list' || action === 'status') {
      const board = evaluateDagBoard(st, { now, tz })
      return { v: 1, ok: true, board, jitLease: activeJitLeaseView(now), rewardPool: loadRewardState(now, tz) }
    }
    if (action === 'upsert_folder') {
      if (!b.id && b.forceOverride !== true) {
        const wip = checkCfoWipGate({
          horizons: loadHorizons?.() || {},
          dagBoard: evaluateDagBoard(st, { now, tz }),
          lifeRiskDesk: loadSelfOs(now).lifeRiskDesk,
          track: b.track || 'primary',
          kind: 'cycle',
        })
        if (!wip.ok) return { v: 1, ok: false, error: wip.message, code: wip.code }
      }
      const res = upsertDagFolder(st, b, now)
      if (res.ok) saveDag(res.state)
      return { v: 1, ...res, board: evaluateDagBoard(res.state, { now, tz }) }
    }
    if (action === 'upsert_task') {
      let folderId = clip(b.folderId, 60)
      if (!folderId) {
        folderId = st.folders.find((f) => !f.archived)?.id || ''
        if (!folderId) {
          const defFolder = upsertDagFolder(st, { name: '今日主线推进', track: 'primary' }, now)
          if (defFolder.ok) {
            st = defFolder.state
            saveDag(st)
            folderId = defFolder.folder.id
          }
        }
      }
      const res = upsertDagTask(st, { ...b, folderId }, now)
      if (res.ok) saveDag(res.state)
      return { v: 1, ...res, board: evaluateDagBoard(res.state, { now, tz }) }
    }
    if (action === 'add_edge') {
      const res = addDagEdge(st, b.beforeId, b.afterId, now)
      if (res.ok) saveDag(res.state)
      return { v: 1, ...res, board: evaluateDagBoard(res.state, { now, tz }) }
    }
    if (action === 'remove_edge') {
      const res = removeDagEdge(st, b.beforeId, b.afterId, now)
      saveDag(res.state)
      return { v: 1, ...res, board: evaluateDagBoard(res.state, { now, tz }) }
    }
    if (action === 'clone_template') {
      const res = cloneFolderTemplate(st, b.folderId, b.newName, now)
      if (res.ok) saveDag(res.state)
      return { v: 1, ...res, board: evaluateDagBoard(res.state, { now, tz }) }
    }
    if (action === 'import_playbook') {
      const wip = b.skipWipGate ? { ok: true } : checkCfoWipGate({
        horizons: loadHorizons?.() || {},
        dagBoard: evaluateDagBoard(st, { now, tz }),
        lifeRiskDesk: loadSelfOs(now).lifeRiskDesk,
        track: b.track || 'primary',
        kind: 'cycle',
      })
      if (!wip.ok) return { v: 1, ok: false, error: wip.message, code: wip.code }
      const res = importGeminiPlaybookIntoDag(st, b.rawText || b.playbook || '', { track: b.track || 'primary', now })
      if (res.ok) {
        saveDag(res.state)
        record?.({ state: 'dag-playbook-import', at: now, folderId: res.folder.id, steps: res.tasks.length })
      }
      return { v: 1, ...res, board: evaluateDagBoard(res.state, { now, tz }) }
    }
    if (action === 'start_step_lease') {
      const res = startDagRunDock(st, {
        taskId: b.taskId,
        allowApps: b.allowApps,
        leaseMinutes: b.leaseMinutes,
        now,
        tz,
      })
      if (res.ok) {
        saveDag(res.state)
        record?.({ state: 'jit-lease-start', at: now, taskId: res.activeTask.id, minutes: res.leaseMinutes, allowApps: res.allowApps })
      }
      return { v: 1, ...res, board: evaluateDagBoard(res.state, { now, tz }), jitLease: activeJitLeaseView(now) }
    }
    if (action === 'pause_run' || action === 'resume_run' || action === 'stop_run') {
      const act = action === 'pause_run' ? 'pause' : (action === 'resume_run' ? 'resume' : 'stop')
      const res = pauseOrStopDagRunDock(st, { action: act, breakpoint: b.breakpoint, now })
      saveDag(res.state)
      return { v: 1, ...res, board: evaluateDagBoard(res.state, { now, tz }), jitLease: activeJitLeaseView(now) }
    }
    if (action === 'complete_verified' || action === 'drop_task') {
      const isDrop = action === 'drop_task' || b.dropped === true
      if (!isDrop && b.skipVerify !== true) {
        const chk = validateStepSubmission({
          text: b.evidenceSummary || b.summary || b.breakpoint,
          rootCauseChoice: b.rootCauseChoice,
          voiceTranscript: b.voiceTranscript,
          attachmentRef: b.attachmentRef,
          flawPassed: b.flawPassed,
          deepTutorReceipt: b.deepTutorReceipt,
          minChars: Number(b.minChars) || 8,
        })
        if (!chk.ok) return { v: 1, ok: false, error: chk.message, code: chk.code }
      }
      const res = completeDagTaskVerified(st, {
        taskId: b.taskId,
        dropped: isDrop,
        evidenceSummary: b.evidenceSummary || b.summary || '',
        breakpoint: b.breakpoint || '',
        spentMinutes: b.spentMinutes || 0,
        now,
        tz,
      })
      if (!res.ok) return { v: 1, ...res }
      saveDag(res.state)

      let grantedReward = res.rewardMinutes || 0
      if (!isDrop) {
        const rw = loadRewardState(now, tz)
        const board = evaluateDagBoard(res.state, { now, tz })
        const ledger = readLedger?.(home(), 300) || []
        const pnl = computeTimePnL({ dagBoard: board, ledgerEntries: ledger, patinaLogs: rw.patinaLogs, deepTutorReceipts: rw.deepTutorReceipts, now, tz })
        const drift = reconcileDrift({ pnl7d: pnl, dagBoard: board, now })
        const mult = (res.task.track === 'primary' || res.task.track === 'risk_desk') ? drift.mainlineStepMultiplier : 1.0
        grantedReward = Math.round(grantedReward * mult)
        rw.balanceMinutes += grantedReward
        rw.verifiedDays[dayString(now, tz)] = true
        saveRewardState(rw)
        record?.({
          state: 'dag-verified-pass',
          at: now,
          taskId: res.task.id,
          track: res.task.track,
          minutes: Number(b.spentMinutes) || res.task.leaseMinutes || 15,
          rewardGranted: grantedReward,
        })
      } else {
        record?.({ state: 'dag-task-dropped', at: now, taskId: res.task.id })
      }
      return {
        v: 1,
        ...res,
        rewardGranted: grantedReward,
        rewardPool: loadRewardState(now, tz),
        board: evaluateDagBoard(res.state, { now, tz }),
      }
    }
    if (action === 'inspirations_add') {
      const txt = clip(b.text, 400)
      if (!txt) return { v: 1, ok: false, error: '杂念内容不能为空' }
      const item = {
        id: `insp-${now.toString(36).slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`,
        text: txt,
        folderId: clip(b.folderId, 60),
        sourceTaskId: clip(b.sourceTaskId, 64),
        status: 'pending',
        deployedTaskId: '',
        createdAt: now,
        updatedAt: now,
      }
      st = cleanDagState({ ...st, inspirations: [item, ...st.inspirations].slice(0, 120), updatedAt: now }, now)
      saveDag(st)
      return { v: 1, ok: true, item, board: evaluateDagBoard(st, { now, tz }) }
    }
    if (action === 'inspirations_deploy') {
      const insp = st.inspirations.find((x) => x.id === String(b.id || ''))
      if (!insp) return { v: 1, ok: false, error: '杂念条目不存在' }
      const up = upsertDagTask(st, {
        folderId: b.folderId || insp.folderId || (st.folders[0]?.id || ''),
        title: b.title || insp.text.slice(0, 80),
        description: insp.text,
        layer: 'trial',
        hillPhase: 'uphill',
      }, now)
      if (!up.ok) return { v: 1, ...up }
      const inspirations = up.state.inspirations.map((x) => (x.id === insp.id ? { ...x, status: 'deployed', deployedTaskId: up.task.id, updatedAt: now } : x))
      const next = cleanDagState({ ...up.state, inspirations, updatedAt: now }, now)
      saveDag(next)
      return { v: 1, ok: true, task: up.task, board: evaluateDagBoard(next, { now, tz }) }
    }
    if (action === 'inspirations_discard') {
      const inspirations = st.inspirations.map((x) => (x.id === String(b.id || '') ? { ...x, status: 'discarded', updatedAt: now } : x))
      st = cleanDagState({ ...st, inspirations, updatedAt: now }, now)
      saveDag(st)
      return { v: 1, ok: true, board: evaluateDagBoard(st, { now, tz }) }
    }
    return { v: 1, ok: false, error: `unknown dag action: ${action}` }
  }

  function selfOsRoute(body = {}) {
    const b = body && typeof body === 'object' ? body : {}
    const now = Number(b.now) || Date.now()
    const tz = zoneOr(b.timeZone || config?.timeZone)
    const action = String(b.action || 'snapshot').trim()
    const st = loadSelfOs(now)

    if (action === 'snapshot' || action === 'status') {
      return { v: 1, ok: true, selfOs: st, radarCatalog: BIWEEKLY_RADAR_ITEMS }
    }
    if (action === 'workspace_config') {
      const res = applyWorkspaceConfig(st, b, now)
      saveSelfOs(res.state)
      return { v: 1, ...res, selfOs: res.state }
    }
    if (action.startsWith('practice_')) {
      const kind = action === 'practice_upsert'
        ? String(b.entityType || b.kind || 'domain')
        : action.replace('practice_', '')
      const res = upsertPracticeEntity(st, kind, b, now)
      if (res.ok) saveSelfOs(res.state)
      return { v: 1, ...res, selfOs: res.state }
    }
    if (action === 'habit_upsert') {
      const res = upsertHabit(st, b, now)
      if (res.ok) saveSelfOs(res.state)
      return { v: 1, ...res, selfOs: res.state }
    }
    if (action === 'habit_checkin') {
      const res = checkinHabit(st, { habitId: b.habitId, day: b.day, value: b.value, now, tz })
      if (res.ok) saveSelfOs(res.state)
      return { v: 1, ...res, selfOs: res.state }
    }
    if (action === 'journal_add' || action === 'metrics_set') {
      const res = addJournalOrMetric(st, {
        type: action === 'metrics_set' ? 'metrics' : 'journal',
        text: b.text || b.note,
        energy: b.energy,
        focus: b.focus,
        body: b.body,
        day: b.day,
        now,
        tz,
      })
      if (res.ok) saveSelfOs(res.state)
      return { v: 1, ...res, selfOs: res.state }
    }
    if (action === 'important_day_upsert') {
      const res = upsertImportantDay(st, b, now)
      if (res.ok) saveSelfOs(res.state)
      return { v: 1, ...res, selfOs: res.state }
    }
    if (action === 'achievement_add') {
      const res = addAchievement(st, b, now, tz)
      if (res.ok) {
        saveSelfOs(res.state)
        if (b.engraveToWanshiming === true && typeof onSyncStele === 'function') {
          onSyncStele(res.stelePayload)
        }
      }
      return { v: 1, ...res, selfOs: res.state }
    }
    if (action === 'prep_toggle' || action === 'prep_reset') {
      const res = togglePrepItem(st, { checklistId: b.checklistId, itemId: b.itemId, resetAll: action === 'prep_reset', now })
      saveSelfOs(res.state)
      return { v: 1, ...res, selfOs: res.state }
    }
    if (action === 'prep_upsert') {
      const res = upsertPrepChecklist(st, {
        checklistId: b.checklistId,
        title: b.title,
        addItemLabel: b.addItemLabel,
        removeItemId: b.removeItemId,
        items: b.items,
        now,
      })
      if (res.ok) saveSelfOs(res.state)
      return { v: 1, ...res, selfOs: res.state }
    }
    if (action === 'risk_radar_scan') {
      const res = scanLifeRiskRadar(st, { pickedIds: b.pickedIds, now })
      saveSelfOs(res.state)
      return { v: 1, ...res, selfOs: res.state }
    }
    if (action === 'risk_export_dag') {
      const risk = st.lifeRiskDesk.risks.find((r) => r.id === String(b.riskId || ''))
      const playbook = buildRiskDefusalPlaybookText(risk?.title || b.title || '母亲社保核查', risk?.estimatedLossYuan || 30000)
      const dag = loadDag(now)
      const imp = importGeminiPlaybookIntoDag(dag, playbook, { track: 'risk_desk', now })
      if (!imp.ok) return { v: 1, ok: false, error: imp.error }
      saveDag(imp.state)
      if (risk) {
        const nextRisks = st.lifeRiskDesk.risks.map((r) => (r.id === risk.id ? { ...r, linkedFolderId: imp.folder.id, updatedAt: now } : r))
        saveSelfOs({ ...st, lifeRiskDesk: { ...st.lifeRiskDesk, risks: nextRisks }, updatedAt: now })
      }
      return { v: 1, ok: true, folder: imp.folder, tasks: imp.tasks, board: evaluateDagBoard(imp.state, { now, tz }) }
    }
    return { v: 1, ok: false, error: `unknown self-os action: ${action}` }
  }

  function companyRoute(body = {}) {
    const b = body && typeof body === 'object' ? body : {}
    const now = Number(b.now) || Date.now()
    const tz = zoneOr(b.timeZone || config?.timeZone)
    const action = String(b.action || 'overview').trim()

    const dag = evaluateDagBoard(loadDag(now), { now, tz })
    const selfOs = loadSelfOs(now)
    const rw = loadRewardState(now, tz)
    const ledger = readLedger?.(home(), 400) || []
    let policy = loadPolicy(now)

    const pnl7d = computeTimePnL({
      dagBoard: dag,
      practiceSessions: selfOs.practice.sessions,
      ledgerEntries: ledger,
      patinaLogs: rw.patinaLogs,
      deepTutorReceipts: rw.deepTutorReceipts,
      now,
      tz,
    })
    const drift = reconcileDrift({ pnl7d, dagBoard: dag, now })
    const campaigns = evaluateShapeUpCampaigns(dag, { now, tz })
    const deepTutorOnline = rw.deepTutorReceipts.some((r) => now - (Number(r.at) || 0) < 30 * 60_000)

    if (action === 'overview' || action === 'status') {
      const curSkills = curateSkillsLifecycle(policy, { now })
      const wd = checkRollbackWatchdog(curSkills.state, {
        currentPassRate: pnl7d.totals.verifiedDone > 0 ? 1.0 : 0.4,
        now,
      })
      if (wd.triggered) savePolicy(wd.state)
      policy = wd.state
      const alerts = wd.triggered ? [wd.reason] : []
      return {
        v: 1,
        ok: true,
        caps: CFO_WIP_CAPS,
        pnl7d,
        drift,
        campaigns,
        botBoard: buildBotBoard({ dagBoard: dag, pnl7d, drift, policyAlerts: alerts, deepTutorOnline, now }),
        policy,
        rewardPool: rw,
        watchdogAlert: wd.triggered ? wd.reason : '',
      }
    }
    if (action === 'weekly_boardroom') {
      return {
        v: 1,
        ok: true,
        boardroom: buildWeeklyBoardroom({ pnl7d, drift, campaigns, policyStatus: policy, now }),
      }
    }
    if (action === 'boardroom_decide') {
      const folderId = clip(b.folderId, 60)
      const decision = String(b.decision || 'continue')
      const rawDag = loadDag(now)
      if (folderId && decision === 'circuit_break') {
        const folders = rawDag.folders.map((f) => (f.id === folderId ? { ...f, archived: true, updatedAt: now } : f))
        saveDag(cleanDagState({ ...rawDag, folders, updatedAt: now }, now))
      } else if (folderId && decision === 'archive_stele') {
        const f = rawDag.folders.find((x) => x.id === folderId)
        const folders = rawDag.folders.map((x) => (x.id === folderId ? { ...x, archived: true, updatedAt: now } : x))
        saveDag(cleanDagState({ ...rawDag, folders, updatedAt: now }, now))
        if (f && typeof onSyncStele === 'function') {
          onSyncStele({
            title: `战役结项：${f.name}`,
            stage: '破局结项',
            category: '战役',
            body: clip(b.note || `经由公司经营董事会正式结项归档「${f.name}」`, 260),
            echo: '以真交付收官，不留僵尸悬账。',
            starred: true,
          })
        }
      }
      record?.({ state: 'boardroom-decision', at: now, folderId, decision })
      return { v: 1, ok: true, decision, folderId }
    }
    if (action === 'policy_mutate') {
      const base = hasPolicyFile() ? policy : { ...defaultPolicyState(now), invincibleBrick: policy.invincibleBrick }
      const res = mutatePolicy(base, {
        dailyFloorMinutes: b.dailyFloorMinutes,
        popupCooldownMinutes: b.popupCooldownMinutes,
        invincibleBrick: b.invincibleBrick,
        actor: b.actor || 'user',
        reason: b.reason,
        emergencyOverride: b.emergencyOverride === true,
        baselinePassRate: b.baselinePassRate ?? 0.7,
        now,
        tz,
      })
      savePolicy(res.state)
      return { v: 1, ...res }
    }
    if (action === 'policy_adaptive_tick') {
      const res = evaluateAdaptivePolicy(policy, {
        consecutiveMissDays: b.consecutiveMissDays || 0,
        consecutivePassDays: b.consecutivePassDays || 0,
        now,
      })
      if (res.mutation) savePolicy(res.state)
      return { v: 1, ...res }
    }
    if (action === 'skills_manage') {
      const res = updateSkillEntry(policy, {
        skillId: b.skillId,
        action: b.skillAction || 'touch',
        name: b.name,
        summary: b.summary,
        pinned: b.pinned,
        locked: b.locked,
        by: b.by || 'user',
        targetRev: b.targetRev,
        now,
      })
      if (res.ok) savePolicy(res.state)
      return { v: 1, ...res }
    }
    if (action === 'card_lint') {
      const existing = typeof loadBankQuestions === 'function' ? loadBankQuestions() : []
      if (Array.isArray(b.cards)) {
        return { v: 1, ok: true, ...lintBatch(b.cards, existing) }
      }
      return { v: 1, ok: true, ...lintCard(b.card || b, existing) }
    }
    return { v: 1, ok: false, error: `unknown company action: ${action}` }
  }

  function jitLeaseRoute(body = {}) {
    const b = body && typeof body === 'object' ? body : {}
    const now = Number(b.now) || Date.now()
    const tz = zoneOr(b.timeZone || config?.timeZone)
    const action = String(b.action || 'status').trim()

    if (action === 'status') {
      return {
        v: 1,
        ok: true,
        jitLease: activeJitLeaseView(now),
        brick: activeBrickView(now),
        rewardPool: loadRewardState(now, tz),
      }
    }
    if (action === 'toggle_brick') {
      const cur = loadPolicy(now)
      const res = mutatePolicy(cur, {
        actor: b.actor || 'user',
        invincibleBrick: b.enabled !== undefined ? Boolean(b.enabled) : !cur.invincibleBrick,
        emergencyOverride: Boolean(b.enabled !== false || b.emergencyOverride),
        reason: b.reason || '切换默认近变砖底态',
        now,
        tz,
      })
      savePolicy(res.state)
      return { v: 1, ...res, brick: activeBrickView(now) }
    }
    if (action === 'redeem_reward') {
      const rw = loadRewardState(now, tz)
      const evalRes = evaluateDualPoolUnlock({
        mainlineVerifiedToday: rw.mainlineVerifiedToday || b.mainlineVerifiedToday === true,
        requestedMinutes: b.minutes || 15,
        poolBalanceMinutes: rw.balanceMinutes,
      })
      if (!evalRes.ok) return { v: 1, ...evalRes, rewardPool: rw }
      rw.balanceMinutes = Math.max(0, rw.balanceMinutes - evalRes.grantMinutes)
      rw.activePassUntil = now + evalRes.grantMinutes * 60_000
      saveRewardState(rw)
      record?.({ state: 'reward-pool-redeem', at: now, minutes: evalRes.grantMinutes, capped: evalRes.cappedByDualPool })
      return { v: 1, ...evalRes, activePassUntil: rw.activePassUntil, rewardPool: rw }
    }
    return { v: 1, ok: false, error: `unknown jit-lease action: ${action}` }
  }

  function deepTutorReceiptRoute(body = {}) {
    const b = body && typeof body === 'object' ? body : {}
    const now = Number(b.now) || Date.now()
    const tz = zoneOr(b.timeZone || config?.timeZone)
    const receipt = {
      id: clip(b.id, 64) || `dt-${now.toString(36)}`,
      status: b.status === 'pc_unknown' ? 'pc_unknown' : 'online',
      focusMinutes: Math.max(0, Math.round(Number(b.focusMinutes) || 0)),
      score: Math.max(0, Math.min(100, Math.round(Number(b.score) || 0))),
      passed: b.passed === true,
      dagTaskId: clip(b.dagTaskId, 64),
      weakTopics: Array.isArray(b.weakTopics) ? b.weakTopics.slice(0, 12) : [],
      at: now,
    }
    if (receipt.status === 'pc_unknown') {
      return { v: 1, ok: true, status: 'pc_unknown', ignoredPenalty: true }
    }
    const rw = loadRewardState(now, tz)
    rw.deepTutorReceipts = [...rw.deepTutorReceipts, receipt].slice(-60)

    let completedTask = null
    if (receipt.passed && receipt.dagTaskId) {
      const res = completeDagTaskVerified(loadDag(now), {
        taskId: receipt.dagTaskId,
        evidenceSummary: `DeepTutor 验卷通过 (${receipt.score}分 · ${receipt.focusMinutes}m)`,
        spentMinutes: receipt.focusMinutes,
        now,
        tz,
      })
      if (res.ok) {
        saveDag(res.state)
        completedTask = res.task
        rw.balanceMinutes += res.rewardMinutes || 20
        rw.verifiedDays[dayString(now, tz)] = true
      }
    }
    saveRewardState(rw)

    let cardsIngest = { accepted: [], rejected: [] }
    if (Array.isArray(b.distilledCards) && b.distilledCards.length) {
      const existing = typeof loadBankQuestions === 'function' ? loadBankQuestions() : []
      cardsIngest = lintBatch(b.distilledCards, existing)
      if (cardsIngest.accepted.length && typeof onSyncCards === 'function') {
        onSyncCards(cardsIngest.accepted)
      }
    }
    record?.({
      state: 'deeptutor-receipt',
      at: now,
      passed: receipt.passed,
      score: receipt.score,
      minutes: receipt.focusMinutes,
      cardsAccepted: cardsIngest.accepted.length,
    })
    return {
      v: 1,
      ok: true,
      receipt,
      completedTask,
      cardsAccepted: cardsIngest.accepted.length,
      cardsRejected: cardsIngest.rejected.length,
      rewardPool: rw,
    }
  }

  function pcPatinaRoute(body = {}) {
    const b = body && typeof body === 'object' ? body : {}
    const now = Number(b.now) || Date.now()
    const tz = zoneOr(b.timeZone || config?.timeZone)
    if (b.status === 'pc_unknown') {
      return { v: 1, ok: true, status: 'pc_unknown', ignoredPenalty: true }
    }
    const entry = {
      day: clip(b.day, 16) || dayString(now, tz),
      primaryMinutes: Math.max(0, Math.round(Number(b.primaryMinutes) || 0)),
      secondaryMinutes: Math.max(0, Math.round(Number(b.secondaryMinutes) || 0)),
      entertainmentMinutes: Math.max(0, Math.round(Number(b.entertainmentMinutes) || 0)),
      audioActiveMinutes: Math.max(0, Math.round(Number(b.audioActiveMinutes) || 0)),
      at: now,
    }
    const rw = loadRewardState(now, tz)
    rw.patinaLogs = [...rw.patinaLogs.filter((p) => p.day !== entry.day), entry].slice(-60)
    saveRewardState(rw)
    record?.({ state: 'pc-patina-sync', at: now, ...entry })
    return { v: 1, ok: true, entry }
  }

  const loadToolkit = (now = Date.now()) => cleanToolkitState(readState(stateFile('toolkit-state.json'), null), now)
  const saveToolkit = (st) => writeJson(stateFile('toolkit-state.json'), st)

  function toolkitRoute(body = {}) {
    const b = body && typeof body === 'object' ? body : {}
    const now = Number(b.now) || Date.now()
    const tz = zoneOr(b.timeZone || config?.timeZone)
    const action = String(b.action || 'catalog').trim()
    let tk = loadToolkit(now)

    if (action === 'catalog' || action === 'overview' || action === 'status') {
      const dag = evaluateDagBoard(loadDag(now), { now, tz })
      const selfOs = loadSelfOs(now)
      const ledger = readLedger?.(home(), 300) || []
      return {
        v: 1,
        ok: true,
        capabilities: TOOLKIT_CAPABILITIES,
        checklistTemplates: BUILTIN_CHECKLIST_TEMPLATES,
        holidayStatus: evaluateHolidayStatus(tk, { now, tz }),
        chronotype: computeEnergyChronotype({ ledgerEntries: ledger, selfOs, tz, now }),
        deadlinePlan: computeDeadlineBackwardsPlan({ dagBoard: dag, selfOs, now, tz }),
        nextFeynman: pickNextFeynmanDrill(tk, { now }),
        proactiveQueue: tk.proactiveQueue.filter((q) => !q.ackAt).slice(-8),
        recentRedflags: tk.redflagChecks.slice(-5).reverse(),
        lastBriefing: tk.briefings.at(-1) || null,
      }
    }
    if (action === 'morning_boot_brief') {
      const ledger = readLedger?.(home(), 300) || []
      const res = buildMorningBriefAndSchedule({
        dagRaw: loadDag(now),
        selfOsRaw: loadSelfOs(now),
        toolkitRaw: tk,
        ledgerEntries: ledger,
        applyToDag: b.applyToDag === true,
        now,
        tz,
      })
      if (b.applyToDag === true) {
        saveDag(res.dagState)
        saveSelfOs(res.selfOsState)
      }
      saveToolkit(res.toolkitState)
      return { v: 1, ...res, dagState: undefined, selfOsState: undefined, toolkitState: undefined }
    }
    if (action === 'micro_step_breaker') {
      const res = runMicroStepBreaker(loadDag(now), {
        taskId: b.taskId,
        title: b.title,
        folderId: b.folderId,
        allowApps: b.allowApps,
        now,
        tz,
      })
      if (res.ok) saveDag(res.state)
      return { v: 1, ...res, state: undefined }
    }
    if (action === 'energy_chronotype_map') {
      const ledger = readLedger?.(home(), 400) || []
      const chronotype = computeEnergyChronotype({ ledgerEntries: ledger, selfOs: loadSelfOs(now), tz, now })
      return { v: 1, ok: true, chronotype }
    }
    if (action === 'feynman_micro_drill') {
      const ebSt = loadEbbinghaus(now)
      if (b.answer || b.feedback) {
        if (String(b.cardId || '').startsWith('eb-')) {
          const fb = b.feedback || (Number(b.grade) === 1 ? 'forgotten' : (Number(b.grade) === 2 ? 'fuzzy' : 'remembered'))
          const r = reviewEbbinghausItem(ebSt, { id: b.cardId, feedback: fb, answer: b.answer }, now)
          if (!r.ok) return { v: 1, ...r, state: undefined }
          saveEbbinghaus(r.state)
          const rw = loadRewardState(now, tz)
          rw.balanceMinutes += r.rewardEarned || 0
          saveRewardState(rw)
          record?.({ state: 'feynman-drill-pass', at: now, cardId: r.item.id, rewardEarned: r.rewardEarned, feedback: r.feedback })
          return { v: 1, ok: true, ebbinghaus: true, item: r.item, feedback: r.feedback, rewardEarned: r.rewardEarned, rewardPool: rw }
        }
        const res = gradeFeynmanDrill(tk, { cardId: b.cardId, answer: b.answer, grade: b.grade, now })
        if (!res.ok) return { v: 1, ...res, state: undefined }
        saveToolkit(res.state)
        const rw = loadRewardState(now, tz)
        rw.balanceMinutes += res.rewardEarned || 0
        saveRewardState(rw)
        record?.({ state: 'feynman-drill-pass', at: now, cardId: res.card.id, rewardEarned: res.rewardEarned })
        return { v: 1, ...res, rewardPool: rw, state: undefined }
      }
      const ebListed = listEbbinghausItems(ebSt, { now, tz })
      const topDue = ebListed.dueQueue.find((x) => x.dueNow) || ebListed.dueQueue[0]
      if (topDue) {
        return {
          v: 1,
          ok: true,
          ebbinghaus: true,
          card: { id: topDue.id, prompt: topDue.title, keyPoint: topDue.content, tags: topDue.tags, stageLabel: topDue.stageLabel },
          dueCount: ebListed.dueNowCount,
          total: ebListed.total,
        }
      }
      return { v: 1, ...pickNextFeynmanDrill(tk, { now }) }
    }
    if (action === 'anti_drift_redflag_check') {
      const res = runAntiDriftRedflagCheck(tk, {
        topic: b.topic || b.title,
        estimatedHours: b.estimatedHours,
        estimatedCostYuan: b.estimatedCostYuan,
        prepaidPrivateChat: b.prepaidPrivateChat === true,
        unrelatedToMainline: b.unrelatedToMainline === true,
        dagBoard: evaluateDagBoard(loadDag(now), { now, tz }),
        now,
      })
      if (res.ok) saveToolkit(res.state)
      return { v: 1, ...res, state: undefined }
    }
    if (action === 'context_checklist_runner') {
      const tpl = BUILTIN_CHECKLIST_TEMPLATES.find((t) => t.id === b.templateId) || BUILTIN_CHECKLIST_TEMPLATES[0]
      if (b.importToSelfOs === true) {
        const s = loadSelfOs(now)
        const exist = s.prepChecklists.some((c) => c.id === tpl.id)
        if (!exist) {
          const next = {
            ...s,
            prepChecklists: [
              ...s.prepChecklists,
              {
                id: tpl.id,
                title: tpl.title,
                items: tpl.items.map((lbl, idx) => ({ id: `${tpl.id}-${idx + 1}`, label: lbl, done: false })),
              },
            ],
            updatedAt: now,
          }
          saveSelfOs(next)
        }
        return { v: 1, ok: true, template: tpl, imported: !exist, selfOs: loadSelfOs(now) }
      }
      return { v: 1, ok: true, templates: BUILTIN_CHECKLIST_TEMPLATES, template: tpl }
    }
    if (action === 'habit_streak_shield') {
      if (b.habitId) {
        return selfOsRoute({ action: 'habit_checkin', habitId: b.habitId, value: b.value ?? true, day: b.day, now })
      }
      if (b.title) {
        return selfOsRoute({ ...b, action: 'habit_upsert', now })
      }
      return { v: 1, ok: true, habits: loadSelfOs(now).habits }
    }
    if (action === 'life_risk_defuser') {
      if (b.riskId) return selfOsRoute({ action: 'risk_export_dag', riskId: b.riskId, title: b.title, now })
      if (Array.isArray(b.pickedIds)) return selfOsRoute({ action: 'risk_radar_scan', pickedIds: b.pickedIds, now })
      return { v: 1, ok: true, lifeRiskDesk: loadSelfOs(now).lifeRiskDesk, radarCatalog: BIWEEKLY_RADAR_ITEMS }
    }
    if (action === 'inspiration_triage_inbox') {
      if (b.deployId) return dagRoute({ action: 'inspirations_deploy', id: b.deployId, folderId: b.folderId, now })
      if (b.discardId) return dagRoute({ action: 'inspirations_discard', id: b.discardId, now })
      if (b.text) return dagRoute({ action: 'inspirations_add', text: b.text, now })
      return { v: 1, ok: true, inspirations: loadDag(now).inspirations || [] }
    }
    if (action === 'controlled_holiday_valve' || action === 'holiday_request') {
      if (b.subAction === 'end' || b.end === true) {
        const res = endControlledHoliday(tk, { now, tz })
        saveToolkit(res.state)
        record?.({ state: 'holiday-end', at: now })
        return { v: 1, ...res, state: undefined }
      }
      if (b.kind && (b.reason || b.subAction === 'request')) {
        const res = requestControlledHoliday(tk, { kind: b.kind, reason: b.reason, now, tz })
        if (!res.ok) return { v: 1, ...res, state: undefined }
        saveToolkit(res.state)
        record?.({ state: 'holiday-start', at: now, kind: b.kind, untilAt: res.active?.untilAt, reason: clip(b.reason, 120) })
        return { v: 1, ...res, state: undefined }
      }
      return { v: 1, ok: true, ...evaluateHolidayStatus(tk, { now, tz }) }
    }
    if (action === 'targeted_pass' || action === 'request_targeted_pass') {
      const res = requestTargetedPass(tk, {
        app: b.app || b.packageName || b.target || '',
        label: b.label || '',
        minutes: b.minutes ?? 15,
        reason: b.reason || '',
        installedApps: Array.isArray(b.installedApps) ? b.installedApps : [],
        now,
        tz,
      })
      if (!res.ok) return { v: 1, ...res, state: undefined }
      saveToolkit(res.state)
      record?.({
        state: 'targeted-pass-grant',
        at: now,
        pkg: res.pass.pkg,
        label: res.pass.label,
        minutes: res.pass.minutes,
        untilAt: res.pass.untilAt,
        reason: res.pass.reason,
      })
      return { v: 1, ...res, state: undefined }
    }
    if (action === 'nightly_auto_review') {
      const ledger = readLedger?.(home(), 400) || []
      const res = runNightlyAutoReview({
        dagRaw: loadDag(now),
        selfOsRaw: loadSelfOs(now),
        ledgerEntries: ledger,
        reflection: b.reflection || b.text || '',
        now,
        tz,
      })
      saveDag(res.dagState)
      saveSelfOs(res.selfOsState)
      return { v: 1, ...res, dagState: undefined, selfOsState: undefined }
    }
    if (action === 'deadline_backwards_planner') {
      const dag = evaluateDagBoard(loadDag(now), { now, tz })
      const selfOs = loadSelfOs(now)
      return { v: 1, ok: true, ...computeDeadlineBackwardsPlan({ dagBoard: dag, selfOs, now, tz }) }
    }
    if (action === 'proactive_brief_push') {
      const item = {
        id: `pb-${now.toString(36).slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`,
        speaker: clip(b.speaker || '🐋 大鱼·鲸澜', 40),
        headline: clip(b.headline || '主动调度汇报', 80),
        body: clip(b.body || b.text || '', 360),
        nextStepTitle: clip(b.nextStepTitle || '', 90),
        nextStepTaskId: clip(b.nextStepTaskId || '', 64),
        mandatory: b.mandatory === true,
        suggestLive: b.suggestLive === true,
        liveTopic: clip(b.liveTopic || b.nextStepTitle || b.headline || '主线破冰讨论', 80),
        createdAt: now,
        ackAt: 0,
      }
      if (!item.body && !item.headline) return { v: 1, ok: false, error: '汇报内容不能为空' }
      tk = cleanToolkitState({ ...tk, proactiveQueue: [...tk.proactiveQueue, item].slice(-40), updatedAt: now }, now)
      saveToolkit(tk)
      return { v: 1, ok: true, brief: item, proactiveQueue: tk.proactiveQueue.filter((q) => !q.ackAt).slice(-8) }
    }
    if (action === 'proactive_brief_ack' || action === 'ack_proactive_brief') {
      const bid = clip(b.id, 64)
      const nextQueue = tk.proactiveQueue.map((q) => (q.id === bid || !bid ? { ...q, ackAt: now } : q))
      tk = cleanToolkitState({ ...tk, proactiveQueue: nextQueue, updatedAt: now }, now)
      saveToolkit(tk)
      return { v: 1, ok: true, proactiveQueue: tk.proactiveQueue.filter((q) => !q.ackAt).slice(-8) }
    }
    if (action === 'energy_level') {
      if (b.level !== undefined || b.energyLevel !== undefined) {
        const nextLevel = cleanEnergyLevel(b.level ?? b.energyLevel)
        tk = cleanToolkitState({ ...tk, energyLevel: nextLevel, updatedAt: now }, now)
        saveToolkit(tk)
      }
      return { v: 1, ok: true, energyLevel: tk.energyLevel }
    }
    if (action === 'next_target_card') {
      const dag = evaluateDagBoard(loadDag(now), { now, tz })
      const selfOs = loadSelfOs(now)
      const eb = loadEbbinghaus(now)
      const horizons = loadHorizons?.() || {}
      const vaultRoot = String(b.vaultPath || PINNED_OBSIDIAN_VAULT || '').trim()
      const checklistDir = vaultRoot ? join(vaultRoot, '清单') : ''
      const obsidianChecklistGaps = (() => {
        try {
          if (!checklistDir || !existsSync(checklistDir)) return []
          const mdFiles = readdirSync(checklistDir)
            .filter((n) => n.toLowerCase().endsWith('.md'))
            .slice(0, 10)
            .map((name) => ({ name, content: readFileSync(join(checklistDir, name), 'utf8') }))
          return extractObsidianChecklistGaps(mdFiles)
        } catch {
          return []
        }
      })()
      const resolveAnalytics = () => {
        if (b.analyticsSummary && typeof b.analyticsSummary === 'object') return b.analyticsSummary
        try {
          const hist = readState(stateFile('history-365.json'), null)
          const eps = readState(stateFile('episodes.json'), null)
          if (!hist && !eps) return null
          const ov = buildAnalyticsOverview({
            day: dayString(now, tz),
            rangeDays: 7,
            episodesState: eps,
            historyStore: hist,
            now,
            tz,
          })
          const bk = ov?.today?.buckets
          if (!bk) return null
          return {
            focusMin: Number(bk.mainlineMin) || 0,
            geminiMin: Number(bk.geminiMin) || 0,
            videoMin: Number(bk.videoStudyMin) || 0,
            funMin: Number(bk.funMin) || 0,
          }
        } catch {
          return null
        }
      }
      const analyticsSummary = String(b.trigger || '') === 'nightly_review' ? resolveAnalytics() : null
      const card = drawProactiveTargetCard({
        dagBoard: dag,
        selfOs,
        ebbinghaus: eb,
        horizons,
        toolkit: tk,
        obsidianChecklistGaps,
        analyticsSummary,
        trigger: b.trigger || 'unlock',
        targetPkg: b.targetPkg || '',
        liveDurationSec: Number(b.liveDurationSec) || 0,
        liveClosingNote: b.liveClosingNote || '',
        energyLevel: b.energyLevel,
        seed: b.seed !== undefined ? Number(b.seed) : null,
        now,
        tz,
      })
      return { v: 1, ok: true, card, brief: card, energyLevel: tk.energyLevel }
    }
    if (action === 'distill_l3_profile') {
      const selfOs = loadSelfOs(now)
      const horizons = loadHorizons?.() || {}
      const dc = loadDailyCapture(now)
      const recentCaptures = Array.isArray(b.recentCaptures)
        ? b.recentCaptures
        : (dc?.captures || dc?.entries || []).slice(-5)
      let analyticsSummary = b.analyticsSummary && typeof b.analyticsSummary === 'object' ? b.analyticsSummary : null
      if (!analyticsSummary) {
        try {
          const hist = readState(stateFile('history-365.json'), null)
          const eps = readState(stateFile('episodes.json'), null)
          if (hist || eps) {
            const ov = buildAnalyticsOverview({ day: dayString(now, tz), rangeDays: 7, episodesState: eps, historyStore: hist, now, tz })
            const bk = ov?.today?.buckets
            if (bk) {
              analyticsSummary = {
                focusMin: Number(bk.mainlineMin) || 0,
                geminiMin: Number(bk.geminiMin) || 0,
                videoMin: Number(bk.videoStudyMin) || 0,
                funMin: Number(bk.funMin) || 0,
              }
            }
          }
        } catch {}
      }
      const profileText = distillL3PersonaBrief({
        selfOs,
        horizons,
        analyticsSummary,
        recentCaptures,
        energyLevel: b.energyLevel ?? tk.energyLevel,
        now,
        tz,
        maxChars: b.maxChars ?? 800,
      })
      let savedPath = ''
      const vaultRoot = String(b.vaultPath || PINNED_OBSIDIAN_VAULT || '').trim()
      try {
        if (b.save !== false && vaultRoot && existsSync(vaultRoot)) {
          const outFile = join(vaultRoot, '画像_L3.md')
          writeFileSync(outFile, `${profileText}\n`, 'utf8')
          savedPath = outFile
        }
      } catch {}
      return { v: 1, ok: true, profileText, charCount: profileText.length, savedPath }
    }
    if (action === 'hard_issue_add') {
      const res = addToHardIssuePool(tk, { text: b.text || b.title || '', goalId: b.goalId || '', now })
      if (!res.ok) return { v: 1, ok: false, error: res.error }
      saveToolkit(res.state)
      return { v: 1, ok: true, entry: res.entry, hardIssuePool: res.state.hardIssuePool }
    }
    if (action === 'hard_issue_list') {
      return { v: 1, ok: true, hardIssuePool: tk.hardIssuePool || [] }
    }
    if (action === 'export_dfy_brief') {
      const dag = evaluateDagBoard(loadDag(now), { now, tz })
      const selfOs = loadSelfOs(now)
      const horizons = loadHorizons?.() || {}
      const dc = loadDailyCapture(now)
      const recentCaptures = (dc?.captures || dc?.entries || []).slice(-5)
      let analyticsSummary = b.analyticsSummary && typeof b.analyticsSummary === 'object' ? b.analyticsSummary : null
      if (!analyticsSummary) {
        try {
          const hist = readState(stateFile('history-365.json'), null)
          const eps = readState(stateFile('episodes.json'), null)
          if (hist || eps) {
            const ov = buildAnalyticsOverview({ day: dayString(now, tz), rangeDays: 7, episodesState: eps, historyStore: hist, now, tz })
            const bk = ov?.today?.buckets
            if (bk) {
              analyticsSummary = {
                focusMin: Number(bk.mainlineMin) || 0,
                geminiMin: Number(bk.geminiMin) || 0,
                videoMin: Number(bk.videoStudyMin) || 0,
                funMin: Number(bk.funMin) || 0,
              }
            }
          }
        } catch {}
      }
      const frozen = detectFrozenComplexTasks(dag, horizons, { now, freezeHours: 48 })
      const briefText = buildDfyBriefText({
        dagBoard: dag,
        selfOs,
        horizons,
        analyticsSummary,
        recentCaptures,
        toolkitState: tk,
        energyLevel: b.energyLevel ?? tk.energyLevel,
        windowLabel: b.windowLabel || '当前主力窗',
        now,
        tz,
      })
      const openHardCount = (tk.hardIssuePool || []).filter((x) => x && !x.resolvedAt).length
      return { v: 1, ok: true, briefText, frozenCount: frozen.length, hardIssueCount: openHardCount }
    }
    if (action === 'import_dfy_plan') {
      const parsed = parseDfyPlanBlock(b.rawText || b.text || '')
      if (!parsed.ok) return { v: 1, ok: false, error: parsed.error }
      const plan = parsed.plan
      if ((tk.consumedPlanIds || []).includes(plan.plan_id)) {
        return { v: 1, ok: false, error: `协议 ${plan.plan_id} 已导入过，拒绝重复套票` }
      }
      let dagSt = loadDag(now)
      const defaultFolder = dagSt.folders[0]?.id || ''
      let importedCount = 0
      for (const blk of plan.blocks) {
        const up = upsertDagTask(dagSt, {
          folderId: defaultFolder,
          title: blk.title,
          description: `${blk.pass_criteria}（${blk.artifact_type} · 奖励${blk.reward_pass_min}m）`,
          leaseMinutes: blk.duration_min,
          allowApps: blk.whitelist_apps,
          rewardMinutes: blk.reward_pass_min,
        }, now)
        if (up.ok) {
          dagSt = up.state
          importedCount += 1
        }
      }
      if (importedCount > 0) saveDag(dagSt)
      const nextTk = cleanToolkitState({
        ...tk,
        consumedPlanIds: [...(tk.consumedPlanIds || []), plan.plan_id].slice(-40),
        activeDfyPlan: { ...plan, importedAt: now },
        updatedAt: now,
      }, now)
      saveToolkit(nextTk)
      return {
        v: 1,
        ok: true,
        plan,
        importedCount,
        preSilenceMin: plan.pre_silence_min,
        commutePrompt: plan.commute_prompt,
      }
    }
    if (action === 'verify_hard_evidence') {
      const verdict = evaluateEvidenceSubmission({
        artifactType: b.artifactType || 'photo',
        passCriteria: b.passCriteria || '',
        photoSha256: b.photoSha256 || '',
        photoAhash: b.photoAhash || '',
        seenHashes: tk.evidenceHashes || [],
        vlmResult: b.vlmResult && typeof b.vlmResult === 'object' ? b.vlmResult : null,
        voiceSummary: b.voiceSummary || '',
        breakpointText: b.breakpointText || '',
        foregroundMin: Number(b.foregroundMin) || 0,
        requiredMin: Number(b.requiredMin) || 0,
        isFallback: b.isFallback === true,
        rewardPassMin: Number(b.rewardPassMin) || 15,
        blockId: b.blockId || '',
        now,
      })
      const today = dayString(now, tz)
      let nextTk = tk
      if (verdict.pass) {
        const curFl = tk.fallbackLedger?.day === today ? tk.fallbackLedger : { day: today, count: 0, lastBlockWasFallback: false }
        nextTk = cleanToolkitState({
          ...tk,
          evidenceHashes: verdict.newHashRecord ? [...(tk.evidenceHashes || []), verdict.newHashRecord].slice(-200) : tk.evidenceHashes,
          fallbackLedger: b.isFallback === true ? curFl : { ...curFl, lastBlockWasFallback: false },
          updatedAt: now,
        }, now)
        saveToolkit(nextTk)
        const bpText = clip(b.breakpointText || b.voiceSummary || '', 180)
        if (bpText) {
          const capSt = loadDailyCapture(now)
          const added = addDailyCapture(capSt, { kind: 'thought', text: `[断点] ${bpText}`, source: 'hard_evidence', now, tz })
          if (added?.ok) saveDailyCapture(added.state)
        }
      } else if (verdict.countAsRejection) {
        const curRej = tk.rejectCountToday?.day === today ? tk.rejectCountToday : { day: today, count: 0 }
        nextTk = cleanToolkitState({
          ...tk,
          rejectCountToday: { day: today, count: curRej.count + 1 },
          updatedAt: now,
        }, now)
        saveToolkit(nextTk)
      }
      return { v: 1, ok: verdict.pass, verdict }
    }
    if (action === 'trigger_low_energy_fallback') {
      const res = applyLowEnergyFallbackGate(tk, { blockId: b.blockId || '', now, tz })
      if (!res.ok) return { v: 1, ok: false, error: res.reason }
      saveToolkit(res.state)
      return { v: 1, ok: true, remainingToday: res.remainingToday, fallbackLedger: res.state.fallbackLedger }
    }
    return { v: 1, ok: false, error: `unknown toolkit action: ${action}` }
  }

  function peekPendingBrief(now = Date.now()) {
    const tk = loadToolkit(now)
    const pending = tk.proactiveQueue.filter((q) => q && !q.ackAt && now - (Number(q.createdAt) || 0) < 12 * 3_600_000)
    return pending.length ? pending[pending.length - 1] : null
  }

  function globalTools(toolOutput) {
    return [
      {
        name: 'dafeiyu_dag_op',
        description: '操作 NextTodo 地铁依赖轨道与单轨推进：支持导入 Gemini【大肥鱼分析剧本】(import_playbook)、查看当前可执行步骤(list)、启动点对点 JIT 白名单租约(start_step_lease)、提交过关验收(complete_verified)、或往杂念池丢灵感(inspirations_add)。',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string' },
            rawText: { type: 'string' },
            taskId: { type: 'string' },
            allowApps: { type: 'array', items: { type: 'string' } },
            leaseMinutes: { type: 'integer' },
            evidenceSummary: { type: 'string' },
            rootCauseChoice: { type: 'string' },
            breakpoint: { type: 'string' },
            text: { type: 'string' },
          },
          required: ['action'],
        },
        output: toolOutput,
        execute: (args = {}) => dagRoute(args),
      },
      {
        name: 'dafeiyu_company_ops',
        description: '公司制控制面（CFO/QA/防漂移/Skill生命周期/CardLint）：查近7天时间P&L(overview)、防漂移倍率、周度经营董事会(weekly_boardroom)、在安全包络线内微调策略(policy_mutate)、管理Skill置顶/锁定/回滚(skills_manage)及题卡质检(card_lint)。',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string' },
            dailyFloorMinutes: { type: 'integer' },
            popupCooldownMinutes: { type: 'integer' },
            invincibleBrick: { type: 'boolean' },
            reason: { type: 'string' },
            skillId: { type: 'string' },
            skillAction: { type: 'string' },
            card: { type: 'object' },
          },
          required: ['action'],
        },
        output: toolOutput,
        execute: (args = {}) => companyRoute({ ...args, actor: args.actor || 'two_fish' }),
      },
      {
        name: 'dafeiyu_self_os',
        description: 'SELF OS 个人内阁与第9部门现实风控拆弹台：一键切换极简/常规/完整预设(workspace_config)、推进台(practice_problem/solution)、记录状态/编年史(metrics_set/journal_add)、风控扫雷(risk_radar_scan)与一键生成母亲社保3步拆弹轨道(risk_export_dag)。',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string' },
            preset: { type: 'string', enum: ['minimal', 'standard', 'cabinet'] },
            title: { type: 'string' },
            text: { type: 'string' },
            riskId: { type: 'string' },
            pickedIds: { type: 'array', items: { type: 'string' } },
          },
          required: ['action'],
        },
        output: toolOutput,
        execute: (args = {}) => selfOsRoute(args),
      },
      {
        name: 'dafeiyu_jit_lease',
        description: '查询或兑换节点奖励池与切换「默认近变砖底态」(status / toggle_brick / redeem_reward)。未推进主线时杂题单次兑换封顶10分钟，推进主线解锁全额。',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['status', 'toggle_brick', 'redeem_reward'] },
            enabled: { type: 'boolean' },
            minutes: { type: 'integer' },
            reason: { type: 'string' },
          },
          required: ['action'],
        },
        output: toolOutput,
        execute: (args = {}) => jitLeaseRoute({ ...args, actor: args.actor || 'two_fish' }),
      },
    ]
  }

  function buildCompanyPromptDigest(now = Date.now(), tz = zoneOr(config?.timeZone)) {
    const policy = loadPolicy(now)
    const dag = evaluateDagBoard(loadDag(now), { now, tz })
    const selfOs = loadSelfOs(now)
    const rw = loadRewardState(now, tz)
    const lease = activeJitLeaseView(now)

    const activeSkills = (policy.skills || [])
      .filter((s) => s.status !== 'archived')
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
      .slice(0, 4)
      .map((s) => `${s.name}(v${s.currentRev})`)

    const readyTitles = (dag.readyQueue || []).slice(0, 2).map((t) => clip(t.title, 26))
    const unresolvedRisks = (selfOs.lifeRiskDesk?.risks || []).filter((r) => !String(r.linkedFolderId || '').trim())
    const topRisk = unresolvedRisks[0]
    const recentDt = rw.deepTutorReceipts?.length ? rw.deepTutorReceipts[rw.deepTutorReceipts.length - 1] : null
    const brickOn = hasPolicyFile() ? Boolean(policy.invincibleBrick) : false

    const parts = ['【公司经营 · Skill与轨道实时态】']
    if (activeSkills.length) parts.push(`激活Skill：${activeSkills.join(' / ')}`)
    if (lease) parts.push(`当前JIT步：${clip(lease.topic, 32)}（剩余${Math.max(1, Math.round((lease.until - now) / 60_000))}m）`)
    else if (readyTitles.length) parts.push(`就绪轨道：${readyTitles.join('；')}`)
    if (unresolvedRisks.length && topRisk) {
      parts.push(`第9部待拆：${clip(topRisk.title, 28)}(¥${topRisk.estimatedLossYuan || 0}等${unresolvedRisks.length}项)`)
    }
    if (recentDt && now - (Number(recentDt.at) || 0) <= 6 * 3600_000) {
      parts.push(`DeepTutor近回执：${recentDt.score || 0}分/${recentDt.focusMinutes || 0}m`)
    }
    if (brickOn) parts.push('变砖底态=ON')
    return clip(parts.join(' | '), 360)
  }

  function fishConversationTools(role = 'companion') {
    const wrap = (fn) => async (args) => {
      try {
        return fn(args || {})
      } catch (e) {
        return { ok: false, error: String(e?.message ?? e) }
      }
    }
    const shared = [
      {
        name: 'fish_dag_control',
        description: '大鱼/小鱼直接管理用户的推进轨道(NextTodo DAG)与杂念中转匣：支持查看轨道(list)、新建轨道(upsert_folder)、新增步骤(upsert_task)、加前置依赖(add_edge)、开单步JIT白名单租约(start_step_lease)、交货验收(complete_verified)、或丢杂念(inspirations_add)。',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['list', 'upsert_folder', 'upsert_task', 'add_edge', 'start_step_lease', 'complete_verified', 'inspirations_add', 'inspirations_deploy'] },
            name: { type: 'string' },
            folderId: { type: 'string' },
            taskId: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            thinkPrompt: { type: 'string' },
            beforeId: { type: 'string' },
            afterId: { type: 'string' },
            allowApps: { type: 'array', items: { type: 'string' } },
            leaseMinutes: { type: 'integer' },
            evidenceSummary: { type: 'string' },
            text: { type: 'string' },
            forceOverride: { type: 'boolean' },
          },
          required: ['action'],
        },
        output: { schema: { type: 'object', additionalProperties: true } },
        execute: wrap((args) => dagRoute(args)),
      },
      {
        name: 'fish_self_os_control',
        description: '大鱼/小鱼直接操作推进台（新建领域 practice_domain / 问题 practice_problem / 方案 practice_solution）、微习惯打卡(habit_checkin)、重要死线(important_day_upsert)、第9部门风险拆弹(risk_radar_scan / risk_export_dag)、编年史与精力记录(journal_add / metrics_set)。',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['snapshot', 'practice_domain', 'practice_problem', 'practice_solution', 'habit_upsert', 'habit_checkin', 'important_day_upsert', 'risk_radar_scan', 'risk_export_dag', 'journal_add', 'metrics_set', 'workspace_config'] },
            domainId: { type: 'string' },
            problemId: { type: 'string' },
            name: { type: 'string' },
            title: { type: 'string' },
            date: { type: 'string' },
            riskId: { type: 'string' },
            habitId: { type: 'string' },
            energy: { type: 'integer' },
            focus: { type: 'integer' },
            text: { type: 'string' },
            preset: { type: 'string', enum: ['minimal', 'standard', 'cabinet'] },
          },
          required: ['action'],
        },
        output: { schema: { type: 'object', additionalProperties: true } },
        execute: wrap((args) => selfOsRoute(args)),
      },
      {
        name: 'fish_toolkit_run',
        description: '大鱼/小鱼直接调用 12 项每日自我提升与调度工具：晨间简报自动排程(morning_boot_brief)、卡壳2分钟拆解(micro_step_breaker)、精力热力图(energy_chronotype_map)、费曼抽查与FSRS复习(feynman_micro_drill)、红旗快检(anti_drift_redflag_check)、场景清单(context_checklist_runner)、受控临时放假(controlled_holiday_valve)、晚间自动复盘(nightly_auto_review)、死线倒推(deadline_backwards_planner)。',
        parameters: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              enum: [
                'catalog',
                'morning_boot_brief',
                'micro_step_breaker',
                'energy_chronotype_map',
                'feynman_micro_drill',
                'anti_drift_redflag_check',
                'context_checklist_runner',
                'habit_streak_shield',
                'life_risk_defuser',
                'inspiration_triage_inbox',
                'controlled_holiday_valve',
                'nightly_auto_review',
                'deadline_backwards_planner',
              ],
            },
            applyToDag: { type: 'boolean' },
            taskId: { type: 'string' },
            title: { type: 'string' },
            topic: { type: 'string' },
            answer: { type: 'string' },
            cardId: { type: 'string' },
            grade: { type: 'integer' },
            kind: { type: 'string' },
            reason: { type: 'string' },
            templateId: { type: 'string' },
            importToSelfOs: { type: 'boolean' },
            prepaidPrivateChat: { type: 'boolean' },
            unrelatedToMainline: { type: 'boolean' },
            estimatedCostYuan: { type: 'number' },
            reflection: { type: 'string' },
          },
          required: ['action'],
        },
        output: { schema: { type: 'object', additionalProperties: true } },
        execute: wrap((args) => toolkitRoute(args)),
      },
      {
        name: 'fish_proactive_brief',
        description: '大鱼/小鱼直接向用户手机「统一主动汇报弹窗」和「思考界面」推送一条强汇报卡，可指定当下必推唯一动作(nextStepTitle)及是否建议一键进入语锚Gemini Live(suggestLive)。',
        parameters: {
          type: 'object',
          properties: {
            headline: { type: 'string' },
            body: { type: 'string' },
            nextStepTitle: { type: 'string' },
            nextStepTaskId: { type: 'string' },
            mandatory: { type: 'boolean' },
            suggestLive: { type: 'boolean' },
            liveTopic: { type: 'string' },
          },
          required: ['headline', 'body'],
        },
        output: { schema: { type: 'object', additionalProperties: true } },
        execute: wrap((args) => toolkitRoute({ ...args, action: 'proactive_brief_push' })),
      },
    ]
    if (role !== 'companion') {
      shared.push({
        name: 'grant_targeted_pass',
        description: '【鲸澜专属】批准单 App 定向限时通行证（15–30 分钟），支持中文应用名自动映射（如“微信/B站/高德地图”），到期后由手机原生层自动硬回锁。',
        parameters: {
          type: 'object',
          properties: {
            app: { type: 'string', description: '目标应用中文名或完整 Android 包名' },
            minutes: { type: 'integer', description: '放行分钟数，自动夹在 15–30 分钟' },
            reason: { type: 'string', description: '真实理由或明确产出承诺（至少 6 字）' },
          },
          required: ['app', 'reason'],
        },
        output: { schema: { type: 'object', additionalProperties: true } },
        execute: wrap((args) => toolkitRoute({ ...args, action: 'targeted_pass' })),
      })
    }
    return shared
  }

  function ebbinghausRoute(body = {}) {
    const b = body && typeof body === 'object' ? body : {}
    const now = Number(b.now) || Date.now()
    const tz = zoneOr(b.timeZone || config?.timeZone)
    const action = String(b.action || 'list').trim()
    const st = loadEbbinghaus(now)

    if (action === 'list' || action === 'summary') {
      const listed = listEbbinghausItems(st, { tag: b.tag, q: b.q, now, tz })
      return { v: 1, ...listed }
    }
    if (action === 'create') {
      const res = createEbbinghausItem(st, b, now)
      if (!res.ok) return { v: 1, ok: false, error: res.error }
      saveEbbinghaus(res.state)
      record?.({ state: 'ebbinghaus-create', at: now, id: res.item.id, title: res.item.title })
      return { v: 1, ok: true, item: res.item, ...listEbbinghausItems(res.state, { tag: b.tag, q: b.q, now, tz }) }
    }
    if (action === 'update') {
      const res = updateEbbinghausItem(st, b, now)
      if (!res.ok) return { v: 1, ok: false, error: res.error }
      saveEbbinghaus(res.state)
      return { v: 1, ok: true, item: res.item, ...listEbbinghausItems(res.state, { tag: b.tag, q: b.q, now, tz }) }
    }
    if (action === 'delete') {
      const res = deleteEbbinghausItem(st, b, now)
      if (!res.ok) return { v: 1, ok: false, error: res.error }
      saveEbbinghaus(res.state)
      return { v: 1, ok: true, deletedId: res.deletedId, ...listEbbinghausItems(res.state, { tag: b.tag, q: b.q, now, tz }) }
    }
    if (action === 'review') {
      const res = reviewEbbinghausItem(st, { id: b.id, feedback: b.feedback, answer: b.answer }, now)
      if (!res.ok) return { v: 1, ok: false, error: res.error }
      saveEbbinghaus(res.state)
      record?.({ state: 'ebbinghaus-review', at: now, id: res.item.id, feedback: res.feedback, stage: res.item.stageLabel })
      return {
        v: 1,
        ok: true,
        item: res.item,
        feedback: res.feedback,
        isWeak: res.isWeak,
        ...listEbbinghausItems(res.state, { tag: b.tag, q: b.q, now, tz }),
      }
    }
    return { v: 1, ok: false, error: `未知 ebbinghaus action: ${action}` }
  }

  function captureRoute(body = {}) {
    const b = body && typeof body === 'object' ? body : {}
    const now = Number(b.now) || Date.now()
    const tz = zoneOr(b.timeZone || config?.timeZone)
    const action = String(b.action || 'summary').trim()
    const st = loadDailyCapture(now)
    const dag = loadDag(now)
    const vaultHealth = checkPinnedVaultHealth(b.vaultPath || PINNED_OBSIDIAN_VAULT)

    if (action === 'summary' || action === 'list') {
      return { v: 1, ...buildCaptureSummary(st, { dagTasks: dag.tasks, vaultHealth, now, tz }) }
    }
    if (action === 'capture') {
      const res = addDailyCapture(st, {
        kind: b.kind,
        text: b.text || b.content,
        tags: b.tags,
        clientId: b.clientId,
      }, { now, tz })
      if (!res.ok) return { v: 1, ok: false, error: res.error }
      saveDailyCapture(res.state)
      const obs = appendObsidianL1Line(b.vaultPath || PINNED_OBSIDIAN_VAULT, {
        kind: res.item.kind,
        text: res.item.text,
        tags: res.item.tags,
        now,
        tz,
      })
      if (b.mirrorEbbinghaus === true) {
        const eb = createEbbinghausItem(loadEbbinghaus(now), {
          title: res.item.text.slice(0, 60),
          content: res.item.text,
          tags: res.item.tags,
          source: 'capture',
          dueNow: false,
        }, now)
        if (eb.ok) saveEbbinghaus(eb.state)
      }
      record?.({ state: 'daily-capture', at: now, kind: res.item.kind, id: res.item.id })
      return {
        v: 1,
        ok: true,
        item: res.item,
        duplicate: res.duplicate,
        obsidian: obs,
        ...buildCaptureSummary(res.state, { dagTasks: dag.tasks, vaultHealth, now, tz }),
      }
    }
    if (action === 'metrics') {
      const res = setDailyMetrics(st, b, { now, tz })
      saveDailyCapture(res.state)
      record?.({ state: 'daily-metrics', at: now, day: res.metrics.day, energy: res.metrics.energy, focus: res.metrics.focus })
      return {
        v: 1,
        ok: true,
        metrics: res.metrics,
        ...buildCaptureSummary(res.state, { dagTasks: dag.tasks, vaultHealth, now, tz }),
      }
    }
    if (action === 'retro_log') {
      const res = recordRetroLog(st, b, { now, tz })
      if (!res.ok) return { v: 1, ok: false, error: res.error }
      saveDailyCapture(res.state)
      if (typeof onCreditRetroTime === 'function') {
        try {
          onCreditRetroTime({ title: res.retro.title, minutes: res.breakCreditMinutes, at: now, tz })
        } catch {}
      }
      const obs = appendObsidianL1Line(b.vaultPath || PINNED_OBSIDIAN_VAULT, {
        kind: 'retro_log',
        text: `${res.retro.title}（${res.retro.minutes}m，+${res.breakCreditMinutes}m）：${res.retro.evidence}`,
        tags: ['事后补录'],
        now,
        tz,
      })
      record?.({ state: 'retro-log-credit', at: now, title: res.retro.title, minutes: res.retro.minutes, reward: res.breakCreditMinutes })
      return {
        v: 1,
        ok: true,
        retro: res.retro,
        breakCreditMinutes: res.breakCreditMinutes,
        obsidian: obs,
        ...buildCaptureSummary(res.state, { dagTasks: dag.tasks, vaultHealth, now, tz }),
      }
    }
    if (action === 'declutter') {
      const res = resolveStagnantItem(st, { id: b.id, choice: b.choice, now })
      if (!res.ok) return { v: 1, ok: false, error: res.error }
      saveDailyCapture(res.state)
      record?.({ state: 'stagnant-declutter', at: now, id: res.id, choice: res.choice })
      return {
        v: 1,
        ok: true,
        id: res.id,
        choice: res.choice,
        ...buildCaptureSummary(res.state, { dagTasks: dag.tasks, vaultHealth, now, tz }),
      }
    }
    if (action === 'flush_outbox') {
      const res = flushOfflineOutboxItems(st, b.items, { now, tz })
      saveDailyCapture(res.state)
      record?.({ state: 'outbox-flushed', at: now, imported: res.imported, duplicates: res.duplicates })
      return {
        v: 1,
        ok: true,
        imported: res.imported,
        duplicates: res.duplicates,
        ...buildCaptureSummary(res.state, { dagTasks: dag.tasks, vaultHealth, now, tz }),
      }
    }
    return { v: 1, ok: false, error: `未知 capture action: ${action}` }
  }

  return {
    dagRoute,
    selfOsRoute,
    ebbinghausRoute,
    captureRoute,
    companyRoute,
    jitLeaseRoute,
    deepTutorReceiptRoute,
    pcPatinaRoute,
    toolkitRoute,
    targetedPassRoute: (body = {}) => toolkitRoute({ ...(body || {}), action: 'targeted_pass' }),
    acceptanceVerifyRoute: (body = {}) => {
      const b = body && typeof body === 'object' ? body : {}
      const now = Number(b.now) || Date.now()
      const taskId = clip(b.taskId || 'strict-lock', 80)
      if (b.generate === true && process.env.NODE_ENV === 'test') {
        return { v: 1, ok: true, code: generateAcceptanceCode(taskId, now) }
      }
      const ok = verifyAcceptanceCode(b.code, taskId, now)
      if (ok) record?.({ state: 'acceptance-hmac-unlock', at: now, taskId })
      return { v: 1, ok, unlocked: ok, taskId, error: ok ? undefined : '离线 HMAC 校验码无效或已过期' }
    },
    peekPendingBrief,
    activeTargetedPassView: (now = Date.now()) => {
      const a = loadToolkit(now).targetedPasses?.active
      return a && Number(a.untilAt) > now ? { active: true, ...a } : null
    },
    activeHolidayView: (now = Date.now(), tz = zoneOr(config?.timeZone)) => {
      const a = evaluateHolidayStatus(loadToolkit(now), { now, tz }).active
      return a ? { active: true, ...a } : null
    },
    activeJitLeaseView,
    activeBrickView,
    buildCompanyPromptDigest,
    globalTools,
    fishConversationTools,
  }
}
