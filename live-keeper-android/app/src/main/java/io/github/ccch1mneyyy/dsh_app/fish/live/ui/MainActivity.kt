package io.github.ccch1mneyyy.dsh_app.fish.live.ui

import android.Manifest
import android.app.Activity
import android.app.AppOpsManager
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.GeminiLauncher
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.LiveA11yService
import io.github.ccch1mneyyy.dsh_app.fish.live.bridge.DafeiyuEngineHealer
import io.github.ccch1mneyyy.dsh_app.fish.live.service.KeepAliveWatchdog
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveDeviceAdminReceiver
import io.github.ccch1mneyyy.dsh_app.fish.live.service.OemAutoStartHelper
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BriefBuilder
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BriefTemplate
import io.github.ccch1mneyyy.dsh_app.fish.live.core.EmergencyPassOutcome
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FragmentItem
import io.github.ccch1mneyyy.dsh_app.fish.live.core.FragmentPacker
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperState
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveCheckMode
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveConfig
import io.github.ccch1mneyyy.dsh_app.fish.live.core.ScheduleAndGatePolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SessionLedger
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore
import io.github.ccch1mneyyy.dsh_app.fish.live.overlay.CalibrationTarget
import io.github.ccch1mneyyy.dsh_app.fish.live.overlay.CoordinateCalibratorOverlay
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveKeeperService
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveNotifListenerService
import io.github.ccch1mneyyy.dsh_app.fish.live.service.LiveSignalEngine
import io.github.ccch1mneyyy.dsh_app.fish.live.service.ProxyGate
import java.io.File
import rikka.shizuku.Shizuku

class MainActivity : Activity() {

    private var dark = false
    private var activeTab = 0
    private var showDoneFragments = false
    private var showTemplateEditor = false

    private lateinit var contentContainer: LinearLayout
    private var mainScrollView: ScrollView? = null
    private val tabButtons = ArrayList<TextView>(4)
    private var inboxEditText: EditText? = null
    private var extraCmdEdit: EditText? = null
    private var tplBodyEdit: EditText? = null

    private val storeListener: () -> Unit = {
        runOnUiThread {
            if (!isFinishing && activeTab != 1 && activeTab != 3) {
                renderTabContent()
            } else if (!isFinishing && activeTab == 0) {
                renderTabContent()
            }
        }
    }

    private val shizukuPermListener = Shizuku.OnRequestPermissionResultListener { _, _ ->
        runOnUiThread {
            if (!isFinishing) renderTabContent()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        FishLiveStore.init(this)
        LiveKeeperService.ensureRunning(this)
        runCatching { Shizuku.addRequestPermissionResultListener(shizukuPermListener) }
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 101)
        }
        dark = LiveTheme.isDark(this)
        LiveTheme.applyEdgeBars(window, dark)
        val reqTab = intent?.getIntExtra("openTab", -1) ?: -1
        if (reqTab in 0..3) activeTab = reqTab
        buildShell()
        renderTabContent()
        FishLiveStore.addListener(storeListener)
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        val reqTab = intent?.getIntExtra("openTab", -1) ?: -1
        if (reqTab in 0..3) {
            activeTab = reqTab
            renderTabContent()
        }
    }

    override fun onResume() {
        super.onResume()
        FishLiveStore.ownUiResumed = true
        if (io.github.ccch1mneyyy.dsh_app.fish.live.a11y.GeminiLiveAutomator.isRunning()) {
            io.github.ccch1mneyyy.dsh_app.fish.live.a11y.GeminiLiveAutomator.cancel()
        }
        LiveKeeperService.ensureRunning(this)
        sniffClipboardOnResume()
        renderTabContent()
    }

    override fun onPause() {
        FishLiveStore.ownUiResumed = false
        super.onPause()
    }

    override fun onDestroy() {
        runCatching { Shizuku.removeRequestPermissionResultListener(shizukuPermListener) }
        FishLiveStore.removeListener(storeListener)
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_IMPORT_DOC && resultCode == RESULT_OK) {
            val uri = data?.data ?: return
            val text = runCatching {
                contentResolver.openInputStream(uri)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
            }.getOrNull().orEmpty()
            val added = FishLiveStore.addFragments(this, text, source = "file", pinFirst = false)
            Toast.makeText(this, if (added > 0) "已导入 $added 条碎片" else "未解析到新内容", Toast.LENGTH_SHORT).show()
            renderTabContent()
        }
    }

    private fun dp(v: Int): Int = LiveTheme.dp(this, v)

    private fun buildShell() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = LiveTheme.screenBackground(dark)
        }

        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(16), dp(14), dp(16), dp(8))
        }
        header.addView(
            TextView(this).apply {
                text = "语锚Live · Gemini 语音接管器"
                textSize = 18f
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(LiveTheme.textPrimary(dark))
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        root.addView(header)

        val scroll = ScrollView(this).apply {
            isFillViewport = true
        }
        mainScrollView = scroll
        contentContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(14), dp(4), dp(14), dp(16))
        }
        scroll.addView(contentContainer)
        root.addView(scroll, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))

        val nav = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setBackgroundColor(if (dark) Color.parseColor("#181C26") else Color.parseColor("#FFFFFF"))
            setPadding(dp(6), dp(6), dp(6), dp(8))
            elevation = dp(8).toFloat()
        }
        val labels = listOf("🎯 中枢", "📥 投喂仓", "⏱ 记录", "⚙ 校准设置")
        tabButtons.clear()
        labels.forEachIndexed { idx, label ->
            val btn = TextView(this).apply {
                text = label
                gravity = Gravity.CENTER
                textSize = 12.5f
                setPadding(dp(4), dp(8), dp(4), dp(8))
                setOnClickListener {
                    activeTab = idx
                    updateTabStyles()
                    renderTabContent(resetScroll = true)
                }
            }
            tabButtons.add(btn)
            nav.addView(btn, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        }
        root.addView(nav)
        setContentView(root)
        updateTabStyles()
    }

    private fun updateTabStyles() {
        tabButtons.forEachIndexed { idx, tv ->
            val selected = idx == activeTab
            tv.setTypeface(null, if (selected) Typeface.BOLD else Typeface.NORMAL)
            tv.setTextColor(if (selected) LiveTheme.accent() else LiveTheme.textSecondary(dark))
            tv.background = if (selected) LiveTheme.badgeDrawable(this, LiveTheme.accent(), dark) else null
        }
    }

    private fun renderTabContent(resetScroll: Boolean = false) {
        val savedScrollY = if (resetScroll) 0 else (mainScrollView?.scrollY ?: 0)
        contentContainer.removeAllViews()
        when (activeTab) {
            0 -> renderDashboardTab()
            1 -> renderInboxTab()
            2 -> renderLedgerTab()
            3 -> renderSettingsTab()
        }
        mainScrollView?.post { mainScrollView?.scrollTo(0, savedScrollY) }
    }

    // ==================== TAB 1: 中枢 ====================
    private fun renderDashboardTab() {
        val cfg = FishLiveStore.config(this)
        val signals = FishLiveStore.latestSignals
        val state = FishLiveStore.currentState
        val day = FishLiveStore.todayKey()
        val ledger = FishLiveStore.ledger(this)
        val summary = ledger.summaryFor(day)
        val curStreak = if (ledger.activeSession.active) ledger.activeSession.effectiveSec else 0

        // 1. 状态与信号卡
        val statusCard = LiveTheme.makeCard(this, dark)
        val topRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val stColor = when (state) {
            KeeperState.LIVE_ONLINE -> LiveTheme.okColor()
            KeeperState.CONNECTING -> LiveTheme.warnColor()
            KeeperState.TEXT_QUOTA -> LiveTheme.infoColor()
            KeeperState.DROPPED -> LiveTheme.errColor()
            KeeperState.STANDBY -> LiveTheme.textSecondary(dark)
        }
        val stateHeadline = if (state == KeeperState.TEXT_QUOTA) {
            val nowWall = System.currentTimeMillis()
            val remSec = when {
                FishLiveStore.geminiTextFreeUntilWallMs > nowWall -> ((FishLiveStore.geminiTextFreeUntilWallMs - nowWall) / 1000L).toInt()
                FishLiveStore.geminiTextLaunchGraceUntilWallMs > nowWall -> cfg.geminiTextBufferSec
                FishLiveStore.geminiTextEnteredWallMs > 0L -> (cfg.geminiTextBufferSec - ((nowWall - FishLiveStore.geminiTextEnteredWallMs) / 1000L).toInt()).coerceAtLeast(0)
                else -> cfg.geminiTextBufferSec
            }
            val tag = if (FishLiveStore.geminiTextLaunchGraceUntilWallMs > nowWall) "切入普通Gemini中" else "普通Gemini文字窗"
            "● $tag (${SessionLedger.formatDuration(remSec)})"
        } else {
            "● ${state.label}"
        }
        topRow.addView(
            TextView(this).apply {
                text = stateHeadline
                textSize = 15f
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(stColor)
                setPadding(dp(10), dp(4), dp(10), dp(4))
                background = LiveTheme.badgeDrawable(this@MainActivity, stColor, dark)
            },
        )
        topRow.addView(
            TextView(this).apply {
                text = if (cfg.keeperEnabled && cfg.strictMode) "严控开启" else if (cfg.keeperEnabled) "温和模式" else "总开关已关"
                textSize = 12.5f
                setTextColor(LiveTheme.textSecondary(dark))
                gravity = Gravity.END
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        statusCard.addView(topRow)

        val sigText = buildString {
            append("麦:${if (signals.micRecording) "✓" else "×"}  ")
            append("通:${if (signals.geminiNotifActive) "✓" else "×"}  ")
            append("屏:${if (signals.screenShareActive) "✓" else "×"}  ")
            append("摄:${if (signals.cameraLiveActive) "✓" else "×"}  ")
            append("代理:${if (ProxyGate.isVpnUp(this@MainActivity)) "✓" else "×"}")
            if (signals.mutedIdleSuspect) append("  ⚠疑似静音挂机(已暂停计时)")
        }
        statusCard.addView(LiveTheme.makeBodyText(this, dark, sigText).apply { setPadding(0, dp(8), 0, 0) })
        val shizukuLabel = when {
            signals.kernelAvailable -> "✓(${signals.kernelSourceSummary.ifBlank { "ok" }})"
            LiveSignalEngine.isShizukuBinderAlive() -> "待授权"
            else -> "离线"
        }
        val winActive = signals.a11yScreenShareChip || signals.a11yCameraChip || signals.a11yGeminiOverlayActive
        val tierText = "探测层:${signals.probeTier} · Shizuku:$shizukuLabel · FGS:${if (signals.geminiFgsActive) "✓" else "×"} · 流量:${if (signals.geminiNetActive) "✓" else "×"} · 窗口:${if (winActive) "✓" else "×"}"
        statusCard.addView(LiveTheme.makeBodyText(this, dark, tierText).apply { setPadding(0, dp(4), 0, 0) })
        if (FishLiveStore.currentReason == "perception_channels_offline") {
            statusCard.addView(
                TextView(this).apply {
                    text = "⚠️ 后台实名感知通道均未连通，已暂停锁机防误锁；请先在下方至少开启「使用情况访问」或重连无障碍/通知监听。"
                    textSize = 12.5f
                    setTypeface(typeface, Typeface.BOLD)
                    setTextColor(LiveTheme.errColor())
                    setPadding(0, dp(6), 0, 0)
                },
            )
        }
        val hbText = "静默防断保活：${if (cfg.silenceKeepaliveEnabled) "开 (每 ${cfg.silenceKeepaliveIntervalSec}s)" else "关"} ｜ 通话防息屏：${if (cfg.keepScreenAwakeInLive) "开" else "关"} ｜ 互保白名单：语锚+大肥鱼"
        statusCard.addView(LiveTheme.makeBodyText(this, dark, hbText).apply { setPadding(0, dp(4), 0, 0) })
        val diagBtnRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(8), 0, 0)
        }
        diagBtnRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, "🔄 立即探测").apply {
                setOnClickListener {
                    LiveSignalEngine.forceRefreshNow(this@MainActivity)
                    Toast.makeText(this@MainActivity, "已触发 Shizuku + 系统栏 + 流量即时探测", Toast.LENGTH_SHORT).show()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        diagBtnRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, "🩺 复制X光").apply {
                setOnClickListener {
                    val report = LiveSignalEngine.formatXRayReport(this@MainActivity)
                    GeminiLauncher.copyToClipboard(this@MainActivity, report)
                    Toast.makeText(this@MainActivity, "已复制信号 X 光诊断报告", Toast.LENGTH_SHORT).show()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        diagBtnRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, "🔊 试播语音").apply {
                setOnClickListener {
                    LiveKeeperService.playKeepaliveNoFocus(this@MainActivity, cfg.silenceKeepalivePhrase)
                    Toast.makeText(this@MainActivity, "已试播防断心跳语（不抢 Gemini 音频焦点）", Toast.LENGTH_SHORT).show()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        statusCard.addView(diagBtnRow)
        contentContainer.addView(statusCard)

        // 2. 大数字计时仪表盘
        val metricCard = LiveTheme.makeCard(this, dark)
        metricCard.addView(LiveTheme.makeSectionTitle(this, dark, "⏱ 今日 Live 保持时间"))
        val gridRow1 = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        gridRow1.addView(metricBox("本次连续", SessionLedger.formatDuration(curStreak), LiveTheme.okColor()), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(8) })
        gridRow1.addView(metricBox("今日累计", SessionLedger.formatDuration(summary.totalEffectiveSec), LiveTheme.accent()), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        metricCard.addView(gridRow1)

        val gridRow2 = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(8), 0, 0)
        }
        gridRow2.addView(metricBox("今日最长", SessionLedger.formatDuration(summary.longestStreakSec), LiveTheme.textPrimary(dark)), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(8) })
        gridRow2.addView(metricBox("今日违规被拽", "${summary.pullCount} 次", LiveTheme.warnColor()), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        metricCard.addView(gridRow2)
        metricCard.addView(LiveTheme.makeBodyText(this, dark, "今日真会话 ${summary.sessionCount} 次 · 掉线 ${summary.dropCount} 次 · 违规被拽 ${summary.pullCount} 次").apply { setPadding(0, dp(8), 0, 0) })
        contentContainer.addView(metricCard)

        // 3. 核心双模式一键启动 + 开关控制
        val actionCard = LiveTheme.makeCard(this, dark)
        actionCard.addView(LiveTheme.makeSectionTitle(this, dark, "🚀 一键切入 Gemini Live"))
        val btnRow1 = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        btnRow1.addView(
            LiveTheme.makePrimaryButton(this, "⚡ 直冲 Live", LiveTheme.accent()).apply {
                setOnClickListener { GeminiLauncher.launch(this@MainActivity, directLive = true) }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(8) },
        )
        btnRow1.addView(
            LiveTheme.makePrimaryButton(this, "📋 灌碎片进 Live", LiveTheme.okColor()).apply {
                setOnClickListener { GeminiLauncher.launch(this@MainActivity, directLive = false) }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1.2f),
        )
        actionCard.addView(btnRow1)

        val btnRow2 = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(8), 0, 0)
        }
        btnRow2.addView(
            LiveTheme.makeSecondaryButton(this, dark, "💬 普通Gemini +5m").apply {
                setOnClickListener {
                    GeminiLauncher.openGeminiTextOnly(this@MainActivity, 5 * 60)
                    Toast.makeText(this@MainActivity, "已开启普通 Gemini 5 分钟并切换前往", Toast.LENGTH_SHORT).show()
                    renderTabContent()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(8) },
        )
        btnRow2.addView(
            LiveTheme.makeSecondaryButton(this, dark, "⏸ 急事休战10m").apply {
                setOnClickListener {
                    val now = System.currentTimeMillis()
                    when (val res = ScheduleAndGatePolicy.requestEmergencyPass(day, now, cfg)) {
                        is EmergencyPassOutcome.Granted -> {
                            FishLiveStore.updateConfig(this@MainActivity) { res.updatedConfig }
                            Toast.makeText(this@MainActivity, "已休战 10 分钟，今日余 ${res.remainingToday} 次", Toast.LENGTH_SHORT).show()
                            renderTabContent()
                        }
                        is EmergencyPassOutcome.Refused -> Toast.makeText(this@MainActivity, res.reason, Toast.LENGTH_LONG).show()
                    }
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        actionCard.addView(btnRow2)

        val toggleRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(8), 0, 0)
        }
        toggleRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, if (cfg.keeperEnabled) "🟢 总守护: 开" else "⚪ 总守护: 关").apply {
                setOnClickListener {
                    FishLiveStore.updateConfig(this@MainActivity) { it.copy(keeperEnabled = !it.keeperEnabled) }
                    renderTabContent()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(8) },
        )
        toggleRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, if (cfg.strictMode) "🔒 严控拉回: 开" else "🔓 严控拉回: 关").apply {
                setOnClickListener {
                    FishLiveStore.updateConfig(this@MainActivity) { it.copy(strictMode = !it.strictMode) }
                    renderTabContent()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        actionCard.addView(toggleRow)

        actionCard.addView(
            LiveTheme.makeSecondaryButton(this, dark, if (cfg.autoDropLockEnabled) "🪟 全屏锁页弹窗: 开（点击关闭仅留后台计时）" else "🪟 全屏锁页弹窗: 关（绝不自动弹出抢屏）").apply {
                setOnClickListener {
                    FishLiveStore.updateConfig(this@MainActivity) { it.copy(autoDropLockEnabled = !it.autoDropLockEnabled) }
                    renderTabContent()
                }
            },
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) },
        )

        actionCard.addView(LiveTheme.makeBodyText(this, dark, "检查模式：${LiveCheckMode.label(cfg.checkMode)}").apply { setPadding(0, dp(10), 0, dp(4)) })
        val modeScroll = HorizontalScrollView(this).apply { isHorizontalScrollBarEnabled = false }
        val modeRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        for (mode in LiveCheckMode.ALL) {
            val active = cfg.checkMode == mode
            val b = if (active) LiveTheme.makePrimaryButton(this, LiveCheckMode.label(mode))
            else LiveTheme.makeSecondaryButton(this, dark, LiveCheckMode.label(mode))
            b.setOnClickListener {
                FishLiveStore.updateConfig(this@MainActivity) { it.copy(checkMode = mode) }
                renderTabContent()
            }
            modeRow.addView(b, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(6) })
        }
        modeScroll.addView(modeRow)
        actionCard.addView(modeScroll)
        contentContainer.addView(actionCard)

        // 3.5 大肥鱼引擎协同自愈卡
        val fishCard = LiveTheme.makeCard(this, dark)
        val fishSt = DafeiyuEngineHealer.probeStatus(this).also { FishLiveStore.latestDafeiyuStatus = it }
        fishCard.addView(LiveTheme.makeSectionTitle(this, dark, "🐟 大肥鱼引擎协同"))
        fishCard.addView(LiveTheme.makeBodyText(
            this, dark,
            "状态：${fishSt.label()} ｜ 自动稳${cfg.fishEngineHoldSec}秒拉起：${if (cfg.fishEngineAutoHeal) "开启" else "关闭"}",
        ).apply { setPadding(0, 0, 0, dp(8)) })
        fishCard.addView(LiveTheme.makePrimaryButton(this, "⚡ 稳 ${cfg.fishEngineHoldSec} 秒拉起大肥鱼", LiveTheme.infoColor()).apply {
            setOnClickListener {
                val ok = DafeiyuEngineHealer.healNow(this@MainActivity, manual = true)
                Toast.makeText(this@MainActivity, if (ok) "正在打开大肥鱼并稳住拉起引擎…" else "拉起已在执行或未安装大肥鱼", Toast.LENGTH_SHORT).show()
            }
        })
        contentContainer.addView(fishCard)

        // 4. 权限就绪检查卡
        val permCard = LiveTheme.makeCard(this, dark)
        permCard.addView(LiveTheme.makeSectionTitle(this, dark, "🛡 权限与保活自检"))
        val a11yBound = LiveA11yService.isBound()
        val a11yLabel = if (!a11yBound && LiveA11yService.isConnected(this)) {
            "无障碍服务（开关已开但系统未绑定，请重开关一次）"
        } else {
            "无障碍服务（全窗口感知/自动点Live/共享屏）"
        }
        permCard.addView(permRow(a11yLabel, a11yBound) {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        })
        val notifConnected = LiveNotifListenerService.isConnectedNow()
        val notifLabel = if (!notifConnected && LiveNotifListenerService.isEnabled(this)) {
            "通知使用权（已授权但未绑定，点此重连/重开）"
        } else {
            "通知使用权（实名感知 Gemini Live 通话）"
        }
        permCard.addView(permRow(notifLabel, notifConnected) {
            LiveNotifListenerService.requestRebindIfEnabled(this, force = true)
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        })
        permCard.addView(permRow("使用情况访问权限（出门无 Shizuku 必开：FGS+流量保底）", LiveSignalEngine.hasUsageStatsAccess(this)) {
            startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
        })
        permCard.addView(permRow("Shizuku 内核铁证（有 Wi-Fi 自动顶格，出门流量无缝降级）", LiveSignalEngine.isShizukuPermissionGranted()) {
            if (LiveSignalEngine.isShizukuBinderAlive()) {
                LiveSignalEngine.requestShizukuPermission(1002)
            } else {
                val shizukuLaunch = packageManager.getLaunchIntentForPackage("moe.shizuku.privileged.api")?.apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                if (shizukuLaunch != null) {
                    runCatching { startActivity(shizukuLaunch) }
                } else {
                    Toast.makeText(this, "未检测到运行中的 Shizuku；出门无 Shizuku 会自动降级走使用情况+无障碍", Toast.LENGTH_LONG).show()
                }
            }
        })
        permCard.addView(permRow("悬浮窗权限（侧边提词胶囊 & 坐标标定）", Settings.canDrawOverlays(this)) {
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        })
        val ignoringBattery = (getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isIgnoringBatteryOptimizations(packageName) == true
        permCard.addView(permRow("忽略电池优化（防止后台断连）", ignoringBattery) {
            runCatching {
                startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
            }
        })
        permCard.addView(permRow("设备管理器（防卸载 + 强停篡改自动锁屏）", LiveDeviceAdminReceiver.isAdminActive(this)) {
            runCatching { startActivity(LiveDeviceAdminReceiver.requestActivationIntent(this)) }
        })
        permCard.addView(permRow("${OemAutoStartHelper.manufacturerLabel()} 自启动与持久看门狗（点此加白名单）", LiveKeeperService.isRunning) {
            KeepAliveWatchdog.schedule(this)
            OemAutoStartHelper.openAutoStartSettings(this)
        })
        contentContainer.addView(permCard)
    }

    private fun metricBox(label: String, value: String, color: Int): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = LiveTheme.inputBackground(this@MainActivity, dark)
        setPadding(dp(12), dp(10), dp(12), dp(10))
        addView(TextView(this@MainActivity).apply {
            text = label
            textSize = 11.5f
            setTextColor(LiveTheme.textSecondary(dark))
        })
        addView(TextView(this@MainActivity).apply {
            text = value
            textSize = 19f
            setTypeface(typeface, Typeface.BOLD)
            fontFeatureSettings = "tnum"
            setTextColor(color)
        })
    }

    private fun permRow(label: String, ok: Boolean, onFix: () -> Unit): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(0, dp(4), 0, dp(4))
        addView(
            TextView(this@MainActivity).apply {
                text = if (ok) "✅ $label" else "⚠️ $label"
                textSize = 12.5f
                setTextColor(if (ok) LiveTheme.textPrimary(dark) else LiveTheme.warnColor())
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        if (!ok) {
            addView(LiveTheme.makeSecondaryButton(this@MainActivity, dark, "去开启").apply {
                setOnClickListener { runCatching { onFix() } }
            })
        }
    }

    // ==================== TAB 2: 投喂仓 ====================
    private fun renderInboxTab() {
        val cfg = FishLiveStore.config(this)
        val inputCard = LiveTheme.makeCard(this, dark)
        inputCard.addView(LiveTheme.makeSectionTitle(this, dark, "📥 杂乱零碎信息投喂仓"))
        inputCard.addView(LiveTheme.makeBodyText(this, dark, "随便丢多行杂乱想法/错题/剪贴板内容，开聊前自动去重压成结构化靶子。").apply { setPadding(0, 0, 0, dp(8)) })

        val edit = LiveTheme.makeEditText(this, dark, "输入或粘贴任意杂乱消息（换行自动拆条）...").apply {
            minLines = 3
            maxLines = 6
        }
        inboxEditText = edit
        inputCard.addView(edit)

        val btnRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(8), 0, 0)
        }
        btnRow.addView(
            LiveTheme.makePrimaryButton(this, "加入投喂仓").apply {
                setOnClickListener {
                    val txt = edit.text.toString()
                    val added = FishLiveStore.addFragments(this@MainActivity, txt, source = "manual", pinFirst = false)
                    if (added > 0) {
                        edit.setText("")
                        Toast.makeText(this@MainActivity, "已加入 $added 条碎片", Toast.LENGTH_SHORT).show()
                        renderTabContent()
                    } else {
                        Toast.makeText(this@MainActivity, "内容为空或已重复", Toast.LENGTH_SHORT).show()
                    }
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        btnRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, "📋 吸剪贴板").apply {
                setOnClickListener {
                    val clip = readClipboardText()
                    if (clip.isBlank()) {
                        Toast.makeText(this@MainActivity, "剪贴板为空", Toast.LENGTH_SHORT).show()
                    } else {
                        val added = FishLiveStore.addFragments(this@MainActivity, clip, source = "clipboard", pinFirst = true)
                        Toast.makeText(this@MainActivity, "已吸入 $added 条碎片", Toast.LENGTH_SHORT).show()
                        renderTabContent()
                    }
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        btnRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, "📂 导入文件").apply {
                setOnClickListener {
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    runCatching { startActivityForResult(intent, REQ_IMPORT_DOC) }
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        inputCard.addView(btnRow)
        contentContainer.addView(inputCard)

        // 碎片列表
        val listCard = LiveTheme.makeCard(this, dark)
        val filterRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val all = FishLiveStore.fragments(this)
        val openCount = all.count { it.status == FragmentItem.STATUS_OPEN }
        val doneCount = all.count { it.status == FragmentItem.STATUS_DONE }
        filterRow.addView(
            LiveTheme.makeSectionTitle(this, dark, if (showDoneFragments) "已完成 ($doneCount)" else "待聊靶子 ($openCount)"),
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        filterRow.addView(LiveTheme.makeSecondaryButton(this, dark, if (showDoneFragments) "看待聊" else "看已完成").apply {
            setOnClickListener {
                showDoneFragments = !showDoneFragments
                renderTabContent()
            }
        })
        listCard.addView(filterRow)

        val shown = if (showDoneFragments) all.filter { it.status == FragmentItem.STATUS_DONE }
        else FishLiveStore.openFragmentsSorted(this)

        if (shown.isEmpty()) {
            listCard.addView(LiveTheme.makeBodyText(this, dark, "暂无碎片。可直接用上方输入框、或在其他 App 点「分享 → 存入 FishLive 投喂仓」。").apply { setPadding(0, dp(6), 0, 0) })
        } else {
            for (item in shown.take(30)) {
                val row = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    background = LiveTheme.inputBackground(this@MainActivity, dark)
                    setPadding(dp(10), dp(8), dp(10), dp(8))
                    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(6) }
                }
                row.addView(TextView(this).apply {
                    text = "${if (item.pinned) "📌 " else ""}${item.text}"
                    textSize = 13f
                    setTextColor(LiveTheme.textPrimary(dark))
                    maxLines = 4
                    ellipsize = TextUtils.TruncateAt.END
                })
                val ops = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    setPadding(0, dp(6), 0, 0)
                }
                ops.addView(TextView(this).apply {
                    text = "来源:${item.source}"
                    textSize = 11f
                    setTextColor(LiveTheme.textSecondary(dark))
                }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
                if (item.status == FragmentItem.STATUS_OPEN) {
                    ops.addView(miniLink(if (item.pinned) "取消置顶" else "置顶") {
                        FishLiveStore.togglePin(this@MainActivity, item.id)
                        renderTabContent()
                    })
                }
                ops.addView(miniLink(if (item.status == FragmentItem.STATUS_OPEN) "✅ 已聊完" else "↩ 恢复") {
                    FishLiveStore.markFragmentDone(this@MainActivity, item.id, item.status == FragmentItem.STATUS_OPEN)
                    renderTabContent()
                })
                ops.addView(miniLink("🗑 删除") {
                    FishLiveStore.deleteFragment(this@MainActivity, item.id)
                    renderTabContent()
                })
                row.addView(ops)
                listCard.addView(row)
            }
        }
        contentContainer.addView(listCard)

        // 命令模板与简报预览
        val tplCard = LiveTheme.makeCard(this, dark)
        val tplHead = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val activeTpl = FishLiveStore.activeTemplate(this)
        tplHead.addView(
            LiveTheme.makeSectionTitle(this, dark, "📜 命令模板：${activeTpl.name}"),
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        tplHead.addView(LiveTheme.makeSecondaryButton(this, dark, if (showTemplateEditor) "收起" else "展开编辑").apply {
            setOnClickListener {
                showTemplateEditor = !showTemplateEditor
                renderTabContent()
            }
        })
        tplCard.addView(tplHead)

        val tplRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(6), 0, dp(6))
        }
        for (tpl in FishLiveStore.templates(this)) {
            val selected = tpl.id == cfg.activeTemplateId
            val b = if (selected) LiveTheme.makePrimaryButton(this, tpl.name.substringBefore(" ·"))
            else LiveTheme.makeSecondaryButton(this, dark, tpl.name.substringBefore(" ·"))
            b.setOnClickListener {
                FishLiveStore.updateConfig(this@MainActivity) { it.copy(activeTemplateId = tpl.id) }
                renderTabContent()
            }
            tplRow.addView(b, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) })
        }
        tplCard.addView(tplRow)

        if (showTemplateEditor) {
            val extraEd = LiveTheme.makeEditText(this, dark, "附加本轮临时命令（可选）").apply {
                setText(FishLiveStore.getExtraCommand(this@MainActivity))
                minLines = 2
            }
            extraCmdEdit = extraEd
            tplCard.addView(extraEd, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(8) })

            val bodyEd = LiveTheme.makeEditText(this, dark, "命令正文").apply {
                setText(activeTpl.commandBody)
                minLines = 5
            }
            tplBodyEdit = bodyEd
            tplCard.addView(bodyEd, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(8) })

            tplCard.addView(LiveTheme.makePrimaryButton(this, "保存模板与额外命令").apply {
                setOnClickListener {
                    FishLiveStore.setExtraCommand(this@MainActivity, extraEd.text.toString())
                    val newBody = bodyEd.text.toString().trim()
                    if (newBody.isNotEmpty()) {
                        FishLiveStore.saveTemplate(this@MainActivity, activeTpl.copy(commandBody = newBody))
                    }
                    Toast.makeText(this@MainActivity, "已保存命令模板", Toast.LENGTH_SHORT).show()
                    renderTabContent()
                }
            })
        }

        val (previewBrief, _) = FishLiveStore.buildCurrentBrief(this)
        val previewBox = LiveTheme.makeBodyText(this, dark, previewBrief.take(420) + if (previewBrief.length > 420) "\n…（共 ${previewBrief.length} 字）" else "").apply {
            background = LiveTheme.inputBackground(this@MainActivity, dark)
            setPadding(dp(10), dp(8), dp(10), dp(8))
        }
        tplCard.addView(previewBox, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(6); bottomMargin = dp(8) })
        val copyRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        copyRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, "仅复制简报到剪贴板").apply {
                setOnClickListener {
                    GeminiLauncher.copyToClipboard(this@MainActivity, previewBrief)
                    Toast.makeText(this@MainActivity, "已复制 ${previewBrief.length} 字简报", Toast.LENGTH_SHORT).show()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(8) },
        )
        copyRow.addView(
            LiveTheme.makePrimaryButton(this, "📋 灌料进 Live", LiveTheme.okColor()).apply {
                setOnClickListener { GeminiLauncher.launch(this@MainActivity, directLive = false) }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        tplCard.addView(copyRow)
        contentContainer.addView(tplCard)
    }

    private fun miniLink(label: String, onClick: () -> Unit): TextView = TextView(this).apply {
        text = label
        textSize = 11.5f
        setTypeface(typeface, Typeface.BOLD)
        setTextColor(LiveTheme.accent())
        setPadding(dp(8), dp(2), dp(4), dp(2))
        setOnClickListener { onClick() }
    }

    // ==================== TAB 3: 记录 ====================
    private fun renderLedgerTab() {
        val day = FishLiveStore.todayKey()
        val ledger = FishLiveStore.ledger(this)
        val todaySum = ledger.summaryFor(day)
        val todaySessions = ledger.sessions.filter { it.day == day }.reversed()

        val sumCard = LiveTheme.makeCard(this, dark)
        sumCard.addView(LiveTheme.makeSectionTitle(this, dark, "📊 保持时间账本 · $day"))
        sumCard.addView(LiveTheme.makeBodyText(
            this, dark,
            "有效保持：${SessionLedger.formatDuration(todaySum.totalEffectiveSec)}\n" +
                "最长单次：${SessionLedger.formatDuration(todaySum.longestStreakSec)}\n" +
                "静音过滤：${SessionLedger.formatDuration(todaySum.totalMutedPausedSec)}\n" +
                "文字余额：已挣 ${SessionLedger.formatDuration(todaySum.earnedTextSec)} / 已用 ${SessionLedger.formatDuration(todaySum.spentTextSec)} / 余 ${SessionLedger.formatDuration(todaySum.remainingTextSec)}",
        ))
        val expRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(10), 0, 0)
        }
        val md = SessionLedger.exportMarkdown(day, todaySum, ledger.sessions.filter { it.day == day }) {
            FishLiveStore.formatTimeHm(it)
        }
        expRow.addView(
            LiveTheme.makePrimaryButton(this, "📤 复制 Obsidian 日报").apply {
                setOnClickListener {
                    GeminiLauncher.copyToClipboard(this@MainActivity, md)
                    Toast.makeText(this@MainActivity, "已复制 Markdown 日报到剪贴板", Toast.LENGTH_SHORT).show()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(8) },
        )
        expRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, "💾 导出 .md").apply {
                setOnClickListener {
                    val outDir = getExternalFilesDir("exports") ?: filesDir
                    outDir.mkdirs()
                    val file = File(outDir, "${day}_FishLive保持记录.md")
                    file.writeText(md, Charsets.UTF_8)
                    Toast.makeText(this@MainActivity, "已导出：${file.absolutePath}", Toast.LENGTH_LONG).show()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        sumCard.addView(expRow)
        contentContainer.addView(sumCard)

        // 近期汇总
        val histCard = LiveTheme.makeCard(this, dark)
        histCard.addView(LiveTheme.makeSectionTitle(this, dark, "📅 近 7 日汇总"))
        val recentDays = ledger.dailySummaries.values.sortedByDescending { it.day }.take(7)
        if (recentDays.isEmpty()) {
            histCard.addView(LiveTheme.makeBodyText(this, dark, "暂无历史统计"))
        } else {
            val sb = StringBuilder()
            for (d in recentDays) {
                sb.appendLine("${d.day}：有效 ${SessionLedger.formatDuration(d.totalEffectiveSec)} · 最长 ${SessionLedger.formatDuration(d.longestStreakSec)} · ${d.sessionCount}次 / 掉线${d.dropCount}")
            }
            histCard.addView(LiveTheme.makeBodyText(this, dark, sb.toString().trim()))
        }
        contentContainer.addView(histCard)

        // 今日每次会话明细
        val detailCard = LiveTheme.makeCard(this, dark)
        detailCard.addView(LiveTheme.makeSectionTitle(this, dark, "🧾 今日会话明细 (${todaySessions.size})"))
        if (todaySessions.isEmpty()) {
            detailCard.addView(LiveTheme.makeBodyText(this, dark, "今天还没有已结束的会话记录。"))
        } else {
            for (s in todaySessions) {
                val box = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    background = LiveTheme.inputBackground(this@MainActivity, dark)
                    setPadding(dp(10), dp(8), dp(10), dp(8))
                    layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(6) }
                }
                val head = "${FishLiveStore.formatTimeHm(s.startedAtWall)}–${FishLiveStore.formatTimeHm(s.endedAtWall)} · ${SessionLedger.formatDuration(s.effectiveSec)} · ${s.modeKind}"
                box.addView(TextView(this).apply {
                    text = head
                    textSize = 13f
                    setTypeface(typeface, Typeface.BOLD)
                    setTextColor(LiveTheme.textPrimary(dark))
                })
                if (s.fedPreview.isNotBlank()) {
                    box.addView(LiveTheme.makeBodyText(this, dark, "靶子：${s.fedPreview}"))
                }
                if (s.closingNote.isNotBlank()) {
                    box.addView(LiveTheme.makeBodyText(this, dark, "收口：${s.closingNote}"))
                }
                if (s.dropReason.isNotBlank()) {
                    box.addView(LiveTheme.makeBodyText(this, dark, "结束原因：${s.dropReason}"))
                }
                detailCard.addView(box)
            }
        }
        contentContainer.addView(detailCard)
    }

    // ==================== TAB 4: 校准与设置 ====================
    private fun renderSettingsTab() {
        val cfg = FishLiveStore.config(this)

        // 1. 屏幕坐标一键标定台
        val calCard = LiveTheme.makeCard(this, dark)
        calCard.addView(LiveTheme.makeSectionTitle(this, dark, "🎯 Gemini 按钮坐标兜底标定"))
        calCard.addView(LiveTheme.makeBodyText(
            this, dark,
            "语义按钮识别失败时自动使用标定坐标手势点击。\n" +
                "Live：${fmtCoord(cfg.liveBtnX, cfg.liveBtnY)} ｜ 共享屏：${fmtCoord(cfg.shareBtnX, cfg.shareBtnY)} ｜ 摄像头：${fmtCoord(cfg.cameraBtnX, cfg.cameraBtnY)}",
        ).apply { setPadding(0, 0, 0, dp(8)) })

        val calRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        calRow.addView(
            LiveTheme.makePrimaryButton(this, "标定 Live").apply {
                setOnClickListener { startCalibration(CalibrationTarget.LIVE) }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        calRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, "标定共享屏").apply {
                setOnClickListener { startCalibration(CalibrationTarget.SHARE) }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        calRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, "标定摄像头").apply {
                setOnClickListener { startCalibration(CalibrationTarget.CAMERA) }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        calCard.addView(calRow)
        calCard.addView(
            LiveTheme.makeSecondaryButton(this, dark, "清除全部坐标标定").apply {
                setOnClickListener {
                    FishLiveStore.updateConfig(this@MainActivity) {
                        it.copy(liveBtnX = -1f, liveBtnY = -1f, shareBtnX = -1f, shareBtnY = -1f, cameraBtnX = -1f, cameraBtnY = -1f)
                    }
                    renderTabContent()
                }
            },
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(8) },
        )
        contentContainer.addView(calCard)

        // 2. 免发版参数调节
        val cfgCard = LiveTheme.makeCard(this, dark)
        cfgCard.addView(LiveTheme.makeSectionTitle(this, dark, "⏱ 免发版作息与行为参数"))

        val startMinEd = numRow(cfgCard, "严控开始（HHMM，如 0800）", hhmm(cfg.activeStartMin))
        val endMinEd = numRow(cfgCard, "严控结束（HHMM，如 2230）", hhmm(cfg.activeEndMin))
        val quietStartEd = numRow(cfgCard, "午休开始（HHMM）", hhmm(cfg.quietStartMin))
        val quietEndEd = numRow(cfgCard, "午休结束（HHMM）", hhmm(cfg.quietEndMin))
        val dropGraceEd = numRow(cfgCard, "掉线宽限秒数 (5–300)", cfg.dropGraceSec.toString())
        val geminiTextBufEd = numRow(cfgCard, "普通Gemini免费文字缓冲秒 (30–1800)", cfg.geminiTextBufferSec.toString())
        val connWinEd = numRow(cfgCard, "连接保护秒数 (10–45)", cfg.connectingWindowSec.toString())
        val ratioEd = numRow(cfgCard, "3:1 兑换比例 (1–10)", cfg.textQuotaRatio.toString())
        val mutedEd = numRow(cfgCard, "静音假在线暂停阈值秒 (15–300)", cfg.mutedPauseSec.toString())
        val keepAliveSecEd = numRow(cfgCard, "静默防断心跳间隔秒 (45–240)", cfg.silenceKeepaliveIntervalSec.toString())
        val holdSecEd = numRow(cfgCard, "大肥鱼拉起稳住秒数 (5–20)", cfg.fishEngineHoldSec.toString())
        val healCoolEd = numRow(cfgCard, "大肥鱼自愈冷却分钟 (2–60)", cfg.fishEngineHealCooldownMin.toString())

        cfgCard.addView(LiveTheme.makeBodyText(this, dark, "静默防断语音短语（不说话超时自动轻读续命）：").apply { setPadding(0, dp(6), 0, dp(4)) })
        val phraseEd = LiveTheme.makeEditText(this, dark, LiveConfig.DEFAULT_SILENCE_KEEPALIVE_PHRASE).apply {
            setText(cfg.silenceKeepalivePhrase)
            maxLines = 2
        }
        cfgCard.addView(phraseEd)

        cfgCard.addView(LiveTheme.makeBodyText(this, dark, "附加安全白名单包名（逗号分隔，已内置语锚+大肥鱼+代理）：").apply { setPadding(0, dp(6), 0, dp(4)) })
        val extraWlEd = LiveTheme.makeEditText(this, dark, "例如 md.obsidian, com.tencent.mm").apply {
            setText(cfg.safeWhitelistPackages.joinToString(", "))
            maxLines = 2
        }
        cfgCard.addView(extraWlEd)

        val swRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(6), 0, dp(6))
        }
        swRow.addView(
            toggleChip("午休静音", cfg.quietEnabled) { FishLiveStore.updateConfig(this) { it.copy(quietEnabled = !it.quietEnabled) } },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        swRow.addView(
            toggleChip("侧边提词胶囊", cfg.cueCapsuleEnabled) { FishLiveStore.updateConfig(this) { it.copy(cueCapsuleEnabled = !it.cueCapsuleEnabled) } },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        swRow.addView(
            toggleChip("耳机掉麦召回", cfg.headsetAcousticRecall) { FishLiveStore.updateConfig(this) { it.copy(headsetAcousticRecall = !it.headsetAcousticRecall) } },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        cfgCard.addView(swRow)

        val swRow2 = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, 0, 0, dp(6))
        }
        swRow2.addView(
            toggleChip("剪贴板嗅探", cfg.clipboardSniffEnabled) { FishLiveStore.updateConfig(this) { it.copy(clipboardSniffEnabled = !it.clipboardSniffEnabled) } },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        swRow2.addView(
            toggleChip("掉线柔和全屏锁", cfg.autoDropLockEnabled) { FishLiveStore.updateConfig(this) { it.copy(autoDropLockEnabled = !it.autoDropLockEnabled) } },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        swRow2.addView(
            toggleChip("大肥鱼自动自愈", cfg.fishEngineAutoHeal) { FishLiveStore.updateConfig(this) { it.copy(fishEngineAutoHeal = !it.fishEngineAutoHeal) } },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        cfgCard.addView(swRow2)

        val swRow3 = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, 0, 0, dp(8))
        }
        swRow3.addView(
            toggleChip("静默防断心跳", cfg.silenceKeepaliveEnabled) { FishLiveStore.updateConfig(this) { it.copy(silenceKeepaliveEnabled = !it.silenceKeepaliveEnabled) } },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        swRow3.addView(
            toggleChip("通话中防息屏", cfg.keepScreenAwakeInLive) { FishLiveStore.updateConfig(this) { it.copy(keepScreenAwakeInLive = !it.keepScreenAwakeInLive) } },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        swRow3.addView(
            toggleChip("静默断线秒续", cfg.autoReconnectOnSilenceDrop) { FishLiveStore.updateConfig(this) { it.copy(autoReconnectOnSilenceDrop = !it.autoReconnectOnSilenceDrop) } },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        cfgCard.addView(swRow3)

        val swRow4 = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, 0, 0, dp(8))
        }
        swRow4.addView(
            toggleChip("防强停设置页自卫", cfg.antiTamperEnabled) { FishLiveStore.updateConfig(this) { it.copy(antiTamperEnabled = !it.antiTamperEnabled) } },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(6) },
        )
        swRow4.addView(
            toggleChip("自启动与双端看门狗", cfg.autoStartWatchdogEnabled) {
                val updated = FishLiveStore.updateConfig(this) { it.copy(autoStartWatchdogEnabled = !it.autoStartWatchdogEnabled) }
                if (updated.autoStartWatchdogEnabled) KeepAliveWatchdog.schedule(this) else KeepAliveWatchdog.cancel(this)
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        cfgCard.addView(swRow4)

        cfgCard.addView(LiveTheme.makePrimaryButton(this, "保存作息与参数").apply {
            setOnClickListener {
                FishLiveStore.updateConfig(this@MainActivity) { prev ->
                    val wl = extraWlEd.text.toString()
                        .split(Regex("[,，\\s\\n;]+"))
                        .map { it.trim() }
                        .filter { it.isNotEmpty() }
                    prev.copy(
                        activeStartMin = parseHhmm(startMinEd.text.toString(), prev.activeStartMin),
                        activeEndMin = parseHhmm(endMinEd.text.toString(), prev.activeEndMin),
                        quietStartMin = parseHhmm(quietStartEd.text.toString(), prev.quietStartMin),
                        quietEndMin = parseHhmm(quietEndEd.text.toString(), prev.quietEndMin),
                        dropGraceSec = dropGraceEd.text.toString().toIntOrNull() ?: prev.dropGraceSec,
                        geminiTextBufferSec = geminiTextBufEd.text.toString().toIntOrNull() ?: prev.geminiTextBufferSec,
                        connectingWindowSec = connWinEd.text.toString().toIntOrNull() ?: prev.connectingWindowSec,
                        textQuotaRatio = ratioEd.text.toString().toIntOrNull() ?: prev.textQuotaRatio,
                        mutedPauseSec = mutedEd.text.toString().toIntOrNull() ?: prev.mutedPauseSec,
                        silenceKeepaliveIntervalSec = keepAliveSecEd.text.toString().toIntOrNull() ?: prev.silenceKeepaliveIntervalSec,
                        silenceKeepalivePhrase = phraseEd.text.toString().trim().ifBlank { prev.silenceKeepalivePhrase },
                        safeWhitelistPackages = wl,
                        fishEngineHoldSec = holdSecEd.text.toString().toIntOrNull() ?: prev.fishEngineHoldSec,
                        fishEngineHealCooldownMin = healCoolEd.text.toString().toIntOrNull() ?: prev.fishEngineHealCooldownMin,
                    )
                }
                Toast.makeText(this@MainActivity, "配置已实时生效（无需重启）", Toast.LENGTH_SHORT).show()
                renderTabContent()
            }
        })
        contentContainer.addView(cfgCard)

        // 3. 拉回诊断黑匣子
        val bbCard = LiveTheme.makeCard(this, dark)
        val bb = FishLiveStore.blackbox(this)
        bbCard.addView(LiveTheme.makeSectionTitle(this, dark, "🩺 拉回诊断黑匣子（最近 ${bb.runs.size} 次）"))
        val bbBtns = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, 0, 0, dp(8))
        }
        bbBtns.addView(
            LiveTheme.makeSecondaryButton(this, dark, "📋 复制诊断报告").apply {
                setOnClickListener {
                    val report = bb.formatReport { FishLiveStore.formatTimeHm(it) }
                    GeminiLauncher.copyToClipboard(this@MainActivity, report)
                    Toast.makeText(this@MainActivity, "已复制诊断报告", Toast.LENGTH_SHORT).show()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(8) },
        )
        bbBtns.addView(
            LiveTheme.makeSecondaryButton(this, dark, "清空黑匣子").apply {
                setOnClickListener {
                    FishLiveStore.clearBlackbox(this@MainActivity)
                    renderTabContent()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        bbCard.addView(bbBtns)
        bbCard.addView(LiveTheme.makeBodyText(this, dark, bb.formatReport { FishLiveStore.formatTimeHm(it) }.take(1500)))
        contentContainer.addView(bbCard)
    }

    private fun startCalibration(target: CalibrationTarget) {
        val opened = GeminiNodeLaunchHelper.openGeminiOnly(this)
        if (!opened) {
            Toast.makeText(this, "未找到官方 Gemini App，请先安装", Toast.LENGTH_SHORT).show()
            return
        }
        CoordinateCalibratorOverlay.show(this, target) {
            runOnUiThread { renderTabContent() }
        }
    }

    private fun toggleChip(label: String, on: Boolean, onTap: () -> Unit): Button {
        val text = if (on) "✓ $label" else "× $label"
        val btn = if (on) LiveTheme.makePrimaryButton(this, text, LiveTheme.okColor())
        else LiveTheme.makeSecondaryButton(this, dark, text)
        btn.textSize = 11.5f
        btn.setOnClickListener {
            onTap()
            renderTabContent()
        }
        return btn
    }

    private fun numRow(parent: LinearLayout, label: String, initVal: String): EditText {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(3), 0, dp(3))
        }
        row.addView(LiveTheme.makeBodyText(this, dark, label), LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1.5f))
        val ed = LiveTheme.makeEditText(this, dark, "").apply {
            setText(initVal)
            gravity = Gravity.CENTER
        }
        row.addView(ed, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 0.7f))
        parent.addView(row)
        return ed
    }

    private fun fmtCoord(x: Float, y: Float): String =
        if (x in 0.02f..0.98f && y in 0.02f..0.98f) "${"%.0f".format(x * 100)}%,${"%.0f".format(y * 100)}%" else "未标定"

    private fun hhmm(min: Int): String = "%02d%02d".format((min / 60).coerceIn(0, 23), (min % 60).coerceIn(0, 59))

    private fun parseHhmm(raw: String, fallback: Int): Int {
        val digits = raw.filter { it.isDigit() }.padStart(4, '0')
        if (digits.length != 4) return fallback
        val h = digits.substring(0, 2).toIntOrNull() ?: return fallback
        val m = digits.substring(2, 4).toIntOrNull() ?: return fallback
        return if (h in 0..23 && m in 0..59) h * 60 + m else fallback
    }

    private fun readClipboardText(): String = runCatching {
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return@runCatching ""
        val clip = cm.primaryClip ?: return@runCatching ""
        if (clip.itemCount == 0) "" else clip.getItemAt(0).coerceToText(this).toString().trim()
    }.getOrDefault("")

    private fun sniffClipboardOnResume() {
        val cfg = FishLiveStore.config(this)
        if (!cfg.clipboardSniffEnabled) return
        val text = readClipboardText()
        if (text.length in 6..1200 && text != FishLiveStore.lastSniffedClipboard) {
            FishLiveStore.lastSniffedClipboard = text
            // 不自动强塞入库，只在打开投喂仓或首页时给轻提醒并预填输入框（如果用户在投喂仓）
            if (activeTab == 1) {
                inboxEditText?.let { ed ->
                    if (ed.text.isNullOrBlank()) ed.setText(text)
                }
            }
        }
    }

    private object GeminiNodeLaunchHelper {
        fun openGeminiOnly(ctx: Context): Boolean {
            for (pkg in listOf("com.google.android.apps.bard", "com.google.android.googlequicksearchbox")) {
                val i = runCatching { ctx.packageManager.getLaunchIntentForPackage(pkg) }.getOrNull() ?: continue
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (runCatching { ctx.startActivity(i); true }.getOrDefault(false)) return true
            }
            return false
        }
    }

    companion object {
        private const val REQ_IMPORT_DOC = 2001
    }
}
