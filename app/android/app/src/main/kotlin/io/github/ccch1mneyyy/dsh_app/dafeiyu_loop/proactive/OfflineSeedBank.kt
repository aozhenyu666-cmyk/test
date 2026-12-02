package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

/**
 * Pure Kotlin 18-question civil-service emergency seed bank for DSH-offline lockscreen quiz unlock.
 * Mirrors `lib/bank_seed.js` so InterceptPageActivity stays usable with zero empty-bank gap.
 */
object OfflineSeedBank {
    const val BANK_ID = "builtin-seed-xingce-18"
    const val BANK_NAME = "离线急救行测种子库（18题）"
    const val REQUIRED_CORRECT = 10
    const val UNLOCK_MINUTES = 5

    data class SeedQuestion(
        val id: String,
        val topic: String,
        val stem: String,
        val options: List<String>,
        val answer: String,
        val analysis: String,
    )

    data class GradeResult(
        val found: Boolean,
        val correct: Boolean,
        val expectedAnswer: String,
        val analysis: String,
    )

    val QUESTIONS: List<SeedQuestion> = listOf(
        SeedQuestion(
            id = "$BANK_ID:q1",
            topic = "言语理解",
            stem = "依次填入下列横线处的词语，最恰当的一项是：基层治理不能只靠运动式整治，更需要建立长效机制，把群众急难愁盼问题______在萌芽状态，防止小问题______成大矛盾。",
            options = listOf("化解 演变", "消解 异化", "解决 退化", "遏制 传染"),
            answer = "A",
            analysis = "“化解……在萌芽状态”为常见固定搭配，“小问题演变成大矛盾”语义顺畅自然。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q2",
            topic = "言语理解",
            stem = "数字经济并非脱离实体经济的空中楼阁，只有当算法、算力深度嵌入制造车间与田间地头，产业效率才能真正跃升。这段文字意在强调：",
            options = listOf(
                "算法和算力决定经济发展的上限",
                "数字经济必须与实体经济深度融合",
                "农业与制造业急需全面人工智能化",
                "脱离技术创新的经济模式难以持续",
            ),
            answer = "B",
            analysis = "“只有……才……”引导必要条件，核心主旨在于强调数字经济必须与实体经济深度融合。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q3",
            topic = "言语理解",
            stem = "制度的生命力在于执行，如果规定只是“写在纸上、挂在墙上”，再严密的条款也会在反复破例中丧失公信力。最适合做这段文字标题的是：",
            options = listOf(
                "制度设计务必追求完美无缺",
                "公信力源于群众口碑积累",
                "严明执行才能守住制度刚性",
                "破例现象是基层治理难题",
            ),
            answer = "C",
            analysis = "文段首句点明“制度的生命力在于执行”，后文反面论证不执行会丧失公信力。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q4",
            topic = "言语理解",
            stem = "①因此，城市更新既要算经济账，更要算文化账 ②老街区承载着一代人的集体记忆与烟火气 ③近年来不少城市在改造中简单拆旧建新，导致风貌趋同 ④如何在保留历史肌理的同时改善居住条件，是治理必答题。排序最恰当的是：",
            options = listOf("③②④①", "②③④①", "④②③①", "②④③①"),
            answer = "B",
            analysis = "②引出老街区价值，③指出当前问题，④提出对策疑问，①用“因此”总结收尾。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q5",
            topic = "判断推理",
            stem = "某单位规定：只有连续两季度考核为优秀，才能获得年度破格晋升资格。已知小陈获得了年度破格晋升资格，则下列必然为真的是：",
            options = listOf(
                "小陈全年四个季度都是优秀",
                "小陈至少有连续两个季度考核为优秀",
                "所有连续两季度优秀的人都获得了晋升",
                "小李连续两季度优秀，所以也晋升了",
            ),
            answer = "B",
            analysis = "必要条件假言命题“只有P才Q”，肯后必肯前。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q6",
            topic = "判断推理",
            stem = "研究发现，睡前刷短视频超过40分钟的人，次日注意力集中时长平均下降28%。因此专家建议，限制睡前屏幕时间能有效提升白天工作效率。最能削弱该结论的是：",
            options = listOf(
                "部分程序员习惯在深夜听播客放松心情",
                "白天工作压力大导致失眠的人，更倾向于靠刷短视频消磨睡前时间",
                "视频平台近年来增加了青少年防沉迷弹窗",
                "白天注意力下降还可能与午餐摄入过量碳水有关",
            ),
            answer = "B",
            analysis = "因果倒置直接削弱因果推论。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q7",
            topic = "判断推理",
            stem = "如果所有具备高成本信号的承诺都比空头支票更可信，而甲提出的方案全部配有不可撤销违约金条款（高成本信号），那么：",
            options = listOf(
                "乙的方案没有违约金，所以一定不可信",
                "甲的方案比空头支票更可信",
                "所有方案只要写进合同就都是高成本信号",
                "空头支票在任何博弈中都毫无价值",
            ),
            answer = "B",
            analysis = "三段论直接推出甲的方案比空头支票更可信。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q8",
            topic = "判断推理",
            stem = "甲、乙、丙三人中只有一人去过档案馆。甲说：“我没去。”乙说：“丙去了。”丙说：“乙说谎。”已知三人中只有一人说了真话，则去过档案馆的是：",
            options = listOf("甲", "乙", "丙", "无法确定"),
            answer = "A",
            analysis = "乙、丙矛盾必有一真一假，故甲必假，即甲去过档案馆。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q9",
            topic = "资料分析",
            stem = "2025年某省高技术制造业增加值同比增长12%，若2025年增加值为4480亿元，则2024年约为多少亿元？",
            options = listOf("3920", "4000", "4080", "4120"),
            answer = "B",
            analysis = "基期量 = 4480 / 1.12 = 4000 亿元。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q10",
            topic = "资料分析",
            stem = "某市2025年社零总额增长8%，2026年目标再增长10%。按此计算，2026年比2024年两年累计名义增长率为：",
            options = listOf("18.0%", "18.8%", "19.2%", "20.0%"),
            answer = "B",
            analysis = "间隔增长率 R = 8% + 10% + 0.8% = 18.8%。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q11",
            topic = "资料分析",
            stem = "某部门一季度完成业务量300件，二季度完成360件，则二季度业务量环比增长率约为：",
            options = listOf("16.7%", "20.0%", "22.5%", "25.0%"),
            answer = "B",
            analysis = "环比增长率 = (360 - 300) / 300 = 20.0%。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q12",
            topic = "资料分析",
            stem = "已知某年A类项目投资额同比增长18%，占总投资比重较上年上升2个百分点，则该年总投资增速必然：",
            options = listOf("大于18%", "等于18%", "小于18%", "无法判断"),
            answer = "C",
            analysis = "两期比重上升 ⇔ 部分增速 > 整体增速。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q13",
            topic = "数量关系",
            stem = "一项资料梳理任务，小王单独做需要12小时，小李单独做需要6小时。两人合作完成该任务需要多少小时？",
            options = listOf("3小时", "4小时", "4.5小时", "5小时"),
            answer = "B",
            analysis = "合作时间 = 12 / (1 + 2) = 4小时。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q14",
            topic = "数量关系",
            stem = "某考生刷45分钟专项题，前20分钟完成24题，后25分钟每分钟比前20分钟平均速度多做0.2题，则后25分钟共完成多少题？",
            options = listOf("30题", "32题", "35题", "38题"),
            answer = "C",
            analysis = "(24/20 + 0.2) * 25 = 1.4 * 25 = 35题。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q15",
            topic = "数量关系",
            stem = "某复习卡片从“1天”阶段开始连对3次顺次进入2天、4天、7天阶段，累计等待天数是：",
            options = listOf("9天", "13天", "15天", "26天"),
            answer = "B",
            analysis = "2 + 4 + 7 = 13天。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q16",
            topic = "常识判断",
            stem = "关于行政机关实施行政检查与依法行政原则，表述正确的是：",
            options = listOf(
                "行政机关可以随意委托无资质第三方代为处罚",
                "行政执法应当遵循合法、合理、程序正当原则",
                "涉及公民重大权益的决定无需听取陈述申辩",
                "规范性文件可自行创设限制人身自由措施",
            ),
            answer = "B",
            analysis = "合法、合理、程序正当是依法行政核心要求。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q17",
            topic = "常识判断",
            stem = "艾宾浩斯遗忘曲线揭示的人类遗忘规律是：",
            options = listOf(
                "遗忘速度先慢后快，呈现线性递增",
                "遗忘速度先快后慢，呈现负加速型",
                "遗忘只在睡眠期间集中发生",
                "重复次数越多遗忘越快",
            ),
            answer = "B",
            analysis = "学习后最初遗忘极快，随后逐步减缓并趋于稳定（先快后慢）。",
        ),
        SeedQuestion(
            id = "$BANK_ID:q18",
            topic = "常识判断",
            stem = "在风险决策中，“红旗一票否决”机制的核心价值在于：",
            options = listOf(
                "降低低频高损风险的不可逆代价",
                "追求所有事务百分之百零成本",
                "用情绪安慰替代客观风险排查",
                "在缺乏证据时凭直觉扩大投入",
            ),
            answer = "A",
            analysis = "优先阻断不可逆的尾部重大损失。",
        ),
    )

    fun pickNext(excludeIds: Set<String> = emptySet()): SeedQuestion {
        val unseen = QUESTIONS.filterNot { excludeIds.contains(it.id) }
        return if (unseen.isNotEmpty()) unseen.first() else QUESTIONS.first()
    }

    fun grade(questionId: String, answer: String): GradeResult {
        val q = QUESTIONS.firstOrNull { it.id == questionId }
            ?: return GradeResult(found = false, correct = false, expectedAnswer = "", analysis = "")
        val norm = answer.trim().uppercase().take(1)
        val ok = norm == q.answer.uppercase()
        return GradeResult(
            found = true,
            correct = ok,
            expectedAnswer = q.answer,
            analysis = q.analysis,
        )
    }

    fun toQuizPayload(solved: Int, excludeIds: Set<String> = emptySet()): Map<String, Any?> {
        val q = pickNext(excludeIds)
        return linkedMapOf(
            "ok" to true,
            "offlineSeed" to true,
            "usingSeedBank" to true,
            "bankName" to BANK_NAME,
            "bankTotal" to QUESTIONS.size,
            "solved" to solved,
            "required" to REQUIRED_CORRECT,
            "unlockMinutes" to UNLOCK_MINUTES,
            "question" to linkedMapOf(
                "id" to q.id,
                "kind" to "mcq",
                "stem" to q.stem,
                "options" to q.options,
                "analysis" to q.analysis,
                "bankName" to BANK_NAME,
                "type" to q.topic,
            ),
        )
    }
}
