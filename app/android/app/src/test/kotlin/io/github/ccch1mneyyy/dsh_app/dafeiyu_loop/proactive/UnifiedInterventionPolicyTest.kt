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
}
