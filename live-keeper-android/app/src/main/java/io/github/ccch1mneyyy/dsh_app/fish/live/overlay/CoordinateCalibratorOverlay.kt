package io.github.ccch1mneyyy.dsh_app.fish.live.overlay

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import io.github.ccch1mneyyy.dsh_app.fish.live.a11y.LiveA11yService
import io.github.ccch1mneyyy.dsh_app.fish.live.data.FishLiveStore

enum class CalibrationTarget(val label: String) {
    LIVE("Live 按钮"),
    SHARE("共享屏幕按钮"),
    CAMERA("摄像头按钮"),
}

/**
 * 屏幕坐标一键标定浮层：用户点一下目标位置即自动保存百分比坐标并退出。
 */
object CoordinateCalibratorOverlay {
    private var wm: WindowManager? = null
    private var rootView: View? = null

    fun isShowing(): Boolean = rootView != null

    fun show(context: Context, target: CalibrationTarget, onSaved: (() -> Unit)? = null) {
        val app = context.applicationContext ?: context
        dismiss()
        val host = resolveHost(app)
        if (host == null) {
            Toast.makeText(app, "请先开启「悬浮窗」或「无障碍」权限后再标定", Toast.LENGTH_LONG).show()
            return
        }
        val ctx = host.first
        val manager = ctx.getSystemService(WindowManager::class.java) ?: return
        wm = manager
        val dp = { v: Int -> (v * ctx.resources.displayMetrics.density + 0.5f).toInt() }

        val frame = FrameLayout(ctx).apply {
            setBackgroundColor(Color.argb(95, 12, 18, 34))
        }
        val banner = TextView(ctx).apply {
            text = "🎯 请直接点击画面里【${target.label}】的位置\n（单次点击自动保存百分比坐标，点此横幅取消）"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setTypeface(typeface, Typeface.BOLD)
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            setPadding(dp(16), dp(12), dp(16), dp(12))
            background = GradientDrawable().apply {
                cornerRadius = dp(14).toFloat()
                setColor(Color.argb(235, 37, 99, 235))
            }
            setOnClickListener { dismiss() }
        }
        frame.addView(
            banner,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.CENTER_HORIZONTAL,
            ).apply { topMargin = dp(76) },
        )

        frame.setOnTouchListener { _, ev ->
            if (ev.actionMasked == MotionEvent.ACTION_UP) {
                val dm = ctx.resources.displayMetrics
                val xRatio = (ev.rawX / dm.widthPixels.coerceAtLeast(1)).coerceIn(0.03f, 0.97f)
                val yRatio = (ev.rawY / dm.heightPixels.coerceAtLeast(1)).coerceIn(0.03f, 0.97f)
                FishLiveStore.updateConfig(app) { cfg ->
                    when (target) {
                        CalibrationTarget.LIVE -> cfg.copy(liveBtnX = xRatio, liveBtnY = yRatio)
                        CalibrationTarget.SHARE -> cfg.copy(shareBtnX = xRatio, shareBtnY = yRatio)
                        CalibrationTarget.CAMERA -> cfg.copy(cameraBtnX = xRatio, cameraBtnY = yRatio)
                    }
                }
                dismiss()
                Toast.makeText(
                    app,
                    "已保存【${target.label}】坐标 (${"%.0f".format(xRatio * 100)}%, ${"%.0f".format(yRatio * 100)}%)",
                    Toast.LENGTH_LONG,
                ).show()
                onSaved?.invoke()
                true
            } else {
                true
            }
        }

        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            host.second,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT,
        )
        runCatching {
            manager.addView(frame, lp)
            rootView = frame
        }
    }

    fun dismiss() {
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
