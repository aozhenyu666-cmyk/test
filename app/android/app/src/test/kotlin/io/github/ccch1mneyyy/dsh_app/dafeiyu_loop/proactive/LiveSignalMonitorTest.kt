package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveSignalMonitorTest {
    @Test
    fun offlineWhenNoHardwareOrUiSignalsActive() {
        val snap = LiveSignalMonitor.evaluateSignals(
            audioInComm = false,
            micRecording = false,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
        )
        assertFalse(snap.liveOnline)
        assertTrue(snap.summary.contains("未检测"))
    }

    @Test
    fun ignoresStrayBackgroundMicWithoutAudioInCommOrDisplayOrUi() {
        val snap = LiveSignalMonitor.evaluateSignals(
            audioInComm = false,
            micRecording = true,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
        )
        assertFalse(snap.liveOnline)
    }

    @Test
    fun detectsLiveInBackgroundWhileWatchingFullscreenVideoViaVirtualDisplayAndMic() {
        val snap = LiveSignalMonitor.evaluateSignals(
            audioInComm = true,
            micRecording = true,
            virtualDisplayActive = true,
            screenShareText = false,
            uiLiveActive = false,
        )
        assertTrue(snap.liveOnline)
        assertTrue(snap.summary.contains("虚拟共享副屏在线"))
        assertTrue(snap.summary.contains("麦克风采集激活"))
    }

    @Test
    fun detectsLiveWhenAudioInCommAndVoicePlaybackEvenIfMicHiddenOnRom() {
        val snap = LiveSignalMonitor.evaluateSignals(
            audioInComm = true,
            micRecording = false,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
            voicePlayback = true,
        )
        assertTrue(snap.liveOnline)
        assertTrue(snap.summary.contains("VoIP/助手语音流在线"))
    }

    @Test
    fun ignoresVoicePlaybackAloneWithoutAudioInComm() {
        val snap = LiveSignalMonitor.evaluateSignals(
            audioInComm = false,
            micRecording = false,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
            voicePlayback = true,
        )
        assertFalse(snap.liveOnline)
    }

    @Test
    fun detectsCameraAndVoiceCommMicAndRejectsPlainGeminiTextScreenWithLiveButton() {
        val camWithPlayback = LiveSignalMonitor.evaluateSignals(
            audioInComm = false,
            micRecording = true,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
            voicePlayback = false,
            cameraInUse = true,
            voiceCommMic = false,
        )
        assertTrue(camWithPlayback.liveOnline)
        assertTrue(camWithPlayback.summary.contains("摄像头共享占用"))

        val originOsVoiceComm = LiveSignalMonitor.evaluateSignals(
            audioInComm = false,
            micRecording = true,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
            voicePlayback = true,
            cameraInUse = false,
            voiceCommMic = true,
        )
        assertTrue(originOsVoiceComm.liveOnline)
        assertTrue(originOsVoiceComm.summary.contains("语音通话麦活跃"))

        // Plain Gemini text chat page often shows a "Live" entry button at bottom; must NOT count as active call.
        assertFalse(
            LiveSignalMonitor.isActiveLiveUiText(
                "com.google.android.apps.bard",
                "Ask Gemini · Live · 发送提示 · 回答完毕",
            ),
        )
        assertTrue(
            LiveSignalMonitor.isActiveLiveUiText(
                "com.google.android.apps.bard",
                "Gemini Live · 正在聆听 · 静音",
            ),
        )
    }

    @Test
    fun originOsSilentListeningAndRealNameNotificationsKeepLiveOnline() {
        val silentListen = LiveSignalMonitor.evaluateSignals(
            audioInComm = false,
            micRecording = true,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
            voicePlayback = false,
            cameraInUse = false,
            voiceCommMic = true,
            recentGeminiAudioContext = true,
            micSourceName = "VOICE_COMM",
        )
        assertTrue(silentListen.voiceLiveActive)
        assertTrue(silentListen.liveOnline)

        val notifOnly = LiveSignalMonitor.evaluateSignals(
            audioInComm = false,
            micRecording = false,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
            geminiNotifActive = true,
        )
        assertTrue(notifOnly.liveOnline)
        assertTrue(notifOnly.summary.contains("Gemini 实名通话通知"))
    }

    @Test
    fun liveCheckModesEnforceScreenShareAndCameraAndClassifyNotifs() {
        val screenOnlyModeMissing = LiveSignalMonitor.evaluateSignals(
            audioInComm = true,
            micRecording = true,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
            liveCheckMode = LiveSignalSnapshot.CHECK_MODE_SCREEN,
        )
        assertTrue(screenOnlyModeMissing.voiceLiveActive)
        assertFalse(screenOnlyModeMissing.liveOnline)
        assertTrue(screenOnlyModeMissing.voiceOnlyMissingVisual)

        val screenCastNotifOk = LiveSignalMonitor.evaluateSignals(
            audioInComm = false,
            micRecording = false,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
            screenCastNotifActive = true,
            liveCheckMode = LiveSignalSnapshot.CHECK_MODE_SCREEN,
        )
        assertTrue(screenCastNotifOk.screenShareActive)
        assertTrue(screenCastNotifOk.liveOnline)
        assertFalse(screenCastNotifOk.voiceOnlyMissingVisual)

        val camMode = LiveSignalMonitor.evaluateSignals(
            audioInComm = true,
            micRecording = true,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
            cameraInUse = true,
            liveCheckMode = LiveSignalSnapshot.CHECK_MODE_CAMERA,
        )
        assertTrue(camMode.cameraLiveActive)
        assertTrue(camMode.liveOnline)

        val notifState = NotificationShield.classifyLiveNotifications(
            listOf(
                NotificationShield.ActiveNotifEntry(
                    packageName = "com.tencent.mm",
                    isOngoingOrForeground = true,
                    title = "朋友",
                    text = "晚上吃饭",
                ),
                NotificationShield.ActiveNotifEntry(
                    packageName = "com.google.android.googlequicksearchbox",
                    isOngoingOrForeground = true,
                    title = "Gemini Live",
                    text = "正在聆听",
                    actionLabels = listOf("挂断", "共享屏幕"),
                ),
                NotificationShield.ActiveNotifEntry(
                    packageName = "com.android.systemui",
                    isOngoingOrForeground = true,
                    title = "正在录制屏幕",
                    text = "屏幕共享中",
                ),
            ),
        )
        assertTrue(notifState.geminiLiveNotif)
        assertTrue(notifState.screenCastNotif)
    }

    @Test
    fun parsesShizukuAppOpsRunningFlagsAndDetectsMutedNotification() {
        val parsed = LiveSignalMonitor.parseShizukuAppOpsOutput(
            """
            === com.google.android.apps.bard ===
            RECORD_AUDIO: allow; time=+5s ago; duration=+12s; running
            CAMERA: allow; time=+1m ago
            PROJECT_MEDIA: allow; runningstart
            """.trimIndent(),
            probedAtElapsedMs = 1234L,
        )
        assertTrue(parsed.available)
        assertTrue(parsed.micRunning)
        assertFalse(parsed.cameraRunning)
        assertTrue(parsed.screenRunning)
        assertTrue(parsed.matchedPackage == "com.google.android.apps.bard")

        // Shizuku 内核确认全未 running + 仅保留 Gemini 实名通知 -> 判为疑似静音/挂机，不可当作真在线
        val mutedNotifOnly = LiveSignalMonitor.evaluateSignals(
            audioInComm = false,
            micRecording = false,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
            geminiNotifActive = true,
            shizukuKernelAvailable = true,
            kernelMicRunning = false,
            kernelCameraRunning = false,
            kernelScreenRunning = false,
        )
        assertFalse(mutedNotifOnly.liveOnline)
        assertTrue(mutedNotifOnly.liveMutedOrIdleSuspect)
        assertTrue(mutedNotifOnly.probeTier == "kernel_shizuku")
        assertTrue(mutedNotifOnly.summary.contains("疑似静音/挂机"))
    }

    @Test
    fun fgsEventReducerAndTrafficFallbackWorkWithoutShizuku() {
        val activeAfterStart = LiveSignalMonitor.reduceGeminiFgsState(
            listOf(
                "com.tencent.mm" to 19,
                "com.google.android.apps.bard" to 19,
            ),
            initialActive = false,
        )
        assertTrue(activeAfterStart)

        val inactiveAfterStop = LiveSignalMonitor.reduceGeminiFgsState(
            listOf(
                "com.google.android.apps.bard" to 20,
            ),
            initialActive = activeAfterStart,
        )
        assertFalse(inactiveAfterStop)

        val fgsNetSnap = LiveSignalMonitor.evaluateSignals(
            audioInComm = false,
            micRecording = false,
            virtualDisplayActive = false,
            screenShareText = false,
            uiLiveActive = false,
            geminiFgsActive = true,
            geminiNetActive = true,
            geminiNetBytesDelta = 48_000L,
        )
        assertTrue(fgsNetSnap.liveOnline)
        assertFalse(fgsNetSnap.liveMutedOrIdleSuspect)
        assertTrue(fgsNetSnap.probeTier == "fgs_traffic")
    }

    @Test
    fun liveHardBlockPolicyClosesColdStartAndTextPageLoopholes() {
        // 冷启动（从未开启 Live，inDropGraceAfterActive=false）：非豁免第三方 App 直接硬拦截
        assertTrue(
            LiveHardBlockPolicy.decide(
                requireLive = true,
                liveOnline = false,
                inTextGrace = false,
                inConnectingWindow = false,
                emergencyOrDisarmed = false,
                inQuietOrNight = false,
                isAlwaysSafePkg = false,
                isGeminiPkg = false,
                inDropGraceAfterActive = false,
            ) == LiveHardBlockAction.BLOCK_TO_LIVE,
        )

        // Gemini 普通文字页在无文字余额/非 textGrace 下同样硬拦截
        assertTrue(
            LiveHardBlockPolicy.decide(
                requireLive = true,
                liveOnline = false,
                inTextGrace = false,
                inConnectingWindow = false,
                emergencyOrDisarmed = false,
                inQuietOrNight = false,
                isAlwaysSafePkg = false,
                isGeminiPkg = true,
                inDropGraceAfterActive = false,
            ) == LiveHardBlockAction.BLOCK_GEMINI_TEXT_TO_LIVE,
        )

        // 正在自动切入 Gemini Live 握手窗（20s）或文字余额窗内必须放行，不得互掐
        assertTrue(
            LiveHardBlockPolicy.decide(
                requireLive = true,
                liveOnline = false,
                inTextGrace = false,
                inConnectingWindow = true,
                emergencyOrDisarmed = false,
                inQuietOrNight = false,
                isAlwaysSafePkg = false,
                isGeminiPkg = true,
                inDropGraceAfterActive = false,
            ) == LiveHardBlockAction.NONE,
        )
        assertTrue(
            LiveHardBlockPolicy.decide(
                requireLive = true,
                liveOnline = false,
                inTextGrace = true,
                inConnectingWindow = false,
                emergencyOrDisarmed = false,
                inQuietOrNight = false,
                isAlwaysSafePkg = false,
                isGeminiPkg = true,
                inDropGraceAfterActive = false,
            ) == LiveHardBlockAction.NONE,
        )
        // 代理 App / 系统应用 / Live 已在线始终放行
        assertTrue(
            LiveHardBlockPolicy.decide(
                requireLive = true,
                liveOnline = false,
                inTextGrace = false,
                inConnectingWindow = false,
                emergencyOrDisarmed = false,
                inQuietOrNight = false,
                isAlwaysSafePkg = true,
                isGeminiPkg = false,
                inDropGraceAfterActive = false,
            ) == LiveHardBlockAction.NONE,
        )
    }

    @Test
    fun heavyProbesAndTrafficFallbackGateContention() {
        // 息屏状态：一律不跑重探针（0 Shizuku 子进程、0 UsageStats/NetworkStats Binder）
        assertFalse(
            LiveSignalMonitor.shouldRunHeavyProbes(
                screenInteractive = false,
                requireLiveNow = true,
                inGeminiPkg = true,
                geminiNotifActive = true,
                recentGeminiAudioContext = true,
            ),
        )
        // 已接入 Shizuku 或通知监听时，完全跳过 NetworkStatsManager 防止干扰代理 VPN 节点
        assertFalse(
            LiveSignalMonitor.shouldProbeTrafficFallback(
                heavyAllowed = true,
                kernelAvailable = true,
                notifListenerEnabled = false,
                geminiFgsActive = true,
            ),
        )
        assertFalse(
            LiveSignalMonitor.shouldProbeTrafficFallback(
                heavyAllowed = true,
                kernelAvailable = false,
                notifListenerEnabled = true,
                geminiFgsActive = true,
            ),
        )
        // 仅当无 Shizuku 且无通知权限且 Gemini 前台服务在线时，才允许流量兜底
        assertTrue(
            LiveSignalMonitor.shouldProbeTrafficFallback(
                heavyAllowed = true,
                kernelAvailable = false,
                notifListenerEnabled = false,
                geminiFgsActive = true,
            ),
        )
    }
}
