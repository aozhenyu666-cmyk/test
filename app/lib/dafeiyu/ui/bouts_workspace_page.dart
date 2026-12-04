import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../plugins/native/native_model.dart' show NativePanel;
import '../../ui/common/app_sheet.dart' show groupTitleStyle;
import '../../ui/common/capsule_chip.dart';
import '../../ui/common/list_page_row.dart';
import '../../ui/common/overview_card.dart';
import '../../ui/common/progress_halo.dart';
import '../../ui/common/segmented_pill.dart';
import '../../ui/common/status_chip.dart';
import '../../ui/common/tile_grid.dart';
import '../../ui/plugins/native/native_panel.dart';
import '../../ui/shell/page_frame.dart';
import '../../ui/theme/app_icons.dart';
import '../../ui/theme/theme.dart';
import '../channels/loop_channel.dart';
import '../channels/proactive_state.dart';
import 'app_picker_dialog.dart';
import 'bank_manager_page.dart';
import 'bout_voice_page.dart';
import 'companion_hub_page.dart';
import 'company_war_room_page.dart';
import 'gemini_bridge_page.dart';
import 'health_page.dart';
import 'horizon_dossier_page.dart';
import 'journal_capture_page.dart';
import 'locks_balance_page.dart';
import 'plan_hub_page.dart';
import 'plan_modality_page.dart';
import 'proactive_page.dart';
import 'records_page.dart';
import 'self_os_cabinet_page.dart';
import 'strategy_horizons_page.dart';
import 'thinking_briefing_page.dart';
import 'usage_analytics_page.dart';
import 'v6_command_page.dart';
import 'wanshiming_page.dart';
import 'widgets/company_charts.dart';
import 'widgets/editorial_theme.dart';
import 'task_card.dart';
import 'today_cards.dart';
import '../../ui/common/dispose_after_route.dart';
import 'seal_page.dart';

part 'bouts_workspace_hero.dart';
part 'bouts_workspace_mainline.dart';
part 'bouts_workspace_details.dart';
part 'bouts_workspace_warroom.dart';

enum _DetailTab { queue, protocols, clock }
enum _HorizonTab { today, medium, long }

/// Today · 今日总揽工作台：
/// 首屏收拢「今日简报 + 此刻焦距（默认严格锁） + 今日主线清单（≤3项） + 6 枚高频直达入口」，
/// 并将全量队列 / 协议模板 / 内核高精度时钟与剧本/交接收纳到右上角「更多工具」菜单，兼顾清晰直觉与零能力丢失。
class BoutsWorkspacePage extends StatefulWidget {
  const BoutsWorkspacePage({
    super.key,
    this.asTab = false,
    this.channel,
    this.loopChannel,
    this.nativePanel,
    this.sessionId,
  });

  final bool asTab;
  final ProactiveChannel? channel;
  final LoopChannel? loopChannel;
  final NativePanel? nativePanel;
  final String? sessionId;

  @override
  State<BoutsWorkspacePage> createState() => _BoutsWorkspacePageState();
}

class _BoutsWorkspacePageState extends State<BoutsWorkspacePage> with WidgetsBindingObserver {
  late final ProactiveChannel _channel = widget.channel ?? ProactiveChannel();
  late final LoopChannel _loop = widget.loopChannel ?? LoopChannel();

  bool _loading = true;
  bool _busy = false;
  bool _refreshInFlight = false;
  bool _initialAuxLoaded = false;
  String? _banner;

  Map<String, dynamic> _today = const {};
  /// 今天的时间轴验收点（单独在后台读，慢了不挡局页）。
  Map<String, dynamic>? _seals;
  Map<String, dynamic> _bouts = const {};
  Map<String, dynamic> _scheduler = const {};
  Map<String, dynamic> _warRoom = const {};
  Map<String, dynamic> _invincible = const {};
  Map<String, dynamic> _dagBoard = const {};
  Map<String, dynamic> _selfOs = const {};
  Map<String, dynamic> _toolkit = const {};
  Map<String, dynamic> _vaultHealth = const {};
  int _ebbinghausDue = 0;
  ProactiveAgentSessions? _fishSessions;
  int _workspaceTab = 0;
  List<Map<String, dynamic>> _clocks = const [];
  Timer? _poller;

  // 工作台通用配置（默认开启严格锁）
  String _selectedProtocol = 'execute';
  int _selectedMinutes = 45;
  final Set<String> _selectedAllow = {'md.obsidian', 'com.tencent.mm'};
  final Map<String, String> _appLabels = {
    'md.obsidian': 'Obsidian',
    'com.tencent.mm': '微信',
    'com.google.android.apps.bard': 'Gemini',
    'com.tencent.mobileqq': 'QQ',
  };
  bool _allowDirty = false;
  final bool _strictMode = true;
  _HorizonTab _horizonTab = _HorizonTab.today;
  final _horizonCtrl = TextEditingController();
  String _energyLevel = 'normal';
  String _homeDensity = 'standard';
  static const _homeDensityPrefKey = 'dafeiyu_home_density_v1';
  String _lastConsumedDfyPlanClip = '';

  static const _fallbackPromptScripts = <Map<String, String>>[
    {
      'category': '每日安排',
      'title': '1. 一早定今日三件事（免手填排局）',
      'prompt': '帮我定今天的主线计划，不用泛泛鼓励：我今天最重要的主航道是【考公/求职】，现有时间约【3】小时。请你直接调用规划工具帮我拆成 ≤3 件今天必打掉的局，配好允许的 App，并定好晚上验收交什么。',
    },
    {
      'category': '计划模态',
      'title': '2. 带目标去视频网站看课（1m 未交转严锁）',
      'prompt': '我要开启「看网课契约」：接下来看【课程名/B站视频】共【45】分钟，用 Obsidian 做提炼。请调 plan_check_apps 检查 App 并用 plan_set_contract 立下视频提炼检查点（到点缓冲 1 分钟未验收自动严格锁）。期间别频繁打扰，看完把提炼内容发你验收。',
    },
    {
      'category': '高强度验收',
      'title': '3. 把压好的视频笔记交给你狠狠追问验收',
      'prompt': '以下是我把刚看的课程/资料压缩后的三段因果提炼：【粘贴压缩内容】。请不要走过场夸我，按统筹规划部+督办审计部模式，针对底层因果和考场/面试反例高强度追问我 2 个核心问题；答到点子上再调 plan_verify_checkpoint(aiConfirmed=true) 通过。',
    },
    {
      'category': '防骗止损',
      'title': '4. 付款 / 买课 / 闲鱼交易前红旗安检',
      'prompt': '我要决定要不要付一笔钱：【描述商品/金额/对方是否私聊先款或不退不换】。请用信息收集部 audit_decision_redflag(kind="redflag") 给我跑红旗一票否决检查，有坑直接喊停！',
    },
    {
      'category': '防偏航',
      'title': '5. 想折腾工具前做反沉没主线审计',
      'prompt': '我突然想花时间折腾【想做的工具/新配置】。先用谋划思考部 audit_decision_redflag(kind="mainline") 对齐我的考公/就业主航道，算算沉没成本——如果是借磨刀逃避正事，直接喊停并指派最小可凑合动作！',
    },
    {
      'category': '题库解锁',
      'title': '6. 把杂乱真题一键洗进锁屏题库（10题开5分）',
      'prompt': '帮我把下面这段题目清洗整理后调 bank_import_questions 导入我的锁屏解锁题库：【粘贴题目与答案】',
    },
    {
      'category': '体系沉淀',
      'title': '7. 睡前 5 分钟压一张因果卡 + 查时间账本',
      'prompt': '请调 audit_decision_redflag(kind="causal")，结合我今天干的事和踩的坑，逼着我压成「触发场景 → 底层机制 → 下次唯一行动」1 张可复用卡片，并对照今日 App 用时分布定明早第一局。',
    },
  ];

  static const _whitelistPresets = <LoopApp>[
    LoopApp('md.obsidian', 'Obsidian'),
    LoopApp('com.tencent.mm', '微信'),
    LoopApp('com.google.android.apps.bard', 'Gemini'),
    LoopApp('com.tencent.mobileqq', 'QQ'),
  ];

  static const _fallbackProtocols = <(String id, String name, String desc)>[
    ('execute', '深度执行', '严格锁定非白名单 App，专心推进既定产物'),
    ('study', '啃书/做题', '只留笔记与资料工具，切出连刷立即拉回'),
    ('design', '方案推演', '配合鲸澜思维推演，允许 Obsidian + 查证工具'),
    ('rest', '合法休息', '计时放风时段，到点自动收紧回工位'),
    ('outing', '出门办事', '仅保留地图/通讯/支付，禁刷信息流'),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(_loadHomeDensity());
    unawaited(_refresh());
    unawaited(_loadAppLabels());
    _startPoller();
  }

  Future<void> _loadHomeDensity() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getString(_homeDensityPrefKey);
      if (saved == 'minimal' || saved == 'standard' || saved == 'full') {
        _mutate(() => _homeDensity = saved!);
      }
    } catch (_) {}
  }

  Future<void> _setHomeDensity(String density) async {
    if (density != 'minimal' && density != 'standard' && density != 'full') return;
    _mutate(() => _homeDensity = density);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_homeDensityPrefKey, density);
    } catch (_) {}
  }

  Future<void> _setEnergyLevel(String level) async {
    final clean = switch (level) {
      'high' => 'high',
      'low' => 'low',
      _ => 'normal',
    };
    _mutate(() {
      _energyLevel = clean;
      _busy = true;
    });
    try {
      final res = await _channel.toolkitOp({'action': 'energy_level', 'energyLevel': clean});
      final resolved = '${res?['energyLevel'] ?? clean}';
      if (!mounted) return;
      _mutate(() {
        _energyLevel = (resolved == 'high' || resolved == 'low' || resolved == 'normal') ? resolved : clean;
        _banner = switch (_energyLevel) {
          'high' => '🔥 已切至高能档 · 调度切片与靶子池按攻坚密度供给',
          'low' => '🪫 已切至残血低电量 · 自动降为 2 分钟破冰与语锚陪伴',
          _ => '⚡ 已切至常规均衡档',
        };
      });
      await _refresh(silent: true);
    } finally {
      _mutate(() => _busy = false);
    }
  }

  Future<void> _autoCheckClipboardDfyPlan() async {
    if (!mounted) return;
    try {
      final data = await Clipboard.getData(Clipboard.kTextPlain);
      final text = data?.text?.trim() ?? '';
      if (text.isEmpty || text == _lastConsumedDfyPlanClip) return;
      if (text.contains('【DFY_PLAN】') && text.contains('【/DFY_PLAN】')) {
        _lastConsumedDfyPlanClip = text;
        await _importDfyPlan(text);
      }
    } catch (_) {}
  }

  Future<void> _exportDfyBriefAndLaunchGemini() async {
    if (_busy) return;
    _mutate(() => _busy = true);
    try {
      final res = await _channel.toolkitOp({'action': 'export_dfy_brief'});
      final briefText = '${res?['briefText'] ?? ''}'.trim();
      if (briefText.isEmpty) {
        if (mounted) _mutate(() => _banner = '打包【DFY_BRIEF】失败：请确认大肥鱼引擎在线');
        return;
      }
      await Clipboard.setData(ClipboardData(text: briefText));
      await _channel.triggerGeminiAutoLive(
        topic: 'V5 调度拆解 · 输出 【DFY_PLAN】',
        brief: briefText,
        voiceLine: '态势包已写入剪贴板，贴给 Gemini 后复制【DFY_PLAN】切回自动开轨。',
        autoClickLive: false,
      );
      if (!mounted) return;
      final hiCount = res?['hardIssueCount'] ?? 0;
      final frCount = res?['frozenCount'] ?? 0;
      _mutate(() => _banner = '✓ 已复制【DFY_BRIEF】（棘手 $hiCount · 48h冻结 $frCount），去 Gemini 发送后复制【DFY_PLAN】切回即可');
    } finally {
      _mutate(() => _busy = false);
    }
  }

  Future<void> _importDfyPlan(String rawText) async {
    if (_busy) return;
    _mutate(() => _busy = true);
    try {
      final res = await _channel.toolkitOp({'action': 'import_dfy_plan', 'rawText': rawText});
      if (!mounted) return;
      if (res?['ok'] == true) {
        final cnt = res?['importedCount'] ?? 0;
        final preMin = (res?['preSilenceMin'] as num?)?.toInt() ?? 0;
        _mutate(() => _banner = '✓ 已解析【DFY_PLAN】入轨 $cnt 块${preMin > 0 ? ' · 含 ${preMin}m 清脑黑屏准备' : ''}');
        await _refresh(silent: true);
      } else {
        _mutate(() => _banner = '${res?['error'] ?? '未识别到合法的【DFY_PLAN】协议'}');
      }
    } finally {
      _mutate(() => _busy = false);
    }
  }

  Future<void> _importDfyPlanFromClipboardButton() async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    final raw = data?.text?.trim() ?? '';
    if (raw.isEmpty) {
      if (mounted) _mutate(() => _banner = '剪贴板为空：请先在 Gemini 复制含【DFY_PLAN】的回复');
      return;
    }
    _lastConsumedDfyPlanClip = raw;
    await _importDfyPlan(raw);
  }

  Future<void> _quickAddHardIssue() async {
    final text = await MengToPromptDialog.show(
      context,
      title: '🧨 投入【现实棘手池】',
      hintText: '写1句让你卡死/不想动的现实难事，下次去 Gemini 强制先拆成 5 分钟动作...',
      maxLines: 3,
      autofocus: true,
      confirmLabel: '投入棘手池',
    );
    if (text == null || text.isEmpty) return;
    final res = await _channel.toolkitOp({'action': 'hard_issue_add', 'text': text});
    if (!mounted) return;
    _mutate(() {
      _banner = res?['ok'] == true
          ? '✓ 已入【现实棘手池】，点「打包喂Gemini」即刻拆为 5 分钟物理第一步'
          : '${res?['error'] ?? '投入失败'}';
    });
    unawaited(_refresh(silent: true));
  }

  Future<void> _startPreSilenceBlackout3m() => _startBlackoutFromToday(3, true);

  void _startPoller() {
    _poller?.cancel();
    _poller = Timer.periodic(const Duration(seconds: 25), (_) {
      if (mounted) unawaited(_refresh(silent: true));
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _startPoller();
      if (mounted) {
        unawaited(_refresh(silent: true));
        unawaited(Future.delayed(const Duration(milliseconds: 280), _autoCheckClipboardDfyPlan));
      }
    } else if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive ||
        state == AppLifecycleState.hidden ||
        state == AppLifecycleState.detached) {
      _poller?.cancel();
      _poller = null;
    }
  }

  /// 每次 setState 都跳一下：推出去的「局详情」页跟着重建，和局页永远是同一份状态。
  final ValueNotifier<int> _tick = ValueNotifier<int>(0);

  @override
  void setState(VoidCallback fn) {
    super.setState(fn);
    _tick.value++;
  }

  void _mutate(VoidCallback fn) {
    if (mounted) setState(fn);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _tick.dispose();
    _poller?.cancel();
    _horizonCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadWarRoomOnly() async {
    try {
      final r = await _channel.v6Op({'action': 'war_room'});
      if (mounted && r != null && r['ok'] == true && r['warRoom'] is Map) {
        setState(() => _warRoom = Map<String, dynamic>.from(r['warRoom'] as Map));
      }
    } catch (_) {}
  }

  Future<void> _refresh({bool silent = false}) async {
    if (silent && _refreshInFlight) return;
    _refreshInFlight = true;
    try {
      if (!silent && mounted) setState(() => _loading = true);
      final needAux = !silent || !_initialAuxLoaded;
      if (needAux) {
        unawaited(_channel.sealsOp({'action': 'list'}).then((r) {
          if (mounted && r != null && r['ok'] == true) setState(() => _seals = r);
        }).catchError((_) {}));
        unawaited(_channel.v6Op({'action': 'scheduler_overview'}).then((r) {
          if (mounted && r != null && r['ok'] == true) setState(() => _scheduler = r);
        }).catchError((_) {}));
      }
      unawaited(_channel.invincibleStatus().then((inv) {
        if (mounted && inv != null) setState(() => _invincible = inv);
      }).catchError((_) {}));
      unawaited(_channel.dagOp({'action': 'list'}).then((dag) {
        if (mounted && dag != null && dag['board'] is Map) {
          setState(() => _dagBoard = EditorialTokens.asMap(dag['board']));
        }
      }).catchError((_) {}));
      unawaited(_channel.selfOsOp({'action': 'snapshot'}).then((sos) {
        if (mounted && sos != null && sos['selfOs'] is Map) {
          setState(() => _selfOs = EditorialTokens.asMap(sos['selfOs']));
        }
      }).catchError((_) {}));
      unawaited(_channel.toolkitOp().then((tk) {
        if (mounted && tk != null && tk['ok'] == true) {
          final el = '${tk['energyLevel'] ?? ''}';
          setState(() {
            _toolkit = tk;
            if (el == 'high' || el == 'normal' || el == 'low') {
              _energyLevel = el;
            }
          });
        }
      }).catchError((_) {}));
      unawaited(_channel.vaultHealth().then((vh) {
        if (mounted && vh != null) {
          setState(() => _vaultHealth = vh);
        }
      }).catchError((_) {}));
      unawaited(_channel.ebbinghausOp({'action': 'list'}).then((eb) {
        if (mounted && eb != null && eb['ok'] == true) {
          setState(() => _ebbinghausDue = EditorialTokens.asInt(eb['dueNowCount'], 0));
        }
      }).catchError((_) {}));
      unawaited(_channel.agentSessions().then((sess) {
        if (mounted && sess.ready) {
          setState(() => _fishSessions = sess);
        }
      }).catchError((_) {}));
      if (_workspaceTab == 1) {
        unawaited(_loadWarRoomOnly());
      }
      final results = await Future.wait<Object?>([
        _channel.todayStatus().catchError((_) => null),
        _channel.boutsStatus().catchError((_) => null),
        needAux ? _channel.clockList().catchError((_) => const <Map<String, dynamic>>[]) : Future<Object?>.value(null),
      ]);
      if (needAux) _initialAuxLoaded = true;
      if (!mounted) return;
      setState(() {
        _loading = false;
        final t = results[0];
        if (t is Map<String, dynamic>) {
          _today = t;
          final defAllow = t['defaultAllow'];
          if (!_allowDirty && defAllow is List && defAllow.isNotEmpty) {
            _selectedAllow
              ..clear()
              ..addAll(defAllow.map((e) => '$e').where((s) => s.isNotEmpty));
          }
        }
        final b = results[1];
        if (b is Map<String, dynamic>) {
          _bouts = b;
          if (!silent && _banner != null && _banner!.startsWith('工作台暂未响应')) _banner = null;
        } else if (t is! Map<String, dynamic> && !silent) {
          _banner = '工作台暂未响应，下拉刷新重试或点击右上角查看诊断';
        }
        final c = results[2];
        if (c is List<Map<String, dynamic>>) _clocks = c;
      });
    } finally {
      _refreshInFlight = false;
    }
  }

  Map<String, dynamic>? get _runningBout {
    final r = _today['running'] ?? _bouts['running'] ?? _bouts['current'];
    if (r is Map<String, dynamic>) return r;
    if (r is Map) return Map<String, dynamic>.from(r);
    return null;
  }

  List<Map<String, dynamic>> get _fullQueue {
    final raw = _bouts['queue'] ?? _bouts['queued'];
    if (raw is! List) return const [];
    return [for (final e in raw) if (e is Map) Map<String, dynamic>.from(e)];
  }

  List<Map<String, dynamic>> get _todayTasks {
    final raw = _today['tasks'];
    if (raw is List && raw.isNotEmpty) {
      return [for (final e in raw.take(3)) if (e is Map) Map<String, dynamic>.from(e)];
    }
    return _fullQueue.take(3).toList();
  }

  /// 手机上读不到名字时的兜底（他常用的这几个），别让包名直接露在界面上。
  static const Map<String, String> _knownLabels = {
    'com.fenbi.android.servant': '粉笔',
    'com.baidu.netdisk': '百度网盘',
    'com.hpbr.bosszhipin': 'BOSS 直聘',
    'com.quark.browser': '夸克',
    'com.android.chrome': 'Chrome',
    'com.openai.chatgpt': 'ChatGPT',
    'com.anthropic.claude': 'Claude',
    'moe.nb4a': 'NekoBox',
  };

  String _labelOf(String pkg) {
    final known = _appLabels[pkg] ?? _knownLabels[pkg];
    if (known != null) return known;
    for (final p in _whitelistPresets) {
      if (p.package == pkg) return p.label;
    }
    return pkg;
  }

  /// 进页面读一次手机上装的 App 名字，放行列表就显示「粉笔」而不是包名。
  Future<void> _loadAppLabels() async {
    final apps = await _loop.apps();
    if (!mounted || apps.isEmpty) return;
    setState(() {
      for (final a in apps) {
        if (a.label.trim().isNotEmpty && a.label != a.package) _appLabels.putIfAbsent(a.package, () => a.label);
      }
    });
  }

  String _formatCountdown(num? wallMs) {
    if (wallMs == null || wallMs <= 0) return '--';
    final diffSec = ((wallMs.toInt() - DateTime.now().millisecondsSinceEpoch) / 1000).round();
    if (diffSec <= 0) return '即将触发';
    if (diffSec < 60) return '${diffSec}s 后';
    final mins = diffSec ~/ 60;
    if (mins < 60) return '${mins}m 后';
    return '${mins ~/ 60}h${mins % 60}m 后';
  }

  Future<void> _sendBoutCommand(Map<String, Object?> body, {String? toast}) async {
    setState(() {
      _busy = true;
      _banner = null;
    });
    final res = await _channel.boutsCommand(body);
    final ok = res != null && res['ok'] != false;
    if (ok) {
      unawaited(_channel.tickNow().catchError((_) => false));
    }
    await _refresh(silent: true);
    if (!mounted) return;
    setState(() {
      _busy = false;
      _banner = ok
          ? (toast ?? '${res['say'] ?? res['toast'] ?? res['text'] ?? '已执行'}')
          : '操作未成功：${res?['error'] ?? res?['toast'] ?? res?['say'] ?? '引擎暂未就绪'}';
    });
  }

  Future<int?> _pickCustomMinutesDialog({
    required String title,
    int initialMinutes = 45,
    bool showPresets = false,
  }) async {
    final ctrl = TextEditingController(text: '$initialMinutes');
    var selected = initialMinutes.clamp(10, 360);
    String? error;
    final picked = await showDialog<int>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          key: const ValueKey('bout-duration-dialog'),
          title: Text(title),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (showPresets) ...[
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final m in const [25, 45, 90])
                      ChoiceChip(
                        label: Text('${m}m'),
                        selected: selected == m,
                        onSelected: (_) {
                          ctrl.text = '$m';
                          setLocal(() {
                            selected = m;
                            error = null;
                          });
                        },
                      ),
                  ],
                ),
                const SizedBox(height: 12),
              ],
              TextField(
                key: const ValueKey('bout-duration-custom-input'),
                controller: ctrl,
                keyboardType: TextInputType.number,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                decoration: const InputDecoration(
                  labelText: '自定义时长（10–360 分钟）',
                  suffixText: '分钟',
                ),
                onChanged: (raw) {
                  final v = int.tryParse(raw.trim());
                  if (v != null) selected = v;
                  if (error != null) setLocal(() => error = null);
                },
              ),
              if (error != null) ...[
                const SizedBox(height: 6),
                Text(error!, style: TextStyle(color: Theme.of(ctx).colorScheme.error, fontSize: 12)),
              ],
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('取消')),
            FilledButton(
              key: const ValueKey('bout-duration-confirm'),
              onPressed: () {
                final v = int.tryParse(ctrl.text.trim()) ?? selected;
                if (v < 10 || v > 360) {
                  setLocal(() => error = '时长需在 10–360 分钟之间');
                  return;
                }
                Navigator.of(ctx).pop(v);
              },
              child: const Text('确定'),
            ),
          ],
        ),
      ),
    );
    disposeAfterRoute(ctrl);
    return picked;
  }

  Future<void> _upgradeToStrictWithDuration() async {
    final mins = await _pickCustomMinutesDialog(
      title: '选择严格锁时长',
      initialMinutes: _selectedMinutes,
      showPresets: true,
    );
    if (mins == null || !mounted) return;
    setState(() => _selectedMinutes = mins);
    await _sendBoutCommand(
      {'action': 'strict', 'minutes': mins},
      toast: '已升级为严格锁模式（$mins 分钟）',
    );
  }

  Future<void> _startNowActionTask(Map<String, dynamic> task, {required bool isDag}) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      if (isDag) {
        final tid = '${task['id'] ?? ''}';
        final mins = EditorialTokens.asInt(task['leaseMinutes'], 20);
        final res = await _channel.dagOp({'action': 'start_step_lease', 'taskId': tid, 'leaseMinutes': mins});
        await _refresh(silent: true);
        if (!mounted) return;
        setState(() {
          _banner = res != null && res['ok'] == true
              ? '▶ 已启动单轨白名单推进：「${task['title'] ?? '下一步'}」（${mins}m）'
              : '启动失败：${res?['error'] ?? '引擎未就绪'}';
        });
      } else {
        await _sendBoutCommand({
          'action': 'open',
          if ('${task['id'] ?? ''}'.isNotEmpty) 'id': task['id'],
          'protocolId': task['protocolId'] ?? 'execute',
          'title': '${task['title'] ?? '专注推进'}',
          'strict': true,
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _microBreakTask(String taskId, String title) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final res = await _channel.toolkitOp({
        'action': 'micro_step_breaker',
        if (taskId.isNotEmpty) 'taskId': taskId,
        if (title.isNotEmpty) 'title': title,
      });
      await _refresh(silent: true);
      if (!mounted) return;
      final st = EditorialTokens.asMap(res?['starterTask']);
      setState(() {
        _banner = res != null && res['ok'] == true
            ? '⚡ 已拆成 2 分钟最小物理动作：「${st['title'] ?? '立即起步'}」'
            : '拆解失败：${res?['error'] ?? '引擎暂未就绪'}';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _generateMorningSchedule() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final res = await _channel.toolkitOp({'action': 'morning_boot_brief', 'applyToDag': true});
      await _refresh(silent: true);
      if (!mounted) return;
      setState(() {
        _banner = res != null && res['ok'] == true
            ? '☀️ 已生成今日主线前 2 步：${res['headline'] ?? ''}'
            : '生成排程失败：${res?['error'] ?? '请先检查引擎状态'}';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openToolkitSheet() async {
    const fallbackCaps = <Map<String, String>>[
      {'id': 'morning_boot_brief', 'title': '1. 晨间强制开机简报与排程', 'category': '调度', 'desc': '一键生成今日前 2 步并写入推进轨道'},
      {'id': 'micro_step_breaker', 'title': '2. 卡壳破冰 2 分钟拆解器', 'category': '破冰', 'desc': '把卡住任务自动拆成 2m 最小物理起步'},
      {'id': 'energy_chronotype_map', 'title': '3. 精力-产出热力与逃逸窗预警', 'category': '节律', 'desc': '查看黄金产出时段与高危电脑沉迷时段'},
      {'id': 'feynman_micro_drill', 'title': '4. 费曼追问抽查 & FSRS 复习', 'category': '精进', 'desc': '抽考核心错因卡片并按记忆遗忘曲线排程'},
      {'id': 'anti_drift_redflag_check', 'title': '5. 反漂移与沉没成本红旗快检', 'category': '风控', 'desc': '买课/折腾工具前对主航道跑一票否决安检'},
      {'id': 'context_checklist_runner', 'title': '6. 四大现实场景核查清单', 'category': '实操', 'desc': '导入家人住院转院/晚间电脑断电/报考核查清单'},
      {'id': 'habit_streak_shield', 'title': '7. 微习惯与残血保火种连击', 'category': '习惯', 'desc': '在低精力状态用 2 分钟微动作维持不断档'},
      {'id': 'life_risk_defuser', 'title': '8. 第 9 部门现实风控拆弹台', 'category': '拆弹', 'desc': '前往个人内阁扫描重大现实隐雷并建轨道'},
      {'id': 'inspiration_triage_inbox', 'title': '9. 杂念中转匣分拣清理台', 'category': '减噪', 'desc': '查看或录入专注中记下的零散想法'},
      {'id': 'nightly_auto_review', 'title': '10. 晚间自动复盘与明日锚点', 'category': '沉淀', 'desc': '一键归档今日实打实过关成果并预装明早第一步'},
      {'id': 'deadline_backwards_planner', 'title': '11. 硬死线自动倒推每日配额', 'category': '全局', 'desc': '按考试/重要截止日计算每日最低推进分钟数'},
    ];
    final remoteCaps = EditorialTokens.asListOfMaps(_toolkit['capabilities']);
    final caps = remoteCaps.isNotEmpty ? remoteCaps : fallbackCaps;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: EditorialTokens.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22))),
      builder: (ctx) => DraggableScrollableSheet(
        initialChildSize: 0.72,
        maxChildSize: 0.92,
        minChildSize: 0.45,
        expand: false,
        builder: (ctx, sc) => Column(
          children: [
            const Padding(
              padding: EdgeInsets.fromLTRB(18, 12, 18, 8),
              child: SheetDragHandle(eyebrow: '12 CAPABILITIES · 两条鱼直调能力库', title: '每日自我提升与调度工具箱'),
            ),
            Expanded(
              child: ListView.separated(
                controller: sc,
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                itemCount: caps.length,
                separatorBuilder: (_, _) => const SizedBox(height: 8),
                itemBuilder: (_, i) {
                  final c = caps[i];
                  final id = '${c['id'] ?? ''}';
                  return MengToGlassCard(
                    padding: const EdgeInsets.all(14),
                    onTap: () {
                      Navigator.of(ctx).pop();
                      unawaited(_runToolkitAction(id));
                    },
                    child: Row(
                      children: [
                        MonoTag(text: '${c['category'] ?? '工具'}'),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('${c['title'] ?? id}', style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800, color: EditorialTokens.ink)),
                              const SizedBox(height: 3),
                              Text('${c['desc'] ?? ''}', style: const TextStyle(fontSize: 13.5, color: EditorialTokens.inkMuted)),
                            ],
                          ),
                        ),
                        const Icon(AppIcons.forward, size: 18, color: EditorialTokens.inkSubtle),
                      ],
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _runToolkitAction(String id) async {
    switch (id) {
      case 'controlled_holiday_valve':
        if (mounted) {
          setState(() => _banner = '快捷临时放假已下线：请向「🐋 大鱼·鲸澜」申请单 App 定向限时通行证');
        }
      case 'life_risk_defuser':
      case 'habit_streak_shield':
        await SelfOsCabinetPage.open(context, channel: _channel, initialTab: id == 'life_risk_defuser' ? 1 : 0);
        if (mounted) unawaited(_refresh(silent: true));
      case 'morning_boot_brief':
        await _generateMorningSchedule();
      case 'micro_step_breaker':
        await _microBreakTask('', '卡壳破冰起步');
      case 'anti_drift_redflag_check':
        final topic = await MengToPromptDialog.show(
          context,
          title: '红旗一票否决快检',
          hintText: '写你要不要买的课、想折腾的新工具或临时起意…',
          confirmLabel: '跑安检',
        );
        if (topic == null || topic.trim().isEmpty || !mounted) return;
        final res = await _channel.toolkitOp({'action': 'anti_drift_redflag_check', 'topic': topic.trim(), 'unrelatedToMainline': true});
        final chk = EditorialTokens.asMap(res?['check']);
        if (!mounted) return;
        setState(() => _banner = '红旗结论 [${chk['verdict'] ?? 'GO'}]：${chk['actionAdvice'] ?? res?['error'] ?? ''}');
      case 'context_checklist_runner':
        final res = await _channel.toolkitOp({'action': 'context_checklist_runner', 'templateId': 'tpl-medical-triage', 'importToSelfOs': true});
        if (!mounted) return;
        setState(() => _banner = res != null && res['ok'] == true ? '✓ 已把「突发核查清单」导入个人内阁，随时勾选' : '导入失败');
      case 'nightly_auto_review':
        final refl = await MengToPromptDialog.show(context, title: '晚间 3 分钟自动复盘', hintText: '写一句今天唯一做成或踩坑的地方…', confirmLabel: '归档并锁定明早第一步');
        if (refl == null || !mounted) return;
        final res = await _channel.toolkitOp({'action': 'nightly_auto_review', 'reflection': refl.trim()});
        await _refresh(silent: true);
        if (!mounted) return;
        setState(() => _banner = '${res?['journalText'] ?? '晚间复盘已归档'}');
      case 'inspiration_triage_inbox':
        await _throwInspirationFromHome('');
      default:
        final res = await _channel.toolkitOp({'action': id});
        if (!mounted) return;
        final msg = switch (id) {
          'energy_chronotype_map' => '${EditorialTokens.asMap(res?['chronotype'])['recommendation'] ?? '已分析精力曲线'}',
          'deadline_backwards_planner' => '${res?['summary'] ?? '已倒推硬死线配额'}',
          'feynman_micro_drill' => '待复习费曼卡：${EditorialTokens.asMap(res?['card'])['topic'] ?? '暂无到期卡片'}',
          _ => res?['ok'] == true ? '✓ 已执行 $id' : '${res?['error'] ?? '执行完成'}',
        };
        setState(() => _banner = msg);
    }
  }

  Future<void> _pickRunningAllowApps(List<String> currentAllow) async {
    final picked = await showInstalledAppsPicker(
      context,
      title: '动态调整本局放行白名单',
      loop: _loop,
      presets: _whitelistPresets,
      presetsLabel: '常用工具 / 沟通应用快捷勾选',
      initialSelected: currentAllow,
      allowEmpty: false,
      emptyError: '本局白名单至少保留一个应用',
      confirmLabel: '确认',
    );
    if (picked == null || !mounted) return;
    for (final a in picked) {
      _appLabels[a.package] = a.label;
    }
    final pkgs = picked.map((e) => e.package).toList();
    setState(() {
      _allowDirty = true;
      _selectedAllow
        ..clear()
        ..addAll(pkgs);
    });
    await _sendBoutCommand(
      {'action': 'allow', 'allow': pkgs},
      toast: '本局白名单已更新为 ${picked.length} 个应用',
    );
  }

  Future<void> _addQuickTask() async {
    final ctrl = TextEditingController();
    var mins = 45;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('加入今日主线清单'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: ctrl,
                autofocus: true,
                decoration: const InputDecoration(
                  labelText: '要推进什么？（一句话）',
                  hintText: '例如：写完架构评审文档',
                ),
                onSubmitted: (_) => Navigator.of(ctx).pop(true),
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                children: [
                  for (final m in const [25, 45, 60, 90])
                    ChoiceChip(
                      label: Text('${m}m'),
                      selected: mins == m,
                      onSelected: (_) => setLocal(() => mins = m),
                    ),
                ],
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
            FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('加入主线')),
          ],
        ),
      ),
    );
    final title = ctrl.text.trim();
    disposeAfterRoute(ctrl);
    if (confirmed != true || title.isEmpty || !mounted) return;
    setState(() => _busy = true);
    final allow = _selectedAllow.isEmpty ? const ['md.obsidian', 'com.tencent.mm'] : _selectedAllow.toList();
    final res = await _channel.todayTask(action: 'add', title: title, minutes: mins, allow: allow);
    await _refresh(silent: true);
    if (!mounted) return;
    setState(() {
      _busy = false;
      _banner = res != null && res['ok'] == true ? '${res['text'] ?? '已加入主线：$title'}' : '添加失败：${res?['text'] ?? '引擎暂未就绪'}';
    });
  }


  Future<void> _copyHandoff() async {
    setState(() => _busy = true);
    final res = await _channel.handoffPacket();
    if (!mounted) return;
    final md = '${res?['markdown'] ?? ''}'.trim();
    setState(() => _busy = false);
    if (md.isEmpty) {
      setState(() => _banner = '交接上下文暂未生成，请确认引擎已就绪');
      return;
    }
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('跨 AI 交接上下文预览'),
        content: SizedBox(
          width: 420,
          child: SingleChildScrollView(child: SelectableText(md, style: Theme.of(ctx).textTheme.bodySmall)),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('关闭')),
          FilledButton.icon(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: md));
              if (ctx.mounted) Navigator.of(ctx).pop();
              if (mounted) setState(() => _banner = '✓ 已复制跨 AI 交接上下文到剪贴板');
            },
            icon: const Icon(AppIcons.copy, size: 16),
            label: const Text('一键复制'),
          ),
        ],
      ),
    );
  }

  Future<void> _rollDice() async {
    if (_busy) return;
    setState(() => _busy = true);
    var shouldOpenFlaw = false;
    try {
      final v6Res = await _channel.v6Op({'action': 'nine_grid_roll', 'autoArm': true});
      if (v6Res != null && v6Res['ok'] == true && mounted) {
        final roll = v6Res['roll'] is Map ? Map<String, dynamic>.from(v6Res['roll'] as Map) : const <String, dynamic>{};
        final tile = roll['tile'] is Map ? Map<String, dynamic>.from(roll['tile'] as Map) : const <String, dynamic>{};
        final tileTitle = '${tile['title'] ?? '随机切片'}';
        final diceFace = roll['diceFace'] ?? 1;
        final diceName = '${roll['diceName'] ?? ''}';
        final recAction = '${roll['recommendedAction'] ?? 'cadence_5m'}';
        final brief = '${roll['brief'] ?? ''}';
        final armed = v6Res['cadenceArmed'] == true;
        if (recAction == 'live_dice') {
          unawaited(_channel.triggerGeminiAutoLive(
            topic: tileTitle,
            brief: brief,
            voiceLine: '九宫格抽中$tileTitle，用骰$diceFace$diceName 直接开答',
            autoClickLive: true,
          ));
          setState(() {
            _banner = '🎲 九宫格×骰$diceFace($diceName) 抽中「$tileTitle」→ 已拉起 Gemini Live';
          });
          return;
        }
        shouldOpenFlaw = recAction == 'flaw_spot';
        await _refresh(silent: true);
        if (!mounted) return;
        setState(() {
          _banner = shouldOpenFlaw
              ? '🎲 九宫格×骰$diceFace($diceName) 抽中残局挑刺「$tileTitle」'
              : (armed
                  ? '🎲 九宫格×骰$diceFace($diceName) 已落子「$tileTitle」并自动开启 5m 严验收（P4→P3 锁生效）'
                  : '🎲 九宫格×骰$diceFace($diceName) 已抽中「$tileTitle」');
        });
        return;
      }
      final res = await _channel.rollDiceNow();
      if (!mounted) return;
      final d = res?['dice'];
      final n = res?['name'] ?? '';
      final a = res?['ask'] ?? '';
      setState(() {
        _banner = d != null ? '🎲 骰$d · $n：$a' : '已唤醒六骰思维微干预浮窗';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
      if (shouldOpenFlaw && mounted) {
        unawaited(() async {
          final passBanner = await showV6FlawSpotDialog(context, _channel);
          if (passBanner != null && mounted) {
            await _refresh(silent: true);
            if (mounted) setState(() => _banner = passBanner);
          }
        }());
      }
    }
  }

  Future<void> _controlClock(String id, String op) async {
    setState(() => _busy = true);
    await _channel.clockControl(id, op);
    await _refresh(silent: true);
    if (!mounted) return;
    setState(() {
      _busy = false;
      _banner = '时钟任务已更新（$op）';
    });
  }



  List<(String id, String name, String desc)> get _resolvedProtocols {
    final raw = _bouts['protocols'];
    if (raw is List && raw.isNotEmpty) {
      return [
        for (final p in raw)
          if (p is Map)
            ('${p['id'] ?? 'custom'}', '${p['name'] ?? p['id'] ?? '协议'}', '${p['desc'] ?? p['summary'] ?? ''}')
      ];
    }
    return _fallbackProtocols;
  }

  String _resolveBoutSealTitle(Map<String, dynamic> cur) {
    final direct = '${cur['sealTitle'] ?? ''}'.trim();
    if (direct.isNotEmpty) return direct;
    final sealId = '${cur['sealId'] ?? ''}'.trim();
    if (sealId.isEmpty) return '';
    final items = _seals?['items'];
    if (items is List) {
      for (final raw in items) {
        if (raw is Map && '${raw['id'] ?? ''}'.trim() == sealId) {
          final title = '${raw['title'] ?? ''}'.trim();
          if (title.isNotEmpty) return title;
        }
      }
    }
    return '';
  }

  double? _runningProgress(Map<String, dynamic> cur) {
    final endsAt = cur['until'] as num? ?? cur['endsAt'] as num?;
    if (endsAt == null) return null;
    final now = DateTime.now().millisecondsSinceEpoch;
    final left = (endsAt.toDouble() - now).clamp(0.0, 24 * 3600000.0);
    final startedAt = cur['startedAt'] as num? ?? cur['at'] as num?;
    if (startedAt != null && endsAt > startedAt) {
      final total = (endsAt.toDouble() - startedAt.toDouble()).clamp(60000.0, 24 * 3600000.0);
      return (1.0 - left / total).clamp(0.05, 1.0);
    }
    final budgetMin = (cur['minutes'] as num? ?? cur['budget'] as num?)?.toDouble();
    final total = ((budgetMin ?? _selectedMinutes.toDouble()) * 60000.0).clamp(60000.0, 24 * 3600000.0);
    return (1.0 - (left / total).clamp(0.0, 1.0)).clamp(0.05, 1.0);
  }











  Future<void> _launchPartnerGeminiFromToday() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final res = await _channel.v6Op({'action': 'partner_gemini_handoff'});
      final prompt = '${res?['prompt'] ?? ''}'.trim();
      final topic = '${res?['topic'] ?? '信息收集与机制思考'}'.trim();
      if (prompt.isNotEmpty) {
        await Clipboard.setData(ClipboardData(text: prompt));
        await _channel.triggerGeminiAutoLive(
          topic: topic,
          brief: prompt,
          voiceLine: '带好这 1 条思考靶子去跟 Gemini 剥机制，聊完复制伙伴沉淀回来。',
          autoClickLive: false,
        );
      }
      if (!mounted) return;
      setState(() {
        _banner = prompt.isNotEmpty
            ? '✓ 已带靶子去 Gemini 伙伴共脑（防复读记忆已排除旧念叨，聊完复制【伙伴沉淀】回来一键收回）'
            : '拉取伙伴共脑交接失败';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _launchUntangleGeminiFromToday() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final res = await _channel.v6Op({'action': 'untangle_handoff'});
      final prompt = '${res?['prompt'] ?? ''}'.trim();
      final topic = '${res?['topic'] ?? '混乱脱困 · 90秒定起手'}'.trim();
      if (prompt.isNotEmpty) {
        await Clipboard.setData(ClipboardData(text: prompt));
        await _channel.triggerGeminiAutoLive(
          topic: topic,
          brief: prompt,
          voiceLine: '90秒脱困交接已装好：直接选 A 或 B，退出 Gemini 会自动起 5 分钟局。',
          autoClickLive: false,
        );
      }
      if (!mounted) return;
      setState(() {
        _banner = prompt.isNotEmpty
            ? '✓ 已进入 90 秒脱困协议（退出 Gemini 自动收回【脱困落地】并起 5m 局）'
            : '拉取脱困交接失败';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _startBlackoutFromToday(int minutes, bool allowGemini) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final res = await _channel.v6Op({
        'action': 'blackout_start',
        'minutes': minutes,
        'allowGemini': allowGemini,
      });
      await _refresh();
      if (!mounted) return;
      final bo = res?['blackout'] is Map ? Map<String, dynamic>.from(res!['blackout'] as Map) : const <String, dynamic>{};
      final rem = (bo['remainingMin'] as num?)?.toInt() ?? minutes;
      setState(() {
        _banner = res?['ok'] == true
            ? '🔒 已启动强制禁机 ${rem}m（${allowGemini ? '仅留 Gemini 脱困' : '考场纯禁机模式 · 不可绕过'}）'
            : '启动强制禁机失败';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _showBlackoutPickerFromToday() async {
    final picked = await showModalBottomSheet<(int, bool)>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text('启动绝对禁机（P1.1 · 期间不可缩短、不可刷题或花余额绕过）', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              const SizedBox(height: 10),
              FilledButton.icon(
                onPressed: () => Navigator.pop(ctx, (40, false)),
                icon: const Icon(AppIcons.lock),
                label: const Text('考场纯禁机 40m（全面禁用手机）'),
              ),
              const SizedBox(height: 8),
              FilledButton.tonalIcon(
                onPressed: () => Navigator.pop(ctx, (40, true)),
                icon: const Icon(AppIcons.askAi),
                label: const Text('禁机 40m（仅留 Gemini 脱困）'),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: () => Navigator.pop(ctx, (60, false)),
                icon: const Icon(AppIcons.lock),
                label: const Text('深水考场纯禁机 60m（全面禁用手机）'),
              ),
            ],
          ),
        ),
      ),
    );
    if (picked != null && mounted) {
      await _startBlackoutFromToday(picked.$1, picked.$2);
    }
  }

  Future<void> _ingestDistillFromToday() async {
    if (_busy) return;
    final data = await Clipboard.getData('text/plain');
    final clipText = data?.text?.trim() ?? '';
    if (clipText.isEmpty) {
      if (!mounted) return;
      setState(() => _banner = '剪贴板为空：先在 Gemini 复制【伙伴沉淀】或【今日契约】');
      return;
    }
    setState(() => _busy = true);
    try {
      final res = await _channel.v6Op({'action': 'pool_ingest', 'text': clipText, 'source': 'gemini'});
      await _refresh(silent: true);
      if (!mounted) return;
      setState(() {
        if (res?['kind'] == 'partner_distill') {
          _banner = '✓ 已收回【伙伴沉淀】写入长期记忆与 Obsidian 收件箱（过量压力已重置）';
        } else if (res?['kind'] == 'contract') {
          _banner = '✓ 已从剪贴板吸纳【今日契约】并武装验收锁';
        } else if (res?['ok'] == true) {
          _banner = '✓ 已收回知识切片 ${res?['addedCount'] ?? 1} 条入库';
        } else {
          _banner = '未识别到可入库新内容（${res?['error'] ?? '可能已存在'}）';
        }
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget? _buildProactiveRiskAlertStrip() {
    final risks = EditorialTokens.asListOfMaps(EditorialTokens.asMap(_selfOs['lifeRiskDesk'])['risks']);
    final unresolved = risks.where((r) => '${r['linkedFolderId'] ?? ''}'.trim().isEmpty).toList();
    if (unresolved.isEmpty) return null;
    final top = unresolved.first;
    final loss = EditorialTokens.asInt(top['estimatedLossYuan']);

    return MengToGlassCard(
      key: const ValueKey('today-risk-alert-strip'),
      highlighted: true,
      accent: EditorialTokens.crimson,
      leftAccentColor: EditorialTokens.crimson,
      radius: 14,
      padding: const EdgeInsets.fromLTRB(12, 10, 10, 10),
      elevation: MengToElevation.sm,
      onTap: () => unawaited(SelfOsCabinetPage.open(context, channel: _channel, initialTab: 1).then((_) => _refresh(silent: true))),
      child: Row(
        children: [
          const StatusPulseDot(color: EditorialTokens.crimson, active: true),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'DEPT 09 // 主动防拖延拆弹（${unresolved.length} 项未入轨）',
                  style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.crimson, fontSize: 9.5, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 2),
                Text(
                  '${top['title'] ?? ''}${loss > 0 ? ' · 潜在损失 ¥$loss' : ''}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: EditorialTokens.ink, fontSize: 12.5, fontWeight: FontWeight.w700),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: EditorialTokens.crimson,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              minimumSize: const Size(0, 30),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
            ),
            onPressed: () => unawaited(SelfOsCabinetPage.open(context, channel: _channel, initialTab: 1).then((_) => _refresh(silent: true))),
            child: const Text('去拆弹', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
  }

  Future<void> _throwInspirationFromHome(String activeTaskId) async {
    final text = await MengToPromptDialog.show(
      context,
      title: '1 秒杂念中转匣（绝不切出当下）',
      hintText: '突然想起来的事先丢进来，收工再部署...',
      maxLines: 3,
      autofocus: true,
      confirmLabel: '暂存',
    );
    if (text != null && text.isNotEmpty) {
      await _channel.dagOp({'action': 'inspirations_add', 'text': text, 'sourceTaskId': activeTaskId});
      if (!mounted) return;
      setState(() => _banner = '已暂存进舒时杂念中转匣，继续当前一棒');
      unawaited(_refresh(silent: true));
    }
  }

  Widget _buildSchedulerCockpitCard(DshColors colors) {
    final nextAct = _scheduler['nextAction'] is Map
        ? Map<String, dynamic>.from(_scheduler['nextAction'] as Map)
        : const <String, dynamic>{};
    final ctx = _scheduler['context'] is Map
        ? Map<String, dynamic>.from(_scheduler['context'] as Map)
        : const <String, dynamic>{};
    final horizons = _scheduler['horizons'] is Map
        ? Map<String, dynamic>.from(_scheduler['horizons'] as Map)
        : const <String, dynamic>{};
    final overdose = _today['overdose'] is Map
        ? Map<String, dynamic>.from(_today['overdose'] as Map)
        : const <String, dynamic>{};
    final blackout = _today['blackout'] is Map
        ? Map<String, dynamic>.from(_today['blackout'] as Map)
        : const <String, dynamic>{};
    final chaos = _today['chaos'] is Map
        ? Map<String, dynamic>.from(_today['chaos'] as Map)
        : const <String, dynamic>{};
    final boActive = blackout['active'] == true;
    final boRem = (blackout['remainingMin'] as num?)?.toInt() ?? 0;
    final boAllowGem = blackout['allowGemini'] == true;
    final chaosActive = chaos['chaotic'] == true;
    final chaosSummary = '${chaos['summary'] ?? ''}'.trim();
    final contMin = (overdose['continuousMin'] as num?)?.toInt() ?? 0;
    final contCap = ((overdose['continuousCap'] as num?)?.toInt() ?? 25).clamp(1, 1440);
    final dailyMin = (overdose['dailyMin'] as num?)?.toInt() ?? 0;
    final dailyCap = ((overdose['dailyCap'] as num?)?.toInt() ?? 120).clamp(1, 1440);
    final severity = '${overdose['severity'] ?? 'ok'}';
    final overdoseEnabled = overdose['enabled'] != false;
    final microList = _scheduler['microRoutines'] is List ? _scheduler['microRoutines'] as List : const [];
    final dailyList = _scheduler['dailyBlocks'] is List ? _scheduler['dailyBlocks'] as List : const [];
    final matchedRules = _scheduler['matchedRules'] is List ? _scheduler['matchedRules'] as List : const [];
    final longCount = ((horizons['longCount'] as num?)?.toInt() ?? 0) + ((horizons['mediumCount'] as num?)?.toInt() ?? 0);
    final microDone = (ctx['completedMicroCount'] as num?)?.toInt() ?? 0;
    final microTotal = microList.length;
    final title = boActive
        ? (boAllowGem ? '强制禁机 P1.1 · 仅留 Gemini（剩 ${boRem}m）' : '绝对禁机 P1.1 · 考场模式（剩 ${boRem}m）')
        : '${nextAct['title'] ?? '统一灵活调度核 · 一眼总览'}';
    final reason = boActive
        ? '${blackout['reason'] ?? '禁机进行中 · 无需判断，放下手机专注现实'}'
        : (chaosActive && chaosSummary.isNotEmpty ? chaosSummary : '${nextAct['reason'] ?? ''}'.trim());
    final pulse = '长线 $longCount · 今日 ${dailyList.length} 块 · 内务 $microDone/$microTotal · 规则 ${matchedRules.length} 命中';

    final (odTone, odLabel) = boActive
        ? (StatusTone.error, '硬禁机 剩 ${boRem}m')
        : chaosActive
            ? (StatusTone.warn, '切屏混乱 · 建议脱困')
            : !overdoseEnabled
                ? (StatusTone.idle, '过量守卫关闭')
                : switch (severity) {
                    'daily_overdose' || 'continuous_overdose' => (StatusTone.error, '已过量严控'),
                    'warning' => (StatusTone.warn, '临近过量'),
                    _ => (StatusTone.ok, '过量守卫在线'),
                  };
    final contRatio = (contMin / contCap).clamp(0.0, 1.0);
    final dailyRatio = (dailyMin / dailyCap).clamp(0.0, 1.0);
    final contColor = contRatio >= 1.0 ? colors.danger : (contRatio >= 0.75 ? colors.warning : colors.success);
    final dailyColor = dailyRatio >= 1.0 ? colors.danger : (dailyRatio >= 0.75 ? colors.warning : colors.info);

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: OverviewCard(
        key: const ValueKey('today-scheduler-cockpit-card'),
        leading: const OverviewGlyph(AppIcons.planMode, tint: 2),
        title: Text(title),
        subtitle: Text(reason.isNotEmpty ? '$reason\n$pulse' : pulse, maxLines: 2, overflow: TextOverflow.ellipsis),
        trailing: StatusChip(
          tone: (boActive || chaosActive || overdoseEnabled) ? odTone : (matchedRules.isNotEmpty ? StatusTone.warn : StatusTone.ok),
          label: (boActive || chaosActive || overdoseEnabled) ? odLabel : '调度核',
        ),
        onTap: () => unawaited(V6CommandPage.open(context, channel: _channel, initialTab: V6CommandTab.scheduler)),
        footer: Padding(
          padding: const EdgeInsets.only(left: OverviewCard.inset),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('本次连续用机 $contMin/${contCap}m', style: TextStyle(fontSize: 11.5, color: colors.textTertiary)),
                        const SizedBox(height: 3),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(4),
                          child: LinearProgressIndicator(
                            value: contRatio,
                            minHeight: 5,
                            color: contColor,
                            backgroundColor: contColor.withValues(alpha: 0.16),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('今日非正事 $dailyMin/${dailyCap}m', style: TextStyle(fontSize: 11.5, color: colors.textTertiary)),
                        const SizedBox(height: 3),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(4),
                          child: LinearProgressIndicator(
                            value: dailyRatio,
                            minHeight: 5,
                            color: dailyColor,
                            backgroundColor: dailyColor.withValues(alpha: 0.16),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  FilledButton.icon(
                    key: const ValueKey('today-untangle-btn'),
                    onPressed: _busy ? null : () => unawaited(_launchUntangleGeminiFromToday()),
                    icon: const Icon(AppIcons.warning, size: 16),
                    label: const Text('我乱了·脱困'),
                  ),
                  FilledButton.tonalIcon(
                    key: const ValueKey('today-partner-coop-btn'),
                    onPressed: _busy ? null : () => unawaited(_launchPartnerGeminiFromToday()),
                    icon: const Icon(AppIcons.askAi, size: 16),
                    label: const Text('去Gemini共脑'),
                  ),
                  OutlinedButton.icon(
                    key: const ValueKey('today-blackout-btn'),
                    onPressed: _busy ? null : () => unawaited(_showBlackoutPickerFromToday()),
                    icon: const Icon(AppIcons.lock, size: 16),
                    label: const Text('强制禁机'),
                  ),
                  OutlinedButton.icon(
                    key: const ValueKey('today-ingest-distill-btn'),
                    onPressed: _busy ? null : () => unawaited(_ingestDistillFromToday()),
                    icon: const Icon(Icons.content_paste_go, size: 16),
                    label: const Text('收回沉淀'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = DshColors.of(context);
    final theme = Theme.of(context);
    final topInset = MediaQuery.paddingOf(context).top;
    final headerActions = [
      WanshimingCornerSealButton(channel: _channel),
      GlassIconButton(
        tooltip: '刷新状态',
        icon: AppIcons.refresh,
        onPressed: () => unawaited(_refresh()),
      ),
      PopupMenuButton<String>(
        key: const ValueKey('today-more-tools-btn'),
        tooltip: '更多工具（剧本 / 交接 / 系统明细）',
        icon: const Icon(AppIcons.more),
        onSelected: (value) {
          switch (value) {
            case 'scripts':
              if (!_busy) unawaited(_openPromptScriptsSheet());
            case 'handoff':
              if (!_busy) unawaited(_copyHandoff());
            case 'details':
              unawaited(_openSystemDetails());
            case 'native':
              if (widget.nativePanel != null) {
                unawaited(
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => NativePanelPage(panel: widget.nativePanel!, sessionId: widget.sessionId),
                    ),
                  ),
                );
              }
            case 'plan_hub':
              unawaited(PlanHubPage.open(context, channel: _channel, loopChannel: _loop));
          }
        },
        itemBuilder: (ctx) => [
          const PopupMenuItem(value: 'scripts', child: Text('常用 AI 话术剧本（点即复制）')),
          const PopupMenuItem(value: 'handoff', child: Text('跨 AI 交接上下文预览')),
          const PopupMenuItem(value: 'details', child: Text('系统明细（队列 / 协议库 / 时钟核）')),
          const PopupMenuItem(value: 'plan_hub', child: Text('全部计划目录（长线 / 封印 / 排程）')),
          if (widget.nativePanel != null) const PopupMenuItem(value: 'native', child: Text('插件原生视图')),
        ],
      ),
    ];

    final bannerWidget = _banner == null
        ? null
        : Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: GlassSurface(
              tier: GlassTier.pill,
              borderRadius: AppShape.radiusMd,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                child: Row(
                  children: [
                    const AnimatedStatusDot(tone: StatusTone.ok, size: 7),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _banner!,
                        style: theme.textTheme.bodySmall?.copyWith(color: colors.info),
                      ),
                    ),
                    GestureDetector(
                      onTap: () => setState(() => _banner = null),
                      child: Icon(AppIcons.close, size: 16, color: colors.textTertiary),
                    ),
                  ],
                ),
              ),
            ),
          );

    final timeLedger = TimeLedgerView.fromWire(_today['timeLedger']);
    final verdict = DailyVerdictView.fromWire(
      _today['verdict'],
      scoreRaw: _today['score'],
      scoreLabelRaw: _today['scoreLabel'],
    );

    Widget inset(Widget child, {double bottom = 0}) =>
        Padding(padding: EdgeInsets.fromLTRB(16, 0, 16, bottom), child: child);

    final dagTasks = EditorialTokens.asListOfMaps(_dagBoard['tasks']);
    final dagRunState = EditorialTokens.asMap(_dagBoard['runState']);
    final activeDagId = '${dagRunState['activeTaskId'] ?? ''}';
    final activeDagTask = activeDagId.isEmpty
        ? null
        : dagTasks.cast<Map<String, dynamic>?>().firstWhere(
              (t) => '${t?['id'] ?? ''}' == activeDagId,
              orElse: () => null,
            );
    final riskStrip = _buildProactiveRiskAlertStrip();
    final shushiDock = activeDagTask == null
        ? null
        : ShushiRunDock(
            key: const ValueKey('today-shushi-run-dock'),
            activeTask: activeDagTask,
            runState: dagRunState,
            onThrowInspiration: () => unawaited(_throwInspirationFromHome('${activeDagTask['id'] ?? ''}')),
            onStopTap: () async {
              await _channel.dagOp({'action': 'stop_run'});
              if (!mounted) return;
              setState(() => _banner = '已暂停单轨推进并收回白名单回砖态');
              unawaited(_refresh(silent: true));
            },
            onVerifyTap: () => unawaited(
              CompanyWarRoomPage.open(context, channel: _channel).then((_) => _refresh(silent: true)),
            ),
          );

    final sections = <Widget>[
      if (bannerWidget != null) inset(bannerWidget),
      inset(
        SegmentedPill<int>(
          key: const ValueKey('today-workspace-tabs'),
          segments: const [
            PillSegment(0, '此刻执行'),
            PillSegment(1, '战局沙盘'),
            PillSegment(2, '治理与档案'),
          ],
          selected: _workspaceTab,
          onChanged: (v) {
            setState(() => _workspaceTab = v);
            if (v == 1) unawaited(_loadWarRoomOnly());
          },
        ),
        bottom: 12,
      ),
      if (_loading)
        const Padding(
          padding: EdgeInsets.symmetric(vertical: 40),
          child: Center(child: CircularProgressIndicator()),
        )
      else if (_workspaceTab == 1)
        _buildWarRoomTab(colors)
      else if (_workspaceTab == 2)
        _buildGovernanceArchiveTab(colors, timeLedger, verdict)
      else ...[
        inset(_buildDualFishControlBar(colors), bottom: 12),
        if (_runningBout != null) inset(_buildFocusHeroCard(colors), bottom: 12),
        ?_buildActiveContractCard(colors),
        inset(_buildNowActionCard(colors), bottom: 12),
        inset(_buildProactiveHubStrip(colors, riskStrip), bottom: 12),
        inset(_buildCompactGrid(colors), bottom: 12),
        if (!widget.asTab && shushiDock != null) shushiDock,
        const SizedBox(height: 16),
      ],
    ];

    if (widget.asTab) {
      final isLight = theme.brightness == Brightness.light;
      final tabScaffold = Scaffold(
        backgroundColor: Colors.transparent,
        bottomNavigationBar: shushiDock,
        body: RefreshIndicator(
          onRefresh: _refresh,
          child: CustomScrollView(
            physics: AppMotion.scrollPhysics(context),
            slivers: [
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(20, topInset + 14, 16, 12),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Today · 今日总揽', style: theme.textTheme.headlineMedium),
                            const SizedBox(height: 2),
                            Text(
                              '极简每日工作台 · 双鱼主控 · 做的多接触少',
                              style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
                            ),
                          ],
                        ),
                      ),
                      Row(mainAxisSize: MainAxisSize.min, spacing: 8, children: headerActions),
                    ],
                  ),
                ),
              ),
              SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.fromLTRB(0, 4, 0, shushiDock == null ? 28 : 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: sections,
                  ),
                ),
              ),
            ],
          ),
        ),
      );

      return AnnotatedRegion<SystemUiOverlayStyle>(
        value: dshSystemOverlay(theme.brightness),
        child: isLight
            ? ContainerGuideFrame(child: tabScaffold)
            : AppBackdrop(child: tabScaffold),
      );
    }

    return AppPage(
      title: 'Today · 今日总揽',
      subtitle: const Text('极简每日工作台 · 双鱼主控 · 做的多接触少'),
      actions: headerActions,
      slivers: [
        SliverToBoxAdapter(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: sections,
          ),
        ),
      ],
    );
  }
}


