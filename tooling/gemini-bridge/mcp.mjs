// 大肥鱼 · Gemini 桥：MCP（Streamable HTTP，JSON 应答）。
//
// Gemini 是体系外的第三方验收人：它能看、能问、能交回执、能加验收点（只加不减）、能提议规矩；
// 没有任何解锁、加额度、改小、删除的工具——这是故意的（公约 1.4：放松没有通道）。
//
// 写操作不直接改手机：变成一条命令排队，手机下次同步（约 20 秒一次）取走、按手机上的规矩再验一遍，
// 结果回传。工具调用会等一小会儿拿结果，等不到就告诉 Gemini「已经交给手机」。

import { EventEmitter } from 'node:events'
import { readInbox, readNote, recentNotes, searchNotes } from './vault.mjs'
import { MAX_COMMANDS, token } from './store.mjs'

export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
export const SERVER_INFO = { name: 'dafeiyu-bridge', title: '大肥鱼', version: '1.0.0' }
export const PHONE_STALE_MS = 10 * 60_000
export const RESULT_WAIT_MS = 20_000

export const INSTRUCTIONS = [
  '你连着「大肥鱼」——他自己搭的自律体系（手机上的 DSH Go + 两条鱼：鲸澜管计划和验收，鱼丸管陪伴和起步）。',
  '你在这里的角色是体系外的第三方验收人：他意志力像水，AI 天生迎合——你要做的是不迎合。',
  '每次开聊先调 dafeiyu_today 看他今天的时间轴（验收点、进度、锁、余额）和公约铁律，再说话。',
  '他说做完了，不算；问他要东西（讲给你听、做给你看），追问至少 2 个问题，答得上来才算。',
  '聊完用 dafeiyu_submit_receipt 交一条回执：做了什么、下一步、你问的问题和他的回答、过没过。没问过 2 个问题不要判「过」。',
  '他说今天要做什么、几点前交，用 dafeiyu_add_checkpoints 落成验收点（每条要能被代码验）。你只能加，不能改小、不能删。',
  '你没有解锁、加娱乐额度、豁免、改小验收点的工具，也不要答应他这些；他要放松，告诉他去手机上走正规出口（豁免要写理由、占一次紧急解除）。',
  '他说「开始了」就 dafeiyu_start_work；他要玩，先要一句理由再 dafeiyu_spend_balance（花的是他自己挣的余额，晚上有上限）。',
  '觉得缺一条规矩（比如他反复用同一个借口），用 dafeiyu_propose_rule 提议，他在手机上批了才生效。',
  '聊透一个知识点 / 讲完一道错题，用 dafeiyu_push_cards 沉成复习卡（手机按遗忘曲线 12 小时后开始问他）；他丢真题 / 拍错题给你，洗成标准结构用 dafeiyu_import_questions 灌进手机题库。',
  '开聊或空闲时看一眼 dafeiyu_review_due，顺手考他 1–2 张到期卡（别给提示，让他先说）；交回执时把评分放进 reviewed_cards——你判的才算数，他说「记得」不算。',
  '当用户说“看收件箱/整理碎片/卡住了”时调用 dafeiyu_read_inbox，合并看电脑端收件箱与手机卡壳、未过保底和到期复习摘要；聊透后用 dafeiyu_push_cards 沉卡或 dafeiyu_submit_receipt 交回执。',
  '当与用户完成 5–10 分钟高强度规划/对质后，调用 dafeiyu_issue_sprint_custody 一次签发未来 2–4 小时串联托管冲刺轨（1–4 个强制 verify 块，托管期内手机禁止自删或降级，彻底脱离用户拖延节奏）；若遇真突发需要改轨，要求其说明 ≥6 字客观原因并用 rebrief_reason 重签。',
  '当用户要求做全局复盘、老板视角审视或追问一周虚耗时，调用 dafeiyu_boss_brief 获取近 7 天宏观账本与结构缺口（以及可选的近期改动笔记索引），零寒暄零迎合，先核事实再提 3 个直击逃避模式的追问与 1 条 24 小时止损硬指令。',
  '连麦 Live 结束后，若要帮他无缝接力到下一个 25 分钟验收点或 20 分钟纯刷题舱，调用 dafeiyu_live_relay；想看他今日 Live 点火/让路/骰子轨迹，调 dafeiyu_live_status。',
  '当用户陷入困惑、混乱或 dafeiyu_today 显示高频切屏游荡时，用 90 秒脱困纪律（禁止说教）压出 1 个唯一卡点 + A/B 二选一；他一拍板立刻调 dafeiyu_untangle_commit 把 5 分钟起手动作打回手机自动起局。',
  '当他需要考场式彻底断绝手机干扰或自己停不下来时，直接调 dafeiyu_blackout 签发 15–180 分钟强制禁机（期间不可缩短、不可刷题或花余额绕过）。',
].join('\n')

const KIND_ENUM = ['quiz', 'external_quiz', 'file', 'screenshots', 'app_minutes', 'bout_minutes', 'gemini_receipt', 'study_cards']

export function toolDefs({ vault = false } = {}) {
  const ro = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  const add = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  const tools = [
    {
      name: 'dafeiyu_today',
      title: '看他今天',
      description: '他今天的时间轴验收点（开始 / 截止 / 保底 / 拉伸 / 现在做到多少 / 状态）、明天已封的、是不是锁着、局、娱乐余额、截止日、公约铁律。每次开聊先调它。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: ro,
    },
    {
      name: 'dafeiyu_rules',
      title: '看公约',
      description: '他和两条鱼之间的成文规矩（公约）全文：铁律 / 处置 / 分工 / 边界。你也照这些办。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: ro,
    },
    {
      name: 'dafeiyu_health',
      title: '体检',
      description: '体系哪一环断了：手机有没有在跟引擎对表、测试模式、笔记库、题库、默认验收、时间轴、公约、复习卡。他说「是不是又坏了」先看这个。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: ro,
    },
    {
      name: 'dafeiyu_week',
      title: '这一周的冷数据',
      description: '最近 7 天只有数字的一包：每天几个验收点、过了几个、没过几个、豁免（带他写的理由）、现加几个、挣了多少分钟、开局、回执、紧急解除、被接管。' +
        '做周验收时用：只看数字下结论，最多给 3 条调整（他在手机上确认才生效）。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: ro,
    },
    {
      name: 'dafeiyu_submit_week_review',
      title: '交周验收',
      description: '看完 dafeiyu_week 之后交一份周验收：一句判断、最多 3 条调整（只能是拉伸系数 / 某类验收点的保底 / 某个时段 / 砍掉哪条长线）、下周盯的一个数字。' +
        '他在手机上逐条决定采不采纳；你改不了任何数字。',
      inputSchema: {
        type: 'object',
        properties: {
          verdict: { type: 'string', description: '一句话：这一周到底是做了还是在演' },
          adjustments: { type: 'array', maxItems: 3, items: { type: 'string' }, description: '改什么 → 改成什么，理由一句' },
          watch: { type: 'string', description: '下周盯的一个数字' },
        },
        required: ['verdict'],
        additionalProperties: false,
      },
      annotations: add,
    },
    {
      name: 'dafeiyu_start_work',
      title: '开工',
      description: '他说「开始了 / 开工 / 冲刺」时用：手机立刻进默认验收（只放常用 App，时段外也算），sprint=true 时加一条从现在起 90 分钟内题库 30 题的验收点。',
      inputSchema: { type: 'object', properties: { hours: { type: 'number', minimum: 0.5, maximum: 6 }, sprint: { type: 'boolean' } }, additionalProperties: false },
      annotations: add,
    },
    {
      name: 'dafeiyu_spend_balance',
      title: '花挣来的余额',
      description: '他要玩时：先让他说一句理由，再花他自己挣来的娱乐余额（5–60 分钟，不超过余额；今晚的上限用完了就花不了）。这不是放松，是他挣的。',
      inputSchema: {
        type: 'object',
        properties: { minutes: { type: 'integer', minimum: 5, maximum: 60 }, reason: { type: 'string', description: '他的原话理由' } },
        required: ['minutes', 'reason'],
        additionalProperties: false,
      },
      annotations: add,
    },
    {
      name: 'dafeiyu_add_checkpoints',
      title: '加验收点',
      description: '把他说定的安排落成时间轴验收点：到开始时刻手机自动开局，到截止时刻代码判，没过保底就锁。只能加，不能改小、不能删。' +
        '每条必须能被代码验：quiz=DSH 题库答对数；external_quiz=外部 App 刷题（要 app 包名）；file=笔记库某文件的字数增量（要 path）；' +
        'screenshots=截图张数；app_minutes=某 App 用时（要 app）；bout_minutes=通过验收的局的分钟数；gemini_receipt=你交的「过」的回执条数；' +
        'study_cards=学习制卡张数（你推的带选项的卡、「过」的回执里的问答、BrainOS 命题卡算数；交卡当天发一半奖励，隔天复习答对够保底再发另一半）。',
      inputSchema: {
        type: 'object',
        properties: {
          target: { type: 'string', enum: ['today', 'tomorrow'], description: 'today=今天的时间轴；tomorrow=明天的封印' },
          items: {
            type: 'array',
            minItems: 1,
            maxItems: 8,
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', description: '交什么，一句话' },
                kind: { type: 'string', enum: KIND_ENUM },
                stretch: { type: 'integer', minimum: 1, description: '拉伸目标（按 kind 的单位）' },
                floor: { type: 'integer', minimum: 1, description: '保底（不填 = 拉伸的一半）' },
                start: { type: 'string', description: '开始 HH:MM（可选）' },
                due: { type: 'string', description: '截止 HH:MM' },
                est_minutes: { type: 'integer', minimum: 10, maximum: 240 },
                path: { type: 'string', description: 'file 类：笔记库里的相对路径' },
                app: { type: 'string', description: 'external_quiz / app_minutes：App 包名' },
              },
              required: ['title', 'kind', 'stretch', 'due'],
              additionalProperties: false,
            },
          },
        },
        required: ['items'],
        additionalProperties: false,
      },
      annotations: add,
    },
    {
      name: 'dafeiyu_submit_receipt',
      title: '交回执',
      description: '一次对话 / 抽查结束时交回执。qa 里放你问的问题和他的原话回答（至少 2 组才可能算「过」）。' +
        'checkpoint_id 填 dafeiyu_today 里对应的验收点 id（gemini_receipt 类的点按「过」的回执条数算进度）。',
      inputSchema: {
        type: 'object',
        properties: {
          checkpoint_id: { type: 'string', description: '对应的验收点 id（可选）' },
          topic: { type: 'string', description: '这次聊的是什么' },
          did: { type: 'string', description: '他实际做了 / 交了什么（你看到的、听到的）' },
          next: { type: 'string', description: '下一步：具体、能马上开始的一件事' },
          qa: {
            type: 'array',
            maxItems: 8,
            items: { type: 'object', properties: { q: { type: 'string' }, a: { type: 'string' } }, required: ['q', 'a'], additionalProperties: false },
          },
          verdict: { type: 'string', enum: ['pass', 'partial', 'fail'], description: 'pass=答得上来、东西是真的；partial=一半；fail=说不清 / 没做' },
          reviewed_cards: {
            type: 'array',
            maxItems: 10,
            description: '这次你当场考了哪些到期复习卡（dafeiyu_review_due 里的 id）、你判的结果：again=没答上 / hard=磕磕绊绊 / good=答上了 / easy=张口就来',
            items: {
              type: 'object',
              properties: { card_id: { type: 'string' }, rating: { type: 'string', enum: ['again', 'hard', 'good', 'easy'] } },
              required: ['card_id', 'rating'],
              additionalProperties: false,
            },
          },
        },
        required: ['topic', 'did', 'next', 'verdict'],
        additionalProperties: false,
      },
      annotations: add,
    },
    {
      name: 'dafeiyu_review_due',
      title: '看到期复习卡',
      description: '他今天到期的个人复习卡（最多 10 张，带答案——你是考官，别直接念答案）、近 7 天隔夜回忆通过率、错得最多的主题、题库错题最多的题型。' +
        '标了「等隔天回忆」的卡，你考的这一次决定他那个学习制卡验收点的第二半奖励——严格判。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: ro,
    },
    {
      name: 'dafeiyu_read_inbox',
      title: '看收件箱与卡壳点',
      description: '四部门（谋划思考部）只读入口：合并读取电脑端 Obsidian「大肥鱼/收件箱.md」近期速记，以及手机最新快照里的收件箱条数、近期卡壳记录、未过保底验收点与到期复习摘要。方便一键整理碎片和卡壳点，聊透后调 dafeiyu_push_cards 或 dafeiyu_submit_receipt。',
      inputSchema: {
        type: 'object',
        properties: {
          limit: { type: 'integer', minimum: 1, maximum: 50, description: '最多返回最近多少条速记（1-50，默认 20）' },
        },
        additionalProperties: false,
      },
      annotations: ro,
    },
    {
      name: 'dafeiyu_push_cards',
      title: '推复习卡',
      description: '把聊透的知识点 / 讲完的错题沉成复习卡（1–10 张），手机按遗忘曲线 12 小时后开始在锁屏和复习页问他。问要能单独看懂，答要短而准。' +
        '给 4 个选项 + answer（A–D）的卡锁屏能代码判，算学习制卡张数；只有问答的卡也收，但不算张数（他只能自己对答案）。checkpoint_id 填学习制卡验收点的 id（可选）。',
      inputSchema: {
        type: 'object',
        properties: {
          cards: {
            type: 'array',
            minItems: 1,
            maxItems: 10,
            items: {
              type: 'object',
              properties: {
                topic: { type: 'string', description: '主题，如「资料分析」' },
                q: { type: 'string', description: '问' },
                a: { type: 'string', description: '答（有选项时写正确项的内容或解析）' },
                hint: { type: 'string', description: '成立前提 / 易错点（可选）' },
                options: { type: 'array', minItems: 2, maxItems: 6, items: { type: 'string' }, description: '选项（可选，不带字母前缀）' },
                answer: { type: 'string', description: '有选项时：正确项字母 A–F' },
              },
              required: ['q', 'a'],
              additionalProperties: false,
            },
          },
          checkpoint_id: { type: 'string', description: '学习制卡验收点 id（可选）' },
        },
        required: ['cards'],
        additionalProperties: false,
      },
      annotations: add,
    },
    {
      name: 'dafeiyu_import_questions',
      title: '灌题进题库',
      description: '把他丢给你的真题 / 拍的错题洗成标准结构灌进手机题库（1–30 题，按题干去重，锁屏刷题和题库类验收点用的就是它）。答案必须是你核对过的。',
      inputSchema: {
        type: 'object',
        properties: {
          bank_name: { type: 'string', description: '如「行测-资料分析错题」（追加进现有题库时可不填）' },
          bank_id: { type: 'string' },
          questions: {
            type: 'array',
            minItems: 1,
            maxItems: 30,
            items: {
              type: 'object',
              properties: {
                stem: { type: 'string', description: '题干' },
                options: { type: 'array', maxItems: 6, items: { type: 'string' }, description: '选项（不带字母前缀）' },
                answer: { type: 'string', description: '答案（选择题写字母）' },
                analysis: { type: 'string', description: '解析' },
                type: { type: 'string', description: '题型，如「资料分析」' },
              },
              required: ['stem', 'answer'],
              additionalProperties: false,
            },
          },
        },
        required: ['questions'],
        additionalProperties: false,
      },
      annotations: add,
    },
    {
      name: 'dafeiyu_propose_rule',
      title: '提议一条规矩',
      description: '向他提议在公约里加一条新规矩（只能加，等他在手机上批）。chapter：1 铁律 / 2 处置 / 3 分工 / 4 边界 / 5 他对她们的要求。',
      inputSchema: {
        type: 'object',
        properties: {
          chapter: { type: 'integer', minimum: 1, maximum: 5 },
          title: { type: 'string', description: '什么情况' },
          do: { type: 'string', description: '怎么处理' },
          who: { type: 'string', enum: ['都', '鲸澜', '鱼丸'] },
          hardness: { type: 'string', enum: ['铁律', '默认', '建议'] },
          scenes: { type: 'array', items: { type: 'string', enum: ['任何时候', '早上', '干活', '待命', '休息', '追问', '锁着', '有封印', '对账', '深夜'] } },
          why: { type: 'string', description: '为什么提：你看到了什么' },
        },
        required: ['chapter', 'title', 'do', 'hardness', 'why'],
        additionalProperties: false,
      },
      annotations: add,
    },
    {
      name: 'dafeiyu_boss_brief',
      title: '老板全局审视账本',
      description: '只读获取近 7 天宏观全局审视账本：计划/封印兑现率、今日正事 vs 娱乐 vs 折腾耗时、撞锁与紧急放行次数、悬空承诺、跳票计划块与系统判出的结构性逃避缺口（配置了 Obsidian 笔记库时附带近期非私密改动笔记索引）。',
      inputSchema: {
        type: 'object',
        properties: {
          days: { type: 'integer', minimum: 1, maximum: 14, description: '附加查看电脑端最近几天改动的笔记（默认 7，仅配置了笔记库时生效）' },
        },
        additionalProperties: false,
      },
      annotations: ro,
    },
    {
      name: 'dafeiyu_issue_sprint_custody',
      title: '签发强托管冲刺轨 / Re-brief',
      description: '高强度对齐后一次签发未来 2–4 小时「串联托管冲刺轨」（1–4 个强制 P3 验收块，含段间短休），托管期内禁止用户在手机自删/降级/延后；也可带 rebrief_reason（≥6字客观原因）执行重签。',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '托管冲刺轨标题（如：下午考公2连冲）' },
          start: { type: 'string', description: '可选起始 HH:MM（不传则从手机当前时刻起排）' },
          arm_auto_kickoff: { type: 'boolean', description: '是否同时打开 09:15/14:45 无人破冰起手哨' },
          rebrief_reason: { type: 'string', description: '若为突发情况重签（Re-brief），必填 ≥6 字客观原因' },
          downgrade_low_energy: { type: 'boolean', description: 'Re-brief 时若没传 blocks，是否降为 25m 低电量保底块' },
          blocks: {
            type: 'array',
            minItems: 1,
            maxItems: 4,
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', description: '冲刺块标题' },
                deliverable: { type: 'string', description: '到点须提交的可验物理交付物' },
                duration_min: { type: 'integer', minimum: 15, maximum: 120, description: '专注时长（分钟，15-120）' },
                break_after_min: { type: 'integer', minimum: 0, maximum: 20, description: '本块结束后的段间休整分钟（0-20，默认 10）' },
                allowed_apps: { type: 'array', items: { type: 'string' }, description: '允许放行的工作 App 包名' },
              },
              required: ['title', 'deliverable'],
              additionalProperties: false,
            },
          },
        },
        additionalProperties: false,
      },
      annotations: add,
    },
    {
      name: 'dafeiyu_live_status',
      title: '看 Live 窥视核心状态与轨迹',
      description: '查看大肥鱼 × Gemini Live 窥视总调度当前状态（阶段、最近骰面、复盘交接、今日点火/让路/接力计数与最近 8 条轨迹）。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: ro,
    },
    {
      name: 'dafeiyu_live_relay',
      title: '签发 Live 后接力闭环',
      description: '在结束本轮 Gemini Live 口头对练/抽查后，一键为他签下下一棒：checkpoint_25m（25分钟微验收点）、quiz_only（20分钟纯考公刷题单开舱）或 recap_only（仅记复盘并解除断线重拉）。不能解锁或减负。',
      inputSchema: {
        type: 'object',
        properties: {
          mode: {
            type: 'string',
            enum: ['checkpoint_25m', 'quiz_only', 'recap_only'],
            description: '接力方式：checkpoint_25m=签下下一段微验收点；quiz_only=切入纯刷题单开舱；recap_only=仅标记复盘闭环',
          },
          minutes: { type: 'integer', minimum: 10, maximum: 60, description: '接力时长（分钟，默认验收 25 / 刷题舱 20）' },
          summary: { type: 'string', description: '本轮 Live 一句话结论' },
          next: { type: 'string', description: '接下来 25 分钟要交出的具体动作' },
        },
        required: ['mode'],
        additionalProperties: false,
      },
      annotations: add,
    },
    {
      name: 'dafeiyu_blackout',
      title: '签发强制禁机（P1.1）',
      description: '对手机签发 15–180 分钟强制禁机（考场物理断网级防分心）：禁机期间不可取消、不可缩短、不可靠刷题或花余额绕过。allow_gemini=true 只放行 Gemini；false 为纯物理禁机。',
      inputSchema: {
        type: 'object',
        properties: {
          minutes: { type: 'integer', minimum: 15, maximum: 180, description: '禁机时长（分钟，15-180，常用 40 或 60）' },
          allow_gemini: { type: 'boolean', description: '禁机期是否仅放行 Gemini 脱困（默认 true；false=纯考场全禁）' },
          reason: { type: 'string', description: '禁机目的或聚焦任务' },
        },
        required: ['minutes'],
        additionalProperties: false,
      },
      annotations: add,
    },
    {
      name: 'dafeiyu_untangle_commit',
      title: '签发脱困落地动作（自动起 5 分钟局）',
      description: '90 秒混乱脱困拍板后调用：把唯一卡点、拍板动作、起手 5 分钟步骤直接打回手机并自动启动 5 分钟高频局（可选同时挂起强制禁机）。',
      inputSchema: {
        type: 'object',
        properties: {
          stuck: { type: 'string', description: '当前唯一卡点（≤30字）' },
          action: { type: 'string', description: '刚拍板的现实动作' },
          first_5m_step: { type: 'string', description: '离开对话后立刻动手的前 5 分钟最小动作' },
          auto_blackout_min: { type: 'integer', minimum: 0, maximum: 180, description: '可选：同步附加多少分钟强制禁机（0=不加，推荐 40）' },
          allow_gemini: { type: 'boolean', description: '附加禁机时是否留 Gemini（默认 true）' },
        },
        required: ['stuck', 'action', 'first_5m_step'],
        additionalProperties: false,
      },
      annotations: add,
    },
    {
      name: 'dafeiyu_war_room',
      title: '看四层战略战局沙盘',
      description: '只读获取手机端同步的四层战略战局：长期/中期战役进度与健康度（推进中/停滞/缺情报）、近7天冷数据战报、墙与禁机硬窗对齐预警。做长期规划/战略复盘时优先调用。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: ro,
    },
    {
      name: 'dafeiyu_archive_handoff',
      title: '读取长期档案交接摘要',
      description: '只读获取手机最新同步的长期档案备忘（核心战绩、长期战局、硬治理底线与个人规律），用于跨设备/新版本接续历史上下文，不丢过往记录。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: ro,
    },
  ]
  if (vault) {
    tools.push(
      {
        name: 'dafeiyu_search_notes',
        title: '搜笔记',
        description: '在他电脑上的 Obsidian 笔记库里搜（只读；日记 / 私密目录不读）。',
        inputSchema: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 20 } }, required: ['query'], additionalProperties: false },
        annotations: ro,
      },
      {
        name: 'dafeiyu_read_note',
        title: '读一篇笔记',
        description: '读笔记库里的一篇 .md（相对路径，例：学习/行测.md；最多 24 KB）。',
        inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false },
        annotations: ro,
      },
      {
        name: 'dafeiyu_recent_notes',
        title: '最近改过的笔记',
        description: '最近几天改过的笔记（路径和时间），用来对一下他说做了的东西到底有没有落在纸上。',
        inputSchema: { type: 'object', properties: { days: { type: 'integer', minimum: 1, maximum: 30 } }, additionalProperties: false },
        annotations: ro,
      },
    )
  }
  return tools
}

// ---------------------------------------------------------------- 渲染「今天」

const STATUS = { open: '进行中', floor: '过保底', stretch: '过拉伸', below: '没过保底', waived: '豁免' }

export function todayText(snap, now, pcActivity = null) {
  if (!snap) return '手机还没跟桥同步过：在手机 DSH Go 的「Gemini 桥」页填好地址和密钥，等 20 秒再试。现在看不到他的今天。'
  const age = Math.max(0, now - Number(snap.receivedAt || snap.at || 0))
  const lines = []
  if (age > PHONE_STALE_MS) lines.push('⚠ 手机 ' + Math.round(age / 60_000) + ' 分钟没同步了（可能关机 / 断网 / 引擎没跑），下面是那时候的样子。')
  // 钟点按手机的时区偏移自己算（手机钟点没变不重传）。
  const off = Number.isFinite(Number(snap.tzOffsetMin)) ? Number(snap.tzOffsetMin) : null
  const local = off === null ? null : new Date(now + off * 60_000).toISOString()
  lines.push('现在 ' + (local ? local.slice(11, 16) : (snap.hm || '')) + '（' + (local ? local.slice(0, 10) : (snap.day || '')) + '）。')
  const bo = snap.blackout || snap.v6?.blackout || null
  if (bo?.active) {
    lines.push('⛔ 强制禁机进行中（P1.1 · 剩余 ' + bo.remainingMin + ' 分钟 · ' + (bo.allowGemini ? '仅留 Gemini 脱困' : '考场纯禁机，手机不可用') + '）：' + (bo.reason || ''))
  }
  const ch = snap.chaos || snap.v6?.chaos || null
  if (ch?.chaotic) {
    lines.push('🌀 混乱/切屏嗅探命中（' + (ch.kind || 'chaos') + '）：' + (ch.summary || '建议立刻执行 90 秒脱困协议 + dafeiyu_untangle_commit'))
  }
  if (snap.locking) lines.push('🔒 锁着：' + (snap.locking.kind === 'dayblock' ? '计划验收块' : '验收点') + '「' + snap.locking.title + '」到点没过保底（' + snap.locking.actual + '/' + snap.locking.floor + '），交够保底或过审就解，最晚 ' + snap.locking.until + '。')
  if (snap.custody?.active) lines.push('🛡 托管冲刺轨中：「' + snap.custody.title + '」（至 ' + snap.custody.untilHm + ' · 已重签 ' + (snap.custody.rebriefCount || 0) + ' 次 · 托管期禁自删降级）。')
  if (snap.verifyLockCenter && (snap.verifyLockCenter.overdueCount > 0 || snap.verifyLockCenter.pendingReviewCount > 0 || snap.verifyLockCenter.totalVerify > 0)) {
    const vlc = snap.verifyLockCenter
    const overStr = (vlc.overdueBlocks || []).map((b) => '[' + b.id + '] ' + b.title).join('；')
    const pendStr = (vlc.pendingReviewBlocks || []).map((b) => '[' + b.id + '] ' + b.title).join('；')
    lines.push('📋 验收锁中枢：已过 ' + (vlc.passedVerify || 0) + '/' + (vlc.totalVerify || 0) +
      (overStr ? ' | 逾期P3：' + overStr : '') +
      (pendStr ? ' | 待终审（可用 dafeiyu_submit_receipt checkpoint_id 判过/不过）：' + pendStr : ''))
  }
  if (snap.bout) lines.push('▶ 局在跑：「' + snap.bout.title + '」已 ' + snap.bout.minutes + ' 分钟。')
  if (snap.verify?.recovery) lines.push('今天是恢复日（连续两天没过保底）：只要一套 10 题，别加码，先问清楚卡在哪。')
  if (snap.verify?.active) lines.push('默认验收中（到 ' + snap.verify.until + '）：只放常用 App；他要玩，先要一句理由再 dafeiyu_spend_balance。')
  if (snap.verify?.spend) lines.push('他正在花余额（' + snap.verify.spend.minutes + ' 分钟，到 ' + snap.verify.spend.until + '）。')
  if (snap.verify?.evening) lines.push(snap.verify.evening.hit ? '今晚的娱乐 ' + snap.verify.evening.cap + ' 分钟用完了（锁到明早 7 点）：陪他复盘今天、封明天，别帮他求情。' : '今晚娱乐已用 ' + snap.verify.evening.used + '/' + snap.verify.evening.cap + ' 分钟。')
  const tl = Array.isArray(snap.timeline) ? snap.timeline : []
  if (!tl.length) lines.push('今天的时间轴是空的——还没定验收点。' + (snap.cold ? '现在定不打折（' + snap.coldCutoff + ' 前、开工前）。' : '现在定的算现加（奖励七折）。'))
  else {
    lines.push('今天的时间轴：')
    for (const x of tl) {
      lines.push('- [' + x.id + '] ' + (x.start ? x.start + '–' : '') + x.due + ' 「' + x.title + '」' + x.kindLabel + ' ' + x.actual + '/' + x.stretch + x.unit +
        '（保底 ' + x.floor + '）· ' + (STATUS[x.status] || x.status) + (x.sameDay ? ' · 现加' : '') + (x.source === 'gemini' ? ' · 你加的' : ''))
    }
  }
  const tm = Array.isArray(snap.tomorrow) ? snap.tomorrow : []
  if (tm.length) lines.push('明天已封：' + tm.map((x) => (x.start ? x.start + '–' : '') + x.due + '「' + x.title + '」' + x.stretch + x.unit).join('；'))
  if (snap.balance) lines.push('娱乐余额 ' + snap.balance.funLeft + ' 分钟（只能靠交验收点、过局挣）。')
  if (Array.isArray(snap.deadlines) && snap.deadlines.length) lines.push('截止日：' + snap.deadlines.map((d) => '「' + d.title + '」' + (d.daysLeft === 0 ? '今天' : d.daysLeft + ' 天后')).join('；'))
  if (Number(snap.receiptsToday) > 0) lines.push('今天你已经交过 ' + snap.receiptsToday + ' 条回执。')
  if (snap.liveCore) {
    const lc = snap.liveCore
    const tm = lc.todayMetrics || {}
    const diceStr = lc.dice?.face ? '骰' + lc.dice.face + '·' + lc.dice.name : '未掷骰'
    lines.push('🎲 Live 窥视核心：' + (lc.phase || 'standby') + '（' + diceStr + ' · 今日点火 ' + (tm.ignites || 0) + ' 次 / 让路 ' + (tm.yields || 0) + ' 次 / 接力 ' + (tm.relays || 0) + ' 次）。')
  }
  if (snap.v6) {
    const v6 = snap.v6
    lines.push('🧭 V6 调度窗：' + (v6.windowLabel || v6.windowId || '常规窗') +
      (v6.cadenceActive && v6.cadenceTarget ? ' · 进行中节拍「' + v6.cadenceTarget + '」' : '') +
      (Number.isFinite(Number(v6.poolCount)) ? ' · 知识海 ' + v6.poolCount + ' 条' : ''))
  }
  if (pcActivity && Math.max(0, now - Number(pcActivity.receivedAt || pcActivity.at || 0)) < 60 * 60_000) {
    const workM = Math.round(Number(pcActivity.workMinutes) || 0)
    const entM = Math.round(Number(pcActivity.entertainmentMinutes) || 0)
    const status = pcActivity.screenLocked ? '锁屏' : (pcActivity.isAfk ? 'AFK' : (pcActivity.activeApp || '未知窗口'))
    lines.push('💻 电脑端实测：专注 ' + workM + 'm / 娱乐 ' + entM + 'm · 当前：' + status + (pcActivity.focusActive && pcActivity.focusTask ? '（专注锁：' + pcActivity.focusTask + '）' : ''))
  }
  const iron = snap.covenant?.iron || []
  if (iron.length) lines.push('公约铁律：' + iron.map((r) => r.id + ' ' + r.title).join('；') + '（全文用 dafeiyu_rules）。')
  return lines.join('\n')
}

const RETENTION = (r) => (r === null || r === undefined ? '—' : r + '%')
/** 到期复习卡给 Gemini 看的样子（带答案：它是考官）。 */
export function reviewText(snap) {
  const r = snap?.review
  if (!r) return '手机还没传复习卡（同步过一次之后就有）。'
  if (!r.totalCards) return '复习卡池是空的。聊透一个知识点就用 dafeiyu_push_cards 沉一张。'
  const lines = ['复习卡 ' + r.totalCards + ' 张，今天到期 ' + r.dueCount + ' 张；近 7 天隔夜回忆通过 ' + RETENTION(r.retention7d) + '（' + (r.reviewed7d || 0) + ' 张）。']
  for (const c of Array.isArray(r.due) ? r.due : []) {
    lines.push('- [' + c.id + ']' + (c.topic ? '〔' + c.topic + '〕' : '') + c.q +
      (Array.isArray(c.options) && c.options.length ? '（' + c.options.map((o, i) => String.fromCharCode(65 + i) + '. ' + o).join(' ') + '）' : '') +
      ' —— 答：' + c.a + (c.hint ? '（前提：' + c.hint + '）' : '') + (c.lapses ? ' · 忘过 ' + c.lapses + ' 次' : '') + (c.pendingRecall ? ' · 等隔天回忆（你这次判的定他第二半奖励）' : ''))
  }
  if (Array.isArray(r.weakTopics) && r.weakTopics.length) lines.push('忘得最多：' + r.weakTopics.map((x) => x.topic + '（' + x.lapses + ' 次）').join('、'))
  if (Array.isArray(r.weakBank) && r.weakBank.length) lines.push('题库错题最多：' + r.weakBank.map((x) => x.topic + '（' + x.wrong + ' 题）').join('、'))
  lines.push('考的时候先别给提示；考完交回执时把评分放进 reviewed_cards。')
  return lines.join('\n')
}

export function rulesText(snap) {
  const rules = snap?.covenant?.rules || []
  if (!rules.length) return '还没有公约（或手机没同步过）。'
  return rules.map((r) => '[' + r.hardness + '] ' + r.id + ' ' + r.title + (r.who && r.who !== '都' ? '（归' + r.who + '）' : '') + '：' + r.do).join('\n')
}

export function liveStatusText(snap) {
  if (!snap) return '手机还没跟桥同步过，暂时看不到 Live 窥视核心状态。'
  const lc = snap.liveCore
  if (!lc) return '当前快照尚未携带 liveCore 状态（升级手机版或等下一次同步）。'
  const tm = lc.todayMetrics || {}
  const lines = [
    `【Gemini Live 窥视核心】阶段：${lc.phase || 'standby'}（原因：${lc.reason || 'standby'}）· ${lc.enabled === false ? '已关闭' : (lc.muted ? '静音冷却中' : '运行中')}`,
    lc.dice?.face ? `最近骰子：骰${lc.dice.face} · ${lc.dice.name}` : '最近骰子：暂无',
    `今日计数：点火 ${tm.ignites || 0}（拉回 ${tm.reengages || 0}） · 让路 ${tm.yields || 0} · 接力 ${tm.relays || 0} · 单开舱 ${tm.capsules || 0} · 刷题 ${tm.quizAnsweredToday || 0} 题`,
  ]
  if (lc.lastRecap?.summary || lc.lastRecap?.next) {
    lines.push(`最近交接：${lc.lastRecap.summary || '—'}${lc.lastRecap.next ? ` → 下一步：${lc.lastRecap.next}` : ''}`)
  }
  const hist = Array.isArray(lc.recentHistory) ? lc.recentHistory : []
  if (hist.length) {
    lines.push('近期轨迹：')
    for (const h of hist.slice(0, 6)) {
      lines.push(`- ${h.hm || ''} [${h.badge || h.kind}] ${h.title || ''}${h.detail ? `（${h.detail}）` : ''}`)
    }
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------- 四部门：收件箱 + 手机卡壳/复习合并视图

function normalizeList(v) {
  if (Array.isArray(v)) return v
  if (v && typeof v === 'object') {
    if (Array.isArray(v.items)) return v.items
    if (Array.isArray(v.entries)) return v.entries
    if (Array.isArray(v.recent)) return v.recent
  }
  return []
}

function normalizeTextItem(x) {
  if (typeof x === 'string') return x.trim()
  if (x && typeof x === 'object') {
    const body = String(x.text ?? x.stuck ?? x.title ?? x.summary ?? x.content ?? '').trim()
    if (!body) return ''
    const head = [x.day, x.time, x.tag ? '[' + x.tag + ']' : ''].filter(Boolean).join(' ')
    return head ? head + ' ' + body : body
  }
  return ''
}

export function inboxSummary(store, vaultDir = '', { limit = 20 } = {}) {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(Number(limit) || 20)))
  const effectiveVault = String(vaultDir || process.env.DAFEIYU_VAULT || '').trim()
  const vaultInbox = effectiveVault
    ? readInbox(effectiveVault, { limit: safeLimit })
    : { ok: true, exists: false, entries: [], raw: '' }

  const snap = store?.state?.snapshot || null
  const now = store?.now ? store.now() : Date.now()
  const syncedAt = Number(store?.state?.snapshotAt || snap?.receivedAt || snap?.at || 0)
  const phoneOnline = Boolean(snap) && now - syncedAt < PHONE_STALE_MS

  const phoneInboxRaw = snap?.phoneInbox ?? snap?.inbox ?? null
  const phoneInboxItems = normalizeList(phoneInboxRaw)
  const phoneInboxCount = Number(phoneInboxRaw?.count ?? phoneInboxRaw?.total ?? phoneInboxItems.length) || 0

  const verifier = snap?.verify ?? snap?.verifier ?? null
  const stuckSeen = new Set()
  const stuck = []
  const pushStuck = (item) => {
    const s = normalizeTextItem(item)
    if (!s || stuckSeen.has(s)) return
    stuckSeen.add(s)
    stuck.push(s)
  }
  for (const src of [snap?.stuck, snap?.stuckItems, verifier?.stuck, phoneInboxRaw?.stuck, phoneInboxRaw?.stuckItems]) {
    if (typeof src === 'string') pushStuck(src)
    else for (const it of normalizeList(src)) pushStuck(it)
  }
  for (const it of phoneInboxItems) {
    if (it && typeof it === 'object' && it.tag === '卡壳') pushStuck(it)
  }

  const belowFloor = (Array.isArray(snap?.timeline) ? snap.timeline : [])
    .filter((x) => x && (x.status === 'below' || x.status === 'overdue_locked' || x.belowFloor === true))
    .map((x) => ({
      id: x.id,
      title: x.title,
      kindLabel: x.kindLabel || x.kind || '',
      actual: Number(x.actual || 0),
      floor: Number(x.floor || 0),
      stretch: Number(x.stretch || 0),
      unit: x.unit || '',
      due: x.due || '',
      status: x.status,
    }))

  const r = snap?.review || null
  const review = r
    ? {
        totalCards: Number(r.totalCards || 0),
        dueCount: Number(r.dueCount || 0),
        retention7d: r.retention7d ?? null,
        reviewed7d: Number(r.reviewed7d || 0),
        due: (Array.isArray(r.due) ? r.due : []).slice(0, 10).map((c) => ({
          id: c.id,
          topic: c.topic || '',
          q: c.q,
          lapses: Number(c.lapses || 0),
          pendingRecall: Boolean(c.pendingRecall),
        })),
        weakTopics: Array.isArray(r.weakTopics) ? r.weakTopics : [],
        weakBank: Array.isArray(r.weakBank) ? r.weakBank : [],
      }
    : null

  return {
    ok: true,
    limit: safeLimit,
    phoneOnline,
    syncedAt,
    vaultConfigured: Boolean(effectiveVault),
    vaultInbox,
    phone: {
      synced: Boolean(snap),
      day: snap?.day || '',
      hm: snap?.hm || '',
      inboxCount: phoneInboxCount,
      inboxItems: phoneInboxItems.slice(-safeLimit),
      stuck: stuck.slice(-safeLimit),
      belowFloor,
      locking: snap?.locking || null,
      verifier,
      review,
    },
  }
}

export function inboxText(summary) {
  const lines = []
  const vi = summary.vaultInbox
  if (!summary.vaultConfigured) {
    lines.push('【电脑端收件箱】未配置 Obsidian 笔记库（启动桥时加 --vault 可直读 大肥鱼/收件箱.md）。')
  } else if (!vi?.ok) {
    lines.push('【电脑端收件箱】读取失败：' + (vi?.error || '未知错误'))
  } else if (!vi.exists) {
    lines.push('【电脑端收件箱】大肥鱼/收件箱.md 暂无文件（还没有桌面速记）。')
  } else if (!vi.entries?.length) {
    lines.push('【电脑端收件箱】大肥鱼/收件箱.md 目前是空的。')
  } else {
    lines.push('【电脑端收件箱】共 ' + vi.total + ' 条，展示最近 ' + vi.entries.length + ' 条：')
    for (const e of vi.entries) {
      const prefix = [e.day, e.time].filter(Boolean).join(' ')
      lines.push('- ' + (prefix ? '[' + prefix + '] ' : '') + (e.tag ? '[' + e.tag + '] ' : '') + e.text)
    }
  }

  const p = summary.phone
  if (!p.synced) {
    lines.push('【手机端快照】手机还没跟桥同步过。')
  } else {
    lines.push('【手机端摘要】' + (summary.phoneOnline ? '在线' : '离线/待同步') + (p.day ? '（' + p.day + (p.hm ? ' ' + p.hm : '') + '）' : '') + ' · 手机收件箱 ' + p.inboxCount + ' 条')
    if (p.inboxItems?.length) {
      for (const it of p.inboxItems.slice(-5)) {
        const s = normalizeTextItem(it)
        if (s) lines.push('  · ' + s)
      }
    }
    if (p.stuck?.length) {
      lines.push('【近期卡壳】')
      for (const s of p.stuck) lines.push('- ' + s)
    }
    if (p.locking) {
      lines.push('【当前锁定】「' + p.locking.title + '」' + p.locking.actual + '/' + p.locking.floor + '（最晚 ' + p.locking.until + '）')
    }
    if (p.belowFloor?.length) {
      lines.push('【未过保底验收点】')
      for (const x of p.belowFloor) {
        lines.push('- [' + x.id + '] ' + x.due + ' 「' + x.title + '」' + x.actual + '/' + x.floor + x.unit)
      }
    }
    if (p.verifier?.recovery) {
      lines.push('【状态提示】今天是恢复日，先理清卡点再小步起步。')
    }
    if (p.review) {
      const rv = p.review
      lines.push('【到期复习摘要】总卡 ' + rv.totalCards + ' 张，今日到期 ' + rv.dueCount + ' 张，7 天通过率 ' + RETENTION(rv.retention7d) + '。')
      if (rv.weakTopics?.length) lines.push('  忘得最多：' + rv.weakTopics.map((x) => x.topic + '（' + x.lapses + ' 次）').join('、'))
      if (rv.weakBank?.length) lines.push('  错题最多：' + rv.weakBank.map((x) => x.topic + '（' + x.wrong + ' 题）').join('、'))
    }
  }
  lines.push('整理完碎片与卡壳点并聊透后，用 dafeiyu_push_cards 沉成复习卡、用 dafeiyu_submit_receipt 交回执。')
  return lines.join('\n')
}

// ---------------------------------------------------------------- [Boss-Wall Path A] 老板/主管全局审视账本

export function bossBriefSummary(store, vaultDir = '', { days = 7 } = {}) {
  const safeDays = Math.max(1, Math.min(14, Math.floor(Number(days) || 7)))
  const effectiveVault = String(vaultDir || process.env.DAFEIYU_VAULT || '').trim()
  const snap = store?.state?.snapshot || null
  const now = store?.now ? store.now() : Date.now()
  const syncedAt = Number(store?.state?.snapshotAt || snap?.receivedAt || snap?.at || 0)
  const phoneOnline = Boolean(snap) && now - syncedAt < PHONE_STALE_MS

  let recentVaultNotes = []
  let inboxTotal = 0
  if (effectiveVault) {
    recentVaultNotes = recentNotes(effectiveVault, { limit: 8, days: safeDays, now }).map((f) => ({
      rel: f.rel,
      day: new Date(f.mtime).toISOString().slice(0, 10),
    }))
    try {
      const ib = readInbox(effectiveVault, { limit: 5 })
      inboxTotal = Number(ib?.total || 0) || 0
    } catch {
      inboxTotal = 0
    }
  }

  if (!snap) {
    return {
      ok: true,
      synced: false,
      phoneOnline: false,
      syncedAt: 0,
      source: 'unsynced',
      days: safeDays,
      vaultConfigured: Boolean(effectiveVault),
      recentNotes: recentVaultNotes,
      inboxTotal,
      brief: null,
    }
  }

  const raw = snap.bossBrief && typeof snap.bossBrief === 'object' ? snap.bossBrief : null
  let brief
  let source
  if (raw && (raw.headline || raw.bossPrompt || raw.snapshot)) {
    source = 'engine'
    brief = {
      day: String(raw.day || snap.day || ''),
      headline: String(raw.headline || ''),
      keyGaps: Array.isArray(raw.keyGaps) ? raw.keyGaps.map(String) : [],
      snapshot: raw.snapshot && typeof raw.snapshot === 'object' ? raw.snapshot : {},
      bossPrompt: String(raw.bossPrompt || ''),
    }
  } else {
    source = 'synthesized'
    const tl = Array.isArray(snap.timeline) ? snap.timeline : []
    const doneCount = tl.filter((x) => x && (x.status === 'floor' || x.status === 'stretch' || x.status === 'waived')).length
    const belowCount = tl.filter((x) => x && (x.status === 'below' || x.status === 'overdue_locked')).length
    const ratePct = tl.length > 0 ? Math.round((doneCount / tl.length) * 100) : null
    const funLeft = snap.balance?.funLeft ?? null
    const gaps = []
    if (ratePct !== null && ratePct < 60) gaps.push(`今日时间轴兑现 ${ratePct}%（${doneCount}/${tl.length}）`)
    if (belowCount > 0) gaps.push(`仍有 ${belowCount} 条验收点未过保底`)
    if (snap.locking) gaps.push(`当前正因「${snap.locking.title}」逾期锁定（${snap.locking.actual}/${snap.locking.floor}）`)
    if (snap.verify?.recovery) gaps.push('处于连续未过保底后的恢复日状态')
    if (!gaps.length) gaps.push('快照未带完整 7 日细账，先核今日时间轴实际产出与未交验收点')
    brief = {
      day: String(snap.day || ''),
      headline: `今日时间轴 ${doneCount}/${tl.length}${ratePct !== null ? `（${ratePct}%）` : ''}${funLeft !== null ? ` · 娱乐余额 ${funLeft}m` : ''}${snap.locking ? ' · 逾期严锁中' : ''}`,
      keyGaps: gaps,
      snapshot: {
        day: String(snap.day || ''),
        fulfillmentRatePct: ratePct,
        fulfillmentDone: doneCount,
        fulfillmentTotal: tl.length,
        availableFunMin: funLeft,
        locking: Boolean(snap.locking),
      },
      bossPrompt: '',
    }
  }

  const pcActivity = store?.state?.pcActivity || null
  const pcRecent = pcActivity && Math.max(0, now - Number(pcActivity.receivedAt || pcActivity.at || 0)) < 60 * 60_000 ? pcActivity : null

  return {
    ok: true,
    synced: true,
    phoneOnline,
    syncedAt,
    source,
    days: safeDays,
    vaultConfigured: Boolean(effectiveVault),
    recentNotes: recentVaultNotes,
    inboxTotal,
    pcActivity: pcRecent,
    brief,
  }
}

export function bossBriefText(summary) {
  if (!summary?.synced || !summary?.brief) {
    const lines = ['手机还没跟桥同步过：先在手机 DSH Go 的「Gemini 桥」页完成一次同步，才能拉取老板全局审视账本。']
    if (summary?.vaultConfigured && summary.recentNotes?.length) {
      lines.push(`【电脑端近 ${summary.days} 天改动笔记】`)
      for (const n of summary.recentNotes) lines.push(`- ${n.day} ${n.rel}`)
    }
    return lines.join('\n')
  }
  const b = summary.brief
  const pc = summary.pcActivity
  const lines = [
    `【老板全局审视账本 · ${b.day || '最近同步'}${summary.phoneOnline ? ' · 在线' : ' · 离线快照'}】`,
    b.headline ? `总览：${b.headline}` : '',
    pc ? `电脑端：专注 ${Math.round(Number(pc.workMinutes) || 0)}m / 娱乐 ${Math.round(Number(pc.entertainmentMinutes) || 0)}m · 当前 ${pc.screenLocked ? '锁屏' : (pc.isAfk ? 'AFK' : (pc.activeApp || '运行中'))}` : '',
    ...(b.keyGaps?.length ? ['结构缺口：', ...b.keyGaps.map((g) => `- ${g}`)] : []),
    ...(b.bossPrompt ? ['', b.bossPrompt] : []),
  ].filter(Boolean)

  if (summary.vaultConfigured) {
    if (summary.recentNotes?.length) {
      lines.push(`【电脑端近 ${summary.days} 天非私密笔记改动（${summary.recentNotes.length} 篇）】`)
      for (const n of summary.recentNotes) lines.push(`- ${n.day} ${n.rel}`)
    } else {
      lines.push(`【电脑端笔记】近 ${summary.days} 天无非私密笔记改动。`)
    }
    if (summary.inboxTotal > 0) lines.push(`电脑端收件箱累计条目：${summary.inboxTotal} 条。`)
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------- 命令队列

export function enqueue(store, type, payload) {
  const st = store.state
  const cmd = { id: 'cmd-' + token(9), type, payload, at: store.now() }
  st.commands = [...(st.commands || []), cmd].slice(-MAX_COMMANDS)
  store.save()
  return cmd
}

/** 手机同步：存快照、收结果、删已确认的命令、把待办命令发回去。 */
export function phoneSync(store, body, events) {
  const st = store.state
  const now = store.now()
  if (body?.snapshot && typeof body.snapshot === 'object') {
    // 手机只传变了的段：合并，不覆盖。
    st.snapshot = { ...(st.snapshot || {}), ...body.snapshot, receivedAt: now }
    st.snapshotAt = now
  }
  const acks = new Set(Array.isArray(body?.acks) ? body.acks.map(String) : [])
  for (const r of Array.isArray(body?.results) ? body.results : []) {
    if (!r?.id) continue
    st.results[String(r.id)] = { ok: r.ok === true, text: String(r.text || '').slice(0, 1200), at: now }
    acks.add(String(r.id))
    events?.emit('result', String(r.id))
  }
  st.commands = (st.commands || []).filter((c) => !acks.has(c.id))
  store.save()
  const pc = st.pcActivity && (now - Number(st.pcActivity.receivedAt || st.pcActivity.at || 0) < 15 * 60_000) ? st.pcActivity : null
  return { ok: true, serverTime: now, commands: st.commands, ...(pc ? { pcActivity: pc } : {}) }
}

function waitResult(store, events, id, ms) {
  const done = () => store.state.results[id]
  if (done()) return Promise.resolve(done())
  return new Promise((resolve) => {
    const t = setTimeout(() => {
      events.off('result', on)
      resolve(null)
    }, ms)
    const on = (rid) => {
      if (rid !== id) return
      clearTimeout(t)
      events.off('result', on)
      resolve(done())
    }
    events.on('result', on)
  })
}

// ---------------------------------------------------------------- 工具执行

const text = (t, extra = {}) => ({ content: [{ type: 'text', text: t }], ...extra })
const fail = (t) => ({ content: [{ type: 'text', text: t }], isError: true })

async function writeTool(ctx, type, payload, label) {
  const { store, events, resultWaitMs = RESULT_WAIT_MS } = ctx
  const cmd = enqueue(store, type, payload)
  const age = store.now() - Number(store.state.snapshotAt || 0)
  const r = await waitResult(store, events, cmd.id, age < PHONE_STALE_MS ? resultWaitMs : 0)
  if (r) return r.ok ? text(r.text || label + '：手机收到了。') : fail(r.text || label + '：手机没收（规矩不允许）。')
  const when = store.state.snapshotAt ? Math.round(age / 60_000) + ' 分钟前' : '从没'
  return text(label + '：已经交给手机排队（手机' + when + '同步过），它下次同步时按手机上的规矩再验一遍才生效。')
}

export async function callTool(ctx, name, args = {}) {
  const { store, vaultDir } = ctx
  const snap = store.state.snapshot
  switch (name) {
    case 'dafeiyu_today':
      return text(todayText(snap, store.now(), store.state.pcActivity || null), snap ? { structuredContent: { snapshot: { ...snap, covenant: undefined, weekText: undefined }, pcActivity: store.state.pcActivity || null } } : {})
    case 'dafeiyu_rules':
      return text(rulesText(snap))
    case 'dafeiyu_health':
      return text(snap?.health?.text || '手机还没传体检结果（同步过一次之后就有）。')
    case 'dafeiyu_week':
      return text(snap?.weekText ? snap.weekText : '手机还没传这一周的数据（同步过一次之后就有）。')
    case 'dafeiyu_add_checkpoints': {
      const items = Array.isArray(args.items) ? args.items.slice(0, 8) : []
      if (!items.length) return fail('items 是空的。')
      return writeTool(ctx, 'add_checkpoints', { target: args.target === 'tomorrow' ? 'tomorrow' : 'today', items }, '加验收点')
    }
    case 'dafeiyu_submit_receipt': {
      const qa = Array.isArray(args.qa) ? args.qa.slice(0, 8) : []
      if (args.verdict === 'pass' && qa.length < 2) {
        return fail('判「过」至少要 2 组问答（你问的、他的原话）。没问够就继续问，或者判 partial。')
      }
      const reviewed = (Array.isArray(args.reviewed_cards) ? args.reviewed_cards : []).slice(0, 10)
        .filter((x) => x && typeof x.card_id === 'string' && ['again', 'hard', 'good', 'easy'].includes(x.rating))
      return writeTool(ctx, 'receipt', {
        checkpointId: args.checkpoint_id || '', topic: args.topic, did: args.did, next: args.next, qa, verdict: args.verdict, reviewedCards: reviewed,
      }, '交回执')
    }
    case 'dafeiyu_review_due':
      return text(reviewText(snap))
    case 'dafeiyu_read_inbox': {
      const summary = inboxSummary(store, vaultDir, { limit: args.limit })
      return text(inboxText(summary), { structuredContent: summary })
    }
    case 'dafeiyu_boss_brief': {
      const summary = bossBriefSummary(store, vaultDir, { days: args.days })
      return text(bossBriefText(summary), { structuredContent: summary })
    }
    case 'dafeiyu_issue_sprint_custody': {
      const blocks = Array.isArray(args.blocks) ? args.blocks.slice(0, 4) : []
      if (!args.rebrief_reason && !blocks.length) {
        return fail('blocks 是空的（签发托管冲刺轨至少需要 1 个带 title 和 deliverable 的块；若 Re-brief 减负请传 rebrief_reason）。')
      }
      return writeTool(ctx, 'issue_sprint_custody', {
        title: args.title || '',
        start: args.start || '',
        armAutoKickoff: args.arm_auto_kickoff,
        rebriefReason: args.rebrief_reason || '',
        downgradeLowEnergy: args.downgrade_low_energy === true,
        blocks,
      }, args.rebrief_reason ? 'Re-brief 重签托管轨' : '签发托管冲刺轨')
    }
    case 'dafeiyu_push_cards': {
      const cards = (Array.isArray(args.cards) ? args.cards : []).slice(0, 10)
        .filter((c) => c && String(c.q || '').trim() && String(c.a || '').trim())
        .map((c) => ({ topic: c.topic || '', q: c.q, a: c.a, hint: c.hint || '', options: Array.isArray(c.options) ? c.options.slice(0, 6) : [], answer: c.answer || '' }))
      if (!cards.length) return fail('cards 是空的（每张要有 q 和 a）。')
      return writeTool(ctx, 'push_review_cards', { source: 'gemini_mcp', items: cards, checkpointId: args.checkpoint_id || '' }, '推复习卡')
    }
    case 'dafeiyu_import_questions': {
      const qs = (Array.isArray(args.questions) ? args.questions : []).slice(0, 30)
        .filter((q) => q && String(q.stem || '').trim() && String(q.answer || '').trim())
      if (!qs.length) return fail('questions 是空的（每题要有 stem 和 answer）。')
      return writeTool(ctx, 'import_questions', { bankName: args.bank_name || '', bankId: args.bank_id || '', questions: qs }, '灌题')
    }
    case 'dafeiyu_start_work':
      return writeTool(ctx, 'start_work', { hours: args.hours, sprint: args.sprint === true }, '开工')
    case 'dafeiyu_spend_balance':
      return writeTool(ctx, 'spend_balance', { minutes: args.minutes, reason: args.reason }, '花余额')
    case 'dafeiyu_submit_week_review':
      return writeTool(ctx, 'week_review', {
        verdict: args.verdict, adjustments: Array.isArray(args.adjustments) ? args.adjustments.slice(0, 3) : [], watch: args.watch || '',
      }, '交周验收')
    case 'dafeiyu_propose_rule':
      return writeTool(ctx, 'propose_rule', {
        chapter: args.chapter, title: args.title, do: args.do, who: args.who || '都', hardness: args.hardness, scenes: args.scenes || [], why: args.why,
      }, '提议规矩')
    case 'dafeiyu_search_notes': {
      if (!vaultDir) return fail('桥没配笔记库（启动时加 --vault）。')
      const hits = searchNotes(vaultDir, args.query, { limit: args.limit || 8 })
      return text(hits.length ? hits.map((h) => '《' + h.rel + '》' + new Date(h.mtime).toISOString().slice(0, 10) + '：' + h.snippet).join('\n') : '没搜到。')
    }
    case 'dafeiyu_read_note': {
      if (!vaultDir) return fail('桥没配笔记库（启动时加 --vault）。')
      const r = readNote(vaultDir, args.path)
      return r.ok ? text('《' + r.rel + '》' + (r.truncated ? '（只读了前 24 KB）' : '') + '\n\n' + r.text) : fail(r.error)
    }
    case 'dafeiyu_recent_notes': {
      if (!vaultDir) return fail('桥没配笔记库（启动时加 --vault）。')
      const list = recentNotes(vaultDir, { days: args.days || 7, now: store.now() })
      return text(list.length ? list.map((f) => new Date(f.mtime).toISOString().slice(0, 16).replace('T', ' ') + '  ' + f.rel).join('\n') : '最近没改过笔记。')
    }
    case 'dafeiyu_live_status': {
      const lc = snap?.liveCore || null
      return text(liveStatusText(snap), lc ? { structuredContent: { liveCore: lc } } : {})
    }
    case 'dafeiyu_live_relay': {
      const mode = ['checkpoint_25m', 'quiz_only', 'recap_only'].includes(String(args.mode || ''))
        ? String(args.mode)
        : 'checkpoint_25m'
      const defaultMin = mode === 'quiz_only' ? 20 : 25
      return writeTool(ctx, 'live_relay', {
        mode,
        minutes: args.minutes || defaultMin,
        summary: String(args.summary || '').trim(),
        next: String(args.next || '').trim(),
      }, 'Live 接力闭环')
    }
    case 'dafeiyu_blackout': {
      const mins = Math.max(15, Math.min(180, Math.round(Number(args.minutes) || 40)))
      const allowGem = args.allow_gemini !== undefined ? Boolean(args.allow_gemini) : true
      return writeTool(ctx, 'hard_blackout', {
        minutes: mins,
        allow_gemini: allowGem,
        reason: String(args.reason || '').trim() || `Gemini 签发强制禁机 ${mins} 分钟`,
      }, '签发强制禁机')
    }
    case 'dafeiyu_untangle_commit': {
      return writeTool(ctx, 'untangle_commit', {
        stuck: String(args.stuck || '').trim(),
        action: String(args.action || '').trim(),
        first_5m_step: String(args.first_5m_step || '').trim(),
        auto_blackout_min: Math.max(0, Math.min(180, Math.round(Number(args.auto_blackout_min) || 0))),
        allow_gemini: args.allow_gemini !== undefined ? Boolean(args.allow_gemini) : true,
      }, '脱困动作回传')
    }
    case 'dafeiyu_war_room': {
      const wr = snap?.warRoomSummary || snap?.v6?.warRoomSummary || null
      if (!wr) return text('手机尚未同步最新战局摘要：请确保手机 DSH Go 运行并等待 20 秒同步（或先在手机「战局沙盘」页建一条战役）。')
      const lines = [
        '【四层战略战局沙盘摘要】',
        `- 活跃战役：${wr.activeCampaignCount || 0} 条`,
        `- 7天冷数据：今日专注 ${wr.coldMetrics?.focusMinToday || 0}m / 娱乐 ${wr.coldMetrics?.funMinToday || 0}m ｜ 7日专注 ${wr.coldMetrics?.focusMin7d || 0}m / 娱乐 ${wr.coldMetrics?.funMin7d || 0}m ｜ 交付率 ${wr.coldMetrics?.deliverRate7d || 0}%`,
        `- 禁机硬窗：${Array.isArray(wr.blackoutWindows) && wr.blackoutWindows.length ? wr.blackoutWindows.join(', ') : '未配置'}`,
      ]
      if (Array.isArray(wr.campaigns) && wr.campaigns.length) {
        lines.push('【战役列表】')
        for (const c of wr.campaigns) {
          lines.push(`- [${c.healthLabel || c.health}] ${c.title}（${c.doneSteps}/${c.targetSteps}=${c.progressPct}% · ${c.spentMinutes || 0}m · 情报${c.intelCount || 0}）`)
        }
      }
      if (Array.isArray(wr.alerts) && wr.alerts.length) {
        lines.push('【战略对齐预警】', ...wr.alerts.map((a) => `- ⚠️ ${a}`))
      }
      return text(lines.join('\n'), { structuredContent: { warRoomSummary: wr } })
    }
    case 'dafeiyu_archive_handoff': {
      const memo = snap?.archiveMemo || snap?.v6?.archiveMemo || ''
      if (!memo) return text('手机暂未上行长期档案交接文本，请在手机「治理与档案」页点一次导出或等待下次同步。')
      return text(memo)
    }
    default:
      return null
  }
}

// ---------------------------------------------------------------- JSON-RPC

const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })

export async function handleRpc(ctx, msg) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError(msg?.id, -32600, 'Invalid Request')
  const isNote = msg.id === undefined || msg.id === null
  const { method, params = {} } = msg
  if (isNote) return null // notifications/initialized、notifications/cancelled……一律不回
  switch (method) {
    case 'initialize': {
      const want = String(params.protocolVersion || '')
      return {
        jsonrpc: '2.0', id: msg.id,
        result: {
          protocolVersion: PROTOCOL_VERSIONS.includes(want) ? want : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      }
    }
    case 'ping':
      return { jsonrpc: '2.0', id: msg.id, result: {} }
    case 'tools/list':
      return { jsonrpc: '2.0', id: msg.id, result: { tools: toolDefs({ vault: Boolean(ctx.vaultDir) }) } }
    case 'tools/call': {
      const name = String(params.name || '')
      if (!toolDefs({ vault: Boolean(ctx.vaultDir) }).some((t) => t.name === name)) return rpcError(msg.id, -32602, 'Unknown tool: ' + name)
      try {
        const r = await callTool(ctx, name, params.arguments || {})
        return { jsonrpc: '2.0', id: msg.id, result: r }
      } catch (e) {
        return { jsonrpc: '2.0', id: msg.id, result: fail('桥出错了：' + String(e?.message || e)) }
      }
    }
    case 'resources/list':
      return { jsonrpc: '2.0', id: msg.id, result: { resources: [] } }
    case 'prompts/list':
      return { jsonrpc: '2.0', id: msg.id, result: { prompts: [] } }
    default:
      return rpcError(msg.id, -32601, 'Method not found: ' + method)
  }
}

export function createEvents() {
  const e = new EventEmitter()
  e.setMaxListeners(100)
  return e
}
