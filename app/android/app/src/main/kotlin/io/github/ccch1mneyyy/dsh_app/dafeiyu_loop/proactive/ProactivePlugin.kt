package io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.proactive

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.BeijingClock
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.CoreCodecPublic
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.ProactiveScheduler
import io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.SchedulerConfig
import io.github.ccch1mneyyy.dsh_app.phone.a11y.PhoneA11yService

/**
 * `dsh/proactive` (methods) + `dsh/proactive/agent` (events): the App side of the agent port.
 *
 * Kotlin → Dart (event stream), one map per HTTP call Dart must make on the current host:
 *   {op: "request", requestId, path: "/dsh-go-proactive/v1/request", body}
 *   {op: "poll",    requestId, path: "/dsh-go-proactive/v1/result?requestId=…&waitMs=20000"}
 *   {op: "cancel",  requestId, path: "/dsh-go-proactive/v1/cancel", body}
 * Dart → Kotlin: `agentHttp {requestId, status, body}` with the raw answer (status 0 = no answer).
 * Dart never interprets the plugin's states: AgentWire does.
 *
 * Methods: `status`, `setConfig` (SchedulerConfig fields), `receipts {limit}`, `agentHttp`,
 * `userActivity` (the person sent a chat message), `tick`.
 */
class ProactivePlugin : FlutterPlugin, MethodChannel.MethodCallHandler, EventChannel.StreamHandler, AgentPort {
    private var methods: MethodChannel? = null
    private var events: EventChannel? = null
    private var sink: EventChannel.EventSink? = null
    private lateinit var context: Context
    private val main = Handler(Looper.getMainLooper())

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        context = binding.applicationContext
        methods = MethodChannel(binding.binaryMessenger, "dsh/proactive").also { it.setMethodCallHandler(this) }
        events = EventChannel(binding.binaryMessenger, "dsh/proactive/agent").also { it.setStreamHandler(this) }
        // D2: the notification surface must exist before the kernel can pick it, or the gate would
        // report "notifications not allowed" on a phone that has them.
        main.post {
            ProactiveRuntime.ensure(context)
            if (ProactiveRuntime.notificationPort == null) {
                ProactiveRuntime.notificationPort = NotificationPortImpl(context)
                ProactiveRuntime.refreshGate("notification_port")
            }
        }
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        if (ProactiveRuntime.agentPort === this) ProactiveRuntime.agentPort = null
        methods?.setMethodCallHandler(null)
        events?.setStreamHandler(null)
        methods = null
        events = null
    }

    // Dart listens → the port exists; requests made while nobody listens fail as no_transport.
    override fun onListen(arguments: Any?, events: EventChannel.EventSink) {
        sink = events
        ProactiveRuntime.agentPort = this
        // Dart is now listening: replay whatever the coordinator asked for while it was starting.
        ProactiveRuntime.onAgentPortReady()
    }

    override fun onCancel(arguments: Any?) {
        sink = null
        if (ProactiveRuntime.agentPort === this) ProactiveRuntime.agentPort = null
    }

    override fun request(requestId: String, body: Map<String, Any?>) =
        emit(mapOf("op" to "request", "requestId" to requestId, "path" to "${io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.AgentWire.PREFIX}/request", "body" to body))

    override fun poll(requestId: String) =
        emit(mapOf("op" to "poll", "requestId" to requestId, "path" to io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.AgentWire.resultPath(requestId)))

    override fun cancel(requestId: String) =
        emit(mapOf("op" to "cancel", "requestId" to requestId, "path" to "${io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.AgentWire.PREFIX}/cancel",
            "body" to io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.AgentWire.cancelBody(requestId)))

    /** A one-off plugin route: the caller supplies the path (sessions read / config write). */
    override fun requestVia(requestId: String, path: String, body: Map<String, Any?>) =
        emit(mapOf("op" to "request", "requestId" to requestId, "path" to path, "body" to body))

    override fun pollVia(requestId: String, path: String) =
        emit(mapOf("op" to "poll", "requestId" to requestId, "path" to path))

    private fun emit(m: Map<String, Any?>) { main.post { sink?.success(m) } }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        ProactiveRuntime.ensure(context)
        when (call.method) {
            "status" -> result.success(status())
            "setConfig" -> {
                val m = call.arguments as? Map<*, *> ?: emptyMap<String, Any?>()
                val merged = ProactiveScheduler.configMap(ProactiveRuntime.schedulerConfig()) + m.entries.associate { it.key.toString() to it.value }
                ProactiveRuntime.setSchedulerConfig(context, ProactiveScheduler.configFrom(merged))
                result.success(ProactiveScheduler.configMap(ProactiveRuntime.schedulerConfig()))
            }
            "receipts" -> result.success(ProactiveRuntime.ensure(context).receipts(call.argument<Int>("limit") ?: 50).map(CoreCodecPublic::event))
            "clearReceipts" -> {
                val days = call.argument<Int>("olderThanDays") ?: 0
                val before = if (days <= 0) Long.MAX_VALUE else System.currentTimeMillis() - days * 86_400_000L
                result.success(ProactiveRuntime.ensure(context).clearReceipts(before))
            }
            "agentHttp" -> {
                val id = call.argument<String>("requestId")
                if (id == null) { result.success(false); return }
                ProactiveRuntime.onAgentHttp(id, call.argument<Int>("status") ?: 0, call.argument<Any?>("body"))
                result.success(true)
            }
            "userActivity" -> { ProactiveRuntime.onUserActivity(); result.success(true) }
            "tick" -> { ProactiveRuntime.tick("app"); result.success(true) }
            "tickNow" -> { ProactiveRuntime.tick("app_manual", force = true); result.success(true) }
            // P7: the new-install checklist rows open the exact system page they talk about.
            "openCapability" -> { openCapability(call.argument<String>("kind")); result.success(true) }
            // 专注监督 is a native screen reached from the same phone-control settings page.
            "focusControl" -> {
                runCatching {
                    context.startActivity(
                        android.content.Intent(
                            context,
                            io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.focus.FocusControlActivity::class.java,
                        ).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK),
                    )
                }
                result.success(true)
            }
            // The plugin's own /status and /config, carried over the authenticated connection by
            // Dart. The answer is returned raw: this page only displays sessions, it never decides
            // that one may be used (the plugin refuses missing, archived and busy agents itself).
            "agentSessions" -> ProactiveRuntime.fetchPluginRoute(result, "GET", "/status", null)
            "agentSessionSet" -> ProactiveRuntime.fetchPluginRoute(
                object : MethodChannel.Result {
                    override fun success(value: Any?) {
                        // A new target must not wait for the old "no-session" six-hour alarm.
                        ProactiveRuntime.companionConfigChanged()
                        result.success(value)
                    }
                    override fun error(code: String, message: String?, details: Any?) = result.error(code, message, details)
                    override fun notImplemented() = result.notImplemented()
                },
                "POST", "/config", linkedMapOf("sessionId" to call.argument<String>("sessionId")),
            )
            // 设置页改大肥鱼自己的参数（模式、间隔、每小时/每天上限、安静时段）：原样转给插件 /config。
            "companionConfig" -> {
                val patch = LinkedHashMap<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) patch[k] = v }
                ProactiveRuntime.fetchPluginRoute(
                    object : MethodChannel.Result {
                        override fun success(value: Any?) {
                            // 新的间隔/上限要马上生效，不等旧计划到点。
                            ProactiveRuntime.companionConfigChanged()
                            result.success(value)
                        }
                        override fun error(code: String, message: String?, details: Any?) = result.error(code, message, details)
                        override fun notImplemented() = result.notImplemented()
                    },
                    "POST", "/config", patch,
                )
            }
            // 应用管理页的「Gemini 互动」：开 / 关一场连麦舱。
            "geminiSession" -> {
                ProactiveRuntime.geminiSession(
                    call.argument<String>("action") ?: "end",
                    call.argument<String>("topic"),
                    call.argument<Int>("minutes") ?: 30,
                    call.argument<String>("mode"),
                ) { m -> result.success(m) }
            }
            // 应用管理页的「墙」：只读地看一眼规则现在的执行状态（锁没锁、为什么、本周还剩几天放松额度）。
            // 墙不谈判：这里没有「放松」按钮，放松只能走晚上对账后的申请窗口。
            "wallStatus" -> ProactiveRuntime.fetchPluginRoute(
                result, "POST", "/wall",
                linkedMapOf("action" to "status", "timeZone" to BeijingClock.ZONE.id),
            )
            "scheduleUrgentAlarm" -> {
                val id = call.argument<String>("id")?.takeIf { it.isNotBlank() } ?: "urgent-${System.currentTimeMillis()}"
                val triggerAt = call.argument<Number>("triggerAtMs")?.toLong() ?: (System.currentTimeMillis() + 60_000L)
                val title = call.argument<String>("title").orEmpty().ifBlank { "大肥鱼强唤醒" }
                val ttsText = call.argument<String>("ttsText").orEmpty().ifBlank { "到点了，请立刻开始当下唯一主线任务" }
                PersistentAlarmStore.scheduleUrgent(
                    context,
                    io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.PersistedUrgentAlarm(
                        id = id,
                        triggerAtMs = triggerAt,
                        title = title,
                        ttsText = ttsText,
                    ),
                )
                result.success(linkedMapOf("ok" to true, "id" to id, "triggerAtMs" to triggerAt))
            }
            "armStrictAcceptanceLock" -> {
                val active = call.argument<Boolean>("active") != false
                val taskTitle = call.argument<String>("taskTitle").orEmpty()
                val allowApps = call.argument<List<*>>("allowPackages")?.mapNotNull { it as? String }?.toSet().orEmpty()
                val until = call.argument<Number>("until")?.toLong() ?: 0L
                if (active) {
                    ArbiterShadow.setStrictAcceptanceLock(context, taskTitle, allowApps, until)
                } else {
                    ArbiterShadow.clearStrictAcceptanceLock(context)
                }
                result.success(linkedMapOf("ok" to true, "active" to active))
            }
            "verifyAcceptanceCode" -> {
                val code = call.argument<String>("code")
                val taskId = call.argument<String>("taskId").orEmpty().ifBlank { "strict-lock" }
                val ok = io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.AcceptanceHmacPolicy.verifyCode(code, taskId)
                if (ok) {
                    ArbiterShadow.clearStrictAcceptanceLock(context)
                    PersistentAlarmStore.markEnteredActiveTask(context)
                }
                result.success(linkedMapOf("ok" to ok, "unlocked" to ok))
            }
            "grantTargetedPass" -> {
                val appName = call.argument<String>("app").orEmpty()
                val minutes = call.argument<Int>("minutes") ?: 15
                val reason = call.argument<String>("reason").orEmpty()
                val (planned, until) = ArbiterShadow.grantTargetedPass(context, appName, minutes, reason)
                if (!planned.ok) {
                    result.success(linkedMapOf("ok" to false, "error" to planned.error))
                } else {
                    ProactiveRuntime.fetchPluginRoute(
                        result,
                        "POST",
                        "/targeted-pass",
                        linkedMapOf(
                            "app" to planned.packageName,
                            "label" to planned.appLabel,
                            "minutes" to planned.minutes,
                            "reason" to planned.reason,
                            "until" to until,
                            "timeZone" to BeijingClock.ZONE.id,
                        ),
                    )
                }
            }
            // 姐妹界面（R4-5）：两张角色卡 + 今日审计面板。只读，放松规则的入口不在这里。
            "sisters" -> ProactiveRuntime.fetchPluginRoute(
                result, "POST", "/sisters",
                linkedMapOf("timeZone" to BeijingClock.ZONE.id),
            )
            // 第八轮 W3：系统分享进来的文字，当成当前这一拍的答案。
            // 没有在跑的局时插件回 no-bout，手机据此退回「新对话」——分享不会被吞掉。
            "boutsShare" -> ProactiveRuntime.fetchPluginRoute(
                result, "POST", "/bouts",
                linkedMapOf("text" to call.argument<String>("text")),
            )
            // 第八轮 J9：语音闭环的四个动作（ask / spoken / answer / fallback）。
            // 和分享共用插件的 POST /bouts，由插件按 action 分发；这里只透传，不判——
            // 念到第几句、要不要收局都由局官决定，手机不另存一份状态。
            "boutsVoice" -> {
                val body = LinkedHashMap<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/bouts", body)
            }
            // 每日四部门提交（第五轮）：信息收集 / 谋划思考 / 行为管理 / 统筹规划。
            // action=status 只读，action=submit 交一段（字数不到插件当场退回）。
            "deposit" -> {
                val body = LinkedHashMap<String, Any?>()
                body["timeZone"] = BeijingClock.ZONE.id
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String && k != "timeZone") body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/deposit", body)
            }
            // A3：墙的审查记录（只读，GET）。墙不聊天，这里只是把落账的判定倒序摆出来。
            "wallThread" -> ProactiveRuntime.fetchPluginRoute(
                result, "GET", "/wall/thread?timeZone=${BeijingClock.ZONE.id}", null,
            )
            // 老板/主管全局审视接口：汇总近 7 天兑现、真实时长分布、违约与未兑现承诺供 Gemini 质询。
            "bossBrief" -> ProactiveRuntime.fetchPluginRoute(
                result, "GET", "/wall/boss-brief?timeZone=${BeijingClock.ZONE.id}", null,
            )
            // [Boss-Wall Path B] 端内独立冷血主管会话质询室（GET/POST /wall/boss-chat）。
            "wallBossChat" -> {
                val args = (call.arguments as? Map<*, *>)?.entries
                    ?.mapNotNull { (k, v) -> (k as? String)?.let { it to v } }
                    ?.toMap()
                val action = (args?.get("action") as? String)?.trim().orEmpty()
                if (args.isNullOrEmpty() || action == "status") {
                    ProactiveRuntime.fetchPluginRoute(
                        result, "GET", "/wall/boss-chat?timeZone=${BeijingClock.ZONE.id}", null,
                    )
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    args.forEach { (k, v) -> if (k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/wall/boss-chat", body)
                }
            }
            // A3：申诉。只收「一条具体判定 + 新的物理证据」，每天 2 次；判还是由插件里的墙算。
            "wallAppeal" -> {
                val body = LinkedHashMap<String, Any?>()
                body["timeZone"] = BeijingClock.ZONE.id
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String && k != "timeZone") body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/wall/appeal", body)
            }
            // 第九轮 B1：计划界面。读用 GET /plan/day（今天的计划 + 当前分钟 + 最近用过的包名，
            // 手机拿它给选择器排序）；写用 POST /plan/day，缺「必需/允许应用」由插件当场退回并点名。
            "planDay" -> {
                if (call.argument<String>("action") == null) {
                    ProactiveRuntime.fetchPluginRoute(
                        result, "GET", "/plan/day?timeZone=${BeijingClock.ZONE.id}", null,
                    )
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String && k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/plan/day", body)
                }
            }
            // C1：工作记忆挂载卡。action=status 只读；写操作（open/given/step/park/resume/close/accept）原样透传，
            // 规矩全在插件里（只能是他自己的原话、同时只有一张 open 卡）。GET 只读视图也走这里。
            "mount" -> {
                if (call.argument<String>("action") == null) {
                    ProactiveRuntime.fetchPluginRoute(
                        result, "GET", "/mount?timeZone=${BeijingClock.ZONE.id}", null,
                    )
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String && k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/mount", body)
                }
            }
            // C2：四个基本操作（精简 / 预判 / 提问 / 回想）。不带 answer 只读出什么题与通过率；
            // 带 answer 才算判卷。判的人是谁、什么算过，全在插件里，这里只透传。
            "drillOp" -> {
                if (call.argument<String>("answer") == null) {
                    ProactiveRuntime.fetchPluginRoute(
                        result, "GET", "/drill-op?timeZone=${BeijingClock.ZONE.id}", null,
                    )
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String && k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/drill-op", body)
                }
            }
            // 姐妹语音试听 / 音频流
            "voiceTry" -> ProactiveRuntime.tryVoice { why -> result.success(why) }
            // 内核时钟管理（列出 / 新增 / 暂停 / 恢复 / 跳阶段 / 删除，双向同步伴侣与原生日历闹钟）
            "clockList" -> result.success(ProactiveRuntime.clockList())
            "clockUpsert" -> {
                val args = call.arguments as? Map<*, *> ?: emptyMap<String, Any?>()
                result.success(ProactiveRuntime.upsertClockTask(args))
            }
            "clockControl" -> {
                val id = call.argument<String>("id").orEmpty()
                val op = call.argument<String>("op").orEmpty()
                result.success(ProactiveRuntime.controlClockTask(id, op))
            }
            // 「局」工作台原生桥（开局 / 队列 / 协议 / 账 / 重排）
            "boutsStatus" -> ProactiveRuntime.fetchPluginRoute(
                result, "GET", "/bouts?timeZone=${BeijingClock.ZONE.id}", null,
            )
            // 一键开启 Obsidian 手机文件（/sdcard）挂载与自诊
            "phoneStorageStatus" -> {
                result.success(io.github.ccch1mneyyy.dsh_app.runtime.RuntimeController.get(context).phoneStorageStatus())
            }
            "enablePhoneStorage" -> {
                val restart = call.argument<Boolean>("restart") != false
                result.success(io.github.ccch1mneyyy.dsh_app.runtime.RuntimeController.get(context).enablePhoneStorageAndRestart(restart))
            }
            "restartEngine" -> {
                io.github.ccch1mneyyy.dsh_app.runtime.RuntimeController.get(context).manualRestart()
                result.success(true)
            }
            // 大肥鱼哨兵互信配对状态与 6 位配对码生成。
            "guardianStatus" -> result.success(io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.guardian.GuardianPairing.statusMap(context))
            "guardianPairCode" -> result.success(io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.guardian.GuardianPairing.generatePairCode(context))
            "foregroundDebug" -> result.success(io.github.ccch1mneyyy.dsh_app.phone.a11y.ForegroundRecorder.enabled(context))
            "setForegroundDebug" -> {
                val on = call.argument<Boolean>("enabled") == true
                io.github.ccch1mneyyy.dsh_app.phone.a11y.ForegroundRecorder.setEnabled(context, on)
                result.success(io.github.ccch1mneyyy.dsh_app.phone.a11y.ForegroundRecorder.enabled(context))
            }
            "shakeDiceStatus" -> result.success(ProactiveRuntime.shakeDiceStatus(context))
            "setShakeDice" -> {
                val on = call.argument<Boolean>("enabled") != false
                result.success(ProactiveRuntime.setShakeDiceEnabled(context, on))
            }
            "rollDiceNow" -> ProactiveRuntime.triggerShakeDice(manual = true) { res -> result.success(res) }
            "importMemoryNow" -> {
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/memory/import", body)
            }
            "handoffPacket" -> ProactiveRuntime.fetchPluginRoute(result, "GET", "/handoff", null)
            "todayStatus" -> ProactiveRuntime.fetchPluginRoute(result, "GET", "/today", null)
            "todayStart" -> {
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/today/start", body)
            }
            "todayTask" -> {
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/today/task", body)
            }
            "horizonsStatus" -> ProactiveRuntime.fetchPluginRoute(result, "GET", "/horizons", null)
            "tiersOp" -> {
                // 2026-11-19 App 分类表：list / set / cancel，规矩在插件（改严立即、改松挂起 24 小时）。
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/tiers", body)
            }
            "healthStatus" -> ProactiveRuntime.fetchPluginRoute(result, "GET", "/health", null)
            "bridgeOp" -> {
                // 2026-11-20 Gemini 桥：status / config（url、key）/ sync / forget。同步本身在插件里（手机主动去连电脑上的桥）。
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/gemini-bridge", body)
            }
            "covenantOp" -> {
                // 2026-11-20 公约：list / save / remove / approve / reject，规矩在插件（改严立即、改松等 3 天、鱼只能提议）。
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/covenant", body)
            }
            "reviewOp" -> {
                // 2026-11-21 复习卡（FSRS）：summary / due / list / answer / rate / add / delete，规矩在插件（验过才兑现第二半）。
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/review", body)
            }
            "sealsOp" -> {
                // 2026-11-20 封印：list / add / raise / claim / waive / check，规矩在插件（只能加码、代码判、到点锁）。
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/seals", body)
            }
            "horizonsOp" -> {
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/horizons", body)
            }
            "planContractStatus" -> ProactiveRuntime.fetchPluginRoute(result, "GET", "/plan-contract", null)
            "planContractOp", "planModalityOp" -> {
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/plan-contract", body)
            }
            "superSparkOp" -> {
                val args = (call.arguments as? Map<*, *>)?.entries
                    ?.mapNotNull { (k, v) -> (k as? String)?.let { it to v } }
                    ?.toMap()
                val action = (args?.get("action") as? String)?.trim().orEmpty()
                if (args.isNullOrEmpty() || action == "status") {
                    ProactiveRuntime.fetchPluginRoute(
                        result, "GET", "/super-spark?timeZone=${BeijingClock.ZONE.id}", null,
                    )
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    args.forEach { (k, v) -> if (k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/super-spark", body)
                }
            }
            "liveCoreOp" -> {
                val args = (call.arguments as? Map<*, *>)?.entries
                    ?.mapNotNull { (k, v) -> (k as? String)?.let { it to v } }
                    ?.toMap()
                val action = (args?.get("action") as? String)?.trim().orEmpty()
                if (args.isNullOrEmpty() || action == "status") {
                    ProactiveRuntime.fetchPluginRoute(
                        result, "GET", "/live-core?timeZone=${BeijingClock.ZONE.id}", null,
                    )
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    args.forEach { (k, v) -> if (k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/live-core", body)
                }
            }
            "v6Op" -> {
                val args = (call.arguments as? Map<*, *>)?.entries
                    ?.mapNotNull { (k, v) -> (k as? String)?.let { it to v } }
                    ?.toMap()
                val action = (args?.get("action") as? String)?.trim().orEmpty()
                if (args.isNullOrEmpty() || action == "status") {
                    ProactiveRuntime.fetchPluginRoute(
                        result, "GET", "/v6?timeZone=${BeijingClock.ZONE.id}", null,
                    )
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    args.forEach { (k, v) -> if (k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/v6", body)
                }
            }
            "dagOp" -> {
                val args = (call.arguments as? Map<*, *>)?.entries
                    ?.mapNotNull { (k, v) -> (k as? String)?.let { it to v } }
                    ?.toMap()
                if (args.isNullOrEmpty()) {
                    ProactiveRuntime.fetchPluginRoute(result, "GET", "/dag?timeZone=${BeijingClock.ZONE.id}", null)
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    args.forEach { (k, v) -> if (k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/dag", body)
                }
            }
            "selfOsOp" -> {
                val args = (call.arguments as? Map<*, *>)?.entries
                    ?.mapNotNull { (k, v) -> (k as? String)?.let { it to v } }
                    ?.toMap()
                if (args.isNullOrEmpty()) {
                    ProactiveRuntime.fetchPluginRoute(result, "GET", "/self-os?timeZone=${BeijingClock.ZONE.id}", null)
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    args.forEach { (k, v) -> if (k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/self-os", body)
                }
            }
            "companyOp" -> {
                val args = (call.arguments as? Map<*, *>)?.entries
                    ?.mapNotNull { (k, v) -> (k as? String)?.let { it to v } }
                    ?.toMap()
                if (args.isNullOrEmpty()) {
                    ProactiveRuntime.fetchPluginRoute(result, "GET", "/company?timeZone=${BeijingClock.ZONE.id}", null)
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    args.forEach { (k, v) -> if (k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/company", body)
                }
            }
            "toolkitOp" -> {
                val args = (call.arguments as? Map<*, *>)?.entries
                    ?.mapNotNull { (k, v) -> (k as? String)?.let { it to v } }
                    ?.toMap()
                if (args.isNullOrEmpty()) {
                    ProactiveRuntime.fetchPluginRoute(result, "GET", "/toolkit?timeZone=${BeijingClock.ZONE.id}", null)
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    args.forEach { (k, v) -> if (k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/toolkit", body)
                }
            }
            "ebbinghausOp" -> {
                val args = (call.arguments as? Map<*, *>)?.entries
                    ?.mapNotNull { (k, v) -> (k as? String)?.let { it to v } }
                    ?.toMap()
                if (args.isNullOrEmpty()) {
                    ProactiveRuntime.fetchPluginRoute(result, "GET", "/ebbinghaus?timeZone=${BeijingClock.ZONE.id}", null)
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    args.forEach { (k, v) -> if (k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/ebbinghaus", body)
                }
            }
            "captureOp" -> {
                val args = (call.arguments as? Map<*, *>)?.entries
                    ?.mapNotNull { (k, v) -> (k as? String)?.let { it to v } }
                    ?.toMap()
                if (args.isNullOrEmpty()) {
                    ProactiveRuntime.fetchPluginRoute(result, "GET", "/capture?timeZone=${BeijingClock.ZONE.id}", null)
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    args.forEach { (k, v) -> if (k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/capture", body)
                }
            }
            "targetedPassOp" -> {
                val body = LinkedHashMap<String, Any?>()
                body["timeZone"] = BeijingClock.ZONE.id
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String && k != "timeZone") body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/targeted-pass", body)
            }
            "jitLeaseOp" -> {
                val args = (call.arguments as? Map<*, *>)?.entries
                    ?.mapNotNull { (k, v) -> (k as? String)?.let { it to v } }
                    ?.toMap()
                if (args.isNullOrEmpty()) {
                    ProactiveRuntime.fetchPluginRoute(result, "GET", "/jit-lease?timeZone=${BeijingClock.ZONE.id}", null)
                } else {
                    val body = LinkedHashMap<String, Any?>()
                    body["timeZone"] = BeijingClock.ZONE.id
                    args.forEach { (k, v) -> if (k != "timeZone") body[k] = v }
                    ProactiveRuntime.fetchPluginRoute(result, "POST", "/jit-lease", body)
                }
            }
            "v6LiveSignals" -> result.success(ProactiveRuntime.liveSignalMap(context))
            "triggerWakeQuizNow" -> ProactiveRuntime.triggerWakeMicroQuizNow(manual = true) { ok ->
                result.success(ok)
            }
            "bankStatus" -> ProactiveRuntime.fetchPluginRoute(result, "GET", "/bank", null)
            "bankOp" -> {
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/bank", body)
            }
            "autonomyStatus" -> ProactiveRuntime.fetchPluginRoute(result, "GET", "/autonomy", null)
            "skillsAuditOp" -> {
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/skills/audit", body)
            }
            "analyticsOp" -> {
                val body = linkedMapOf<String, Any?>("timeZone" to BeijingClock.ZONE.id)
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String && k != "timeZone") body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/analytics", body)
            }
            "cardOp" -> {
                // 2026-11-18 当下任务卡：get / step / button / clear
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/card", body)
            }
            "rotateOp" -> {
                // 2026-11-18 会话换班：status / prepare（写交接）/ bound（新对话绑上）
                val body = linkedMapOf<String, Any?>()
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String) body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/rotate", body)
            }
            "storylineOp" -> {
                val body = linkedMapOf<String, Any?>("timeZone" to BeijingClock.ZONE.id)
                (call.arguments as? Map<*, *>)?.forEach { (k, v) -> if (k is String && k != "timeZone") body[k] = v }
                ProactiveRuntime.fetchPluginRoute(result, "POST", "/storyline", body)
            }
            "launchGeminiProactive" -> {
                val topic = call.argument<String>("topic").orEmpty()
                val brief = call.argument<String>("brief").orEmpty()
                val mode = call.argument<String>("mode")?.takeIf { it.isNotBlank() } ?: "countdown_3s"
                val preferVoice = call.argument<Boolean>("preferVoice") == true
                GeminiAutoLauncher.launch(
                    app = context,
                    topic = topic,
                    brief = brief,
                    mode = mode,
                    preferVoice = preferVoice,
                )
                result.success(true)
            }
            "triggerGeminiAutoLive" -> {
                val topic = call.argument<String>("topic").orEmpty()
                val brief = call.argument<String>("brief").orEmpty()
                val voiceLine = call.argument<String>("voiceLine").orEmpty()
                val mode = call.argument<String>("mode")?.takeIf { it.isNotBlank() } ?: "instant"
                val autoClickLive = call.argument<Boolean>("autoClickLive") != false
                val requestScreenShare = call.argument<Boolean>("requestScreenShare") == true
                GeminiAutoLauncher.launchAndAutomateLive(
                    app = context,
                    topic = topic,
                    brief = brief,
                    voiceLine = voiceLine,
                    mode = mode,
                    autoClickLive = autoClickLive,
                    requestScreenShare = requestScreenShare,
                )
                result.success(true)
            }
            "allowedFocusApps" -> {
                val apps = ProactiveRuntime.allowedAppsForFocus().map { (pkg, label) ->
                    linkedMapOf<String, Any?>("packageName" to pkg, "label" to label)
                }
                result.success(apps)
            }
            "emergencySuspendStrict" -> {
                val mins = (call.argument<Number>("minutes")?.toInt() ?: 10).coerceIn(3, 30)
                ProactiveRuntime.suspendStrictForEmergency(mins)
                result.success(true)
            }
            "showUnifiedBrief" -> {
                val spec = UnifiedInterventionPolicy.parseSpec(call.arguments)
                if (spec == null) {
                    result.success(false)
                } else {
                    result.success(ProactiveRuntime.presentUnifiedBrief(spec))
                }
            }
            "triggerProactiveDialogue" -> {
                val trig = call.argument<String>("trigger")?.trim().orEmpty().ifBlank { "manual" }
                val manual = call.argument<Boolean>("manual") ?: true
                ProactiveRuntime.triggerProactiveDialogue(trigger = trig, manual = manual)
                result.success(true)
            }
            "dialogueCadenceConfig" -> {
                val min = call.argument<Number>("unlockCooldownMin")?.toInt()
                result.success(ProactiveRuntime.configureDialogueCadence(min))
            }
            "launchApp" -> {
                val pkg = call.argument<String>("packageName")?.trim().orEmpty()
                if (pkg.isEmpty()) {
                    result.success(false)
                } else {
                    io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.intercept.InterceptRuntime.openTarget(context, pkg)
                    result.success(true)
                }
            }
            "launchGeminiLive" -> {
                val share = call.argument<Boolean>("requestScreenShare") ?: false
                val camera = call.argument<Boolean>("requestCamera") ?: false
                val topic = call.argument<String>("topic")?.trim().orEmpty()
                ProactiveRuntime.launchGeminiLiveNow(
                    requestScreenShare = share,
                    requestCamera = camera,
                    topic = topic,
                )
                result.success(true)
            }
            "runAutoSelfCheck" -> {
                val heal = call.argument<Boolean>("heal") ?: true
                val forceEngine = call.argument<Boolean>("forceEngine") ?: false
                val source = call.argument<String>("source")?.trim().orEmpty().ifEmpty { "manual_ui" }
                Thread({
                    val out = runCatching {
                        io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.guardian.EngineKeeper.runAutoSelfCheck(
                            context,
                            source = source,
                            heal = heal,
                            forceEngine = forceEngine,
                        )
                    }.getOrElse { linkedMapOf("ok" to false, "error" to (it.message ?: "self_check_failed")) }
                    main.post { result.success(out) }
                }, "dsh-manual-selfcheck").start()
            }
            "invincibleStatus" -> result.success(InvincibleGuardStore.statusMap(context))
            "setInvincibleArmed" -> {
                val mins = (call.argument<Number>("delayMinutes")?.toInt() ?: 15).coerceIn(5, 1440)
                val out = InvincibleGuardStore.arm(context, mins)
                // Invincible 开启时顺手关闭影子测试模式，确保真锁生效
                if (LockSafety.shadow(context)) {
                    LockSafety.setShadowUnchecked(context, false)
                    LockSafety.ensureNotification(context)
                }
                result.success(out)
            }
            "requestDelayedUnlock" -> {
                val target = call.argument<String>("target").orEmpty()
                val reason = call.argument<String>("reason").orEmpty()
                val phrase = call.argument<String>("phrase").orEmpty()
                result.success(InvincibleGuardStore.requestDelayedUnlock(context, target, reason, phrase))
            }
            "cancelDelayedUnlock" -> result.success(InvincibleGuardStore.cancelDelayedUnlock(context))
            "consumeDelayedUnlock" -> {
                val target = call.argument<String>("target").orEmpty()
                val out = InvincibleGuardStore.consumeDelayedUnlock(context, target)
                LockSafety.ensureNotification(context)
                result.success(out)
            }
            "requestDeviceAdmin" -> {
                val launched = runCatching {
                    context.startActivity(DafeiyuDeviceAdminReceiver.requestActivationIntent(context))
                    true
                }.getOrDefault(false)
                result.success(launched)
            }
            "setStrictSchedule" -> {
                val enabled = call.argument<Boolean>("enabled") ?: false
                val startMin = (call.argument<Number>("startMin")?.toInt() ?: (8 * 60 + 30)).coerceIn(0, 1439)
                val endMin = (call.argument<Number>("endMin")?.toInt() ?: (12 * 60)).coerceIn(0, 1439)
                result.success(InvincibleGuardStore.setStrictSchedule(context, enabled, startMin, endMin))
            }
            "setShortVideoGuard" -> {
                ShortVideoGuard.updateConfig(
                    context,
                    enabled = call.argument<Boolean>("enabled"),
                    blockWechatFinder = call.argument<Boolean>("blockWechatFinder"),
                    blockBiliShorts = call.argument<Boolean>("blockBiliShorts"),
                    blockDouyinKuaishou = call.argument<Boolean>("blockDouyinKuaishou"),
                    blockXhsVideo = call.argument<Boolean>("blockXhsVideo"),
                )
                result.success(InvincibleGuardStore.statusMap(context))
            }
            "enqueueOfflineCapture" -> {
                val kind = call.argument<String>("kind")?.trim().orEmpty().ifEmpty { "thought" }
                val text = call.argument<String>("text")?.trim().orEmpty()
                val rawTags = call.argument<List<*>>("tags").orEmpty()
                val tags = rawTags.mapNotNull { it?.toString()?.trim()?.takeIf(String::isNotEmpty) }
                result.success(OfflineCaptureOutbox.enqueue(context, kind, text, tags))
            }
            "vaultHealth" -> {
                val health = OfflineCaptureOutbox.checkVaultHealth().toMutableMap()
                health["pendingOutbox"] = OfflineCaptureOutbox.pendingCount(context)
                result.success(health)
            }
            "flushOfflineOutbox" -> {
                val pending = OfflineCaptureOutbox.readPending(context)
                if (pending.isEmpty()) {
                    result.success(linkedMapOf("ok" to true, "flushed" to 0, "remaining" to 0))
                } else {
                    val sentIds = pending.mapNotNull { it["clientId"] as? String }.toSet()
                    ProactiveRuntime.fetchPluginRoute(
                        object : MethodChannel.Result {
                            override fun success(res: Any?) {
                                val m = res as? Map<*, *>
                                if (m?.get("ok") == true) {
                                    val remaining = OfflineCaptureOutbox.ackFlushed(context, sentIds)
                                    result.success(linkedMapOf("ok" to true, "flushed" to sentIds.size, "remaining" to remaining))
                                } else {
                                    result.success(
                                        linkedMapOf(
                                            "ok" to false,
                                            "flushed" to 0,
                                            "remaining" to pending.size,
                                            "error" to ((m?.get("error") as? String) ?: "engine_offline"),
                                        ),
                                    )
                                }
                            }

                            override fun error(errorCode: String, errorMessage: String?, errorDetails: Any?) {
                                result.success(
                                    linkedMapOf(
                                        "ok" to false,
                                        "flushed" to 0,
                                        "remaining" to pending.size,
                                        "error" to (errorMessage ?: errorCode),
                                    ),
                                )
                            }

                            override fun notImplemented() {
                                result.success(linkedMapOf("ok" to false, "flushed" to 0, "remaining" to pending.size, "error" to "not_implemented"))
                            }
                        },
                        "POST",
                        "/capture",
                        linkedMapOf("action" to "flush_outbox", "items" to pending, "timeZone" to BeijingClock.ZONE.id),
                    )
                }
            }
            else -> result.notImplemented()
        }
    }

    private fun status(): Map<String, Any?> {
        val c = ProactiveRuntime.ensure(context)
        return linkedMapOf(
            "config" to ProactiveScheduler.configMap(ProactiveRuntime.schedulerConfig()),
            "gate" to ProactiveRuntime.gate().let { g -> linkedMapOf("hold" to g.holdReason(), "surface" to g.surface()?.name) },
            "wakeMode" to io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.core.WakeMode.of(ProactiveRuntime.caps()).name,
            "alarmError" to WakeAlarm.lastError,
            "transport" to (ProactiveRuntime.agentPort != null),
            "active" to c.active()?.let(CoreCodecPublic::event),
            "queued" to c.queued().size,
            "storageError" to c.storageError,
            "recoveryIssue" to c.recoveryIssue,
            // P7: what a brand-new install still has to turn on before 大肥鱼 can speak.
            "capabilities" to capabilities(),
        )
    }

    private fun capabilities(): Map<String, Any?> {
        val nm = context.getSystemService(NotificationManager::class.java)
        val am = context.getSystemService(android.app.AlarmManager::class.java)
        val pm = context.getSystemService(PowerManager::class.java)
        val shizukuRunning = runCatching { rikka.shizuku.Shizuku.pingBinder() }.getOrDefault(false)
        val shizukuGranted = shizukuRunning && runCatching {
            rikka.shizuku.Shizuku.checkSelfPermission() == android.content.pm.PackageManager.PERMISSION_GRANTED
        }.getOrDefault(false)
        val a11yAutoHeal = runCatching {
            io.github.ccch1mneyyy.dsh_app.phone.a11y.A11yKeeper.granted(context)
        }.getOrDefault(false)
        return linkedMapOf(
            "a11y" to PhoneA11yService.isConnected(),
            "a11yAutoHeal" to a11yAutoHeal,
            "overlay" to (PhoneA11yService.isConnected() || Settings.canDrawOverlays(context)),
            "notifications" to (nm?.areNotificationsEnabled() == true),
            "exactAlarm" to (Build.VERSION.SDK_INT < 31 || am?.canScheduleExactAlarms() == true),
            "battery" to (pm?.isIgnoringBatteryOptimizations(context.packageName) == true),
            "shizukuRunning" to shizukuRunning,
            "shizuku" to shizukuGranted,
            "notificationListener" to NotificationShield.isListenerEnabled(context),
            // 2026-11-21 体检：引擎保活想不想要（他点过「停止」就是 false，之后不会自动拉起）。
            "keeper" to io.github.ccch1mneyyy.dsh_app.dafeiyu_loop.guardian.EngineKeeper.shouldKeep(context),
            "engineRunning" to runCatching {
                io.github.ccch1mneyyy.dsh_app.runtime.RuntimeController.get(context).phase ==
                    io.github.ccch1mneyyy.dsh_app.runtime.RuntimeController.Phase.RUNNING
            }.getOrDefault(false),
        )
    }

    private fun openCapability(kind: String?) {
        if (kind == "shizuku" || kind == "a11yAutoHeal") {
            val running = runCatching { rikka.shizuku.Shizuku.pingBinder() }.getOrDefault(false)
            if (running) {
                // Uses the sanctioned PhoneControl.grantSecureSettings flow:
                // if Shizuku permission is missing it asks first and automatically chains WRITE_SECURE_SETTINGS + A11yKeeper.
                Thread({
                    runCatching {
                        io.github.ccch1mneyyy.dsh_app.phone.PhoneControl.get(context).grantSecureSettings { true }
                    }
                }, "dsh-shizuku-grant").start()
                return
            }
            val launchShizuku = context.packageManager.getLaunchIntentForPackage("moe.shizuku.privileged.api")
            if (launchShizuku != null) {
                runCatching { context.startActivity(launchShizuku.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            }
            return
        }
        val intent = when (kind) {
            "a11y" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            "notificationListener" -> Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
            "overlay" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + context.packageName))
            "notifications" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            "exactAlarm" -> if (Build.VERSION.SDK_INT >= 31) {
                Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + context.packageName))
            } else {
                Intent(Settings.ACTION_SETTINGS)
            }
            "battery" -> Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            else -> return
        }
        runCatching { context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }
}
