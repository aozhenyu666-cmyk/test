package io.github.ccch1mneyyy.dsh_app.fish.live.overlay

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.provider.Settings
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.LiveA11yService
import io.github.ccch1mneyyy.dsh_app.fish.live.core.BriefBuilder
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SessionLedger
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore

/**
 * 新增 ①：通话中「侧边同屏提词胶囊」。
 * 仅在 LIVE_ONLINE 时悬浮在屏幕边缘，点开直接看投喂仓碎片 + 7 把思维手术刀，全程不断 Live 语音。
 */
object CueCapsuleOverlay {
    private var wm: WindowManager? = null
    private var rootView: View? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private var expanded = false
    private var pillY = 260
    private var lastPillTapMs: Long = 0L

    fun isShowing(): Boolean = rootView != null

    fun refreshIfShowing(context: Context) {
        if (rootView != null && expanded) {
            refreshExpandedContent(context.applicationContext ?: context)
        }
    }

    fun showOrUpdate(context: Context, keepScreenOn: Boolean = false) {
        val host = resolveHost(context) ?: return
        val existing = rootView
        val lp = layoutParams
        if (existing != null) {
            if (lp != null) {
                val wantFlags = if (keepScreenOn) {
                    lp.flags or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                } else {
                    lp.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON.inv()
                }
                if (wantFlags != lp.flags) {
                    lp.flags = wantFlags
                    runCatching { wm?.updateViewLayout(existing, lp) }
                }
            }
            if (expanded) refreshExpandedContent(context)
            return
        }
        buildAndAttach(host.first, host.second, context.applicationContext, keepScreenOn)
    }

    fun dismiss() {
        val v = rootView ?: return
        rootView = null
        layoutParams = null
        expanded = false
        runCatching { wm?.removeViewImmediate(v) }
        wm = null
    }

    private fun resolveHost(context: Context): Pair<Context, Int>? {
        val app = context.applicationContext ?: context
        if (Settings.canDrawOverlays(app)) {
            val ctx = if (Build.VERSION.SDK_INT >= 30) {
                app.createWindowContext(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, null)
            } else app
            return ctx to WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        }
        val a11y = LiveA11yService.instance ?: return null
        return a11y to WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY
    }

    private fun dp(ctx: Context, v: Int): Int = (v * ctx.resources.displayMetrics.density + 0.5f).toInt()

    private var fragTextView: TextView? = null
    private var scalpelTextView: TextView? = null
    private var quotaBtnView: TextView? = null

    private fun buildAndAttach(ctx: Context, windowType: Int, app: Context, keepScreenOn: Boolean) {
        val manager = ctx.getSystemService(WindowManager::class.java) ?: return
        wm = manager
        val baseFlags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            windowType,
            if (keepScreenOn) baseFlags or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON else baseFlags,
            PixelFormat.TRANSLUCENT,
        ).apply {
            gravity = Gravity.TOP or Gravity.END
            x = dp(ctx, 8)
            y = pillY
        }
        layoutParams = lp

        val container = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        val pill = TextView(ctx).apply {
            text = "💬 提词"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.WHITE)
            setPadding(dp(ctx, 11), dp(ctx, 7), dp(ctx, 11), dp(ctx, 7))
            background = GradientDrawable().apply {
                cornerRadius = dp(ctx, 999).toFloat()
                setColor(Color.argb(225, 45, 92, 246))
                setStroke(dp(ctx, 1), Color.argb(140, 255, 255, 255))
            }
        }

        val panel = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
            val pad = dp(ctx, 12)
            setPadding(pad, pad, pad, pad)
            background = GradientDrawable().apply {
                cornerRadius = dp(ctx, 16).toFloat()
                setColor(Color.argb(242, 26, 31, 42))
                setStroke(dp(ctx, 1), Color.argb(110, 96, 145, 255))
            }
            layoutParams = LinearLayout.LayoutParams(dp(ctx, 272), LinearLayout.LayoutParams.WRAP_CONTENT)
        }

        val fragView = TextView(ctx).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setTextColor(Color.parseColor("#EEF2FF"))
            maxLines = 4
            ellipsize = TextUtils.TruncateAt.END
        }
        fragTextView = fragView
        panel.addView(fragView)

        val scalpelView = TextView(ctx).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setTextColor(Color.parseColor("#93C5FD"))
            setPadding(0, dp(ctx, 8), 0, dp(ctx, 8))
        }
        scalpelTextView = scalpelView
        panel.addView(scalpelView)

        fun smallBtn(label: String, bg: Int, onClick: () -> Unit): TextView = TextView(ctx).apply {
            text = label
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.WHITE)
            setPadding(dp(ctx, 8), dp(ctx, 5), dp(ctx, 8), dp(ctx, 5))
            background = GradientDrawable().apply {
                cornerRadius = dp(ctx, 10).toFloat()
                setColor(bg)
            }
            setOnClickListener { onClick() }
        }

        val row1 = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
        row1.addView(
            smallBtn("下一条", Color.parseColor("#334155")) {
                FishLiveStore.activeCueFragIndex++
                refreshExpandedContent(app)
            },
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(ctx, 6) },
        )
        row1.addView(
            smallBtn("✅ 已解决", Color.parseColor("#16A34A")) {
                val list = FishLiveStore.openFragmentsSorted(app)
                if (list.isNotEmpty()) {
                    val idx = FishLiveStore.activeCueFragIndex.mod(list.size)
                    FishLiveStore.markFragmentDone(app, list[idx].id, true)
                    refreshExpandedContent(app)
                }
            },
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(ctx, 6) },
        )
        row1.addView(
            smallBtn("🎲 手术刀", Color.parseColor("#2563EB")) {
                FishLiveStore.activeScalpelIndex = (FishLiveStore.activeScalpelIndex + 1) % BriefBuilder.SCALPELS.size
                refreshExpandedContent(app)
            },
        )
        panel.addView(row1)

        val row2 = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(ctx, 6), 0, 0)
        }
        val quotaBtn = smallBtn("💬 5m文字窗", Color.parseColor("#475569")) {
            val day = FishLiveStore.todayKey()
            val rem = FishLiveStore.ledger(app).summaryFor(day).remainingTextSec
            if (rem < 30) {
                Toast.makeText(app, "文字余额不足（剩余 ${rem}s，3秒Live挣1秒文字）", Toast.LENGTH_SHORT).show()
            } else {
                val grantMs = minOf(5 * 60_000L, rem * 1000L)
                FishLiveStore.textWindowUntilWallMs = System.currentTimeMillis() + grantMs
                Toast.makeText(app, "已开启文字窗（可用 ${SessionLedger.formatDuration((grantMs / 1000).toInt())}）", Toast.LENGTH_SHORT).show()
                expanded = false
                panel.visibility = View.GONE
                pill.visibility = View.VISIBLE
            }
        }
        quotaBtnView = quotaBtn
        row2.addView(
            quotaBtn,
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(ctx, 6) },
        )
        row2.addView(
            smallBtn("收起", Color.parseColor("#1E293B")) {
                expanded = false
                panel.visibility = View.GONE
                pill.visibility = View.VISIBLE
            },
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(ctx, 6) },
        )
        row2.addView(
            smallBtn("✕ 隐藏", Color.parseColor("#475569")) {
                dismiss()
            },
        )
        panel.addView(row2)

        var downY = 0f
        var startLpY = 0
        var moved = false
        pill.setOnTouchListener { _, ev ->
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downY = ev.rawY
                    startLpY = lp.y
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dy = (ev.rawY - downY).toInt()
                    if (kotlin.math.abs(dy) > dp(ctx, 6)) moved = true
                    lp.y = (startLpY + dy).coerceIn(dp(ctx, 40), ctx.resources.displayMetrics.heightPixels - dp(ctx, 120))
                    pillY = lp.y
                    runCatching { manager.updateViewLayout(container, lp) }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        val now = System.currentTimeMillis()
                        if (now - lastPillTapMs <= 350L) {
                            lastPillTapMs = 0L
                            expanded = true
                            pill.visibility = View.GONE
                            panel.visibility = View.VISIBLE
                            refreshExpandedContent(app)
                        } else {
                            lastPillTapMs = now
                        }
                    }
                    true
                }
                else -> false
            }
        }

        container.addView(pill)
        container.addView(panel)
        runCatching {
            manager.addView(container, lp)
            rootView = container
        }
    }

    private fun refreshExpandedContent(app: Context) {
        val openList = FishLiveStore.openFragmentsSorted(app)
        val fragLine = if (openList.isEmpty()) {
            "📌 投喂仓暂无待聊碎片（可用系统分享或首页随时塞入）"
        } else {
            val idx = FishLiveStore.activeCueFragIndex.mod(openList.size)
            val item = openList[idx]
            "📌 碎片 (${idx + 1}/${openList.size})：${item.text}"
        }
        val cueTitle = FishLiveStore.dafeiyuCueTitle.trim()
        val cueBody = FishLiveStore.dafeiyuCueBody.trim()
        val cueEnergy = FishLiveStore.dafeiyuEnergyLevel.trim()
        val cueHeader = if (cueTitle.isNotEmpty() || cueBody.isNotEmpty()) {
            buildString {
                append("🎯 大肥鱼此刻靶子")
                if (cueEnergy.isNotEmpty()) append(" [").append(cueEnergy).append("]")
                append("：")
                if (cueTitle.isNotEmpty()) append(cueTitle)
                if (cueBody.isNotEmpty()) {
                    if (cueTitle.isNotEmpty()) append(" — ")
                    append(cueBody)
                }
            }
        } else ""
        fragTextView?.text = if (cueHeader.isNotEmpty()) "$cueHeader\n$fragLine" else fragLine
        val scalpel = BriefBuilder.SCALPELS[FishLiveStore.activeScalpelIndex.mod(BriefBuilder.SCALPELS.size)]
        scalpelTextView?.text = "🔪 ${scalpel.name}：${scalpel.prompt}"
        val rem = FishLiveStore.ledger(app).summaryFor(FishLiveStore.todayKey()).remainingTextSec
        quotaBtnView?.text = "💬 文字窗(${SessionLedger.formatDuration(rem)})"
    }
}
