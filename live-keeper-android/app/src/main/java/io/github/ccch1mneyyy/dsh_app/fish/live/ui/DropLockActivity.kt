package io.github.ccch1mneyyy.dsh_app.fish.live.ui

import android.app.Activity
import android.content.Intent
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.GeminiLauncher
import io.github.ccch1mneyyy.dsh_app.fish.live.bridge.DafeiyuEngineHealer
import io.github.ccch1mneyyy.dsh_app.fish.live.core.EmergencyPassOutcome
import io.github.ccch1mneyyy.dsh_app.fish.live.core.KeeperState
import io.github.ccch1mneyyy.dsh_app.fish.live.core.ScheduleAndGatePolicy
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SessionLedger
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore

/**
 * 仅在严控时段真实掉线且不在连接保护窗时出现：提供 1 键直回 Live、消耗 3:1 文字余额、每日 2 次 10 分钟休战放行，以及随时打开语锚Live/大肥鱼设置。
 */
class DropLockActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }
        FishLiveStore.init(this)
        if (FishLiveStore.isInConnectingWindow() || FishLiveStore.currentState == KeeperState.LIVE_ONLINE || FishLiveStore.ownUiResumed) {
            finishAndRemoveTask()
            return
        }
        val dark = LiveTheme.isDark(this)
        LiveTheme.applyEdgeBars(window, dark)
        val dp = { v: Int -> LiveTheme.dp(this, v) }

        val day = FishLiveStore.todayKey()
        val summary = FishLiveStore.ledger(this).summaryFor(day)
        val remText = summary.remainingTextSec
        val reason = intent?.getStringExtra("reason").orEmpty()
        val reasonDesc = when (reason) {
            "missing_visual_share_or_camera" -> "当前检查模式要求开启共享屏幕或摄像头，仅语音未达标。"
            "dropped_to_gemini_text" -> "你当前停留在 Gemini 普通文字页，不算 Live 在线。"
            else -> "常驻严控时段内 Gemini Live 已断线。"
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            background = LiveTheme.screenBackground(dark)
            val p = dp(20)
            setPadding(p, p, p, p)
        }
        val card = LiveTheme.makeCard(this, dark)
        card.addView(TextView(this).apply {
            text = "🎙 Gemini Live 已断开"
            textSize = 20f
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(LiveTheme.errColor())
            setPadding(0, 0, 0, dp(8))
        })
        card.addView(LiveTheme.makeBodyText(this, dark, "$reasonDesc\n今日已保持：${SessionLedger.formatDuration(summary.totalEffectiveSec)} ｜ 3:1 文字余额：${SessionLedger.formatDuration(remText)}").apply {
            setPadding(0, 0, 0, dp(14))
        })

        card.addView(
            LiveTheme.makePrimaryButton(this, "⚡ 立即切回 Gemini Live", LiveTheme.accent()).apply {
                setOnClickListener {
                    GeminiLauncher.launch(this@DropLockActivity, directLive = true)
                    finishAndRemoveTask()
                }
            },
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(8) },
        )

        card.addView(
            LiveTheme.makePrimaryButton(this, "📋 打包投喂仓碎片并回 Live", LiveTheme.okColor()).apply {
                setOnClickListener {
                    GeminiLauncher.launch(this@DropLockActivity, directLive = false)
                    finishAndRemoveTask()
                }
            },
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(8) },
        )

        if (remText >= 30) {
            card.addView(
                LiveTheme.makeSecondaryButton(this, dark, "💬 使用文字余额进入普通对话（余 ${SessionLedger.formatDuration(remText)}）").apply {
                    setOnClickListener {
                        FishLiveStore.textWindowUntilWallMs = System.currentTimeMillis() + minOf(15 * 60_000L, remText * 1000L)
                        Toast.makeText(this@DropLockActivity, "已开启限时文字窗", Toast.LENGTH_SHORT).show()
                        finishAndRemoveTask()
                    }
                },
                LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(8) },
            )
        }

        card.addView(
            LiveTheme.makeSecondaryButton(this, dark, "🆘 急事休战 10 分钟（每日限 2 次）").apply {
                setOnClickListener {
                    val now = System.currentTimeMillis()
                    when (val res = ScheduleAndGatePolicy.requestEmergencyPass(day, now, FishLiveStore.config(this@DropLockActivity))) {
                        is EmergencyPassOutcome.Granted -> {
                            FishLiveStore.updateConfig(this@DropLockActivity) { res.updatedConfig }
                            Toast.makeText(this@DropLockActivity, "已放行 10 分钟，今日剩余 ${res.remainingToday} 次", Toast.LENGTH_SHORT).show()
                            finishAndRemoveTask()
                        }
                        is EmergencyPassOutcome.Refused -> {
                            Toast.makeText(this@DropLockActivity, res.reason, Toast.LENGTH_LONG).show()
                        }
                    }
                }
            },
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(8) },
        )

        val safeRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        safeRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, "⚙ 语锚设置").apply {
                setOnClickListener {
                    startActivity(
                        Intent(this@DropLockActivity, MainActivity::class.java).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                            putExtra("openTab", 3)
                        },
                    )
                    finishAndRemoveTask()
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = dp(8) },
        )
        safeRow.addView(
            LiveTheme.makeSecondaryButton(this, dark, "🐟 打开大肥鱼").apply {
                setOnClickListener {
                    val pkg = DafeiyuEngineHealer.findInstalledTargetPkg(this@DropLockActivity)
                    val launch = pkg?.let { packageManager.getLaunchIntentForPackage(it) }
                    if (launch != null) {
                        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        runCatching { startActivity(launch) }
                        finishAndRemoveTask()
                    } else {
                        Toast.makeText(this@DropLockActivity, "未检测到已安装大肥鱼", Toast.LENGTH_SHORT).show()
                    }
                }
            },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f),
        )
        card.addView(safeRow)

        root.addView(card)
        setContentView(root)
    }
}
