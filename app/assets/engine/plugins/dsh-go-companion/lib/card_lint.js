/**
 * dsh-go-companion · CardLint 静态制卡质检引擎（干净室自研实现）
 *
 * Enforces Wozniak-style minimum-information & cognitive-trap guards on flashcards / micro-quizzes
 * imported from Gemini or PC DeepTutor before syncing into Dafeiyu's offline bank:
 * 1. Front prompt <= 140 chars (keeps working memory uncluttered on phone lock screen)
 * 2. Back answer <= 120 chars & <= 3 list clauses (anti-answer-overload atomicity)
 * 3. No prefix answer leak (`front` contains exact normalized `back` >= 4 chars)
 * 4. No vague open set prompts ("有哪些/列出/包括什么") without explicit count cue ("3点/2类")
 * 5. Character trigram Jaccard similarity >= 0.78 duplicate guard against existing cards
 */

const normalizeText = (s) => String(s || '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')

function trigrams(s) {
  const clean = normalizeText(s)
  const set = new Set()
  if (clean.length < 3) {
    if (clean) set.add(clean)
    return set
  }
  for (let i = 0; i <= clean.length - 3; i++) {
    set.add(clean.slice(i, i + 3))
  }
  return set
}

export function jaccardTrigram(a, b) {
  const sa = trigrams(a)
  const sb = trigrams(b)
  if (!sa.size && !sb.size) return 1
  if (!sa.size || !sb.size) return 0
  let inter = 0
  for (const x of sa) {
    if (sb.has(x)) inter++
  }
  return inter / (sa.size + sb.size - inter)
}

/**
 * Validates a single card/micro-quiz candidate.
 * @returns {{ ok:boolean, score:number, issues:Array<{code:string, severity:'error'|'warn', message:string}> }}
 */
export function lintCard(card = {}, existingCards = []) {
  const front = String(card.front || card.stem || card.q || '').trim()
  const back = String(card.back || card.answer || card.a || '').trim()
  const issues = []

  if (!front) issues.push({ code: 'EMPTY_FRONT', severity: 'error', message: '正面题干不能为空' })
  if (!back) issues.push({ code: 'EMPTY_BACK', severity: 'error', message: '背面核心答案不能为空' })

  if (front.length > 140) {
    issues.push({ code: 'FRONT_TOO_LONG', severity: 'error', message: `正面超过 140 字（当前 ${front.length} 字），低工作记忆读屏易超载` })
  }
  if (back.length > 120) {
    issues.push({ code: 'BACK_OVERLOAD', severity: 'error', message: `背面超过 120 字（当前 ${back.length} 字），违反最小信息原则，请拆成多卡` })
  }

  const clauseCount = back.split(/[、，,;；\n]+/).map((x) => x.trim()).filter(Boolean).length
  if (clauseCount > 4) {
    issues.push({ code: 'TOO_MANY_CLAUSES', severity: 'warn', message: `背面包含 ${clauseCount} 个并列项（建议 ≤ 3 项，否则用闭合线或逐项拆分）` })
  }

  const nf = normalizeText(front)
  const nb = normalizeText(back)
  if (nb.length >= 4 && nf.includes(nb)) {
    issues.push({ code: 'PREFIX_ANSWER_LEAK', severity: 'error', message: '正面题干已直接泄露背面答案文本，无法产生主动提取' })
  }

  if (/(有哪些|包括什么|列举|说说.*特点)/.test(front) && !/(\d+\s*[个点项条类步种]|哪[一两三四五]\s*[个点项])/.test(front)) {
    issues.push({ code: 'VAGUE_SET_PROMPT', severity: 'error', message: '泛泛集合题未标明目标项数（如「哪3点」），易陷入无限发散' })
  }

  for (const prev of Array.isArray(existingCards) ? existingCards : []) {
    const pf = String(prev?.front || prev?.stem || prev?.q || '')
    if (!pf) continue
    const sim = jaccardTrigram(front, pf)
    if (sim >= 0.78) {
      issues.push({ code: 'DUPLICATE_CARD', severity: 'error', message: `与题库已有卡片高度重复（相似度 ${Math.round(sim * 100)}%）` })
      break
    }
  }

  const errors = issues.filter((i) => i.severity === 'error').length
  const warns = issues.filter((i) => i.severity === 'warn').length
  const score = Math.max(0, 100 - errors * 35 - warns * 15)
  return { ok: errors === 0, score, issues }
}

export function lintBatch(cards = [], existingCards = []) {
  const accepted = []
  const rejected = []
  const pool = [...(Array.isArray(existingCards) ? existingCards : [])]
  for (const card of Array.isArray(cards) ? cards : []) {
    const res = lintCard(card, pool)
    if (res.ok) {
      accepted.push({ ...card, lintScore: res.score, warnings: res.issues })
      pool.push(card)
    } else {
      rejected.push({ card, lintScore: res.score, issues: res.issues })
    }
  }
  return { accepted, rejected }
}
