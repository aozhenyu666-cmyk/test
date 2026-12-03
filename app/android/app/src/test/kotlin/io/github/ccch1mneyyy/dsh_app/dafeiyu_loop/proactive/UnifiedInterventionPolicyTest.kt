package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import io.github.ccch1mneyyy.dsh_app.performance.PerformancePolicy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UnifiedInterventionPolicyTest {

    @Test
    fun parseSpecMapsSpeakerAndFields() {
        val nullSpec = UnifiedInterventionPolicy.parseSpec(mapOf("id" to "", "body" to "hi"))
        assertNull(nullSpec)

        val spec = UnifiedInterventionPolicy.parseSpec(
            mapOf(
                "id" to "pb-101",
                "speaker" to "🐠 小鱼·鱼丸（陪跑与提醒）",
                "headline" to "立刻做2分钟破冰",
                "body" to "别再打开无关网页，先写下第1段论点",
                "nextStepTitle" to "写下第一段",
                "mandatory" to true,
                "suggestLive" to true,
                "requireReply" to true,
            ),
        )
        assertNotNull(spec)
        assertEquals("companion", spec!!.speaker)
        assertEquals("立刻做2分钟破冰", spec.title)
        assertEquals("写下第一段", spec.nextStepLabel)
        assertTrue(spec.mandatory)
        assertTrue(spec.allowLiveRelay)
        assertTrue(spec.requireReply)
    }

    @Test
    fun shouldPresentRespectsDedupeCooldownAndHoliday() {
        val spec = UnifiedBriefSpec(id = "pb-1", body = "推进一步", mandatory = false)
        assertTrue(UnifiedInterventionPolicy.shouldPresent(spec, null, 0L, 100_000L, holidayActive = false))
        assertFalse(UnifiedInterventionPolicy.shouldPresent(spec, "pb-1", 0L, 100_000L, holidayActive = false))
        assertFalse(UnifiedInterventionPolicy.shouldPresent(spec, "pb-0", 90_000L, 100_000L, holidayActive = false))
        assertFalse(UnifiedInterventionPolicy.shouldPresent(spec, "pb-0", 0L, 100_000L, holidayActive = true))
        val mandatory = spec.copy(id = "pb-2", mandatory = true)
        assertTrue(UnifiedInterventionPolicy.shouldPresent(mandatory, "pb-0", 95_000L, 100_000L, holidayActive = false))
    }

    @Test
    fun canDismissDirectlyPreventsBypassWhenMandatory() {
        val nonMandatory = UnifiedBriefSpec(id = "pb-1", body = "提醒", mandatory = false)
        assertTrue(UnifiedInterventionPolicy.canDismissDirectly(nonMandatory, repliedOk = false, stepConfirmed = false, holidayActive = false))

        val mandatory = UnifiedBriefSpec(id = "pb-2", body = "必须推一步", mandatory = true, requireReply = true)
        assertFalse(UnifiedInterventionPolicy.canDismissDirectly(mandatory, repliedOk = false, stepConfirmed = false, holidayActive = false))
        assertTrue(UnifiedInterventionPolicy.canDismissDirectly(mandatory, repliedOk = true, stepConfirmed = false, holidayActive = false))
        assertTrue(UnifiedInterventionPolicy.canDismissDirectly(mandatory, repliedOk = false, stepConfirmed = true, holidayActive = false))
        assertTrue(UnifiedInterventionPolicy.canDismissDirectly(mandatory, repliedOk = false, stepConfirmed = false, holidayActive = true))
    }

    @Test
    fun validateHolidayReasonRequiresSixNonWhitespaceChars() {
        assertFalse(UnifiedInterventionPolicy.validateHolidayReason("太累了").ok)
        assertFalse(UnifiedInterventionPolicy.validateHolidayReason("  歇 会 儿 ").ok)
        assertTrue(UnifiedInterventionPolicy.validateHolidayReason("陪同家人医院复诊需要沟通医嘱").ok)
    }

    @Test
    fun mobileStabilityNodeOptionsCapsHeapAndAvoidsDuplicates() {
        val low = PerformancePolicy.mobileStabilityNodeOptions(
            "--dns-result-order=ipv4first --max-old-space-size=2048",
            totalMemoryBytes = 3L * 1024L * 1024L * 1024L,
        )
        assertTrue(low.contains("--max-old-space-size=512"))
        assertTrue(low.contains("--max-semi-space-size=16"))
        assertFalse(low.contains("--optimize-for-size"))

        val high = PerformancePolicy.mobileStabilityNodeOptions(
            "--dns-result-order=ipv4first --max-old-space-size=2048 --max-semi-space-size=16",
            totalMemoryBytes = 12L * 1024L * 1024L * 1024L,
        )
        assertTrue(high.contains("--max-old-space-size=768"))
        assertEquals(1, Regex("--max-semi-space-size=16").findAll(high).count())
        assertFalse(high.contains("--optimize-for-size"))

        val sanitized = PerformancePolicy.mobileStabilityNodeOptions(
            "--dns-result-order=ipv4first --optimize-for-size --max-old-space-size=1024",
            totalMemoryBytes = 12L * 1024L * 1024L * 1024L,
        )
        assertEquals(
            "--dns-result-order=ipv4first --max-old-space-size=768 --max-semi-space-size=16",
            sanitized,
        )
    }

    @Test
    fun parseSpecParsesTargetPumpQuickActionsAndEnergy() {
        val spec = UnifiedInterventionPolicy.parseSpec(
            mapOf(
                "id" to "pt-fun-1",
                "speaker" to "scheduler",
                "kind" to "fun_negotiate",
                "trigger" to "fun_intercept",
                "targetPkg" to "tv.danmaku.bili",
                "energyLevel" to "low",
                "headline" to "准备打开 B站？",
                "body" to "先做3分钟破冰换15分钟娱乐",
                "geminiTextPrompt" to "[状态:残血] 视觉靶子",
                "quickActions" to listOf(
                    mapOf("id" to "q1", "label" to "⚡ 破冰3m", "action" to "start_2m", "payload" to "t-1"),
                    mapOf("id" to "q2", "label" to "🎫 10m通行证", "action" to "request_pass_10m", "payload" to "tv.danmaku.bili"),
                ),
            ),
        )
        assertNotNull(spec)
        assertEquals("scheduler", spec!!.speaker)
        assertEquals("fun_negotiate", spec.kind)
        assertEquals("fun_intercept", spec.trigger)
        assertEquals("tv.danmaku.bili", spec.targetPkg)
        assertEquals("low", spec.energyLevel)
        assertEquals("[状态:残血] 视觉靶子", spec.geminiTextPrompt)
        assertEquals(2, spec.quickActions.size)
        assertEquals("start_2m", spec.quickActions[0].action)
    }

    @Test
    fun proactiveTriggerGateEnforcesCooldownLivelihoodNightAndLiveSuppression() {
        val noonMs = 1733202000000L // 2024-12-03 13:00 Asia/Shanghai
        val lateNightMs = 1733241600000L // 2024-12-04 00:00 Asia/Shanghai
        val nightlyMs = 1733233200000L // 2024-12-03 21:40 Asia/Shanghai

        // Unlock allows after 30m, blocks within 30m
        assertTrue(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "unlock",
                nowMs = noonMs,
                frontPkg = "com.bbk.launcher2",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = noonMs - 31 * 60_000L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
            ),
        )
        assertFalse(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "unlock",
                nowMs = noonMs,
                frontPkg = "com.bbk.launcher2",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = noonMs - 10 * 60_000L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
            ),
        )

        // Livelihood exempt & Live online suppression
        assertTrue(ProactiveTriggerGate.isLivelihoodExempt("com.tencent.mm", "io.github.ccch1mneyyy.dsh_app"))
        assertFalse(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "unlock",
                nowMs = noonMs,
                frontPkg = "com.tencent.mm",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
            ),
        )
        assertFalse(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "fun_intercept",
                nowMs = noonMs,
                frontPkg = "tv.danmaku.bili",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = true,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
            ),
        )
        assertTrue(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "fun_intercept",
                nowMs = noonMs,
                frontPkg = "tv.danmaku.bili",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = noonMs - 6 * 60_000L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
            ),
        )

        // Night silence vs alarm
        assertFalse(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "unlock",
                nowMs = lateNightMs,
                frontPkg = "tv.danmaku.bili",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
            ),
        )
        assertTrue(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "alarm",
                nowMs = lateNightMs,
                frontPkg = "com.tencent.mm",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
            ),
        )

        // Nightly 21:30 review fires once per day
        val nightlyDay = ProactiveTriggerGate.shanghaiDay(nightlyMs)
        assertTrue(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "nightly_review",
                nowMs = nightlyMs,
                frontPkg = "com.bbk.launcher2",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
            ),
        )
        assertFalse(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "nightly_review",
                nowMs = nightlyMs,
                frontPkg = "com.bbk.launcher2",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = nightlyDay,
            ),
        )

        // Offline fallback & Gemini structured prompt
        val fb = ProactiveTriggerGate.buildOfflineFallbackSpec(
            trigger = "fun_intercept",
            targetPkg = "tv.danmaku.bili",
            cachedTitle = "资料分析15题",
            cachedTaskId = "t-1",
            nowMs = noonMs,
        )
        assertEquals(3, fb.quickActions.size)
        val gPrompt = ProactiveTriggerGate.buildGeminiTextBrief(fb)
        assertTrue(gPrompt.contains("【脱困落地】"))
        assertTrue(gPrompt.length <= 300)

        // SystemUI & selfPkg must NOT swallow unlock trigger; real WeChat still exempt
        assertFalse(ProactiveTriggerGate.isUnlockExempt("com.android.systemui", "io.github.ccch1mneyyy.dsh_app"))
        assertTrue(ProactiveTriggerGate.isUnlockExempt("com.tencent.mm", "io.github.ccch1mneyyy.dsh_app"))
        assertTrue(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "unlock",
                nowMs = noonMs,
                frontPkg = "com.android.systemui",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
            ),
        )

        // Periodic pulse jitter (25-40m) & cooldown
        assertEquals(ProactiveTriggerGate.PERIODIC_PULSE_MIN_MS, ProactiveTriggerGate.nextPeriodicPulseDelayMs(0.0))
        assertEquals(ProactiveTriggerGate.PERIODIC_PULSE_MAX_MS, ProactiveTriggerGate.nextPeriodicPulseDelayMs(1.0))
        assertTrue(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "periodic_pulse",
                nowMs = noonMs,
                frontPkg = "com.bbk.launcher2",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
                lastPulseShownAtMs = noonMs - 26 * 60_000L,
                pulseCooldownMs = ProactiveTriggerGate.PERIODIC_PULSE_MIN_MS,
            ),
        )
        assertFalse(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "periodic_pulse",
                nowMs = noonMs,
                frontPkg = "com.bbk.launcher2",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
                lastPulseShownAtMs = noonMs - 10 * 60_000L,
                pulseCooldownMs = ProactiveTriggerGate.PERIODIC_PULSE_MIN_MS,
            ),
        )

        // Morning boot window (07:30-10:30, e.g. 09:00 Asia/Shanghai) fires once per day
        val morningMs = noonMs - 4 * 3600_000L
        val morningDay = ProactiveTriggerGate.shanghaiDay(morningMs)
        assertTrue(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "morning_boot",
                nowMs = morningMs,
                frontPkg = "com.bbk.launcher2",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
                lastMorningDay = "",
            ),
        )
        assertFalse(
            ProactiveTriggerGate.shouldFireTrigger(
                trigger = "morning_boot",
                nowMs = morningMs,
                frontPkg = "com.bbk.launcher2",
                selfPkg = "io.github.ccch1mneyyy.dsh_app",
                interceptHeld = false,
                liveOnline = false,
                holidayActive = false,
                targetedPassActive = false,
                emergencyActive = false,
                alreadyShowing = false,
                lastUnlockShownAtMs = 0L,
                lastFunShownAtMs = 0L,
                lastRestlessShownAtMs = 0L,
                lastNightlyDay = "",
                lastMorningDay = morningDay,
            ),
        )
    }

    @Test
    fun resolveYumaoScheduleModeCoversAllFourStatesAndPrecedence() {
        val dayMs = 1767240000000L // Asia/Shanghai 12:00:00 (2026-01-01 12:00 CST)

        // 1. Gemini Text Deep Dive overrides everything
        val textDeep = ProactiveTriggerGate.resolveYumaoScheduleMode(
            nowMs = dayMs,
            textDeepDiveUntilMs = dayMs + 900_000L,
            contractMode = "focus",
            contractPhase = "running",
        )
        assertEquals(ProactiveTriggerGate.YUMAO_TEXT_DEEP_DIVE, textDeep.mode)
        assertEquals(dayMs + 900_000L, textDeep.untilWall)

        // 2. Controlled holiday / blackout / targeted pass yield to LIVE_HOT_STANDBY
        val holiday = ProactiveTriggerGate.resolveYumaoScheduleMode(
            nowMs = dayMs,
            holidayActive = true,
            contractMode = "focus",
            contractPhase = "running",
        )
        assertEquals(ProactiveTriggerGate.YUMAO_LIVE_HOT_STANDBY, holiday.mode)
        assertEquals("controlled_holiday", holiday.reason)

        val blackout = ProactiveTriggerGate.resolveYumaoScheduleMode(
            nowMs = dayMs,
            blackoutActive = true,
            blackoutUntilMs = dayMs + 3_600_000L,
        )
        assertEquals(ProactiveTriggerGate.YUMAO_LIVE_HOT_STANDBY, blackout.mode)
        assertEquals("exam_blackout", blackout.reason)

        val restPass = ProactiveTriggerGate.resolveYumaoScheduleMode(
            nowMs = dayMs,
            targetedPassUntilMs = dayMs + 600_000L,
        )
        assertEquals(ProactiveTriggerGate.YUMAO_LIVE_HOT_STANDBY, restPass.mode)
        assertEquals("targeted_or_rest_pass", restPass.reason)

        val videoStudy = ProactiveTriggerGate.resolveYumaoScheduleMode(
            nowMs = dayMs,
            contractMode = "video_extract",
            contractPhase = "running",
        )
        assertEquals(ProactiveTriggerGate.YUMAO_LIVE_HOT_STANDBY, videoStudy.mode)
        assertEquals("video_extract", videoStudy.reason)

        // 3. Running output/focus contract maps to LIVE_ACTIVE
        val focusActive = ProactiveTriggerGate.resolveYumaoScheduleMode(
            nowMs = dayMs,
            contractMode = "focus",
            contractPhase = "running",
        )
        assertEquals(ProactiveTriggerGate.YUMAO_LIVE_ACTIVE, focusActive.mode)
        assertEquals("contract_focus", focusActive.reason)

        // 4. Daytime default maps to LIVE_CO_PILOT
        val coPilot = ProactiveTriggerGate.resolveYumaoScheduleMode(nowMs = dayMs)
        assertEquals(ProactiveTriggerGate.YUMAO_LIVE_CO_PILOT, coPilot.mode)
    }
}
