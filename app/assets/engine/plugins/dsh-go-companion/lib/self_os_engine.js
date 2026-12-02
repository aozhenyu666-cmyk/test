/**
 * dsh-go-companion · SELF OS 个人内阁与第 9 部门现实风控引擎
 *
 * Workspace customization presets/aliases, Practice hierarchy (`domain -> activity -> problem -> solution`
 * with placement & solution parent cycle checks), versioned Habits, Chronicle, Metrics, Important Days,
 * Achievements, and Prep Checklists are adapted from YouMingKaMi/SELF_OS_public
 * (MIT License: https://github.com/YouMingKaMi/SELF_OS_public).
 *
 * Life Risk Desk (第 9 部门 · 现实风控拆弹台): proactive biweekly scanner + loss-framed defusal
 * workflows (including Mother's Social Security 3-step template) that compile directly to NextTodo DAGs.
 */

import { dayString } from './daily.js'

const clip = (v, max = 160) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max)
const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback
}

export const WORKSPACE_PRESETS = Object.freeze(['minimal', 'standard', 'cabinet'])

export const ALL_FEATURES = Object.freeze([
  'dag_rail',
  'jit_brick',
  'run_dock',
  'risk_desk',
  'quiz_b',
  'cfo_pnl',
  'practice',
  'habits',
  'important_days',
  'bot_board',
  'skill_lifecycle',
  'journal_metrics',
  'achievements_stele',
  'prep_checklists',
  'card_lint',
])

const PRESET_ENABLED = Object.freeze({
  minimal: new Set(['dag_rail', 'jit_brick', 'run_dock', 'risk_desk', 'quiz_b']),
  standard: new Set(['dag_rail', 'jit_brick', 'run_dock', 'risk_desk', 'quiz_b', 'cfo_pnl', 'practice', 'habits', 'important_days']),
  cabinet: new Set(ALL_FEATURES),
})

export const BUILTIN_DEPARTMENTS = Object.freeze(['exec', 'cfo', 'archive', 'institute'])

export const DEFAULT_DEPARTMENT_ALIASES = Object.freeze({
  exec: '执行督办部',
  cfo: 'CFO 财政部',
  archive: '万世铭档案库',
  institute: 'DeepTutor 研究院',
})

export const BIWEEKLY_RADAR_ITEMS = Object.freeze([
  { id: 'radar-social-security', title: '父母社保/医保/年度体检核查', defaultLossYuan: 30000, category: 'social_security' },
  { id: 'radar-family-medical', title: '家人住院/重大诊疗一手信息与转院指征核查', defaultLossYuan: 80000, category: 'medical_crisis' },
  { id: 'radar-docs', title: '毕业证/报到证/户口/党团档案去向核实', defaultLossYuan: 20000, category: 'archive' },
  { id: 'radar-lease', title: '租房水电合同/押金续租节点排查', defaultLossYuan: 5000, category: 'contract' },
  { id: 'radar-exam', title: '省考/选调/招聘公告报名与资格材料核验', defaultLossYuan: 50000, category: 'exam' },
  { id: 'radar-social', title: '关键人际/搭子/家人未回核心信息清零', defaultLossYuan: 3000, category: 'relationship' },
  { id: 'radar-backup', title: '本地 Obsidian/题库/代码双份灾备同步', defaultLossYuan: 10000, category: 'backup' },
])

export function defaultSelfOsState(now = Date.now()) {
  return {
    v: 1,
    workspaceConfig: {
      preset: 'cabinet',
      disabledFeatures: [],
      featureAliases: {},
      hiddenDepartments: [],
      departmentAliases: { ...DEFAULT_DEPARTMENT_ALIASES },
      updatedAt: now,
    },
    practice: {
      domains: [
        { id: 'dom-exam', name: '考公上岸' },
        { id: 'dom-job', name: '就业兜底' },
      ],
      activities: [],
      problems: [],
      solutions: [],
      sessions: [],
    },
    habits: [],
    journal: [],
    metrics: [],
    importantDays: [],
    achievements: [],
    prepChecklists: [
      {
        id: 'prep-go-out',
        title: '出门/去自习室前 30 秒检查清单',
        items: [
          { id: 'p1', label: '手机充电宝 + 耳机', done: false },
          { id: 'p2', label: '草稿纸与两支黑笔', done: false },
          { id: 'p3', label: '门锁/钥匙/水杯', done: false },
        ],
      },
    ],
    lifeRiskDesk: {
      lastRadarAt: 0,
      risks: [
        {
          id: 'risk-mother-ss',
          title: '母亲社保缴费年限与补缴/退休测算',
          estimatedLossYuan: 30000,
          deadline: '',
          status: 'open',
          linkedFolderId: '',
          notes: '缺前置摸底易错过补缴窗口或选错档次，需三步脱敏照稿拆弹。',
          createdAt: now,
          updatedAt: now,
        },
      ],
    },
    updatedAt: now,
  }
}

export function cleanSelfOsState(raw = {}, now = Date.now()) {
  const def = defaultSelfOsState(now)
  const s = raw && typeof raw === 'object' ? raw : {}
  const wcRaw = s.workspaceConfig && typeof s.workspaceConfig === 'object' ? s.workspaceConfig : {}
  const preset = WORKSPACE_PRESETS.includes(wcRaw.preset) ? wcRaw.preset : 'cabinet'
  const pr = s.practice && typeof s.practice === 'object' ? s.practice : {}
  const lr = s.lifeRiskDesk && typeof s.lifeRiskDesk === 'object' ? s.lifeRiskDesk : {}
  return {
    v: 1,
    workspaceConfig: {
      preset,
      disabledFeatures: [...new Set((Array.isArray(wcRaw.disabledFeatures) ? wcRaw.disabledFeatures : []).filter((f) => ALL_FEATURES.includes(f)))],
      featureAliases: wcRaw.featureAliases && typeof wcRaw.featureAliases === 'object' ? wcRaw.featureAliases : {},
      hiddenDepartments: [...new Set((Array.isArray(wcRaw.hiddenDepartments) ? wcRaw.hiddenDepartments : []).filter((d) => BUILTIN_DEPARTMENTS.includes(d)))],
      departmentAliases: {
        ...DEFAULT_DEPARTMENT_ALIASES,
        ...(wcRaw.departmentAliases && typeof wcRaw.departmentAliases === 'object' ? wcRaw.departmentAliases : {}),
      },
      updatedAt: Number(wcRaw.updatedAt) || now,
    },
    practice: {
      domains: Array.isArray(pr.domains) && pr.domains.length ? pr.domains : def.practice.domains,
      activities: Array.isArray(pr.activities) ? pr.activities : [],
      problems: Array.isArray(pr.problems) ? pr.problems : [],
      solutions: Array.isArray(pr.solutions) ? pr.solutions : [],
      sessions: Array.isArray(pr.sessions) ? pr.sessions.slice(-200) : [],
    },
    habits: Array.isArray(s.habits) ? s.habits : [],
    journal: Array.isArray(s.journal) ? s.journal.slice(-300) : [],
    metrics: Array.isArray(s.metrics) ? s.metrics.slice(-180) : [],
    importantDays: Array.isArray(s.importantDays) ? s.importantDays : [],
    achievements: Array.isArray(s.achievements) ? s.achievements : [],
    prepChecklists: Array.isArray(s.prepChecklists) ? s.prepChecklists : def.prepChecklists,
    lifeRiskDesk: {
      lastRadarAt: Number(lr.lastRadarAt) || 0,
      risks: Array.isArray(lr.risks) && lr.risks.length ? lr.risks : def.lifeRiskDesk.risks,
    },
    updatedAt: Number(s.updatedAt) || now,
  }
}

/** Applies one-tap workspace preset (`minimal | standard | cabinet`) without deleting any user data. */
export function applyWorkspaceConfig(stateRaw, payload = {}, now = Date.now()) {
  const s = cleanSelfOsState(stateRaw, now)
  const wc = { ...s.workspaceConfig }
  if (payload.preset && WORKSPACE_PRESETS.includes(payload.preset)) {
    wc.preset = payload.preset
    const keepSet = PRESET_ENABLED[payload.preset]
    wc.disabledFeatures = ALL_FEATURES.filter((f) => !keepSet.has(f))
  }
  if (Array.isArray(payload.disabledFeatures)) {
    wc.disabledFeatures = [...new Set(payload.disabledFeatures.filter((f) => ALL_FEATURES.includes(f)))]
  }
  if (payload.toggleFeature && ALL_FEATURES.includes(payload.toggleFeature)) {
    const set = new Set(wc.disabledFeatures)
    if (set.has(payload.toggleFeature)) set.delete(payload.toggleFeature)
    else set.add(payload.toggleFeature)
    wc.disabledFeatures = [...set]
  }
  if (payload.departmentAliases && typeof payload.departmentAliases === 'object') {
    wc.departmentAliases = { ...wc.departmentAliases, ...payload.departmentAliases }
  }
  if (Array.isArray(payload.hiddenDepartments)) {
    wc.hiddenDepartments = [...new Set(payload.hiddenDepartments.filter((d) => BUILTIN_DEPARTMENTS.includes(d)))]
  }
  wc.updatedAt = now
  return {
    ok: true,
    workspaceConfig: wc,
    enabledFeatures: ALL_FEATURES.filter((f) => !wc.disabledFeatures.includes(f)),
    state: { ...s, workspaceConfig: wc, updatedAt: now },
  }
}

/**
 * Practice tree placement & cycle guards adapted from SELF_OS_public `modules/practice/rules.ts` (MIT).
 */
export function upsertPracticeEntity(stateRaw, kind = 'problem', payload = {}, now = Date.now()) {
  const s = cleanSelfOsState(stateRaw, now)
  const pr = { ...s.practice }
  const id = clip(payload.id, 60) || `${kind.slice(0, 3)}-${now.toString(36).slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`

  if (kind === 'domain') {
    const name = clip(payload.name || payload.title, 60)
    if (!name) return { ok: false, error: '领域名称不能为空', state: s }
    const next = [...pr.domains.filter((d) => d.id !== id), { id, name }]
    return { ok: true, entity: { id, name }, state: { ...s, practice: { ...pr, domains: next }, updatedAt: now } }
  }
  if (kind === 'activity') {
    const domainId = clip(payload.domainId, 60)
    const name = clip(payload.name || payload.title, 80)
    if (!pr.domains.some((d) => d.id === domainId)) return { ok: false, error: 'INVALID_ACTIVITY_DOMAIN', state: s }
    if (!name) return { ok: false, error: '子领域名称不能为空', state: s }
    const entity = { id, domainId, name }
    return { ok: true, entity, state: { ...s, practice: { ...pr, activities: [...pr.activities.filter((a) => a.id !== id), entity] }, updatedAt: now } }
  }
  if (kind === 'problem') {
    const domainId = clip(payload.domainId, 60)
    const activityId = clip(payload.activityId, 60)
    const title = clip(payload.title, 120)
    if (!pr.domains.some((d) => d.id === domainId)) return { ok: false, error: 'INVALID_PROBLEM_DOMAIN', state: s }
    if (activityId) {
      const act = pr.activities.find((a) => a.id === activityId)
      if (!act || act.domainId !== domainId) return { ok: false, error: 'INVALID_ACTIVITY_DOMAIN', state: s }
    }
    if (!title) return { ok: false, error: '问题标题不能为空', state: s }
    const entity = { id, domainId, activityId, title, status: payload.status === 'solved' ? 'solved' : 'open', updatedAt: now }
    return { ok: true, entity, state: { ...s, practice: { ...pr, problems: [...pr.problems.filter((p) => p.id !== id), entity] }, updatedAt: now } }
  }
  if (kind === 'solution') {
    const problemId = clip(payload.problemId, 60)
    const parentId = clip(payload.parentId, 60)
    const title = clip(payload.title, 120)
    const prob = pr.problems.find((p) => p.id === problemId)
    if (!prob) return { ok: false, error: '问题不存在', state: s }
    if (!title) return { ok: false, error: '方案名称不能为空', state: s }
    // Parent cycle & same-problem check from SELF_OS_public
    let curParent = parentId
    const seen = new Set([id])
    for (let depth = 0; curParent; depth++) {
      if (depth >= 100) return { ok: false, error: 'TREE_TOO_DEEP', state: s }
      if (seen.has(curParent)) return { ok: false, error: 'CYCLE', state: s }
      seen.add(curParent)
      const parentObj = pr.solutions.find((sol) => sol.id === curParent)
      if (!parentObj || parentObj.problemId !== problemId) return { ok: false, error: 'INVALID_PARENT', state: s }
      curParent = parentObj.parentId || ''
    }
    const entity = {
      id,
      domainId: prob.domainId,
      problemId,
      parentId,
      title,
      dagFolderId: clip(payload.dagFolderId, 60),
      status: ['trying', 'proven', 'dropped'].includes(payload.status) ? payload.status : 'trying',
      updatedAt: now,
    }
    return { ok: true, entity, state: { ...s, practice: { ...pr, solutions: [...pr.solutions.filter((sol) => sol.id !== id), entity] }, updatedAt: now } }
  }
  if (kind === 'session') {
    const minutes = clampInt(payload.minutes, 1, 600, 15)
    const entity = {
      id,
      domainId: clip(payload.domainId, 60),
      problemId: clip(payload.problemId, 60),
      solutionId: clip(payload.solutionId, 60),
      minutes,
      note: clip(payload.note, 200),
      at: now,
    }
    return { ok: true, entity, state: { ...s, practice: { ...pr, sessions: [...pr.sessions, entity].slice(-200) }, updatedAt: now } }
  }
  return { ok: false, error: 'unknown-practice-kind', state: s }
}

/** Rule-versioned habits (`check | count | checklist`) adapted from SELF_OS_public. */
export function upsertHabit(stateRaw, payload = {}, now = Date.now()) {
  const s = cleanSelfOsState(stateRaw, now)
  const id = clip(payload.id, 60) || `hab-${now.toString(36).slice(-5)}`
  const existing = s.habits.find((h) => h.id === id)
  const title = clip(payload.title || existing?.title, 80)
  if (!title) return { ok: false, error: '习惯标题不能为空', state: s }
  const ruleText = clip(payload.rule || existing?.rule || '每日完成一次', 140)
  const versions = Array.isArray(existing?.ruleVersions) ? [...existing.ruleVersions] : []
  if (!existing || existing.rule !== ruleText) {
    versions.push({ rule: ruleText, at: now })
  }
  const habit = {
    id,
    title,
    kind: ['check', 'count', 'checklist'].includes(payload.kind || existing?.kind) ? (payload.kind || existing?.kind) : 'check',
    rule: ruleText,
    ruleVersions: versions.slice(-20),
    logs: existing?.logs || {},
    updatedAt: now,
  }
  return { ok: true, habit, state: { ...s, habits: [...s.habits.filter((h) => h.id !== id), habit], updatedAt: now } }
}

export function checkinHabit(stateRaw, { habitId, day = '', value = 1, now = Date.now(), tz = 'Asia/Shanghai' } = {}) {
  const s = cleanSelfOsState(stateRaw, now)
  const d = day || dayString(now, tz)
  const idx = s.habits.findIndex((h) => h.id === String(habitId || ''))
  if (idx < 0) return { ok: false, error: '习惯不存在', state: s }
  const h = s.habits[idx]
  const logs = { ...(h.logs || {}), [d]: value }
  const next = [...s.habits]
  next[idx] = { ...h, logs, updatedAt: now }
  return { ok: true, habit: next[idx], day: d, state: { ...s, habits: next, updatedAt: now } }
}

export function addJournalOrMetric(stateRaw, { type = 'journal', text = '', energy = 3, focus = 3, body = 3, day = '', now = Date.now(), tz = 'Asia/Shanghai' } = {}) {
  const s = cleanSelfOsState(stateRaw, now)
  const d = day || dayString(now, tz)
  if (type === 'metrics') {
    const entry = {
      day: d,
      energy: clampInt(energy, 1, 5, 3),
      focus: clampInt(focus, 1, 5, 3),
      body: clampInt(body, 1, 5, 3),
      note: clip(text, 200),
      at: now,
    }
    const metrics = [...s.metrics.filter((m) => m.day !== d), entry].sort((a, b) => a.day.localeCompare(b.day)).slice(-180)
    return { ok: true, entry, state: { ...s, metrics, updatedAt: now } }
  }
  const cleanText = clip(text, 600)
  if (!cleanText) return { ok: false, error: '内容不能为空', state: s }
  const entry = { id: `j-${now.toString(36)}`, day: d, text: cleanText, at: now }
  return { ok: true, entry, state: { ...s, journal: [entry, ...s.journal].slice(0, 300), updatedAt: now } }
}

export function upsertImportantDay(stateRaw, payload = {}, now = Date.now()) {
  const s = cleanSelfOsState(stateRaw, now)
  const id = clip(payload.id, 60) || `day-${now.toString(36).slice(-5)}`
  const title = clip(payload.title, 80)
  const date = clip(payload.date, 16)
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, error: '需提供标题与 YYYY-MM-DD 日期', state: s }
  }
  const item = { id, title, date, track: clip(payload.track, 24) || 'primary', updatedAt: now }
  const list = [...s.importantDays.filter((x) => x.id !== id), item].sort((a, b) => a.date.localeCompare(b.date))
  return { ok: true, item, state: { ...s, importantDays: list, updatedAt: now } }
}

export function addAchievement(stateRaw, payload = {}, now = Date.now(), tz = 'Asia/Shanghai') {
  const s = cleanSelfOsState(stateRaw, now)
  const title = clip(payload.title, 100)
  if (!title) return { ok: false, error: '成就标题不能为空', state: s }
  const id = `ach-${now.toString(36).slice(-5)}`
  const item = {
    id,
    title,
    date: dayString(now, tz),
    stage: clip(payload.stage, 32) || '战役结项',
    body: clip(payload.body, 320),
    echo: clip(payload.echo, 160),
    engraveToWanshiming: payload.engraveToWanshiming === true,
    at: now,
  }
  return {
    ok: true,
    item,
    stelePayload: {
      title: item.title,
      stage: item.stage,
      category: '战役',
      body: item.body || item.title,
      echo: item.echo || '实战结项入碑，非空想清单。',
      starred: true,
    },
    state: { ...s, achievements: [item, ...s.achievements].slice(0, 120), updatedAt: now },
  }
}

export function togglePrepItem(stateRaw, { checklistId, itemId, resetAll = false, now = Date.now() } = {}) {
  const s = cleanSelfOsState(stateRaw, now)
  const next = s.prepChecklists.map((cl) => {
    if (cl.id !== checklistId) return cl
    return {
      ...cl,
      items: cl.items.map((it) => ({
        ...it,
        done: resetAll ? false : (it.id === itemId ? !it.done : it.done),
      })),
    }
  })
  return { ok: true, prepChecklists: next, state: { ...s, prepChecklists: next, updatedAt: now } }
}

export function upsertPrepChecklist(stateRaw, { checklistId = '', title = '', addItemLabel = '', removeItemId = '', items = null, now = Date.now() } = {}) {
  const s = cleanSelfOsState(stateRaw, now)
  const cleanId = clip(checklistId, 60)
  const existing = cleanId ? s.prepChecklists.find((c) => c.id === cleanId) : null
  if (existing) {
    let nextItems = Array.isArray(existing.items) ? [...existing.items] : []
    const delId = clip(removeItemId, 60)
    if (delId) nextItems = nextItems.filter((it) => it.id !== delId)
    const addLabel = clip(addItemLabel, 120)
    if (addLabel) {
      nextItems.push({ id: `pi-${now.toString(36).slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`, label: addLabel, done: false })
    }
    const nextTitle = clip(title, 80) || existing.title
    const updated = { ...existing, title: nextTitle, items: nextItems.slice(0, 40) }
    const next = s.prepChecklists.map((c) => (c.id === existing.id ? updated : c))
    return { ok: true, checklist: updated, prepChecklists: next, state: { ...s, prepChecklists: next, updatedAt: now } }
  }
  const cleanTitle = clip(title, 80)
  if (!cleanTitle) return { ok: false, error: '清单标题不能为空', state: s }
  const id = cleanId || `prep-${now.toString(36).slice(-5)}-${Math.floor(Math.random() * 90 + 10)}`
  const initialLabels = Array.isArray(items)
    ? items.map((x) => clip(typeof x === 'string' ? x : x?.label, 120)).filter(Boolean)
    : (clip(addItemLabel, 120) ? [clip(addItemLabel, 120)] : [])
  const created = {
    id,
    title: cleanTitle,
    items: initialLabels.slice(0, 40).map((label, idx) => ({ id: `pi-${now.toString(36).slice(-4)}-${idx + 1}`, label, done: false })),
  }
  const next = [...s.prepChecklists, created].slice(-20)
  return { ok: true, checklist: created, prepChecklists: next, state: { ...s, prepChecklists: next, updatedAt: now } }
}

/**
 * Generates the low-friction 3-step DAG playbook for Mother's Social Security OR any scanned radar risk.
 */
export function buildRiskDefusalPlaybookText(riskTitle = '母亲社保核查', estimatedLossYuan = 30000) {
  if (/社保|医保/.test(riskTitle)) {
    return [
      `【大肥鱼分析剧本】${riskTitle}（潜在损失 ¥${estimatedLossYuan}）`,
      'Step 1 | 目标：3 分钟零社交摸底参保地与已缴年限 | 需调用：微信 15m | 奖励：+15m | 坡位：上坡',
      '揭示材料：直接发给母亲 3 句原话（复制即发）：「妈，帮我微信搜“电子社保卡”点进去截个参保缴费记录图发我，我顺手帮你算算退休档位划算不。」只看城市、职工还是居民、累计月数。',
      '思考验收：提交缴费截图或口述“城市+累计年数”3 要素',
      'Step 2 | 目标：对照本地政策算清补缴/退费最优档位 | 需调用：Gemini,浏览器 20m | 奖励：+20m | 坡位：上坡 | 前置：Step 1',
      '揭示材料：把母亲发来的城市+年数喂给 Gemini 或本机资料，只核对两个数字：距最低年限差几个月、一次性补缴 vs 逐年续缴净差额。',
      '思考验收：口述或写出「选方案A还是方案B + 差额多少」',
      'Step 3 | 目标：照稿拨打 12333 电话核实经办窗口与材料 | 需调用：电话 10m | 奖励：+25m | 坡位：下坡 | 前置：Step 2',
      '揭示材料：照念 3 句脚本：①「您好，帮我查下某地居民/灵活就业人员社保差X年到龄的处理口径」②「线下/线上办需要带什么证件原件」③「截止窗口期到几号」。',
      '思考验收：提交通话结论与下一步经办日期',
    ].join('\n')
  }
  if (/住院|医疗|转院|确诊|手术|危重|就医/.test(riskTitle)) {
    return [
      `【大肥鱼分析剧本】${riskTitle}（潜在延误风险 ¥${estimatedLossYuan}）`,
      'Step 1 | 目标：越过家属二传，直接向主管医生取回 3 项一手硬指标 | 需调用：电话,微信 15m | 奖励：+20m | 坡位：上坡',
      '揭示材料：禁止只问老人“严不严重”。直接找主管医生或值班医生问清 3 句话：①「目前核心诊断与关键检验危急值是什么？」②「本地医院能否处理，是否建议转上级医院？」③「最佳转院/干预时间窗还有几小时/几天？」拍照留存病历首页与检验单。',
      '思考验收：提交主管医生原话结论 + 检验单/病历照片 + 是否需转院（是/否）',
      'Step 2 | 目标：60 分钟内核验目标医院床位/急诊绿色通道与转诊要件 | 需调用：电话,Gemini,浏览器 20m | 奖励：+25m | 坡位：上坡 | 前置：Step 1',
      '揭示材料：若医生建议或家属判断存疑，立刻拨打目标三甲医院急诊/对应专科分诊台，同时核清两件事：接收条件（需带哪些影像/片子/出院小结）及医保转诊备案手续。',
      '思考验收：写出目标医院答复（可接诊时间 / 需准备材料清单）',
      'Step 3 | 目标：书面锁定家属决策与转运/签字时间点 | 需调用：微信,电话 10m | 奖励：+25m | 坡位：下坡 | 前置：Step 2',
      '揭示材料：把医生原话+上级医院答复整理成 4 行结论发家庭群，明确“今天几点签字/几点联系120转运”，防止老人怕麻烦反复拖延。',
      '思考验收：提交家庭群决策截图或签字转院落定时间',
    ].join('\n')
  }
  return [
    `【大肥鱼分析剧本】${riskTitle}（潜在损失 ¥${estimatedLossYuan}）`,
    `Step 1 | 目标：收集「${riskTitle}」4项核心缺口事实 | 需调用：微信,浏览器 15m | 奖励：+15m | 坡位：上坡`,
    '揭示材料：只回答 4 个空格：涉及城市/机构、当前进度截图、硬截止日、不办的真实损失。',
    '思考验收：补齐至少 3 项客观事实截图或文字',
    `Step 2 | 目标：确认唯一最小破局动作并落盘 | 需调用：电话,Gemini 15m | 奖励：+20m | 坡位：下坡 | 前置：Step 1`,
    '揭示材料：写出今天即可做完的物理动作（发一条消息 / 打一个电话 / 交一份材料）。',
    '思考验收：提交真实处理凭证与下步日期',
  ].join('\n')
}

export function scanLifeRiskRadar(stateRaw, { pickedIds = [], now = Date.now() } = {}) {
  const s = cleanSelfOsState(stateRaw, now)
  const pickedSet = new Set(Array.isArray(pickedIds) ? pickedIds : [])
  const existingTitles = new Set(s.lifeRiskDesk.risks.map((r) => r.title))
  const added = []
  for (const item of BIWEEKLY_RADAR_ITEMS) {
    if (!pickedSet.has(item.id) || existingTitles.has(item.title)) continue
    const risk = {
      id: `risk-${now.toString(36).slice(-4)}-${added.length + 1}`,
      title: item.title,
      estimatedLossYuan: item.defaultLossYuan,
      deadline: '',
      status: 'open',
      linkedFolderId: '',
      notes: '双周风控雷达勾选建档',
      createdAt: now,
      updatedAt: now,
    }
    added.push(risk)
  }
  const lr = {
    lastRadarAt: now,
    risks: [...added, ...s.lifeRiskDesk.risks].slice(0, 30),
  }
  return { ok: true, added, lifeRiskDesk: lr, state: { ...s, lifeRiskDesk: lr, updatedAt: now } }
}
