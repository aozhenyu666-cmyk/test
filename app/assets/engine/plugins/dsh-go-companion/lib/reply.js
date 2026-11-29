// dsh-go-companion · P3 两种「没开口」的区分（第八轮）
//
// 施工书里最容易被糊过去的一条：「没答对」和「没认真答」是两件事，
// 惩罚也必须是两件事——答错只重打，敷衍才走升级。
//
// 度量复用 capabilities.js（那是 J3 就在用的同一套），这里只做分类与重合率。

import { countChars, countConcreteNouns, countTopics, fillerRatio, hasConclusion } from './capabilities.js'

/** 口水话的四个代码判据。 */
export const SHORT_CHARS = 8
export const FILLER_MAX = 0.5
export const OVERLAP_MAX = 0.7
/** 与最近几条比重合。 */
export const RECENT = 5
/** 超过这么多字还没结论句就算「长而无结论」。 */
export const LONG_CHARS = 80

/** 字二元组的 Jaccard 重合率：0 到 1。 */
export function overlap(a, b) {
  const grams = (s) => {
    const t = String(s || '').replace(/\s+/g, '')
    const out = new Set()
    for (let i = 0; i < t.length - 1; i += 1) out.add(t.slice(i, i + 2))
    return out
  }
  const A = grams(a)
  const B = grams(b)
  if (!A.size || !B.size) return 0
  let hit = 0
  for (const g of A) if (B.has(g)) hit += 1
  return hit / (A.size + B.size - hit)
}

/** 和最近几条里最像的那一条的重合率。 */
export function maxOverlap(text, recent) {
  const list = Array.isArray(recent) ? recent.slice(-RECENT) : []
  let best = 0
  for (const r of list) best = Math.max(best, overlap(text, r))
  return best
}

/**
 * 这一句是口水话吗。
 * @returns {{perfunctory:boolean, why:string, metrics:object}}
 */
export function isPerfunctory(text, recent) {
  const raw = String(text || '')
  const metrics = {
    chars: countChars(raw),
    nouns: countConcreteNouns(raw),
    filler: fillerRatio(raw),
    overlap: maxOverlap(raw, recent),
  }
  // 不作答。
  if (!raw.trim()) return { perfunctory: true, why: '没作答', metrics }
  if (metrics.chars < SHORT_CHARS) return { perfunctory: true, why: '不到 ' + SHORT_CHARS + ' 个字', metrics }
  if (metrics.nouns === 0) return { perfunctory: true, why: '一个具体名词都没有', metrics }
  if (metrics.filler > FILLER_MAX) return { perfunctory: true, why: '填充词太多', metrics }
  if (metrics.overlap > OVERLAP_MAX) return { perfunctory: true, why: '和刚才说的是同一句', metrics }
  return { perfunctory: false, why: '', metrics }
}

/** 这句算「混乱」吗（J4 的沟通上限，不是敷衍）。 */
export function isChaos(text) {
  const raw = String(text || '')
  if (countTopics(raw) >= 3) return { chaos: true, why: '说了三件以上' }
  if (countChars(raw) > LONG_CHARS && !hasConclusion(raw)) return { chaos: true, why: '说得长但没结论' }
  return { chaos: false, why: '' }
}

/**
 * 三分类 + 答对，一共四种结果。
 * 「答错」只重打，不罚；「敷衍」记一次走 P4；「混乱」只发压缩指令。
 * @param {{text:string, passed?:boolean|null, timedOut?:boolean, recent?:string[]}} input
 * @returns {{kind:'perfunctory'|'chaos'|'wrong'|'ok', why:string, metrics:object}}
 */
export function classify(input) {
  const text = String(input?.text || '')
  const recent = Array.isArray(input?.recent) ? input.recent : []

  // 超时按敷衍算——沉默比敷衍更贵，不能因为"没说话"就免罚。
  if (input?.timedOut) {
    const m = isPerfunctory(text, recent).metrics
    return { kind: 'perfunctory', why: '超时没答', metrics: m }
  }
  const p = isPerfunctory(text, recent)
  if (p.perfunctory) return { kind: 'perfunctory', why: p.why, metrics: p.metrics }

  const c = isChaos(text)
  if (c.chaos) return { kind: 'chaos', why: c.why, metrics: p.metrics }

  // 认真答了但不符合依据：只重打。
  if (input?.passed === false) return { kind: 'wrong', why: '不符合依据', metrics: p.metrics }
  return { kind: 'ok', why: '', metrics: p.metrics }
}

/** 这一拍该怎么处置。答错和敷衍在这里分岔，账本上也分开记。 */
export function handlingOf(kind) {
  if (kind === 'wrong') return { retry: true, penalize: false, note: '重打本拍，不罚' }
  if (kind === 'perfunctory') return { retry: true, penalize: true, note: '记一次敷衍，走升级' }
  if (kind === 'chaos') return { retry: true, penalize: false, note: '只发压缩指令，让他选一件' }
  return { retry: false, penalize: false, note: '过' }
}

const PERFUNCTORY_PHRASE_RE = /^(?:[嗯啊哦额呃呵哈哼行好成中对的呀呢吧嘛咯啦哇噢]+|对对对+|好好好+|是的+|行吧|好吧|知道了?|明白[了啦]?|收到[了啦]?|了解[了啦]?|可以[的吧]?|还行吧?|随便[吧啦]?|无所谓|没问题|有道理|很有道理|挺好的|不错|ok+|yes+|no+)$/i
const KEYBOARD_SMASH_RE = /(qwerty|asdfg|zxcvb|qaz|wsx|edc|12345|67890|abcdef)/i
const CONSONANT_RUN_RE = /[bcdfghjklmnpqrstvwxyz]{5,}/i
const SUBSTANCE_SLOT_RE = /(因为|所以|导致|前提|漏洞|如果|改|选|错在|卡在|发现|对比|结论|变成|升|降|反例|做了|完成|拆出|区别|条件|不是|而是|原因|假设|应该|先)/

/**
 * 0-Token 机械防敷衍硬闸门：统一拦住空白、乱码/键盘连敲、重复字符、纯应付词、过短、照抄题干与无实质回复。
 * @param {string} rawText
 * @param {{mode?:'chat'|'dice'|'delivery'|'recall', prompt?:string, minChars?:number, requireSlot?:boolean, energyTier?:string}} [opts]
 * @returns {{ok:boolean, code:string, why:string, hint:string}}
 */
export function mechanicalPerfunctoryGate(rawText, opts = {}) {
  const mode = ['chat', 'dice', 'delivery', 'recall'].includes(opts?.mode) ? opts.mode : 'chat'
  const energyTier = String(opts?.energyTier || 'L2').toUpperCase()
  const prompt = String(opts?.prompt || '').trim()
  const requireSlot = Boolean(opts?.requireSlot)
  const raw = String(rawText == null ? '' : rawText).trim()

  if (!raw) {
    return { ok: false, code: 'empty', why: '内容不能为空', hint: '先写出你的真实想法再提交' }
  }

  const compact = raw.replace(/\s+/g, '')
  const noPunct = compact.replace(/[\p{P}\p{S}]/gu, '')
  const hasZh = /[\u4e00-\u9fa5]/.test(noPunct)
  const hasAsciiWord = /[a-zA-Z]{2,}/.test(noPunct)

  if (!hasZh && !hasAsciiWord) {
    return { ok: false, code: 'gibberish', why: '不能只发纯数字或标点符号', hint: '用汉字说清你在做什么或你的判断' }
  }

  if (noPunct && PERFUNCTORY_PHRASE_RE.test(noPunct)) {
    return {
      ok: false,
      code: 'perfunctory_phrase',
      why: '拒收「嗯/对对对/知道啦」类敷衍应付词',
      hint: '说出具体哪一件事、依据是什么，或哪里卡住了',
    }
  }

  if (compact.length >= 3) {
    const freq = new Map()
    let maxCount = 0
    for (const ch of compact) {
      const n = (freq.get(ch) || 0) + 1
      freq.set(ch, n)
      if (n > maxCount) maxCount = n
    }
    if ((maxCount / compact.length) >= 0.65 || (compact.length >= 4 && freq.size < 3)) {
      return { ok: false, code: 'gibberish', why: '检测到重复字符刷屏或低信息输入', hint: '别敲重复字，写一句具体句子' }
    }
  }

  if (!hasZh && /^[a-zA-Z0-9]+$/.test(noPunct) && noPunct.length >= 5) {
    if (KEYBOARD_SMASH_RE.test(noPunct) || CONSONANT_RUN_RE.test(noPunct)) {
      return { ok: false, code: 'gibberish', why: '疑似无意义键盘乱码', hint: '请用真实中文说清你的判断' }
    }
  }

  if (mode === 'chat' && energyTier === 'L0') {
    return { ok: true, code: 'ok', why: '', hint: '' }
  }

  const defaultMin = mode === 'chat' ? 4 : (mode === 'delivery' ? 6 : 8)
  const minChars = Math.max(2, Number(opts?.minChars) || defaultMin)
  const charLen = countChars(raw)
  if (charLen < minChars) {
    return {
      ok: false,
      code: 'too_short',
      why: `内容过短（需至少 ${minChars} 个有效字，当前 ${charLen} 字）`,
      hint: '补全主语和具体动作/结论再发',
    }
  }

  if (prompt && countChars(prompt) >= 10 && overlap(raw, prompt) >= 0.72) {
    return {
      ok: false,
      code: 'prompt_copy',
      why: '不要照抄题目/原话凑字数，请用自己的话作答',
      hint: '换个说法，写出你自己得出的判断或卡点',
    }
  }

  if (mode !== 'chat') {
    const hasSubstance = countConcreteNouns(raw) >= 1 || /\d+[\u4e00-\u9fa5]+/.test(noPunct) || hasAsciiWord
    if (!hasSubstance) {
      return {
        ok: false,
        code: 'missing_substance',
        why: '缺少具体对象或事实名词，不能只写空话',
        hint: '点出具体知识点、题目动作或现实对象',
      }
    }
    if (requireSlot && !SUBSTANCE_SLOT_RE.test(raw)) {
      return {
        ok: false,
        code: 'missing_substance',
        why: '缺少因果/假设/行动槽位（只有描述没有推演）',
        hint: '补出【因为… / 错在… / 如果改…】那半句即可过关',
      }
    }
  }

  return { ok: true, code: 'ok', why: '', hint: '' }
}
