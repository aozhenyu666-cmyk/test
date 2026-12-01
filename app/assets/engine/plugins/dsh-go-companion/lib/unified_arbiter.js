// dsh-go-companion · 五套任务队列桥接 & P0-P6 统一锁裁决器 (V5)
//
// 解决原 index.js 七重锁叠床架屋、五套任务队列一女五嫁的问题：
// 1. computeUnifiedLockArbiter: 严格 P0 -> P6 优先级，输出唯一可解释锁态与解锁出口；
// 2. computeUnifiedTodayTasks: 合并 plan.json / daily.json / bouts / plan-contract.json 为统一去重队列；
// 3. resolveActiveSisterSkin: 双生声画联动（鱼丸 yuwan-girl / 鲸澜 jinglan-girl）。

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d)

export const SURVIVAL_PACKAGES = Object.freeze([
  'io.github.ccch1mneyyy.dsh_app.fish',
  'io.github.ccch1mneyyy.dsh_app.fish.live',
  'com.google.android.apps.bard',
  'com.tencent.mm',
  'com.eg.android.AlipayGphone',
  'com.autonavi.minimap',
  'com.baidu.BaiduMap',
])

const PERFUNCTORY_WORDS = new Set([
  '嗯', '哦', '好', '好的', '行', '还行', '可以', '知道了', '知道', '明白',
  '明天', '明天做', '再说', '凑合', '跳过', 'ok', 'yes', 'done', 'pass', '1',
])

export const LOCK_PRIORITIES = Object.freeze([
  'EMERGENCY_SUSPEND',
  'NIGHT_CURFEW',
  'HARD_BLACKOUT',
  'SISTER_BREAK',
  'GEMINI_LIVE_CELL',
  'JIT_POINT_TO_POINT_LEASE',
  'CONTRACT_OVERDUE_STRICT',
  'TAKEOVER_STRICT',
  'BOUT_STRICT',
  'EARNED_REWARD_PASS',
  'INVINCIBLE_BRICK_BASELINE',
  'CONTRACT_FLEX',
  'AUTONOMY_RELAXED',
])

export function computeUnifiedLockArbiter({
  emergencyPass = null,
  hardBlackout = null,
  breakPass = null,
  geminiSession = null,
  jitLease = null,
  aiWorkSession = null,
  takeoverSession = null,
  contractSession = null,
  taskLease = null,
  presetStrict = null,
  wall = null,
  autonomy = null,
  lockRequests = [],
  dayWorkWallEnabled = true,
  invincibleBrick = false,
  earnedRewardUntil = 0,
  now = Date.now(),
} = {}) {
  const reqs = (Array.isArray(lockRequests) ? lockRequests : []).filter((r) => r && (!r.until || num(r.until) > now))
  const reqOf = (src) => reqs.find((r) => r.source === src)

  const openReq = reqs.find((r) => r.kind === 'open')
  const emergencyActive = Boolean(
    openReq ||
    (emergencyPass && (num(emergencyPass.until) > now || (emergencyPass.active === true && !emergencyPass.until))),
  )
  if (emergencyActive) {
    return {
      active: false,
      priority: 'P0',
      source: 'EMERGENCY_SUSPEND',
      label: '紧急/刷题通行放行中',
      why: String(emergencyPass?.reason || openReq?.why || '已启用临时紧急通行，暂挂所有娱乐拦截'),
      allow: ['*'],
      unlockHow: String(openReq?.unlockHow || '通行证倒计时结束后自动恢复原护栏状态'),
    }
  }

  const nightReq = reqOf('night')
  if ((wall?.locked === true && (wall?.kind === 'night' || wall?.night === true)) || nightReq) {
    return {
      active: true,
      priority: 'P1',
      source: 'NIGHT_CURFEW',
      label: '深夜睡眠护栏',
      why: String(wall?.why || nightReq?.why || '已进入深夜催睡时段，娱乐类应用全面锁定'),
      allow: Array.isArray(wall?.allow) ? wall.allow : (Array.isArray(nightReq?.allow) ? nightReq.allow : []),
      unlockHow: String(nightReq?.unlockHow || '次日晨间 07:00 自动解封（电话/短信/地图/支付始终放行）'),
    }
  }

  if (hardBlackout && hardBlackout.active === true) {
    return {
      active: true,
      priority: 'P1.1',
      source: 'HARD_BLACKOUT',
      by: String(hardBlackout.kind === 'manual' ? 'hard_blackout_manual' : 'hard_blackout_window'),
      label: hardBlackout.allowGemini ? '强制禁机 · 仅留 Gemini' : '绝对禁机 · 考场模式',
      why: String(hardBlackout.reason || '当前处于强制禁机时段：不做反复判断，放下手机专注现实'),
      allow: Array.isArray(hardBlackout.allow) ? hardBlackout.allow : [],
      unlockHow: String(hardBlackout.unlockHow || '到达结束时刻自动解除（期间不可刷题/花余额/放风绕过，仅 P0 急事通行兜底）'),
      until: Number(hardBlackout.untilMs) || 0,
    }
  }

  if (breakPass && breakPass.active) {
    return {
      active: false,
      priority: 'P1.2',
      source: 'SISTER_BREAK',
      label: '双鱼审核放风中',
      why: String(breakPass.reason || breakPass.byLabel || '双鱼审核已放行'),
      allow: ['*'],
      unlockHow: '放风倒计时结束后自动恢复原护栏状态',
      until: Number(breakPass.until) || 0,
      by: String(breakPass.by || ''),
    }
  }

  const gemReq = reqOf('gemini-cell')
  if ((geminiSession && (!geminiSession.until || num(geminiSession.until) > now)) || gemReq) {
    const src = geminiSession || gemReq
    return {
      active: true,
      priority: 'P2',
      source: 'GEMINI_LIVE_CELL',
      label: 'Gemini 共脑/审讯连麦舱',
      why: String(src?.topic ? `正在连麦「${src.topic}」` : (src?.why || 'Gemini Live 连麦中，只放行 Gemini 与急事底线')),
      allow: Array.isArray(src?.allow) ? src.allow : [],
      unlockHow: String(gemReq?.unlockHow || '完成连麦并提交【复盘】，或连麦到期后自动解除'),
    }
  }

  // P2.5：节点级点对点 JIT 动态白名单租约（仅放行本步声明的 1-3 个 App + 生存通道，到期立刻回砖）
  if (jitLease && jitLease.active !== false && num(jitLease.until) > now) {
    return {
      active: true,
      priority: 'P2.5',
      source: 'JIT_POINT_TO_POINT_LEASE',
      label: String(jitLease.label || `点对点 JIT 白名单 · ${jitLease.topic || '推进中'}`),
      why: String(jitLease.why || `本步仅精确放行声明工具（剩余 ${Math.max(1, Math.ceil((num(jitLease.until) - now) / 60_000))} 分钟）`),
      allow: [...new Set([...(Array.isArray(jitLease.allow) ? jitLease.allow : []), ...SURVIVAL_PACKAGES])],
      until: num(jitLease.until),
      taskId: String(jitLease.taskId || ''),
      forcePullBack: true,
      unlockHow: '完成当前 DAG 步骤冷静验收，或租约到期瞬间强拉回砖态',
    }
  }

  const contractStrictActive = Boolean(
    contractSession && contractSession.strict === true && (!contractSession.until || num(contractSession.until) > now),
  )
  const aiWorkIsTakeover = Boolean(aiWorkSession && aiWorkSession.by === 'takeover')
  const aiWorkStrictActive = Boolean(
    aiWorkSession && !aiWorkIsTakeover && aiWorkSession.strict !== false && (!aiWorkSession.until || num(aiWorkSession.until) > now),
  )
  const contractReq = reqOf('contract')
  if (contractStrictActive || aiWorkStrictActive || contractReq?.kind === 'allowlist') {
    const src = contractStrictActive ? contractSession : (aiWorkStrictActive ? aiWorkSession : contractReq)
    // 计划验收块、封印到点没过保底、主管硬指令与契约逾期共走 P3 核心「验收锁」通道。
    const by = String(contractStrictActive ? (contractSession?.by || '') : '')
    const bySeal = by === 'seal'
    const byBoss = by === 'wall_boss'
    const byDayBlock = by === 'dayblock'
    const label = byBoss
      ? '验收锁 · 主管硬指令逾期'
      : byDayBlock
        ? '验收锁 · 计划块未交货'
        : bySeal
          ? '封印没过保底'
          : (contractStrictActive ? '验收锁 · 契约逾期严锁' : '专时严格锁定')
    const unlockHow = (byBoss || byDayBlock)
      ? '提交真实交付物并通过主管墙 / 客观验收立即解封（最长 60 分钟封顶并记违约）'
      : bySeal
        ? '把保底交上就解（最长 60 分钟）；真有事可以写理由豁免，占一次紧急解除'
        : String(contractReq?.unlockHow || '提交结构化因果提炼并通过高强度验收即可立即解封')
    return {
      active: true,
      priority: 'P3',
      source: 'CONTRACT_OVERDUE_STRICT',
      by,
      triggerTitle: String(src?.topic || ''),
      blockId: String(src?.blockId || ''),
      label,
      why: String(src?.why || '计划验收点已超 1 分钟缓冲未交付，已自动剥离娱乐/视频仅保留工作工具'),
      allow: Array.isArray(src?.allow) ? src.allow : [],
      unlockHow,
    }
  }

  // P3.5：接管强制回位（高于专注严格局 P4，低于契约逾期 P3）
  const takeoverReq = reqOf('takeover')
  const tkSrc = (takeoverSession && (!takeoverSession.until || num(takeoverSession.until) > now))
    ? takeoverSession
    : (aiWorkIsTakeover && (!aiWorkSession.until || num(aiWorkSession.until) > now) ? aiWorkSession : takeoverReq)
  if (tkSrc) {
    return {
      active: true,
      priority: 'P3.5',
      source: 'TAKEOVER_STRICT',
      label: '接管强制回位',
      why: String(tkSrc?.why || '系统已接管：请立即回到指定正事应用'),
      allow: Array.isArray(tkSrc?.allow) ? tkSrc.allow : [],
      unlockHow: String(tkSrc?.unlockHow || '回到指定正事应用即自动解除接管（或到期/使用紧急解除）'),
    }
  }

  const presetReq = reqOf('preset')
  const wallReq = reqOf('wall')
  const dayWallEnabled = dayWorkWallEnabled !== false
  const rawPresetStrict = (!dayWallEnabled && presetStrict?.by === 'verify') ? null : presetStrict
  const presetActive = Boolean((rawPresetStrict && (!rawPresetStrict.until || num(rawPresetStrict.until) > now)) || presetReq)
  const dayWallLocked = Boolean(dayWallEnabled && ((wall?.locked === true && wall?.kind !== 'night' && wall?.night !== true) || wallReq))
  if (presetActive || dayWallLocked) {
    const pSrc = rawPresetStrict || presetReq
    const byVerify = presetActive && rawPresetStrict?.by === 'verify'
    const byDayBlockActive = presetActive && rawPresetStrict?.by === 'dayblock_active'
    const label = byVerify
      ? '工作时段防分心（Option A）'
      : byDayBlockActive
        ? (rawPresetStrict?.verifyGuard ? '计划验收块护航中' : '计划专注块锁定中')
        : presetActive ? '专注严格局护栏' : '时段防分心护栏'
    return {
      active: true,
      priority: 'P4',
      source: 'BOUT_STRICT',
      subSource: (byVerify || (!presetActive && dayWallLocked)) ? 'DAY_WORK_WALL' : 'BOUT_STRICT',
      by: byDayBlockActive ? 'dayblock_active' : (byVerify ? 'verify' : (presetActive ? 'preset' : 'wall')),
      triggerTitle: String(pSrc?.topic || ''),
      blockId: String(pSrc?.blockId || ''),
      label,
      why: String(pSrc?.why || wall?.why || wallReq?.why || '当前处于严格专注锁定，仅放行声明白名单与急事底线'),
      allow: Array.isArray(pSrc?.allow) ? pSrc.allow : (Array.isArray(wallReq?.allow) ? wallReq.allow : []),
      unlockHow: byVerify
        ? '12:00–14:00 午休/饭点自动放风，或使用娱乐余额/一键切换关闭防分心锁'
        : byDayBlockActive
          ? '提交当前时间块交付物过关，或等待本块到达结束时刻'
          : presetActive
            ? '完成本局收工验收，或撤回手动严格锁 / 在锁屏答对真题换取通行'
            : '开启契约护航局或进入约定放风时段后自动解锁',
    }
  }

  const flexContract = Boolean(
    contractSession && !contractSession.strict && (!contractSession.until || num(contractSession.until) > now),
  )
  const leaseReq = reqOf('lease')
  const leaseActive = Boolean((taskLease && (!taskLease.until || num(taskLease.until) > now)) || leaseReq)
  const flexAiWork = Boolean(aiWorkSession && aiWorkSession.strict === false && (!aiWorkSession.until || num(aiWorkSession.until) > now))
  if (flexContract || leaseActive || flexAiWork) {
    const src = flexContract ? contractSession : (leaseActive ? (taskLease || leaseReq) : aiWorkSession)
    return {
      active: false,
      priority: 'P5',
      source: 'CONTRACT_FLEX',
      label: '契约柔性护航期',
      why: String(src?.why || '契约护航中：学习白名单完整放行，到点前不打扰'),
      allow: Array.isArray(src?.allow) ? src.allow : [],
      unlockHow: '到点提交验收通过即可升级自律等级（L2/L3）',
    }
  }

  if (num(earnedRewardUntil) > now) {
    return {
      active: false,
      priority: 'P4.4',
      source: 'EARNED_REWARD_PASS',
      label: '已兑换奖励放风余额',
      why: `正在消耗已通过验收赚取的娱乐额度（剩余 ${Math.max(1, Math.ceil((num(earnedRewardUntil) - now) / 60_000))} 分钟）`,
      allow: ['*'],
      until: num(earnedRewardUntil),
      forcePullBack: true,
      unlockHow: '倒计时归零瞬间自动回砖，不允许赖在娱乐 App 内',
    }
  }

  if (invincibleBrick === true) {
    return {
      active: true,
      priority: 'P4.5',
      source: 'INVINCIBLE_BRICK_BASELINE',
      label: '默认近变砖底态 · 仅留生存与外脑',
      why: '未申请节点白名单或奖励余额前，手机默认保持变砖底态（仅放行大肥鱼/Gemini/电话/支付/地图）',
      allow: [...SURVIVAL_PACKAGES],
      forcePullBack: true,
      unlockHow: '点开 NextTodo 步骤问清调用 App 批临时白名单，或交验收赚取解锁余额',
    }
  }

  const relaxed = Boolean(autonomy?.unlockedRelaxation)
  return {
    active: false,
    priority: 'P6',
    source: 'AUTONOMY_RELAXED',
    label: relaxed ? `战绩松绑（${autonomy.level || 'L2'}）` : '自主推进态',
    why: relaxed
      ? String(autonomy.autoRewardLabel || '今日战绩已达标，常规巡检冷却自动放宽')
      : '当前未触发任何严格锁定，可随时开启专注局或契约计划',
    allow: ['*'],
    unlockHow: '当前无拦截，保持主线推进节奏即可',
  }
}

/**
 * Anti-perfunctory gate for DAG step / accountability submissions.
 * Rejects blank inputs or one-word filler unless backed by objective evidence,
 * a valid 4-choice root-cause pill + note, flaw-spot pass, or DeepTutor receipt.
 */
export function validateStepSubmission({
  text = '',
  rootCauseChoice = '',
  voiceTranscript = '',
  attachmentRef = '',
  flawPassed = false,
  deepTutorReceipt = null,
  minChars = 8,
} = {}) {
  if (deepTutorReceipt && deepTutorReceipt.passed === true) {
    return { ok: true, mode: 'deeptutor_receipt', reason: 'DeepTutor 电脑端验卷通过' }
  }
  if (flawPassed === true) {
    return { ok: true, mode: 'flaw_spot', reason: '残局挑刺识别通过' }
  }
  const combined = String(voiceTranscript || text || '').replace(/\s+/g, ' ').trim()
  const bare = combined.toLowerCase().replace(/[。！!,.，?？~～]/g, '')
  if (bare && PERFUNCTORY_WORDS.has(bare)) {
    return { ok: false, code: 'ERR_PERFUNCTORY', message: `检测到敷衍词「${combined}」，请补一句真实结果或选中真实卡点。` }
  }
  const hasEvidence = Boolean(String(attachmentRef || '').trim())
  if (rootCauseChoice && (combined.length >= 4 || hasEvidence)) {
    return { ok: true, mode: 'prefilled_root_cause', reason: '已明确病因与事实锚点' }
  }
  if (hasEvidence && combined.length >= 4) {
    return { ok: true, mode: 'attachment_evidence', reason: '已提交截图/文件凭证与简述' }
  }
  if (combined.length < Math.max(4, Number(minChars) || 8)) {
    return {
      ok: false,
      code: 'ERR_TOO_SHORT',
      message: `提交过短（至少 ${Math.max(4, Number(minChars) || 8)} 字客观事实或断点，也可点选病因+4字说明），拒绝糊弄过关。`,
    }
  }
  return { ok: true, mode: 'structured_text', reason: '提交符合实质验收门槛' }
}

/**
 * Dual-pool reward redemption cap:
 * - Mainline verified today -> full requested reward minutes allowed
 * - Unverified today -> misc quiz redemption capped to 10m survival short-lease
 */
export function evaluateDualPoolUnlock({
  mainlineVerifiedToday = false,
  requestedMinutes = 15,
  poolBalanceMinutes = 0,
} = {}) {
  const bal = Math.max(0, Math.round(Number(poolBalanceMinutes) || 0))
  const req = Math.max(1, Math.round(Number(requestedMinutes) || 15))
  if (bal < req) {
    return { ok: false, error: `奖励池余额不足（当前仅剩 ${bal} 分钟），请先完成 DAG 节点验收。`, grantMinutes: 0 }
  }
  const cap = mainlineVerifiedToday ? req : Math.min(10, req)
  return {
    ok: true,
    grantMinutes: cap,
    cappedByDualPool: !mainlineVerifiedToday && req > 10,
    note: !mainlineVerifiedToday && req > 10
      ? '今日尚未推进主线 DAG 节点，杂题兑换单次封顶 10 分钟基础短租；推进主线立解锁全额。'
      : `已批准兑换 ${cap} 分钟自由租约，到期自动强拉回砖。`,
  }
}

function normTitleKey(title) {
  return String(title || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-_·.,，。！？!?:：()（）【】[\]]+/g, '')
}

const STATUS_RANK = {
  passed: 4,
  done: 4,
  running: 3,
  overdue_locked: 2,
  pending: 1,
}

export function computeUnifiedTodayTasks({
  planItems = [],
  dailyTasks = [],
  boutQueue = [],
  contract = null,
  horizons = null,
} = {}) {
  const horizonMap = new Map()
  for (const h of [...(horizons?.long || []), ...(horizons?.medium || [])]) {
    if (h?.id) horizonMap.set(String(h.id), String(h.title || ''))
  }

  const byKey = new Map()
  const addItem = (raw) => {
    const title = String(raw?.title || '').trim()
    if (!title) return
    const key = normTitleKey(title) || String(raw?.id || title)
    const existing = byKey.get(key)
    const status = String(raw?.status || 'pending')
    const allowApps = Array.isArray(raw?.allowApps) ? raw.allowApps.filter(Boolean) : []
    const parentHorizonId = String(raw?.parentHorizonId || '').trim()
    if (!existing) {
      byKey.set(key, {
        id: String(raw?.id || `ut-${byKey.size + 1}`),
        title,
        source: String(raw?.source || 'plan'),
        sources: [String(raw?.source || 'plan')],
        minutes: Math.max(0, Math.round(num(raw?.minutes, 30))),
        dept: String(raw?.dept || ''),
        protocolId: String(raw?.protocolId || 'execute'),
        parentHorizonId,
        horizonTitle: parentHorizonId ? (horizonMap.get(parentHorizonId) || '') : '',
        status,
        dueAt: num(raw?.dueAt, 0),
        allowApps,
      })
      return
    }
    if (!existing.sources.includes(raw.source)) existing.sources.push(raw.source)
    if (num(raw?.minutes) > existing.minutes) existing.minutes = Math.round(num(raw.minutes))
    if (!existing.dept && raw?.dept) existing.dept = String(raw.dept)
    if (!existing.parentHorizonId && parentHorizonId) {
      existing.parentHorizonId = parentHorizonId
      existing.horizonTitle = horizonMap.get(parentHorizonId) || existing.horizonTitle
    }
    if (!existing.dueAt && num(raw?.dueAt) > 0) existing.dueAt = num(raw.dueAt)
    if (allowApps.length) existing.allowApps = [...new Set([...existing.allowApps, ...allowApps])]
    if ((STATUS_RANK[status] || 0) > (STATUS_RANK[existing.status] || 0)) {
      existing.status = status
    }
  }

  for (const it of Array.isArray(planItems) ? planItems : []) {
    addItem({
      id: it?.id,
      title: it?.title || it?.protocolId,
      source: 'plan',
      minutes: it?.minutes ?? it?.budget ?? 45,
      dept: it?.department || it?.dept || '',
      protocolId: it?.protocolId || 'execute',
      parentHorizonId: it?.parentHorizonId || '',
      status: it?.openedAt ? 'running' : (it?.missed ? 'overdue_locked' : 'pending'),
      allowApps: [...(Array.isArray(it?.need) ? it.need : []), ...(Array.isArray(it?.allow) ? it.allow : [])],
    })
  }

  for (const it of Array.isArray(boutQueue) ? boutQueue : []) {
    addItem({
      id: it?.id,
      title: it?.title || it?.protocolId,
      source: 'bout',
      minutes: it?.minutes ?? it?.budget ?? 45,
      dept: it?.department || it?.dept || '',
      protocolId: it?.protocolId || 'execute',
      parentHorizonId: it?.parentHorizonId || '',
      status: it?.openedAt ? 'running' : 'pending',
      allowApps: [...(Array.isArray(it?.need) ? it.need : []), ...(Array.isArray(it?.allow) ? it.allow : [])],
    })
  }

  for (const t of Array.isArray(dailyTasks) ? dailyTasks : []) {
    addItem({
      id: t?.id,
      title: t?.task || t?.title,
      source: 'daily',
      minutes: t?.minutes ?? 30,
      dept: t?.dept || '',
      status: t?.done ? 'done' : 'pending',
    })
  }

  if (contract && typeof contract === 'object') {
    const cps = Array.isArray(contract.checkpoints) ? contract.checkpoints : []
    if (cps.length) {
      for (const cp of cps) {
        addItem({
          id: cp?.id || contract.id,
          title: cp?.title || contract.title,
          source: 'contract',
          minutes: contract.minutes || 45,
          protocolId: 'contract',
          parentHorizonId: contract.horizonId || '',
          status: cp?.status === 'passed' ? 'passed' : (cp?.status === 'overdue_locked' ? 'overdue_locked' : 'pending'),
          dueAt: num(cp?.dueAt),
          allowApps: Array.isArray(contract.allowedApps) ? contract.allowedApps : [],
        })
      }
    } else if (contract.title) {
      addItem({
        id: contract.id,
        title: contract.title,
        source: 'contract',
        minutes: contract.minutes || 45,
        protocolId: 'contract',
        parentHorizonId: contract.horizonId || '',
        status: 'running',
        allowApps: Array.isArray(contract.allowedApps) ? contract.allowedApps : [],
      })
    }
  }

  return [...byKey.values()]
}

export function resolveActiveSisterSkin({ speaker = 'companion', lockArbiter = null } = {}) {
  const prio = String(lockArbiter?.priority || '')
  const src = String(lockArbiter?.source || '')
  if (
    speaker === 'strategist' ||
    prio === 'P1' ||
    prio === 'P2' ||
    prio === 'P3' ||
    prio === 'P3.5' ||
    src === 'NIGHT_CURFEW' ||
    src === 'GEMINI_LIVE_CELL' ||
    src === 'CONTRACT_OVERDUE_STRICT' ||
    src === 'TAKEOVER_STRICT'
  ) {
    return 'jinglan-girl'
  }
  return 'yuwan-girl'
}
