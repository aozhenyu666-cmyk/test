package io.github.ccch1mneyyy.dsh_app.fish.live.overlay

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.LiveA11yService
import io.github.ccch1mneyyy.dsh_app.fish.live.bridge.FishLiveStatsSender
import io.github.ccch1mneyyy.dsh_app.fish.live.core.LiveSessionRecord
import io.github.ccch1mneyyy.dsh_app.fish.live.core.SessionLedger
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore

/**
 * 新增 ③：有效 Live 会话结束后的 10 秒非阻塞极简收口条。
 * 支持自动绑定屏幕抓取的【脱困落地/伙伴沉淀】结论、一键把本次投喂碎片销账、以及同步回大肥鱼。
 */
object PostLiveHarvestOverlay {
    private val main = Handler(Looper.getMainLooper())
    private var wm: WindowManager? = null
    private var rootView: View? = null
    private var autoHideRunnable: Runnable? = null

    fun show(context: Context, session: LiveSessionRecord, harvestedSnippet: String?) {
        val app = context.applicationContext ?: context
        main.post {
            dismiss()
            val host = resolveHost(app) ?: return@post
            val ctx = host.first
            val manager = ctx.getSystemService(WindowManager::class.java) ?: return@post
            wm = manager

            val dp = { v: Int -> (v * ctx.resources.displayMetrics.density + 0.5f).toInt() }
            val card = LinearLayout(ctx).apply {
                orientation = LinearLayout.VERTICAL
                val p = dp(14)
                setPadding(p, p, p, p)
                background = GradientDrawable().apply {
                    cornerRadius = dp(18).toFloat()
                    setColor(Color.argb(245, 22, 27, 38))
                    setStroke(dp(1), Color.argb(140, 52, 199, 89))
                }
            }

            card.addView(TextView(ctx).apply {
                text = "⏱ 本次 Live 保持 ${SessionLedger.formatDuration(session.effectiveSec)}"
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(Color.parseColor("#4ADE80"))
            })

            val snippetText = harvestedSnippet?.trim().orEmpty().ifBlank {
                if (session.fedPreview.isNotBlank()) "刚才靶子：${session.fedPreview}" else "10 秒后自动收起"
            }
            card.addView(TextView(ctx).apply {
                text = snippetText
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                setTextColor(Color.parseColor("#E2E8F0"))
                maxLines = 3
                ellipsize = TextUtils.TruncateAt.END
                setPadding(0, dp(6), 0, dp(10))
            })

            val row = LinearLayout(ctx).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.END
            }
            fun btn(label: String, color: Int, onClick: () -> Unit) = TextView(ctx).apply {
                text = label
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(Color.WHITE)
                setPadding(dp(10), dp(6), dp(10), dp(6))
                background = GradientDrawable().apply {
                    cornerRadius = dp(10).toFloat()
                    setColor(color)
                }
                setOnClickListener {
                    onClick()
                    dismiss()
                }
            }

            if (session.fedFragmentIds.isNotEmpty()) {
                row.addView(
                    btn("✅ 碎片已解决销账", Color.parseColor("#16A34A")) {
                        val doneCount = FishLiveStore.markFragmentsDone(app, session.fedFragmentIds)
                        FishLiveStore.updateLedger(app) {
                            it.attachClosingNote(session.id, harvestedSnippet.orEmpty(), resolvedCount = doneCount)
                        }
                        FishLiveStatsSender.broadcastNow(app, closingNote = harvestedSnippet.orEmpty(), force = true)
                        Toast.makeText(app, "已销账 $doneCount 条碎片并写入保持账本", Toast.LENGTH_SHORT).show()
                    },
                    LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(8) },
                )
            }
            if (!harvestedSnippet.isNullOrBlank()) {
                row.addView(
                    btn("📝 存下结论", Color.parseColor("#2563EB")) {
                        FishLiveStore.updateLedger(app) {
                            it.attachClosingNote(session.id, harvestedSnippet, resolvedCount = 0)
                        }
                        FishLiveStatsSender.broadcastNow(app, closingNote = harvestedSnippet, force = true)
                        Toast.makeText(app, "已将收口结论写入保持记录", Toast.LENGTH_SHORT).show()
                    },
                    LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginEnd = dp(8) },
                )
            }
            row.addView(btn("留着下次聊", Color.parseColor("#475569")) {})
            card.addView(row)

            val maxW = minOf(ctx.resources.displayMetrics.widthPixels - dp(24), dp(360))
            val lp = WindowManager.LayoutParams(
                maxW,
                WindowManager.LayoutParams.WRAP_CONTENT,
                host.second,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT,
            ).apply {
                gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                y = dp(48)
            }
            runCatching {
                manager.addView(card, lp)
                rootView = card
                val hide = Runnable { dismiss() }
                autoHideRunnable = hide
                main.postDelayed(hide, 10_000L)
            }
        }
    }

    fun dismiss() {
        autoHideRunnable?.let { main.removeCallbacks(it) }
        autoHideRunnable = null
        val v = rootView ?: return
        rootView = null
        runCatching { wm?.removeViewImmediate(v) }
        wm = null
    }

    private fun resolveHost(app: Context): Pair<Context, Int>? {
        if (Settings.canDrawOverlays(app)) {
            val ctx = if (Build.VERSION.SDK_INT >= 30) {
                app.createWindowContext(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, null)
            } else app
            return ctx to WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        }
        val a11y = LiveA11yService.instance ?: return null
        return a11y to WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY
    }
}
