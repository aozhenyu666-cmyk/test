package io.github.ccch1mneyyy.dsh_app.fish.live.core

import java.security.MessageDigest

data class UiNodeSnapshot(
    val id: Int,
    val packageName: String = "",
    val className: String = "",
    val text: String = "",
    val contentDescription: String = "",
    val hintText: String = "",
    val viewIdResourceName: String = "",
    val isEditable: Boolean = false,
    val isClickable: Boolean = false,
    val isEnabled: Boolean = true,
    val isVisibleToUser: Boolean = true,
    val isFocused: Boolean = false,
    val isPassword: Boolean = false,
    val supportsSetText: Boolean = false,
    val supportsPaste: Boolean = false,
)

enum class AutoState {
    WAIT_GEMINI,
    PASTE_BRIEF,
    CLICK_SEND,
    WAIT_REPLY,
    CLICK_LIVE,
    VERIFY_LIVE,
    CLICK_SHARE,
    CLICK_SHARE_CONFIRM,
    CLICK_CAMERA,
    DONE,
    ABORTED,
}

sealed interface AutoAction {
    data object Wait : AutoAction
    data class PasteBrief(val node: UiNodeSnapshot, val text: String) : AutoAction
    data class ClickNode(val node: UiNodeSnapshot, val kind: String) : AutoAction
    data class TapCoordinate(val xRatio: Float, val yRatio: Float, val kind: String) : AutoAction
    data class Finish(val reason: String) : AutoAction
    data class Abort(val reason: String) : AutoAction
}

data class AutoStepInput(
    val state: AutoState,
    val round: Int,
    val elapsedMs: Long,
    val frontPackage: String?,
    val ownPackage: String,
    val brief: String,
    val directLive: Boolean,
    val requestScreenShare: Boolean,
    val requestCamera: Boolean,
    val liveSignalOnline: Boolean,
    val config: LiveConfig,
    val nodes: List<UiNodeSnapshot>,
    val sawGeminiWindow: Boolean = false,
    val briefWritten: Boolean = false,
    val sendClicked: Boolean = false,
    val replyWaitRounds: Int = 0,
    val liveClicked: Boolean = false,
    val liveMissRounds: Int = 0,
    val liveClickAttempts: Int = 0,
    val liveVerifyRounds: Int = 0,
    val followUpWaitRounds: Int = 0,
    val safeSystemPackages: Set<String> = emptySet(),
)

data class AutoStepOutput(
    val nextState: AutoState,
    val action: AutoAction,
    val sawGeminiWindow: Boolean,
    val briefWritten: Boolean,
    val sendClicked: Boolean,
    val replyWaitRounds: Int,
    val liveClicked: Boolean,
    val liveMissRounds: Int,
    val liveClickAttempts: Int,
    val liveVerifyRounds: Int,
    val followUpWaitRounds: Int,
)

object GeminiNodeMatcher {
    val GEMINI_PACKAGES = setOf(
        "com.google.android.apps.bard",
        "com.google.android.googlequicksearchbox",
    )

    private val LIVE_VIEW_ID_REGEX = Regex("""(^|[_/:])live($|[_/])""")
    private val EXCLUDED_SEND = listOf("feedback", "反馈", "resend", "重发", "share", "分享", "cancel", "取消")
    private val SEND_EXACT = setOf("发送", "send", "submit", "提交", "发送消息", "发送提示", "send message", "send prompt", "ask")
    private val EXCLUDED_LIVE = listOf("end live", "结束 live", "结束live", "leave live", "退出 live", "退出live", "close live", "关闭 live", "stop live", "停止 live", "live caption", "实时字幕", "live wallpaper", "动态壁纸")
    private val LIVE_EXACT = setOf("live", "go live", "gemini live", "开启 live", "开启live", "进入 live", "进入live", "打开 live", "打开live", "start live", "talk live", "实时语音", "live 语音", "live语音")
    private val LIVE_PHRASES = listOf("gemini live", "go live", "开启 live", "开启live", "进入 live", "进入live", "start live", "talk live", "live mode", "live 模式")
    private val ACTIVE_LIVE_DIRECT = listOf(
        "正在聆听", "正在收听", "与 gemini 对话", "已连接", "停止共享", "停止屏幕共享",
        "end live", "结束 live", "结束live", "结束语音", "tap to interrupt", "轻触可打断", "正在连接", "stop sharing",
    )
    private val ENDED_LIVE_MARKERS = listOf("实时会话已结束", "live 会话已结束", "会话已结束", "live session ended", "session ended", "ask gemini", "向 gemini 提问", "输入提示")
    private val LIVE_CONTROL_MARKERS = listOf(
        "静音", "取消静音", "挂断", "共享屏幕", "停止共享", "暂停", "继续", "关闭", "结束", "麦克风",
        "mute", "unmute", "hang up", "video", "摄像头", "pause", "resume", "hold", "close", "end", "mic",
    )
    private val DISTINCT_CALL_CONTROL_ANCHORS = listOf(
        "共享屏幕", "摄像头", "静音", "取消静音", "挂断", "麦克风", "mute", "hang up", "video",
    )
    private val EXCLUDED_SHARE = listOf("stop sharing", "stop screen", "end sharing", "停止共享", "关闭共享", "结束共享", "停止投屏", "结束投屏", "cancel", "取消")
    private val SHARE_EXACT = setOf("share screen", "screen share", "share your screen", "共享屏幕", "屏幕共享", "分享屏幕", "投屏")
    private val SHARE_PHRASES = listOf("share screen", "screen share", "share your screen", "共享屏幕", "屏幕共享", "分享屏幕")
    private val EXCLUDED_PROJECTION_CONFIRM = listOf("取消", "cancel", "拒绝", "deny", "don't", "do not", "不允许", "停止", "stop")
    private val PROJECTION_OPTION_EXACT = setOf("共享整个屏幕", "整个屏幕", "entire screen", "share entire screen")
    private val PROJECTION_OPTION_PHRASES = listOf("共享整个屏幕", "整个屏幕", "entire screen", "share entire screen")
    private val PROJECTION_START_EXACT = setOf("立即开始", "开始共享", "允许", "start now", "share screen", "allow", "start")
    private val PROJECTION_START_PHRASES = listOf("立即开始", "开始共享", "start now", "start recording", "start casting")
    private val EXCLUDED_CAMERA = listOf("switch camera", "flip camera", "turn off camera", "stop video", "关闭摄像头", "停止视频", "翻转摄像头", "切换摄像头", "前置", "后置")
    private val CAMERA_EXACT = setOf("camera", "video", "turn on camera", "open camera", "开启摄像头", "打开摄像头", "开启视频", "摄像头", "视频通话")
    private val CAMERA_PHRASES = listOf("turn on camera", "open camera", "开启摄像头", "打开摄像头", "开启视频", "video call", "视频通话")
    private val REPLY_MARKERS = listOf("stop generating", "stop response", "停止生成", "停止回答", "正在思考", "正在生成", "生成中")

    fun isGeminiPackage(pkg: String?): Boolean = pkg?.trim() in GEMINI_PACKAGES

    private fun pkgAllowed(n: UiNodeSnapshot, requireGemini: Boolean): Boolean {
        val p = n.packageName.trim()
        return if (requireGemini) p in GEMINI_PACKAGES else (p.isEmpty() || p in GEMINI_PACKAGES)
    }

    fun findInputNode(nodes: List<UiNodeSnapshot>, requireGemini: Boolean = true): UiNodeSnapshot? {
        var best: UiNodeSnapshot? = null
        var bestScore = Int.MIN_VALUE
        for (n in nodes) {
            if (!n.isVisibleToUser || !n.isEnabled || n.isPassword || !pkgAllowed(n, requireGemini)) continue
            val isEdit = n.className.contains("EditText", ignoreCase = true)
            if (!n.isEditable && !isEdit && !n.supportsSetText && !n.supportsPaste) continue
            var score = 0
            if (n.isEditable) score += 100
            if (isEdit) score += 80
            if (n.supportsSetText) score += 30
            if (n.supportsPaste) score += 20
            if (n.isFocused) score += 15
            val meta = "${n.hintText} ${n.contentDescription} ${n.viewIdResourceName}".lowercase()
            if (meta.contains("gemini") || meta.contains("prompt") || meta.contains("ask") || meta.contains("输入") || meta.contains("提问")) {
                score += 25
            }
            if (score > bestScore) {
                bestScore = score
                best = n
            }
        }
        return best
    }

    fun findSendButton(nodes: List<UiNodeSnapshot>, requireGemini: Boolean = true): UiNodeSnapshot? =
        findScoredButton(nodes, requireGemini, EXCLUDED_SEND, SEND_EXACT, listOf("发送", "send "), listOf("send_button", "send_btn", "btn_send", "submit_button")) {
            it.endsWith(":id/send") || it.endsWith("/send")
        }

    fun findLiveButton(nodes: List<UiNodeSnapshot>, requireGemini: Boolean = true): UiNodeSnapshot? =
        findScoredButton(nodes, requireGemini, EXCLUDED_LIVE, LIVE_EXACT, LIVE_PHRASES, listOf("gemini_live", "go_live", "live_button", "live_btn", "start_live", "live_entry", "live_fab")) {
            LIVE_VIEW_ID_REGEX.containsMatchIn(it)
        }

    fun findScreenShareButton(nodes: List<UiNodeSnapshot>, requireGemini: Boolean = true): UiNodeSnapshot? =
        findScoredButton(nodes, requireGemini, EXCLUDED_SHARE, SHARE_EXACT, SHARE_PHRASES, listOf("share_screen", "screen_share", "live_screen_share"))

    fun findMediaProjectionOptionButton(nodes: List<UiNodeSnapshot>): UiNodeSnapshot? =
        findScoredButton(nodes, false, EXCLUDED_PROJECTION_CONFIRM, PROJECTION_OPTION_EXACT, PROJECTION_OPTION_PHRASES, listOf("screen_share_mode", "entire_screen"), allowAnyPackage = true)

    fun findMediaProjectionStartButton(nodes: List<UiNodeSnapshot>): UiNodeSnapshot? =
        findScoredButton(nodes, false, EXCLUDED_PROJECTION_CONFIRM, PROJECTION_START_EXACT, PROJECTION_START_PHRASES, listOf("button1", "accept", "positive", "start_now"), allowAnyPackage = true)

    fun findCameraButton(nodes: List<UiNodeSnapshot>, requireGemini: Boolean = true): UiNodeSnapshot? =
        findScoredButton(nodes, requireGemini, EXCLUDED_CAMERA, CAMERA_EXACT, CAMERA_PHRASES, listOf("video_button", "camera_button", "live_camera"))

    private fun findScoredButton(
        nodes: List<UiNodeSnapshot>,
        requireGemini: Boolean,
        excluded: List<String>,
        exactSet: Set<String>,
        phrases: List<String>,
        idTokens: List<String>,
        allowAnyPackage: Boolean = false,
        extraIdMatch: (String) -> Boolean = { false },
    ): UiNodeSnapshot? {
        var best: UiNodeSnapshot? = null
        var bestScore = Int.MIN_VALUE
        for (n in nodes) {
            if (!n.isVisibleToUser || !n.isEnabled || (!allowAnyPackage && !pkgAllowed(n, requireGemini))) continue
            if (n.isEditable || n.className.contains("EditText", ignoreCase = true)) continue
            val t = n.text.trim().lowercase()
            val d = n.contentDescription.trim().lowercase()
            val v = n.viewIdResourceName.trim().lowercase()
            val combined = "$t $d $v"
            if (excluded.any { combined.contains(it) }) continue
            val exact = t in exactSet || d in exactSet
            val phrase = phrases.any { t.contains(it) || d.contains(it) }
            val idMatch = idTokens.any { v.contains(it) } || extraIdMatch(v)
            if (!exact && !phrase && !idMatch) continue
            var score = 0
            if (n.isClickable) score += 50
            if (exact) score += 40
            if (phrase) score += 30
            if (idMatch) score += 25
            if (score > bestScore) {
                bestScore = score
                best = n
            }
        }
        return best
    }

    fun isAlreadyInLiveScreen(nodes: List<UiNodeSnapshot>, requireGemini: Boolean = true): Boolean {
        var sawLive = false
        var sawControl = false
        for (n in nodes) {
            if (!n.isVisibleToUser || !pkgAllowed(n, requireGemini)) continue
            val t = n.text.trim().lowercase()
            val d = n.contentDescription.trim().lowercase()
            val v = n.viewIdResourceName.trim().lowercase()
            val combined = "$t $d"
            if (ACTIVE_LIVE_DIRECT.any { combined.contains(it) }) return true
            if (t == "live" || d == "live" || combined.contains("gemini live")) sawLive = true
            if (LIVE_CONTROL_MARKERS.any { combined.contains(it) } || v.contains("end_call")) sawControl = true
        }
        return sawLive && sawControl
    }

    fun isActiveLiveUiText(frontPkg: String?, screenText: String?): Boolean {
        if (!isGeminiPackage(frontPkg)) return false
        val low = screenText?.trim()?.lowercase().orEmpty()
        if (low.isEmpty()) return false
        if (ACTIVE_LIVE_DIRECT.any { low.contains(it) }) return true
        if (ENDED_LIVE_MARKERS.any { low.contains(it) }) return false
        if (low.contains("live") && LIVE_CONTROL_MARKERS.any { low.contains(it) }) return true
        val distinctHits = LIVE_CONTROL_MARKERS.count { low.contains(it) }
        val hasAnchor = DISTINCT_CALL_CONTROL_ANCHORS.any { low.contains(it) }
        return distinctHits >= 2 && hasAnchor
    }

    fun hasReplyStarted(nodes: List<UiNodeSnapshot>, brief: String, requireGemini: Boolean = true): Boolean {
        if (isAlreadyInLiveScreen(nodes, requireGemini)) return true
        val briefHead = brief.trim().take(24)
        var hasStop = false
        var hasResponse = false
        var sawInput = false
        var inputCleared = false
        for (n in nodes) {
            if (!n.isVisibleToUser || !pkgAllowed(n, requireGemini)) continue
            if (n.isEditable || n.className.contains("EditText", ignoreCase = true)) {
                sawInput = true
                if (n.text.isBlank()) inputCleared = true
                continue
            }
            val t = n.text.trim()
            val d = n.contentDescription.trim()
            val low = "$t $d ${n.viewIdResourceName}".lowercase()
            if (REPLY_MARKERS.any { low.contains(it) } || t.equals("stop", true) || t == "停止") {
                hasStop = true
            }
            if (t.length >= 6 &&
                (briefHead.isEmpty() || !t.contains(briefHead)) &&
                !t.equals("Gemini", true) &&
                !t.equals("Ask Gemini", true) &&
                !t.equals("Live", true)
            ) {
                hasResponse = true
            }
        }
        return hasStop || (sawInput && inputCleared && hasResponse)
    }
}

/**
 * 纯 JVM 可测双保险自动状态机：优先语义找节点点击；找不到 Live / 共享屏 / 摄像头按钮时，自动回落至用户标定坐标手势点击。
 */
object AutomatorPolicy {
    const val MAX_TIMEOUT_MS = 18_000L
    const val MAX_ROUNDS = 24
    const val LAUNCH_GRACE_ROUNDS = 8
    const val MAX_FOLLOWUP_ROUNDS = 4

    private val SHARE_CONFIRM_PACKAGES = setOf(
        "com.android.systemui",
        "android",
        "com.vivo.permissionmanager",
        "com.android.permissioncontroller",
        "com.google.android.permissioncontroller",
    )

    fun decide(input: AutoStepInput): AutoStepOutput {
        fun stay(
            next: AutoState,
            action: AutoAction,
            sawGemini: Boolean = input.sawGeminiWindow,
            written: Boolean = input.briefWritten,
            sent: Boolean = input.sendClicked,
            replyWait: Int = input.replyWaitRounds,
            liveClicked: Boolean = input.liveClicked,
            liveMiss: Int = input.liveMissRounds,
            liveAttempts: Int = input.liveClickAttempts,
            verifyRounds: Int = input.liveVerifyRounds,
            followWait: Int = input.followUpWaitRounds,
        ) = AutoStepOutput(next, action, sawGemini, written, sent, replyWait, liveClicked, liveMiss, liveAttempts, verifyRounds, followWait)

        if (input.state == AutoState.DONE || input.state == AutoState.ABORTED) {
            val act = if (input.state == AutoState.DONE) AutoAction.Finish("already_done") else AutoAction.Abort("already_aborted")
            return stay(input.state, act)
        }

        val postClickState = input.state == AutoState.VERIFY_LIVE ||
            input.state == AutoState.CLICK_SHARE ||
            input.state == AutoState.CLICK_SHARE_CONFIRM ||
            input.state == AutoState.CLICK_CAMERA
        if (input.elapsedMs >= MAX_TIMEOUT_MS || input.round >= MAX_ROUNDS) {
            return if (postClickState && input.liveClicked) {
                stay(AutoState.DONE, AutoAction.Finish("live_clicked_timeout_done"))
            } else {
                stay(AutoState.ABORTED, AutoAction.Abort(if (input.elapsedMs >= MAX_TIMEOUT_MS) "timeout" else "max_rounds"))
            }
        }

        val front = input.frontPackage?.trim().orEmpty()
        val isGemini = GeminiNodeMatcher.isGeminiPackage(front)
        val allowShareDialogPkg = (input.state == AutoState.CLICK_SHARE || input.state == AutoState.CLICK_SHARE_CONFIRM) &&
            front in SHARE_CONFIRM_PACKAGES
        if (input.sawGeminiWindow && front.isNotEmpty() && !isGemini && front != input.ownPackage && front !in input.safeSystemPackages && !allowShareDialogPkg) {
            return if (postClickState && input.liveClicked) {
                stay(AutoState.DONE, AutoAction.Finish("live_active_window_left"))
            } else {
                stay(AutoState.ABORTED, AutoAction.Abort("foreground_switched:$front"))
            }
        }

        fun routeAfterLive(reason: String): AutoStepOutput = when {
            input.requestScreenShare -> stay(AutoState.CLICK_SHARE, AutoAction.Wait, sawGemini = true, liveClicked = true, followWait = 0)
            input.requestCamera -> stay(AutoState.CLICK_CAMERA, AutoAction.Wait, sawGemini = true, liveClicked = true, followWait = 0)
            else -> stay(AutoState.DONE, AutoAction.Finish(reason), sawGemini = true, liveClicked = true)
        }

        return when (input.state) {
            AutoState.WAIT_GEMINI -> {
                if (!isGemini) {
                    val transitioning = front.isEmpty() || front == input.ownPackage || front in input.safeSystemPackages
                    if (!transitioning && input.round >= 3) return stay(AutoState.ABORTED, AutoAction.Abort("unexpected_front:$front"))
                    if (input.round >= LAUNCH_GRACE_ROUNDS) return stay(AutoState.ABORTED, AutoAction.Abort("gemini_launch_timeout"))
                    return stay(AutoState.WAIT_GEMINI, AutoAction.Wait, sawGemini = false)
                }
                if (GeminiNodeMatcher.isAlreadyInLiveScreen(input.nodes) || input.liveSignalOnline) {
                    return routeAfterLive("already_in_live")
                }
                val next = if (input.directLive || input.brief.isBlank()) AutoState.CLICK_LIVE else AutoState.PASTE_BRIEF
                stay(next, AutoAction.Wait, sawGemini = true)
            }

            AutoState.PASTE_BRIEF -> {
                if (input.brief.isBlank()) return stay(AutoState.CLICK_LIVE, AutoAction.Wait, sawGemini = true)
                val inputNode = GeminiNodeMatcher.findInputNode(input.nodes)
                    ?: return if (input.round >= 6 && (GeminiNodeMatcher.findLiveButton(input.nodes) != null || input.config.hasCalibratedLive())) {
                        stay(AutoState.CLICK_LIVE, AutoAction.Wait, sawGemini = true)
                    } else {
                        stay(AutoState.PASTE_BRIEF, AutoAction.Wait, sawGemini = true)
                    }
                val head = input.brief.trim().take(24)
                if (head.isNotEmpty() && inputNode.text.contains(head)) {
                    stay(AutoState.CLICK_SEND, AutoAction.Wait, sawGemini = true, written = true)
                } else {
                    stay(AutoState.CLICK_SEND, AutoAction.PasteBrief(inputNode, input.brief), sawGemini = true, written = true)
                }
            }

            AutoState.CLICK_SEND -> {
                val sendBtn = GeminiNodeMatcher.findSendButton(input.nodes)
                if (sendBtn != null) {
                    stay(AutoState.WAIT_REPLY, AutoAction.ClickNode(sendBtn, "send"), sawGemini = true, written = true, sent = true, replyWait = 0)
                } else if (input.round >= 8) {
                    stay(AutoState.CLICK_LIVE, AutoAction.Wait, sawGemini = true)
                } else {
                    stay(AutoState.CLICK_SEND, AutoAction.Wait, sawGemini = true)
                }
            }

            AutoState.WAIT_REPLY -> {
                if (GeminiNodeMatcher.isAlreadyInLiveScreen(input.nodes) || input.liveSignalOnline) {
                    return routeAfterLive("already_in_live")
                }
                val nextWait = input.replyWaitRounds + 1
                val replyStarted = GeminiNodeMatcher.hasReplyStarted(input.nodes, input.brief)
                val liveBtn = GeminiNodeMatcher.findLiveButton(input.nodes)
                val inputEmpty = GeminiNodeMatcher.findInputNode(input.nodes)?.text.isNullOrBlank()
                if (replyStarted || ((liveBtn != null || input.config.hasCalibratedLive()) && ((inputEmpty && nextWait >= 2) || nextWait >= 4))) {
                    stay(AutoState.CLICK_LIVE, AutoAction.Wait, sawGemini = true, sent = true, replyWait = nextWait)
                } else {
                    stay(AutoState.WAIT_REPLY, AutoAction.Wait, sawGemini = true, sent = true, replyWait = nextWait)
                }
            }

            AutoState.CLICK_LIVE -> {
                if (GeminiNodeMatcher.isAlreadyInLiveScreen(input.nodes) || input.liveSignalOnline) {
                    return routeAfterLive("already_in_live")
                }
                val liveBtn = GeminiNodeMatcher.findLiveButton(input.nodes)
                if (liveBtn != null) {
                    return stay(
                        AutoState.VERIFY_LIVE,
                        AutoAction.ClickNode(liveBtn, "live_semantic"),
                        sawGemini = true,
                        liveClicked = true,
                        liveAttempts = input.liveClickAttempts + 1,
                        verifyRounds = 0,
                    )
                }
                val nextMiss = input.liveMissRounds + 1
                if (nextMiss >= 2 && input.config.hasCalibratedLive()) {
                    return stay(
                        AutoState.VERIFY_LIVE,
                        AutoAction.TapCoordinate(input.config.liveBtnX, input.config.liveBtnY, "live_calibrated"),
                        sawGemini = true,
                        liveClicked = true,
                        liveMiss = nextMiss,
                        liveAttempts = input.liveClickAttempts + 1,
                        verifyRounds = 0,
                    )
                }
                stay(AutoState.CLICK_LIVE, AutoAction.Wait, sawGemini = true, liveMiss = nextMiss)
            }

            AutoState.VERIFY_LIVE -> {
                if (GeminiNodeMatcher.isAlreadyInLiveScreen(input.nodes) || input.liveSignalOnline) {
                    return routeAfterLive("verified_live_online")
                }
                val nextVerify = input.liveVerifyRounds + 1
                if (nextVerify >= 2 && input.liveClickAttempts < 2) {
                    val liveBtn = GeminiNodeMatcher.findLiveButton(input.nodes)
                    if (liveBtn != null) {
                        return stay(
                            AutoState.VERIFY_LIVE,
                            AutoAction.ClickNode(liveBtn, "live_retry"),
                            sawGemini = true,
                            liveClicked = true,
                            liveAttempts = input.liveClickAttempts + 1,
                            verifyRounds = 0,
                        )
                    } else if (input.config.hasCalibratedLive()) {
                        return stay(
                            AutoState.VERIFY_LIVE,
                            AutoAction.TapCoordinate(input.config.liveBtnX, input.config.liveBtnY, "live_calibrated_retry"),
                            sawGemini = true,
                            liveClicked = true,
                            liveAttempts = input.liveClickAttempts + 1,
                            verifyRounds = 0,
                        )
                    }
                }
                if (nextVerify >= 3) {
                    routeAfterLive("clicked_live_unverified")
                } else {
                    stay(AutoState.VERIFY_LIVE, AutoAction.Wait, sawGemini = true, liveClicked = true, verifyRounds = nextVerify)
                }
            }

            AutoState.CLICK_SHARE -> {
                val shareBtn = GeminiNodeMatcher.findScreenShareButton(input.nodes)
                if (shareBtn != null) {
                    stay(AutoState.CLICK_SHARE_CONFIRM, AutoAction.ClickNode(shareBtn, "screen_share_semantic"), sawGemini = true, liveClicked = true, followWait = 0)
                } else {
                    val startBtn = GeminiNodeMatcher.findMediaProjectionStartButton(input.nodes)
                    if (startBtn != null) {
                        stay(AutoState.DONE, AutoAction.ClickNode(startBtn, "share_confirm_start"), sawGemini = true, liveClicked = true)
                    } else {
                        val nextWait = input.followUpWaitRounds + 1
                        if (nextWait >= 2 && input.config.hasCalibratedShare()) {
                            stay(AutoState.CLICK_SHARE_CONFIRM, AutoAction.TapCoordinate(input.config.shareBtnX, input.config.shareBtnY, "screen_share_calibrated"), sawGemini = true, liveClicked = true, followWait = 0)
                        } else if (nextWait >= MAX_FOLLOWUP_ROUNDS) {
                            stay(AutoState.DONE, AutoAction.Finish("live_active_no_share_btn"), sawGemini = true, liveClicked = true, followWait = nextWait)
                        } else {
                            stay(AutoState.CLICK_SHARE, AutoAction.Wait, sawGemini = true, liveClicked = true, followWait = nextWait)
                        }
                    }
                }
            }

            AutoState.CLICK_SHARE_CONFIRM -> {
                val optBtn = GeminiNodeMatcher.findMediaProjectionOptionButton(input.nodes)
                val startBtn = GeminiNodeMatcher.findMediaProjectionStartButton(input.nodes)
                when {
                    optBtn != null && startBtn == null ->
                        stay(AutoState.CLICK_SHARE_CONFIRM, AutoAction.ClickNode(optBtn, "share_confirm_entire_screen"), sawGemini = true, liveClicked = true, followWait = input.followUpWaitRounds + 1)
                    startBtn != null ->
                        stay(AutoState.DONE, AutoAction.ClickNode(startBtn, "share_confirm_start"), sawGemini = true, liveClicked = true)
                    else -> {
                        val nextWait = input.followUpWaitRounds + 1
                        if (nextWait >= MAX_FOLLOWUP_ROUNDS + 4) {
                            stay(AutoState.DONE, AutoAction.Finish("share_confirm_timeout"), sawGemini = true, liveClicked = true, followWait = nextWait)
                        } else {
                            stay(AutoState.CLICK_SHARE_CONFIRM, AutoAction.Wait, sawGemini = true, liveClicked = true, followWait = nextWait)
                        }
                    }
                }
            }

            AutoState.CLICK_CAMERA -> {
                val camBtn = GeminiNodeMatcher.findCameraButton(input.nodes)
                if (camBtn != null) {
                    stay(AutoState.DONE, AutoAction.ClickNode(camBtn, "camera_semantic"), sawGemini = true, liveClicked = true)
                } else {
                    val nextWait = input.followUpWaitRounds + 1
                    if (nextWait >= 2 && input.config.hasCalibratedCamera()) {
                        stay(AutoState.DONE, AutoAction.TapCoordinate(input.config.cameraBtnX, input.config.cameraBtnY, "camera_calibrated"), sawGemini = true, liveClicked = true, followWait = nextWait)
                    } else if (nextWait >= MAX_FOLLOWUP_ROUNDS) {
                        stay(AutoState.DONE, AutoAction.Finish("live_active_no_camera_btn"), sawGemini = true, liveClicked = true, followWait = nextWait)
                    } else {
                        stay(AutoState.CLICK_CAMERA, AutoAction.Wait, sawGemini = true, liveClicked = true, followWait = nextWait)
                    }
                }
            }

            AutoState.DONE, AutoState.ABORTED -> stay(input.state, AutoAction.Finish("done"))
        }
    }
}

data class HarvestedBlock(
    val kind: String,
    val rawText: String,
    val fingerprint: String,
)

object ReplyHarvester {
    private data class Spec(
        val kind: String,
        val regex: Regex,
        val requiredAny: List<Regex>,
        val placeholders: List<String>,
    )

    private val SPECS = listOf(
        Spec(
            kind = "untangle",
            regex = Regex("(?:【|〔)\\s*脱困落地\\s*(?:】|〕)"),
            requiredAny = listOf(Regex("(?:卡点|唯一卡点|问题)\\s*[：:]"), Regex("(?:拍板动作|拍板|起手|下一步)\\s*[：:]")),
            placeholders = listOf("一句话写清到底卡在哪", "我刚选定要做的那件事", "离开这里立刻动手的第一个物理动作"),
        ),
        Spec(
            kind = "partner_distill",
            regex = Regex("【\\s*(?:伙伴沉淀|思维沉淀)\\s*】"),
            requiredAny = listOf(Regex("(?:切片|主题|事件)\\s*[：:]"), Regex("(?:机制|结论|规律|本质)\\s*[：:]")),
            placeholders = listOf("一句话写清今天抓到的信息或问题", "一句话写透背后的真实规律或因果"),
        ),
        Spec(
            kind = "contract",
            regex = Regex("【\\s*今日契约\\s*】"),
            requiredAny = listOf(Regex("(?:核心目标|今日目标|交付物|验收条件)\\s*[：:]")),
            placeholders = listOf("用一句话写清今天必交的"),
        ),
    )

    private val STOP_NOISE = Regex("^(?:向\\s*Gemini\\s*提问|Ask\\s*Gemini|输入提示|Enter\\s+a\\s+prompt|Gemini\\s+Live|停止共享|发送消息|Send)$", RegexOption.IGNORE_CASE)

    fun extract(screenText: String?): HarvestedBlock? {
        val raw = screenText?.trim().orEmpty()
        if (raw.length < 16) return null
        var bestPos = -1
        var bestSpec: Spec? = null
        for (spec in SPECS) {
            var last: MatchResult? = null
            for (m in spec.regex.findAll(raw)) last = m
            if (last != null && last.range.first > bestPos) {
                bestPos = last.range.first
                bestSpec = spec
            }
        }
        val spec = bestSpec ?: return null
        val lines = ArrayList<String>()
        for (line in raw.substring(bestPos).take(600).lines()) {
            val t = line.trim()
            if (t.isEmpty()) continue
            if (lines.isNotEmpty() && STOP_NOISE.matches(t)) break
            lines.add(t)
            if (lines.size >= 8) break
        }
        val candidate = lines.joinToString("\n").trim()
        if (candidate.length < 18) return null
        if (spec.placeholders.any { candidate.contains(it) }) return null
        if (candidate.contains("【禁聊体系死命令】") || candidate.contains("收口时帮我压成")) return null
        if (spec.requiredAny.none { it.containsMatchIn(candidate) }) return null
        val digest = MessageDigest.getInstance("SHA-256").digest("${spec.kind}\n$candidate".toByteArray(Charsets.UTF_8))
        val fp = digest.take(8).joinToString("") { "%02x".format(it.toInt() and 0xFF) }
        return HarvestedBlock(spec.kind, candidate, fp)
    }
}

data class BlackboxTraceEntry(
    val offsetMs: Long,
    val step: String,
    val detail: String,
) {
    fun toMap(): Map<String, Any?> = linkedMapOf("offsetMs" to offsetMs, "step" to step, "detail" to detail)

    companion object {
        fun fromMap(m: Map<*, *>): BlackboxTraceEntry? {
            val step = (m["step"] as? String).orEmpty()
            if (step.isEmpty()) return null
            return BlackboxTraceEntry(
                offsetMs = (m["offsetMs"] as? Number)?.toLong() ?: 0L,
                step = step,
                detail = (m["detail"] as? String).orEmpty(),
            )
        }
    }
}

data class BlackboxRun(
    val id: String,
    val startedAtWall: Long,
    val launchMode: String,
    val ok: Boolean,
    val finalReason: String,
    val durationMs: Long,
    val traces: List<BlackboxTraceEntry>,
) {
    fun toMap(): Map<String, Any?> = linkedMapOf(
        "id" to id,
        "startedAtWall" to startedAtWall,
        "launchMode" to launchMode,
        "ok" to ok,
        "finalReason" to finalReason,
        "durationMs" to durationMs,
        "traces" to traces.map { it.toMap() },
    )

    companion object {
        fun fromMap(m: Map<*, *>): BlackboxRun? {
            val id = (m["id"] as? String).orEmpty()
            if (id.isEmpty()) return null
            val traces = (m["traces"] as? List<*>)?.mapNotNull { (it as? Map<*, *>)?.let(BlackboxTraceEntry::fromMap) } ?: emptyList()
            return BlackboxRun(
                id = id,
                startedAtWall = (m["startedAtWall"] as? Number)?.toLong() ?: 0L,
                launchMode = (m["launchMode"] as? String).orEmpty(),
                ok = m["ok"] == true,
                finalReason = (m["finalReason"] as? String).orEmpty(),
                durationMs = (m["durationMs"] as? Number)?.toLong() ?: 0L,
                traces = traces,
            )
        }
    }
}

data class DiagnosticBlackbox(
    val runs: List<BlackboxRun> = emptyList(),
    val maxRuns: Int = 30,
) {
    fun record(run: BlackboxRun): DiagnosticBlackbox = copy(runs = (runs + run).takeLast(maxRuns))

    fun formatReport(timeFormatter: (Long) -> String): String {
        if (runs.isEmpty()) return "暂无拉回诊断记录。"
        return runs.reversed().joinToString("\n\n") { r ->
            val head = "[${timeFormatter(r.startedAtWall)}] ${if (r.ok) "OK" else "FAIL"} (${r.durationMs}ms) mode=${r.launchMode} -> ${r.finalReason}"
            val body = r.traces.joinToString("\n") { "  +${it.offsetMs}ms [${it.step}] ${it.detail}" }
            "$head\n$body"
        }
    }

    fun toJson(): String = LiveJson.encode(runs.map { it.toMap() })

    companion object {
        fun fromJson(json: String): DiagnosticBlackbox {
            if (json.isBlank()) return DiagnosticBlackbox()
            val list = runCatching { LiveJson.parse(json) as? List<*> }.getOrNull() ?: return DiagnosticBlackbox()
            return DiagnosticBlackbox(runs = list.mapNotNull { (it as? Map<*, *>)?.let(BlackboxRun::fromMap) })
        }
    }
}
