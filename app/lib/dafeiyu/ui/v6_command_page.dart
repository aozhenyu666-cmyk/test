import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../ui/common/dispose_after_route.dart';
import '../../ui/common/segmented_pill.dart';
import '../../ui/common/status_chip.dart';
import '../../ui/shell/page_frame.dart';
import '../../ui/theme/app_icons.dart';
import '../../ui/theme/theme.dart';
import '../channels/proactive_state.dart';
import 'bank_manager_page.dart';
import 'live_core_atlas_page.dart';
import 'locks_balance_page.dart';
import 'plan_modality_page.dart';
import 'strategy_horizons_page.dart';
import 'wanshiming_page.dart';

enum V6CommandTab { scheduler, poolAndBus, nineGridAndAppeal, framework }

Map<String, dynamic> _v6AsMap(Object? raw) =>
    raw is Map ? Map<String, dynamic>.from(raw) : const <String, dynamic>{};

/// 可复用的「残局挑刺官」弹窗（V6CommandPage / LiveCoreAtlasPage / Today 工作台共用）。
/// 返回过关后的文案；若取消或拉取失败返回 null。
Future<String?> showV6FlawSpotDialog(
  BuildContext context,
  ProactiveChannel channel, {
  Map<String, dynamic>? initialChallenge,
}) async {
  var ch = initialChallenge != null ? Map<String, dynamic>.from(initialChallenge) : <String, dynamic>{};
  if ((ch['steps'] is! List) || (ch['steps'] as List).isEmpty) {
    final draw = await channel.v6Op({'action': 'flaw_draw'});
    if (!context.mounted) return null;
    ch = _v6AsMap(draw?['challenge']);
  }
  if ((ch['steps'] is! List) || (ch['steps'] as List).isEmpty) {
    return null;
  }

  var submitting = false;
  String? feedback;

  return showDialog<String?>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setDlg) {
        final topic = '${ch['topic'] ?? '残局挑刺'}';
        final stem = '${ch['stem'] ?? ''}';
        final steps = (ch['steps'] as List).map((e) => '$e').toList();
        final chId = '${ch['id'] ?? ''}';

        Future<void> pickStep(int idx) async {
          if (submitting) return;
          setDlg(() => submitting = true);
          Map<String, dynamic>? ver;
          try {
            ver = await channel.v6Op({
              'action': 'flaw_verify',
              'id': chId,
              'pickedIndex': idx,
              'unlockCadence': true,
              'continueNext': true,
            });
          } finally {
            if (ctx.mounted) {
              setDlg(() => submitting = false);
            }
          }
          if (!ctx.mounted) return;
          if (ver?['correct'] == true) {
            final msg = '${ver?['explanation'] ?? ver?['message'] ?? '过关'}';
            Navigator.of(ctx).pop('✅ 识破漏洞：$msg');
          } else {
            final nextCh = _v6AsMap(ver?['nextChallenge']);
            final err = ver?['error'] as String?;
            setDlg(() {
              feedback = err != null && err.isNotEmpty
                  ? '❌ $err'
                  : '❌ 没抓准：${ver?['explanation'] ?? '已换下一题继续挑'}';
              if (nextCh.isNotEmpty) {
                ch = nextCh;
              }
            });
          }
        }

        return AlertDialog(
          title: Text('🔍 残局挑刺 · $topic', style: const TextStyle(fontSize: 16)),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (feedback != null) ...[
                  Container(
                    padding: const EdgeInsets.all(8),
                    margin: const EdgeInsets.only(bottom: 10),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(8),
                      color: const Color(0x28B84A39),
                      border: Border.all(color: const Color(0x88E57373)),
                    ),
                    child: Text(
                      feedback!,
                      style: const TextStyle(fontSize: 12, color: Color(0xFFFFB4AB), height: 1.35),
                    ),
                  ),
                ],
                Text(stem, style: const TextStyle(fontSize: 13, height: 1.45)),
                const SizedBox(height: 10),
                const Text('直接点出唯一有漏洞/偷换前提的一步（无需打字）：', style: TextStyle(fontSize: 12, color: Color(0xFFE8CF82))),
                const SizedBox(height: 8),
                for (int i = 0; i < steps.length; i++) ...[
                  OutlinedButton(
                    onPressed: submitting ? null : () => unawaited(pickStep(i)),
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: Text('${i + 1}. ${steps[i]}', style: const TextStyle(fontSize: 12.5, height: 1.35)),
                    ),
                  ),
                  const SizedBox(height: 6),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('收起')),
          ],
        );
      },
    ),
  );
}

/// V6 统一主动调度中枢：
/// 1) 知识海储量动效表 + Live 三合一监测灯 + 剪贴板双向总线
/// 2) 强关联九宫格 + 3步追问立约 + 严锁 4 类申诉减压阀
/// 3) 免发版动态时间与严格度框架编辑器
class V6CommandPage extends StatefulWidget {
  const V6CommandPage({
    super.key,
    this.channel,
    this.initialTab = V6CommandTab.poolAndBus,
  });

  final ProactiveChannel? channel;
  final V6CommandTab initialTab;

  static Future<void> open(
    BuildContext context, {
    ProactiveChannel? channel,
    V6CommandTab initialTab = V6CommandTab.poolAndBus,
  }) =>
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => V6CommandPage(channel: channel, initialTab: initialTab),
        ),
      );

  @override
  State<V6CommandPage> createState() => _V6CommandPageState();
}

class _V6CommandPageState extends State<V6CommandPage> with SingleTickerProviderStateMixin {
  late final ProactiveChannel _channel = widget.channel ?? ProactiveChannel();
  late final AnimationController _waveCtrl = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2800),
  )..repeat();

  late V6CommandTab _tab = widget.initialTab;
  bool _loading = true;
  bool _busy = false;
  bool _moatOverride = false;
  String? _banner;

  Map<String, dynamic> _v6 = const {};
  Map<String, dynamic> _liveSignals = const {};
  Map<String, dynamic> _scheduler = const {};
  Map<String, dynamic>? _lastRoll;
  String _horizonFilter = 'all';

  // Framework editable fields
  bool _wakeQuizEnabled = true;
  int _wakeQuizCooldownMin = 10;
  bool _liveKeepAliveUnlock = true;
  int _liveDropGraceSec = 15;
  int _fiveMinBoutSec = 300;
  int _strictLockGraceSec = 45;
  int _dailyAppealLimit = 3;
  int _dailyPhysioRestLimit = 1;
  int _poolCooldownHours = 18;
  bool _stubbornGateEnabled = true;
  int _stubbornCooldownMin = 20;
  bool _overdoseEnabled = true;
  int _overdoseContinuousMin = 25;
  int _overdoseDailyMin = 120;
  bool _blackoutEnabled = true;
  bool _blackoutAllowGemini = true;
  final _blackoutWindowsCtrl = TextEditingController();
  final _fragWindowsCtrl = TextEditingController(text: '11:30-13:30, 17:30-19:30');
  final _deskWindowsCtrl = TextEditingController(text: '09:00-11:30, 14:30-17:30, 20:00-22:00');

  // Stubborn scheduler declaration state
  String _declareCat = '刷题';
  bool _declareBindCadence = true;
  final _declareTaskCtrl = TextEditingController();
  final _declareBlockerCtrl = TextEditingController();

  static const _declareCategories = <String>['刷题', '错题复盘', '看课笔记', '申论输出', '现实杂事', '休息回血'];

  // Grocery 9-grid quick checklist state
  final Set<String> _pickedGrocery = <String>{};

  static const _groceryCards = <(String, String)>[
    ('豆腐', '豆制品区'),
    ('青菜/生菜', '叶菜区'),
    ('西红柿', '茄果区'),
    ('鸡蛋', '蛋禽区'),
    ('瘦肉/排骨', '鲜肉区'),
    ('葱姜蒜', '调味干货'),
    ('土豆/胡萝卜', '根茎区'),
    ('鲜面/米', '主食区'),
    ('饮用水/酸奶', '饮品区'),
  ];

  @override
  void initState() {
    super.initState();
    unawaited(_refresh());
  }

  @override
  void dispose() {
    _waveCtrl.dispose();
    _blackoutWindowsCtrl.dispose();
    _fragWindowsCtrl.dispose();
    _deskWindowsCtrl.dispose();
    _declareTaskCtrl.dispose();
    _declareBlockerCtrl.dispose();
    super.dispose();
  }

  static Map<String, dynamic> _asMap(Object? raw) {
    if (raw is Map<String, dynamic>) return raw;
    if (raw is Map) {
      return {
        for (final e in raw.entries)
          if (e.key is String) e.key as String: e.value,
      };
    }
    return const {};
  }

  static int _asInt(Object? raw, int fallback) => raw is num ? raw.round() : fallback;

  Future<void> _refresh() async {
    final results = await Future.wait<Object?>([
      _channel.v6Op().catchError((_) => null),
      _channel.v6LiveSignals().catchError((_) => null),
      _channel.v6Op({'action': 'scheduler_overview'}).catchError((_) => null),
    ]);
    if (!mounted) return;
    final v6Map = _asMap(results[0]);
    final sigMap = _asMap(results[1]);
    final schedMap = _asMap(results[2]);
    final fw = _asMap(v6Map['framework']);
    setState(() {
      _loading = false;
      if (v6Map.isNotEmpty) _v6 = v6Map;
      if (sigMap.isNotEmpty) _liveSignals = sigMap;
      if (schedMap.isNotEmpty) _scheduler = schedMap;
      if (fw.isNotEmpty) {
        _wakeQuizEnabled = fw['wakeQuizEnabled'] != false;
        _wakeQuizCooldownMin = _asInt(fw['wakeQuizCooldownMin'], 10);
        _liveKeepAliveUnlock = fw['liveKeepAliveUnlock'] != false;
        _liveDropGraceSec = _asInt(fw['liveDropGraceSec'], 15);
        _fiveMinBoutSec = _asInt(fw['fiveMinBoutSec'], 300);
        _strictLockGraceSec = _asInt(fw['strictLockGraceSec'], 45);
        _dailyAppealLimit = _asInt(fw['dailyAppealLimit'], 3);
        _dailyPhysioRestLimit = _asInt(fw['dailyPhysioRestLimit'], 1);
        _poolCooldownHours = _asInt(fw['poolCooldownHours'], 18);
        _stubbornGateEnabled = fw['stubbornGateEnabled'] != false;
        _stubbornCooldownMin = _asInt(fw['stubbornCooldownMin'], 20);
        _overdoseEnabled = fw['overdoseEnabled'] != false;
        _overdoseContinuousMin = _asInt(fw['overdoseContinuousMin'], 25);
        _overdoseDailyMin = _asInt(fw['overdoseDailyMin'], 120);
        _blackoutEnabled = fw['blackoutEnabled'] != false;
        _blackoutAllowGemini = fw['blackoutAllowGemini'] != false;
        if (fw['blackoutWindows'] is List) {
          _blackoutWindowsCtrl.text = (fw['blackoutWindows'] as List).join(', ');
        }
        if (fw['fragmentedWindows'] is List) {
          _fragWindowsCtrl.text = (fw['fragmentedWindows'] as List).join(', ');
        }
        if (fw['deskMoatWindows'] is List) {
          _deskWindowsCtrl.text = (fw['deskMoatWindows'] as List).join(', ');
        }
      }
    });
  }

  Future<void> _ingestClipboard() async {
    if (_busy) return;
    final data = await Clipboard.getData('text/plain');
    final clipText = data?.text?.trim() ?? '';
    if (clipText.isEmpty) {
      setState(() => _banner = '剪贴板为空：先在 Gemini 复制一段有用结论或【今日契约】');
      return;
    }
    setState(() => _busy = true);
    final res = await _channel.v6Op({'action': 'pool_ingest', 'text': clipText, 'source': 'gemini'});
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (res?['kind'] == 'partner_distill') {
        _banner = '✓ 已收回【伙伴沉淀】写入知识海、临时库并归档 Obsidian 收件箱';
      } else if (res?['kind'] == 'contract') {
        final target = _asMap(res?['contract'])['target'] ?? '契约';
        _banner = '✓ 已从剪贴板吸纳【今日契约】并武装验收锁：$target';
      } else if (res?['ok'] == true) {
        _banner = '✓ 已将 Gemini 内容切片喂入知识海（新增 ${res?['addedCount'] ?? 1} 条）';
      } else {
        _banner = '未发现可入库新句子（${res?['error'] ?? '可能已存在'}）';
      }
    });
  }

  Future<void> _launchPartnerGeminiCoop() async {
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
          voiceLine: '带着刚挑好的思考靶子去找 Gemini 拆透它，聊完复制伙伴沉淀回来。',
          autoClickLive: false,
        );
      }
      if (!mounted) return;
      setState(() {
        _banner = prompt.isNotEmpty ? '✓ 已复制伙伴共脑交接并唤起 Gemini（聊完复制【伙伴沉淀】点收回）' : '拉取伙伴共脑交接失败';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _launchGeminiInterrogation() async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.v6Op({'action': 'interrogate_prompt'});
    final prompt = '${res?['prompt'] ?? ''}'.trim();
    if (prompt.isNotEmpty) {
      await Clipboard.setData(ClipboardData(text: prompt));
      await _channel.triggerGeminiAutoLive(
        topic: '3刀追问立约',
        brief: prompt,
        voiceLine: '来，3刀追问定契约，定完你再动。',
        autoClickLive: false,
      );
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _banner = prompt.isNotEmpty ? '✓ 已复制 3 刀追问剧本并拉起 Gemini，聊完复制【今日契约】回来即自动上锁' : '拉起追问剧本失败';
    });
  }

  Future<void> _testWakeQuizNow() async {
    if (_busy) return;
    setState(() => _busy = true);
    final ok = await _channel.triggerWakeQuizNow();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _banner = ok ? '⚡ 已弹出 #1 亮屏 1 秒左右盲点微题，请看悬浮卡' : '未弹出：请先授予悬浮窗/无障碍权限或确认引擎已连';
    });
  }

  Future<void> _rollNineGrid({String? keepTileId}) async {
    if (_busy) return;
    setState(() => _busy = true);
    var shouldOpenFlaw = false;
    try {
      final prevTile = _asMap(_lastRoll?['tile']);
      final res = await _channel.v6Op({
        'action': 'nine_grid_roll',
        'autoArm': keepTileId == null,
        if (keepTileId != null && keepTileId.isNotEmpty) 'keepTileId': keepTileId,
        if (keepTileId == null && prevTile['id'] != null) 'excludeTileId': '${prevTile['id']}',
        if (_lastRoll?['diceFace'] != null) 'excludeDiceFace': _lastRoll!['diceFace'],
      });
      await _refresh();
      if (!mounted) return;
      final roll = _asMap(res?['roll']);
      final tile = _asMap(roll['tile']);
      final face = _asInt(roll['diceFace'], 1);
      final dName = '${roll['diceName'] ?? ''}';
      final rec = '${roll['recommendedAction'] ?? 'cadence_5m'}';
      shouldOpenFlaw = rec == 'flaw_spot';
      setState(() {
        _lastRoll = roll.isEmpty ? null : roll;
        _banner = rec == 'live_dice'
            ? '🎲 已抽中「${tile['title'] ?? '切片'}」× 骰$face·$dName，可直接跳 Live 或开 5m 严验收'
            : '🎲 已替你落子「${tile['title'] ?? '切片'}」× 骰$face·$dName（${res?['cadenceArmed'] == true ? '已自动开启 5m 严验收' : '已备妥挑刺切口'}）';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (shouldOpenFlaw && mounted) {
      unawaited(_openFlawSpotDialog());
    }
  }

  Future<void> _startCadenceFromTile(Map<String, dynamic> cell) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final target = '${cell['recommendedTarget'] ?? cell['title'] ?? '当前核心切片'}'.trim();
      final res = await _channel.v6Op({
        'action': 'cadence_start',
        'target': target,
        'intervalSec': _fiveMinBoutSec,
      });
      await _refresh();
      if (!mounted) return;
      setState(() {
        _banner = res?['ok'] == true
            ? '⏱️ 已从九宫格「${cell['title']}」直接开启 5m 严验收（P4→P3 锁生效）'
            : '${res?['error'] ?? '启动 5m 严验收失败'}';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openFlawSpotDialog() async {
    if (_busy) return;
    setState(() => _busy = true);
    Map<String, dynamic>? draw;
    try {
      draw = await _channel.v6Op({'action': 'flaw_draw'});
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (!mounted) return;
    final ch = _asMap(draw?['challenge']);
    if ((ch['steps'] is! List) || (ch['steps'] as List).isEmpty) {
      setState(() => _banner = '残局题目拉取失败');
      return;
    }

    final passBanner = await showV6FlawSpotDialog(context, _channel, initialChallenge: ch);
    if (passBanner != null && mounted) {
      await _refresh();
      if (mounted) setState(() => _banner = passBanner);
    }
  }

  Future<void> _sweepPool() async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.v6Op({'action': 'pool_sweep'});
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _banner = '✓ 遗忘清理完成：归档 ${res?['archivedCount'] ?? 0} 条沉底卡，降权 ${res?['decayedCount'] ?? 0} 条';
    });
  }

  Future<void> _openStudyIngestDialog() async {
    if (_busy) return;
    final titleCtrl = TextEditingController();
    final textCtrl = TextEditingController();
    String? inlineErr;
    var submitting = false;
    try {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDlg) => AlertDialog(
            title: const Text('📥 投喂原资料切片（渐进阅读入库）'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(
                    key: const ValueKey('v6-study-ingest-title'),
                    controller: titleCtrl,
                    decoration: const InputDecoration(
                      isDense: true,
                      labelText: '主题标签（选填）',
                      hintText: '例：基期比重公式 / 因果倒置陷阱',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    key: const ValueKey('v6-study-ingest-text'),
                    controller: textCtrl,
                    maxLines: 5,
                    autofocus: true,
                    decoration: const InputDecoration(
                      labelText: '原资料正文 / 错题原话（自动切成先猜/变要素/费曼微卡）*',
                      hintText: '直接粘贴题目解析、新闻原话或大段笔记，每次最多切 6 张卡',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  if (inlineErr != null && inlineErr!.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text('⚠️ $inlineErr', style: TextStyle(color: Theme.of(ctx).colorScheme.error, fontSize: 12)),
                  ],
                  const SizedBox(height: 6),
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton.icon(
                      onPressed: submitting
                          ? null
                          : () async {
                              final clip = await Clipboard.getData('text/plain');
                              final t = clip?.text?.trim() ?? '';
                              if (t.isNotEmpty) textCtrl.text = t;
                            },
                      icon: const Icon(Icons.content_paste, size: 15),
                      label: const Text('从剪贴板填入'),
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: submitting ? null : () => Navigator.of(ctx).pop(false),
                child: const Text('取消'),
              ),
              FilledButton(
                key: const ValueKey('v6-study-ingest-confirm'),
                onPressed: submitting
                    ? null
                    : () async {
                        setDlg(() {
                          submitting = true;
                          inlineErr = null;
                        });
                        final res = await _channel.v6Op({
                          'action': 'study_ingest',
                          'title': titleCtrl.text.trim(),
                          'text': textCtrl.text.trim(),
                          'source': 'raw',
                        });
                        if (!ctx.mounted) return;
                        if (res?['ok'] == true) {
                          if (mounted) {
                            setState(() {
                              _banner = '✓ 已切片生成 ${res?['addedCount'] ?? 0} 张主动回忆微考卡，并同步进知识海';
                            });
                          }
                          Navigator.of(ctx).pop(true);
                        } else {
                          setDlg(() {
                            submitting = false;
                            inlineErr = '${res?['error'] ?? '原资料太短或已重复，请贴入有效内容'}';
                          });
                        }
                      },
                child: Text(submitting ? '切片中…' : '切片入库'),
              ),
            ],
          ),
        ),
      );
      if (ok == true && mounted) await _refresh();
    } finally {
      titleCtrl.dispose();
      textCtrl.dispose();
    }
  }

  Future<void> _openStudyRecallDialog() async {
    if (_busy) return;
    setState(() => _busy = true);
    Map<String, dynamic>? draw;
    try {
      draw = await _channel.v6Op({'action': 'study_draw'});
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (!mounted) return;
    if (draw?['ok'] != true || draw?['card'] is! Map) {
      setState(() => _banner = '⚠️ ${draw?['error'] ?? '当前暂无待练切片，请先点「投喂原资料切片」'}');
      return;
    }

    var currentCard = _asMap(draw!['card']);
    final ansCtrl = TextEditingController();
    var remainingSec = _asInt(currentCard['timeLimitSec'], 60).clamp(15, 180);
    var elapsedSec = 0;
    var submitting = false;
    String? rejectMsg;
    String? passedMsg;
    Timer? countdown;

    String kindBadge(String k) => switch (k) {
          'first_guess' => '① 先猜后看 (L1)',
          'perturb' => '② 变更要素 (L2)',
          'feynman' => '③ 费曼挑刺 (L2)',
          _ => '主动回忆',
        };

    try {
      await showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDlg) {
            countdown ??= Timer.periodic(const Duration(seconds: 1), (_) {
              if (!ctx.mounted) {
                countdown?.cancel();
                return;
              }
              if (passedMsg != null) return;
              setDlg(() {
                elapsedSec += 1;
                if (remainingSec > 0) remainingSec -= 1;
              });
            });
            final cardId = '${currentCard['id'] ?? ''}';
            final cardTitle = '${currentCard['title'] ?? '原资料切片'}';
            final clue = '${currentCard['clue'] ?? currentCard['rawSnippet'] ?? ''}';
            final prompt = '${currentCard['prompt'] ?? ''}';
            final errColor = Theme.of(ctx).colorScheme.error;

            return AlertDialog(
              title: Text('🧠 主动回忆 · $cardTitle'),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(8),
                            color: const Color(0x22C5A059),
                          ),
                          child: Text(
                            kindBadge('${currentCard['cardKind'] ?? ''}'),
                            style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: Color(0xFFE8CF82)),
                          ),
                        ),
                        const Spacer(),
                        Text(
                          remainingSec > 0 ? '⏱️ 剩余 ${remainingSec}s' : '⏱️ 超时，交真回答',
                          key: const ValueKey('v6-study-timer-text'),
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: remainingSec <= 10 ? errColor : const Color(0xFFE8CF82),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(10),
                        color: const Color(0x14FFFFFF),
                        border: Border.all(color: const Color(0x33FFFFFF)),
                      ),
                      child: Text(clue, style: const TextStyle(fontSize: 13, height: 1.45)),
                    ),
                    const SizedBox(height: 8),
                    Text(prompt, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, height: 1.35)),
                    const SizedBox(height: 10),
                    TextField(
                      key: const ValueKey('v6-study-answer-input'),
                      controller: ansCtrl,
                      maxLines: 3,
                      autofocus: true,
                      enabled: passedMsg == null && !submitting,
                      decoration: const InputDecoration(
                        labelText: '写出你的真实判断（>=8字，拒收敷衍/乱码/照抄）',
                        hintText: '例：因为分母含基期权重，所以结果偏向基期较大的一边',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    if (rejectMsg != null && rejectMsg!.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(
                        '⚠️ $rejectMsg',
                        key: const ValueKey('v6-study-reject-text'),
                        style: TextStyle(color: errColor, fontSize: 12.5, fontWeight: FontWeight.w600),
                      ),
                    ],
                    if (passedMsg != null && passedMsg!.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(
                        passedMsg!,
                        key: const ValueKey('v6-study-pass-text'),
                        style: const TextStyle(color: Color(0xFF4CA87A), fontSize: 12.5, fontWeight: FontWeight.w600),
                      ),
                    ],
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: submitting ? null : () => Navigator.of(ctx).pop(),
                  child: Text(passedMsg != null ? '收工' : '先撤'),
                ),
                if (passedMsg == null)
                  FilledButton(
                    key: const ValueKey('v6-study-submit-btn'),
                    onPressed: submitting
                        ? null
                        : () async {
                            setDlg(() {
                              submitting = true;
                              rejectMsg = null;
                            });
                            final res = await _channel.v6Op({
                              'action': 'study_submit',
                              'cardId': cardId,
                              'answer': ansCtrl.text.trim(),
                              'elapsedSec': elapsedSec,
                            });
                            if (!ctx.mounted) return;
                            if (res?['ok'] == true) {
                              setDlg(() {
                                submitting = false;
                                passedMsg = '${res?['memoryIncrement'] ?? res?['message'] ?? '已过关并入库'}';
                              });
                            } else {
                              final err = '${res?['error'] ?? '未通过机械防敷衍校验'}';
                              final hint = '${res?['hint'] ?? ''}'.trim();
                              setDlg(() {
                                submitting = false;
                                rejectMsg = hint.isNotEmpty ? '$err（$hint）' : err;
                              });
                            }
                          },
                    child: Text(submitting ? '判定中…' : '提交检验'),
                  )
                else
                  FilledButton(
                    key: const ValueKey('v6-study-next-btn'),
                    onPressed: () async {
                      final nextDraw = await _channel.v6Op({'action': 'study_draw'});
                      if (!ctx.mounted) return;
                      if (nextDraw?['ok'] == true && nextDraw?['card'] is Map) {
                        final nextC = _asMap(nextDraw!['card']);
                        ansCtrl.clear();
                        setDlg(() {
                          currentCard = nextC;
                          remainingSec = _asInt(nextC['timeLimitSec'], 60).clamp(15, 180);
                          elapsedSec = 0;
                          rejectMsg = null;
                          passedMsg = null;
                        });
                      } else {
                        Navigator.of(ctx).pop();
                      }
                    },
                    child: const Text('连练下一张'),
                  ),
              ],
            );
          },
        ),
      );
    } finally {
      countdown?.cancel();
      ansCtrl.dispose();
    }
    if (mounted) await _refresh();
  }

  Future<void> _triggerAppeal(String kind) async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.v6Op({'action': 'appeal', 'kind': kind});
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _banner = res?['ok'] == true ? '✓ ${res?['message']}' : '✕ ${res?['error'] ?? '申诉未批准'}';
    });
    if (res?['ok'] == true && kind == 'downgrade_micro_quiz') {
      unawaited(_testWakeQuizNow());
    }
  }

  Future<void> _openInAppContractDialog() async {
    final targetCtrl = TextEditingController();
    final verifyCtrl = TextEditingController(text: '交出 1 句核心错误归因或做对 5 题');
    int mins = 25;

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: const Text('3 步快速立约（免坐桌前失神）'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: targetCtrl,
                decoration: const InputDecoration(labelText: '1. 这段只咬死哪 1 个具体动作？'),
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<int>(
                initialValue: mins,
                decoration: const InputDecoration(labelText: '2. 限时多久'),
                items: const [10, 20, 25, 45].map((m) => DropdownMenuItem(value: m, child: Text('$m 分钟'))).toList(),
                onChanged: (v) => setDlg(() => mins = v ?? 25),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: verifyCtrl,
                decoration: const InputDecoration(labelText: '3. 到点拿什么交差才免锁？'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
            FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('签契约上锁')),
          ],
        ),
      ),
    );

    if (ok == true && targetCtrl.text.trim().isNotEmpty) {
      final res = await _channel.v6Op({
        'action': 'interrogate_commit',
        'target': targetCtrl.text.trim(),
        'durationMin': mins,
        'verifyRule': verifyCtrl.text.trim(),
      });
      await _refresh();
      if (mounted) {
        setState(() {
          _banner = res?['ok'] == true ? '✓ 今日契约已签约并武装验收锁' : '签约失败';
        });
      }
    }

    targetCtrl.dispose();
    verifyCtrl.dispose();
  }

  Future<void> _openGrocerySheet() async {
    await showModalBottomSheet<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 18, 16, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text('买菜/出门 9 宫格看图快门（顺路合并防折返）', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
              const SizedBox(height: 12),
              GridView.count(
                shrinkWrap: true,
                crossAxisCount: 3,
                mainAxisSpacing: 8,
                crossAxisSpacing: 8,
                childAspectRatio: 1.55,
                children: _groceryCards.map((pair) {
                  final picked = _pickedGrocery.contains(pair.$1);
                  return InkWell(
                    borderRadius: BorderRadius.circular(10),
                    onTap: () {
                      setSheet(() {
                        if (picked) {
                          _pickedGrocery.remove(pair.$1);
                        } else {
                          _pickedGrocery.add(pair.$1);
                        }
                      });
                    },
                    child: Container(
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(10),
                        color: picked ? const Color(0x2BC5A059) : Colors.black12,
                        border: Border.all(color: picked ? const Color(0xFFC5A059) : Colors.white12),
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(pair.$1, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                          Text(pair.$2, style: const TextStyle(fontSize: 10.5, color: Colors.grey)),
                        ],
                      ),
                    ),
                  );
                }).toList(),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () {
                  final list = _pickedGrocery.isEmpty ? '（未点选）' : _pickedGrocery.join(' → ');
                  unawaited(Clipboard.setData(ClipboardData(text: '【顺路采购单】$list')));
                  Navigator.of(ctx).pop();
                  setState(() => _banner = '✓ 采购动线已复制：$list');
                },
                child: Text('导出顺路采购单（已选 ${_pickedGrocery.length} 项）'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _saveFramework() async {
    if (_busy) return;
    setState(() => _busy = true);
    List<String> splitWins(String raw) => raw
        .split(RegExp(r'[,，\n]+'))
        .map((s) => s.trim())
        .where((s) => s.isNotEmpty)
        .toList();

    final res = await _channel.v6Op({
      'action': 'framework_save',
      'framework': {
        'wakeQuizEnabled': _wakeQuizEnabled,
        'wakeQuizCooldownMin': _wakeQuizCooldownMin,
        'liveKeepAliveUnlock': _liveKeepAliveUnlock,
        'liveDropGraceSec': _liveDropGraceSec,
        'fiveMinBoutSec': _fiveMinBoutSec,
        'strictLockGraceSec': _strictLockGraceSec,
        'dailyAppealLimit': _dailyAppealLimit,
        'dailyPhysioRestLimit': _dailyPhysioRestLimit,
        'poolCooldownHours': _poolCooldownHours,
        'stubbornGateEnabled': _stubbornGateEnabled,
        'stubbornCooldownMin': _stubbornCooldownMin,
        'overdoseEnabled': _overdoseEnabled,
        'overdoseContinuousMin': _overdoseContinuousMin,
        'overdoseDailyMin': _overdoseDailyMin,
        'blackoutEnabled': _blackoutEnabled,
        'blackoutAllowGemini': _blackoutAllowGemini,
        'blackoutWindows': splitWins(_blackoutWindowsCtrl.text),
        'fragmentedWindows': splitWins(_fragWindowsCtrl.text),
        'deskMoatWindows': splitWins(_deskWindowsCtrl.text),
      },
    });
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _banner = res?['ok'] == true ? '✓ 动态时间与严格度框架已实时生效（无需重新发包）' : '保存失败';
    });
  }

  Future<void> _submitDeclaration() async {
    if (_busy) return;
    final task = _declareTaskCtrl.text.trim();
    if (_declareCat != '休息回血' && task.length < 4) {
      setState(() => _banner = '调度器要求：非休息时段请写清具体动作（至少 4 字，不能只写“刷题/学习”）');
      return;
    }
    setState(() => _busy = true);
    try {
      final res = await _channel.v6Op({
        'action': 'declare_activity',
        'category': _declareCat,
        'task': task,
        'blocker': _declareBlockerCtrl.text.trim(),
        'bindCadence': _declareBindCadence,
      });
      await _refresh();
      if (!mounted) return;
      if (res?['ok'] == true) {
        _declareTaskCtrl.clear();
        _declareBlockerCtrl.clear();
      }
      setState(() {
        _banner = res?['ok'] == true
            ? '✓ ${res?['message'] ?? '已纳入体系并写入临时库'}'
            : '⚠️ ${res?['error'] ?? '申报未通过'}';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = DshColors.of(context);
    final tel = _asMap(_v6['telemetry']);
    final win = _asMap(_v6['windowMode']);
    final appeals = _asMap(_v6['appeals']);
    final nineGrid = (_v6['nineGrid'] is List) ? (_v6['nineGrid'] as List) : const [];

    return AppPage.list(
      title: 'V6 双模态调度中枢',
      subtitle: Text('${win['label'] ?? '动态框架实时生效 · 知识海自转'}'),
      actions: [
        WanshimingCornerSealButton(channel: _channel),
        GlassIconButton(
          icon: AppIcons.refresh,
          tooltip: '刷新 V6 状态',
          onPressed: () => unawaited(_refresh()),
        ),
      ],
      children: [
        if (_banner != null) ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: GlassSurface(
              tier: GlassTier.card,
              borderRadius: AppShape.radiusLg,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              child: Row(
                children: [
                  Expanded(child: Text(_banner!, style: TextStyle(color: colors.info, fontSize: 13))),
                  IconButton(
                    icon: Icon(AppIcons.close, size: 16, color: colors.textTertiary),
                    onPressed: () => setState(() => _banner = null),
                  ),
                ],
              ),
            ),
          ),
        ],
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: SegmentedPill<V6CommandTab>(
            selected: _tab,
            segments: const [
              PillSegment(V6CommandTab.scheduler, '调度核'),
              PillSegment(V6CommandTab.poolAndBus, '知识海与Live灯'),
              PillSegment(V6CommandTab.nineGridAndAppeal, '九宫格与申诉'),
              PillSegment(V6CommandTab.framework, '免发版框架'),
            ],
            onChanged: (next) => setState(() => _tab = next),
          ),
        ),
        const SizedBox(height: 14),
        if (_loading)
          const Center(child: Padding(padding: EdgeInsets.all(32), child: CircularProgressIndicator()))
        else if (_tab == V6CommandTab.scheduler)
          ..._buildSchedulerTab(colors)
        else if (_tab == V6CommandTab.poolAndBus)
          ..._buildPoolAndBusTab(colors, tel)
        else if (_tab == V6CommandTab.nineGridAndAppeal)
          ..._buildNineGridTab(colors, nineGrid, appeals)
        else
          ..._buildFrameworkTab(colors),
      ],
    );
  }

  Widget _v6Card({required Widget child}) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        child: GlassSurface(
          tier: GlassTier.card,
          borderRadius: AppShape.radiusLg,
          padding: const EdgeInsets.all(14),
          child: Material(type: MaterialType.transparency, child: child),
        ),
      );

  List<Widget> _buildPoolAndBusTab(DshColors colors, Map<String, dynamic> tel) {
    final activeCount = _asInt(tel['active'], 16);
    final totalCount = _asInt(tel['total'], 16);
    final dedupeRate = _asInt(tel['dedupeRate72h'], 98);
    final bySrc = _asMap(tel['bySource']);
    final gCount = _asInt(bySrc['gemini'], 0);
    final qCount = _asInt(bySrc['quiz'], 0);
    final oCount = _asInt(bySrc['obsidian'], 0);

    final liveOnline = _liveSignals['liveOnline'] == true || _v6['liveVoiceActive'] == true;
    final sigAudio = _liveSignals['audioInComm'] == true;
    final sigMic = _liveSignals['micRecording'] == true;
    final sigVoiceMic = _liveSignals['voiceCommMic'] == true;
    final sigVoice = _liveSignals['voicePlayback'] == true;
    final sigCamera = _liveSignals['cameraInUse'] == true;
    final sigVDisplay = _liveSignals['virtualDisplayActive'] == true;
    final sigKernel = _liveSignals['shizukuKernelAvailable'] == true &&
        (_liveSignals['kernelMicRunning'] == true ||
            _liveSignals['kernelCameraRunning'] == true ||
            _liveSignals['kernelScreenRunning'] == true);
    final sigFgs = _liveSignals['geminiFgsActive'] == true;
    final sigNet = _liveSignals['geminiNetActive'] == true;
    final sigMutedSuspect = _liveSignals['liveMutedOrIdleSuspect'] == true;
    final cadence = _asMap(_v6['cadence']);
    final cadAnchor = _asMap(cadence['knowledgeAnchor']);
    final activeDec = _asMap(_v6['activeDeclaration']);
    final stubbornGate = _asMap(_v6['stubbornGate']);
    final needDeclare = stubbornGate['required'] == true && activeDec.isEmpty;
    final anchorsRaw = stubbornGate['suggestedAnchors'];
    final suggestedAnchors = anchorsRaw is List
        ? [for (final a in anchorsRaw) if (a is Map) _asMap(a)]
        : const <Map<String, dynamic>>[];

    return [
      _v6Card(
        child: Column(
          key: const ValueKey('v6-stubborn-checkin-card'),
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                StatusChip(
                  label: needDeclare
                      ? '🧭 调度器固执拦问：请说明此刻在做什么'
                      : (activeDec.isNotEmpty
                          ? '✓ 已纳入体系：${activeDec['category'] ?? ''}'
                          : '🧭 调度器申报舱（不报不入体系）'),
                  tone: needDeclare ? StatusTone.warn : StatusTone.ok,
                ),
                const Spacer(),
                Text('临时库 ${(_v6['stagingCount'] as num?)?.round() ?? 0} 条', style: TextStyle(color: colors.textTertiary, fontSize: 11)),
              ],
            ),
            if (activeDec.isNotEmpty) ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(10),
                  color: const Color(0x184CA87A),
                  border: Border.all(color: const Color(0x554CA87A)),
                ),
                child: Text(
                  '当下动作：【${activeDec['category']}】${activeDec['task']}${'${activeDec['blocker'] ?? ''}'.isNotEmpty ? '（卡点：${activeDec['blocker']}）' : ''}',
                  style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, height: 1.4),
                ),
              ),
            ],
            if (cadence['active'] == true && cadAnchor.isNotEmpty) ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(10),
                  color: const Color(0x1EC5A059),
                  border: Border.all(color: const Color(0x66E8CF82)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '⏱️ 5m 知识节拍第 ${cadence['round'] ?? 1} 轮 · 知识锚点：${cadAnchor['claim'] ?? ''}',
                      style: const TextStyle(color: Color(0xFFE8CF82), fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 3),
                    Text('${cadAnchor['question'] ?? ''}', style: const TextStyle(fontSize: 12, height: 1.35)),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 10),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: _declareCategories.map((c) {
                final picked = _declareCat == c;
                return ChoiceChip(
                  label: Text(c, style: const TextStyle(fontSize: 11.5)),
                  selected: picked,
                  onSelected: (_) => setState(() => _declareCat = c),
                );
              }).toList(),
            ),
            if (suggestedAnchors.isNotEmpty) ...[
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: suggestedAnchors.take(3).map((a) {
                  final claim = '${a['claim'] ?? ''}';
                  return ActionChip(
                    avatar: const Icon(Icons.bolt, size: 14),
                    label: Text('1键填入：${claim.length > 18 ? '${claim.substring(0, 18)}…' : claim}', style: const TextStyle(fontSize: 11)),
                    onPressed: () => setState(() {
                      _declareTaskCtrl.text = claim;
                    }),
                  );
                }).toList(),
              ),
            ],
            const SizedBox(height: 8),
            TextField(
              key: const ValueKey('v6-declare-task-input'),
              controller: _declareTaskCtrl,
              decoration: InputDecoration(
                isDense: true,
                labelText: _declareCat == '休息回血' ? '休息说明（选填）' : '必须说明具体在做什么（至少4字，拒收空词）*',
                hintText: '例：做粉笔判断推理削弱论证15题，卡在另有他因辨析',
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _declareBlockerCtrl,
              decoration: const InputDecoration(
                isDense: true,
                labelText: '当下卡点/想跟两条鱼交代的事（选填，直入临时数据库）',
                border: OutlineInputBorder(),
              ),
            ),
            Row(
              children: [
                Expanded(
                  child: CheckboxListTile(
                    value: _declareBindCadence,
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: const Text('同步开启知识绑定 5m 节拍', style: TextStyle(fontSize: 12)),
                    onChanged: (v) => setState(() => _declareBindCadence = v == true),
                  ),
                ),
                FilledButton.icon(
                  key: const ValueKey('v6-declare-submit-btn'),
                  onPressed: _busy ? null : () => unawaited(_submitDeclaration()),
                  icon: const Icon(Icons.lock_clock, size: 16),
                  label: const Text('纳入体系'),
                ),
              ],
            ),
          ],
        ),
      ),
      _v6Card(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                StatusChip(
                  label: liveOnline ? 'Live 在线免锁常驻中' : 'Live 离线 · 大肥鱼主触发值守',
                  tone: liveOnline ? StatusTone.ok : StatusTone.busy,
                ),
                const Spacer(),
                Flexible(
                  child: Text(
                    '${_liveSignals['summary'] ?? '硬件监测就绪'}',
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(color: colors.textTertiary, fontSize: 11),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                _hwLamp('音频通话态', sigAudio),
                _hwLamp('麦克风采集', sigMic),
                _hwLamp('语音通话麦', sigVoiceMic),
                _hwLamp('VoIP语音流', sigVoice),
                _hwLamp('摄像头占用', sigCamera),
                _hwLamp('共享副屏', sigVDisplay),
                _hwLamp('Shizuku内核', sigKernel),
                _hwLamp('FGS实名', sigFgs),
                _hwLamp('流量心跳', sigNet),
              ],
            ),
            if (sigMutedSuspect) ...[
              const SizedBox(height: 8),
              Text(
                '⚠️ 疑似静音/挂机假在线：通知仍在但内核未占麦且无流量心跳',
                key: const ValueKey('v6-live-muted-warning'),
                style: TextStyle(color: colors.danger, fontSize: 12, fontWeight: FontWeight.w600),
              ),
            ],
          ],
        ),
      ),
      _v6Card(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                SizedBox(
                  width: 96,
                  height: 96,
                  child: AnimatedBuilder(
                    animation: _waveCtrl,
                    builder: (_, _) => CustomPaint(
                      painter: _KnowledgePoolRingPainter(
                        progress: _waveCtrl.value,
                        fillRatio: (activeCount / math.max(1, totalCount)).clamp(0.18, 0.95),
                      ),
                      child: Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              '$activeCount',
                              style: const TextStyle(color: Color(0xFFE8CF82), fontSize: 22, fontWeight: FontWeight.w700),
                            ),
                            Text('鲜活弹药', style: TextStyle(color: colors.textTertiary, fontSize: 10)),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('知识海动态储量 · 总库 $totalCount 条', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                      const SizedBox(height: 6),
                      Text('72小时零复读率：$dedupeRate%（拒绝念叨一两个词）', style: TextStyle(color: colors.info, fontSize: 12.5)),
                      const SizedBox(height: 8),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(4),
                        child: SizedBox(
                          height: 8,
                          child: Row(
                            children: [
                              if (gCount + qCount + oCount == 0)
                                Expanded(child: Container(color: const Color(0xFFC5A059))),
                              if (gCount > 0) Expanded(flex: gCount, child: Container(color: const Color(0xFF4CA87A))),
                              if (qCount > 0) Expanded(flex: qCount, child: Container(color: const Color(0xFFC5A059))),
                              if (oCount > 0) Expanded(flex: oCount, child: Container(color: const Color(0xFF5D76B5))),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text('绿·Gemini喂入 $gCount  |  金·真题库 $qCount  |  青·模型 $oCount', style: TextStyle(color: colors.textTertiary, fontSize: 11)),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.icon(
                  onPressed: _busy ? null : () => unawaited(_ingestClipboard()),
                  icon: const Icon(Icons.content_paste_go, size: 16),
                  label: const Text('读剪贴板喂鱼 / 吸契约'),
                ),
                OutlinedButton.icon(
                  key: const ValueKey('v6-partner-gemini-coop-btn'),
                  onPressed: _busy ? null : () => unawaited(_launchPartnerGeminiCoop()),
                  icon: const Icon(AppIcons.askAi, size: 16),
                  label: const Text('伙伴共脑去Gemini'),
                ),
                OutlinedButton.icon(
                  onPressed: _busy ? null : () => unawaited(_launchGeminiInterrogation()),
                  icon: const Icon(Icons.bolt, size: 16),
                  label: const Text('发3刀追问去Gemini'),
                ),
                OutlinedButton.icon(
                  onPressed: _busy ? null : () => unawaited(_testWakeQuizNow()),
                  icon: const Icon(Icons.touch_app, size: 16),
                  label: const Text('试测 #1 亮屏微题'),
                ),
                OutlinedButton.icon(
                  onPressed: _busy ? null : () => unawaited(_openFlawSpotDialog()),
                  icon: const Icon(Icons.troubleshoot, size: 16),
                  label: const Text('🔍 试测残局挑刺官'),
                ),
                TextButton(
                  onPressed: _busy ? null : () => unawaited(_sweepPool()),
                  child: const Text('清理遗忘沉底'),
                ),
              ],
            ),
          ],
        ),
      ),
      _buildStudyPipelineCard(colors),
    ];
  }

  Widget _buildStudyPipelineCard(DshColors colors) {
    final stats = _asMap(_v6['studyStats']);
    final activeN = _asInt(stats['active'], 0);
    final dueN = _asInt(stats['due'], 0);
    final masteredN = _asInt(stats['mastered'], 0);
    final miscN = _asInt(stats['misconceptionsCount'], 0);
    final miscRaw = _v6['recentMisconceptions'];
    final miscList = miscRaw is List
        ? [for (final m in miscRaw) if (m is Map) _asMap(m)]
        : const <Map<String, dynamic>>[];

    return _v6Card(
      child: Column(
        key: const ValueKey('v6-study-pipeline-card'),
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Text(
                '📚 原资料切片学习流（渐进阅读 × 防敷衍回忆）',
                style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
              ),
              const Spacer(),
              StatusChip(
                label: dueN > 0 ? '$dueN 卡待回忆' : '队列 $activeN 卡',
                tone: dueN > 0 ? StatusTone.warn : StatusTone.idle,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              StatusChip(label: '待学切片 $activeN', tone: StatusTone.idle),
              StatusChip(label: '已掌握 $masteredN', tone: StatusTone.ok),
              StatusChip(
                label: '误区账本 $miscN',
                tone: miscN > 0 ? StatusTone.warn : StatusTone.idle,
              ),
            ],
          ),
          if (miscList.isNotEmpty) ...[
            const SizedBox(height: 8),
            for (final m in miscList.take(2))
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text(
                  '• 常卡记录（${m['title'] ?? '切片'}）：${m['reason'] ?? ''}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: colors.textTertiary, fontSize: 11.5),
                ),
              ),
          ],
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              FilledButton.icon(
                key: const ValueKey('v6-study-draw-btn'),
                onPressed: _busy ? null : () => unawaited(_openStudyRecallDialog()),
                icon: const Icon(Icons.psychology, size: 16),
                label: const Text('🧠 按精力开练 1 卡'),
              ),
              OutlinedButton.icon(
                key: const ValueKey('v6-study-ingest-btn'),
                onPressed: _busy ? null : () => unawaited(_openStudyIngestDialog()),
                icon: const Icon(Icons.library_add, size: 16),
                label: const Text('📥 投喂原资料切片'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  List<Widget> _buildNineGridTab(DshColors colors, List<dynamic> nineGrid, Map<String, dynamic> appeals) {
    final usedTotal = _asInt(appeals['total'], 0);
    final usedPhysio = _asInt(appeals['physio'], 0);
    final rolledTileId = '${_asMap(_lastRoll?['tile'])['id'] ?? ''}';

    return [
      _v6Card(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('强关联 3×3 九宫格（融合 6 骰与 5m 严验收）', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
            const SizedBox(height: 4),
            Text('主动性见底时别挑：点按钮让系统分时段替你落子；手点知识/行测格直接开 5m 严锁。', style: TextStyle(color: colors.textTertiary, fontSize: 12)),
            const SizedBox(height: 10),
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                key: const ValueKey('v6-nine-grid-roll-btn'),
                onPressed: _busy ? null : () => unawaited(_rollNineGrid()),
                icon: const Icon(Icons.casino_outlined, size: 18),
                label: const Text('🎲 零决策随机替我落子（自动开 5m 严验收 / 配 6 骰）'),
              ),
            ),
            if (_lastRoll != null) ...[
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(10),
                  color: const Color(0x20C5A059),
                  border: Border.all(color: const Color(0x70E8CF82)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '🎯 骰${_lastRoll!['diceFace']}·${_lastRoll!['diceName']}（${_lastRoll!['energyTier'] ?? 'L2'}）：${_lastRoll!['diceAsk'] ?? ''}',
                      style: const TextStyle(color: Color(0xFFE8CF82), fontSize: 12.5, fontWeight: FontWeight.w600),
                    ),
                    if (_lastRoll!['scalpel'] is Map) ...[
                      const SizedBox(height: 3),
                      Text(
                        '🔪 ${_asMap(_lastRoll!['scalpel'])['name'] ?? ''}：${_asMap(_lastRoll!['scalpel'])['rule'] ?? ''}',
                        style: TextStyle(color: colors.info, fontSize: 11.5, height: 1.35),
                      ),
                    ],
                    const SizedBox(height: 4),
                    Text('${_lastRoll!['target'] ?? ''}', style: const TextStyle(fontSize: 12)),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        OutlinedButton(
                          onPressed: _busy
                              ? null
                              : () => unawaited(
                                    _channel.triggerGeminiAutoLive(
                                      topic: '${_asMap(_lastRoll!['tile'])['title'] ?? '九宫格推进'}',
                                      brief: '${_lastRoll!['brief'] ?? ''}',
                                      voiceLine: '九宫格抽到骰${_lastRoll!['diceFace']}，进 Live 直接开答',
                                      autoClickLive: true,
                                    ),
                                  ),
                          child: const Text('🎙️ 带这骰进 Live'),
                        ),
                        OutlinedButton(
                          key: const ValueKey('v6-reroll-scalpel-btn'),
                          onPressed: _busy || rolledTileId.isEmpty
                              ? null
                              : () => unawaited(_rollNineGrid(keepTileId: rolledTileId)),
                          child: const Text('🔄 不换题只换手术刀'),
                        ),
                        TextButton(
                          onPressed: _busy ? null : () => unawaited(_openFlawSpotDialog()),
                          child: const Text('🔍 改用残局挑刺'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 12),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: 9,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 3,
                mainAxisSpacing: 8,
                crossAxisSpacing: 8,
                childAspectRatio: 1.05,
              ),
              itemBuilder: (ctx, idx) {
                final cell = idx < nineGrid.length ? _asMap(nineGrid[idx]) : <String, dynamic>{'title': '待填充', 'kind': 'knowledge'};
                final kind = '${cell['kind'] ?? 'knowledge'}';
                final isRolled = rolledTileId.isNotEmpty && rolledTileId == '${cell['id'] ?? ''}';
                return InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: () {
                    if (kind == 'grocery') {
                      unawaited(_openGrocerySheet());
                    } else if (kind == 'wanshiming') {
                      unawaited(WanshimingPage.open(context, channel: _channel));
                    } else if (kind == 'interrogate') {
                      unawaited(_openInAppContractDialog());
                    } else {
                      unawaited(_startCadenceFromTile(cell));
                    }
                  },
                  child: Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(10),
                      color: isRolled ? const Color(0x33E8CF82) : const Color(0x16C5A059),
                      border: Border.all(
                        color: isRolled ? const Color(0xFFE8CF82) : const Color(0x40C5A059),
                        width: isRolled ? 1.8 : 1.0,
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${cell['badge'] ?? ''}${cell['diceFace'] != null ? ' · 骰${cell['diceFace']}' : ''}',
                          style: const TextStyle(color: Color(0xFFE8CF82), fontSize: 10, fontWeight: FontWeight.w600),
                        ),
                        const Spacer(),
                        Text(
                          '${cell['title'] ?? ''}',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, height: 1.25),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '${cell['subtitle'] ?? ''}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: colors.textTertiary, fontSize: 10),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ],
        ),
      ),
      _v6Card(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Text('严锁理性申诉减压阀', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                const Spacer(),
                Text('今日已用 $usedTotal/$_dailyAppealLimit · 停战 $usedPhysio/$_dailyPhysioRestLimit', style: TextStyle(color: colors.textTertiary, fontSize: 12)),
              ],
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                OutlinedButton(
                  onPressed: _busy ? null : () => unawaited(_triggerAppeal('downgrade_micro_quiz')),
                  child: const Text('① 降档连答5道亮屏微题'),
                ),
                OutlinedButton(
                  onPressed: _busy ? null : () => unawaited(_triggerAppeal('swap_item')),
                  child: const Text('② 同级换 1 条知识海素材'),
                ),
                OutlinedButton(
                  onPressed: _busy ? null : () => unawaited(_triggerAppeal('handoff_gemini_live')),
                  child: const Text('③ 携料转交 Gemini 深潜'),
                ),
                OutlinedButton(
                  onPressed: _busy ? null : () => unawaited(_triggerAppeal('physio_rest')),
                  child: const Text('④ 彻底呆滞·生理停战15m'),
                ),
              ],
            ),
          ],
        ),
      ),
    ];
  }

  List<Widget> _buildFrameworkTab(DshColors colors) {
    final win = _asMap(_v6['windowMode']);
    final moatLocked = win['mode'] == 'desk_moat' && !_moatOverride;

    return [
      _v6Card(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('免发版 · 长久可调参动态规则框架', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
            const SizedBox(height: 4),
            Text('修改即时落盘，不需改代码重编 APK。', style: TextStyle(color: colors.textTertiary, fontSize: 12)),
            const SizedBox(height: 10),
            if (moatLocked) ...[
              Container(
                key: const ValueKey('v6-desk-moat-shield'),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(12),
                  color: const Color(0x28B84A39),
                  border: Border.all(color: const Color(0xFFE8CF82)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      '🛡️ 桌前清脆护城河生效中 · 禁调体系参数防逃避',
                      style: TextStyle(color: Color(0xFFE8CF82), fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '当前正处于「${win['label'] ?? '桌前学习窗'}」。大脑想靠改参数替代直面眼前的题时，请先回九宫格抽一刀或跑完 5 分钟切片。',
                      style: const TextStyle(fontSize: 12.5, height: 1.4),
                    ),
                    const SizedBox(height: 12),
                    FilledButton(
                      onPressed: () => setState(() => _tab = V6CommandTab.nineGridAndAppeal),
                      child: const Text('返回当前 5m 切片 / 九宫格'),
                    ),
                    const SizedBox(height: 6),
                    TextButton(
                      onPressed: () => setState(() => _moatOverride = true),
                      child: Text(
                        '确有紧急故障，临时解锁 1 次',
                        style: TextStyle(color: colors.textTertiary, fontSize: 12),
                      ),
                    ),
                  ],
                ),
              ),
            ] else ...[
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('#1 亮屏 1 秒左右盲点微题'),
              subtitle: Text('每隔 $_wakeQuizCooldownMin 分钟自然解屏后自动触发'),
              value: _wakeQuizEnabled,
              onChanged: (v) => setState(() => _wakeQuizEnabled = v),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Gemini Live 在线免锁常驻（Road B）'),
              subtitle: Text('硬件麦/摄像头/虚拟屏感知在线即放行免锁，断线 $_liveDropGraceSec 秒再接管'),
              value: _liveKeepAliveUnlock,
              onChanged: (v) => setState(() => _liveKeepAliveUnlock = v),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('调度器固执申报门（未申报必先交代）'),
              subtitle: Text('未说明正在做什么且超过 $_stubbornCooldownMin 分钟时拦截要求填具体动作'),
              value: _stubbornGateEnabled,
              onChanged: (v) => setState(() => _stubbornGateEnabled = v),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('过量原则 · 连续/累计超限自动接管'),
              subtitle: Text('连续 $_overdoseContinuousMin 分钟或每日非正事 $_overdoseDailyMin 分钟自动切 P3.5 接管'),
              value: _overdoseEnabled,
              onChanged: (v) => setState(() => _overdoseEnabled = v),
            ),
            _numSlider('单次连续用机上限（分钟）', _overdoseContinuousMin, 10, 90, (v) => setState(() => _overdoseContinuousMin = v)),
            _numSlider('每日非正事屏幕上限（分钟）', _overdoseDailyMin, 30, 480, (v) => setState(() => _overdoseDailyMin = v)),
            const Divider(),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('绝对禁机硬窗（P1.1 · 无需判断）'),
              subtitle: const Text('命中固定禁机时段或手动禁机期间全面禁用娱乐，不开放刷题/花余额绕过'),
              value: _blackoutEnabled,
              onChanged: (v) => setState(() => _blackoutEnabled = v),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('硬窗期间仅放行 Gemini 脱困'),
              subtitle: const Text('关闭 = 考场物理纯禁机模式；开启 = 仅可开 Gemini 语音/脱困'),
              value: _blackoutAllowGemini,
              onChanged: (v) => setState(() => _blackoutAllowGemini = v),
            ),
            TextField(
              controller: _blackoutWindowsCtrl,
              decoration: const InputDecoration(
                labelText: '固定禁机硬窗（逗号分隔，如 09:00-11:30, 14:30-17:00）',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                OutlinedButton.icon(
                  key: const ValueKey('v6-blackout-40m-btn'),
                  onPressed: _busy
                      ? null
                      : () async {
                          setState(() => _busy = true);
                          final r = await _channel.v6Op({'action': 'blackout_start', 'minutes': 40, 'allowGemini': false});
                          await _refresh();
                          if (!mounted) return;
                          setState(() {
                            _busy = false;
                            _banner = r?['ok'] == true ? '🔒 已签发 40 分钟考场纯禁机（P1.1 · 不可缩短）' : '禁机启动失败';
                          });
                        },
                  icon: const Icon(AppIcons.lock, size: 16),
                  label: const Text('立刻考场纯禁机 40m'),
                ),
                OutlinedButton.icon(
                  key: const ValueKey('v6-blackout-60m-btn'),
                  onPressed: _busy
                      ? null
                      : () async {
                          setState(() => _busy = true);
                          final r = await _channel.v6Op({'action': 'blackout_start', 'minutes': 60, 'allowGemini': false});
                          await _refresh();
                          if (!mounted) return;
                          setState(() {
                            _busy = false;
                            _banner = r?['ok'] == true ? '🔒 已签发 60 分钟深水纯禁机（P1.1 · 不可缩短）' : '禁机启动失败';
                          });
                        },
                  icon: const Icon(AppIcons.lock, size: 16),
                  label: const Text('立刻深水禁机 60m'),
                ),
              ],
            ),
            const Divider(),
            _numSlider('未申报拦问冷却（分钟）', _stubbornCooldownMin, 5, 120, (v) => setState(() => _stubbornCooldownMin = v)),
            _numSlider('亮屏微题冷却（分钟）', _wakeQuizCooldownMin, 1, 60, (v) => setState(() => _wakeQuizCooldownMin = v)),
            _numSlider('5分钟点火单局秒数', _fiveMinBoutSec, 120, 900, (v) => setState(() => _fiveMinBoutSec = v)),
            _numSlider('严锁宽限缓冲（秒）', _strictLockGraceSec, 15, 180, (v) => setState(() => _strictLockGraceSec = v)),
            _numSlider('每日申诉总配额（次）', _dailyAppealLimit, 0, 8, (v) => setState(() => _dailyAppealLimit = v)),
            _numSlider('同条知识防重复冷却（小时）', _poolCooldownHours, 2, 72, (v) => setState(() => _poolCooldownHours = v)),
            const SizedBox(height: 10),
            TextField(
              controller: _fragWindowsCtrl,
              decoration: const InputDecoration(
                labelText: '零碎清口窗（做饭/通勤 · 自动消化想聊杂念）',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _deskWindowsCtrl,
              decoration: const InputDecoration(
                labelText: '桌前护城河窗（硬禁谈空泛体系）',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: FilledButton(
                    onPressed: _busy ? null : () => unawaited(_saveFramework()),
                    child: const Text('热保存动态框架'),
                  ),
                ),
                const SizedBox(width: 10),
                OutlinedButton(
                  onPressed: () {
                    final jsonStr = const JsonEncoder.withIndent('  ').convert(_v6['framework'] ?? {});
                    unawaited(Clipboard.setData(ClipboardData(text: jsonStr)));
                    setState(() => _banner = '✓ 当前时间框架 JSON 已复制到剪贴板');
                  },
                  child: const Text('导出配置'),
                ),
              ],
            ),
            ],
          ],
        ),
      ),
    ];
  }

  List<Map<String, dynamic>> _asList(Object? raw) {
    if (raw is! List) return const [];
    return [for (final x in raw) if (x is Map) _asMap(x)];
  }

  Future<void> _runSchedulerAction(String actionType, {String targetId = '', String title = ''}) async {
    if (_busy) return;
    switch (actionType) {
      case 'draw_study':
      case 'study_recall':
        await _openStudyRecallDialog();
        return;
      case 'verify_now':
        setState(() => _tab = V6CommandTab.nineGridAndAppeal);
        return;
      case 'open_quiz':
      case 'quiz':
        await BankManagerPage.open(context, channel: _channel);
        return;
      case 'open_lock':
      case 'lock':
        await LocksBalancePage.open(context, channel: _channel);
        return;
      case 'open_live':
      case 'live':
        await LiveCoreAtlasPage.open(context, channel: _channel);
        return;
      case 'open_plan':
      case 'bout':
        await PlanModalityPage.open(context, channel: _channel);
        return;
      case 'open_horizons':
        await StrategyHorizonsPage.open(context, channel: _channel);
        return;
      case 'run_routine':
        if (targetId.isEmpty) return;
        setState(() => _busy = true);
        Map<String, dynamic>? res;
        try {
          res = await _channel.v6Op({'action': 'routine_run', 'id': targetId});
        } finally {
          if (mounted) setState(() => _busy = false);
        }
        if (!mounted) return;
        final ov = _asMap(res?['overview']);
        setState(() {
          if (ov.isNotEmpty) _scheduler = ov;
          _banner = res?['ok'] == true
              ? '✓ ${res?['message'] ?? '已执行积木'}'
              : '⚠️ ${res?['error'] ?? '执行失败'}';
        });
        final dispatch = _asMap(res?['dispatch']);
        final dType = '${dispatch['type'] ?? ''}';
        if (dType == 'quiz' || dType == 'study_recall' || dType == 'lock' || dType == 'live' || dType == 'bout') {
          await _runSchedulerAction(dType, targetId: targetId, title: title);
        } else {
          await _refresh();
        }
        return;
      case 'start_cadence':
      case 'cadence':
      default:
        setState(() => _busy = true);
        Map<String, dynamic>? res;
        try {
          res = await _channel.v6Op({
            'action': 'cadence_start',
            'target': title.isNotEmpty ? title : '此刻核心 5 分钟推进切片',
            'intervalSec': _fiveMinBoutSec,
          });
        } finally {
          if (mounted) setState(() => _busy = false);
        }
        if (!mounted) return;
        setState(() {
          _banner = res?['ok'] == true ? '✓ 已开启 5 分钟推进节拍' : '⚠️ 启动节拍失败';
        });
        await _refresh();
        return;
    }
  }

  Future<void> _toggleOrCompleteRoutine(String id, {int? stepIndex}) async {
    if (_busy) return;
    setState(() => _busy = true);
    Map<String, dynamic>? res;
    try {
      res = await _channel.v6Op({
        'action': 'routine_complete',
        'id': id,
        'stepIndex': ?stepIndex,
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (!mounted) return;
    final ov = _asMap(res?['overview']);
    setState(() {
      if (ov.isNotEmpty) _scheduler = ov;
      _banner = res?['ok'] == true ? '${res?['message'] ?? '✓ 已打卡'}' : '⚠️ ${res?['error'] ?? '操作失败'}';
    });
    if (ov.isEmpty) await _refresh();
  }

  Future<void> _deleteRoutine(String id) async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.v6Op({'action': 'routine_delete', 'id': id});
    if (!mounted) return;
    final ov = _asMap(res?['overview']);
    setState(() {
      _busy = false;
      if (ov.isNotEmpty) _scheduler = ov;
      _banner = '已删除积木';
    });
    if (ov.isEmpty) await _refresh();
  }

  Future<void> _toggleRule(String id, bool enabled) async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.v6Op({'action': 'rule_toggle', 'id': id, 'enabled': enabled});
    if (!mounted) return;
    final ov = _asMap(res?['overview']);
    setState(() {
      _busy = false;
      if (ov.isNotEmpty) _scheduler = ov;
      _banner = enabled ? '✓ 规则已启用' : '规则已暂停';
    });
    if (ov.isEmpty) await _refresh();
  }

  Future<void> _deleteRule(String id) async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.v6Op({'action': 'rule_delete', 'id': id});
    if (!mounted) return;
    final ov = _asMap(res?['overview']);
    setState(() {
      _busy = false;
      if (ov.isNotEmpty) _scheduler = ov;
      _banner = '已删除规则';
    });
    if (ov.isEmpty) await _refresh();
  }

  Future<void> _evaluateRulesNow() async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.v6Op({'action': 'rule_evaluate'});
    if (!mounted) return;
    final matched = _asList(res?['matchedRules']);
    setState(() {
      _busy = false;
      if (res != null && res['rules'] is List) {
        _scheduler = {
          ..._scheduler,
          if (res['context'] != null) 'context': res['context'],
          'rules': res['rules'],
          if (res['matchedRules'] != null) 'matchedRules': res['matchedRules'],
          if (res['nextAction'] != null) 'nextAction': res['nextAction'],
        };
      }
      _banner = matched.isEmpty
          ? '试跑完成：当前暂无规则触发（按积木顺序推下一步）'
          : '✓ 试跑命中 ${matched.length} 条规则，首选「${matched.first['name'] ?? ''}」';
    });
  }

  Future<void> _openAddRoutineDialog() async {
    final titleCtrl = TextEditingController();
    final catCtrl = TextEditingController(text: '内务');
    final durCtrl = TextEditingController(text: '5');
    final stepsCtrl = TextEditingController();
    var tier = 'micro';
    var energyMin = 'L0';
    var actionType = 'checklist';
    String? inlineErr;
    var submitting = false;

    try {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDlg) => AlertDialog(
            title: const Text('新增调度积木（长 / 日 / 内务）'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(
                    key: const ValueKey('v6-routine-title-input'),
                    controller: titleCtrl,
                    decoration: const InputDecoration(labelText: '积木名称（至少 2 字）', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<String>(
                    initialValue: tier,
                    decoration: const InputDecoration(labelText: '所属层级', border: OutlineInputBorder()),
                    items: const [
                      DropdownMenuItem(value: 'micro', child: Text('短期内务（几分钟清场/复位）')),
                      DropdownMenuItem(value: 'daily', child: Text('每日执行（时间块/冲刺）')),
                      DropdownMenuItem(value: 'long', child: Text('长期战役（周度复盘/纠偏）')),
                    ],
                    onChanged: (v) => setDlg(() => tier = v ?? 'micro'),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: catCtrl,
                          decoration: const InputDecoration(labelText: '分类', border: OutlineInputBorder()),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextField(
                          controller: durCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: '时长(分钟)', border: OutlineInputBorder()),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: energyMin,
                          decoration: const InputDecoration(labelText: '最低精力', border: OutlineInputBorder()),
                          items: const ['L0', 'L1', 'L2', 'L3']
                              .map((e) => DropdownMenuItem(value: e, child: Text(e)))
                              .toList(),
                          onChanged: (v) => setDlg(() => energyMin = v ?? 'L0'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: actionType,
                          decoration: const InputDecoration(labelText: '绑定能力', border: OutlineInputBorder()),
                          items: const [
                            DropdownMenuItem(value: 'checklist', child: Text('步骤打卡')),
                            DropdownMenuItem(value: 'cadence', child: Text('5m 节拍')),
                            DropdownMenuItem(value: 'quiz', child: Text('题库刷题')),
                            DropdownMenuItem(value: 'study_recall', child: Text('原资料复习')),
                            DropdownMenuItem(value: 'lock', child: Text('锁与余额')),
                            DropdownMenuItem(value: 'live', child: Text('Live 护航')),
                          ],
                          onChanged: (v) => setDlg(() => actionType = v ?? 'checklist'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    key: const ValueKey('v6-routine-steps-input'),
                    controller: stepsCtrl,
                    maxLines: 3,
                    decoration: const InputDecoration(
                      labelText: '细化步骤（每行一步，可空）',
                      hintText: '清空桌面\n手机放一臂外',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  if (inlineErr != null) ...[
                    const SizedBox(height: 8),
                    Text('⚠️ $inlineErr', style: TextStyle(color: Theme.of(ctx).colorScheme.error, fontSize: 12.5)),
                  ],
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: submitting ? null : () => Navigator.of(ctx).pop(false), child: const Text('取消')),
              FilledButton(
                key: const ValueKey('v6-routine-save-btn'),
                onPressed: submitting
                    ? null
                    : () async {
                        setDlg(() {
                          submitting = true;
                          inlineErr = null;
                        });
                        final res = await _channel.v6Op({
                          'action': 'routine_upsert',
                          'title': titleCtrl.text.trim(),
                          'tier': tier,
                          'category': catCtrl.text.trim().isEmpty ? '内务' : catCtrl.text.trim(),
                          'durationMin': int.tryParse(durCtrl.text.trim()) ?? 5,
                          'energyMin': energyMin,
                          'steps': stepsCtrl.text,
                          'pluginAction': {'type': actionType},
                        });
                        if (!ctx.mounted) return;
                        if (res?['ok'] == true) {
                          final ov = _asMap(res?['overview']);
                          if (mounted) {
                            setState(() {
                              if (ov.isNotEmpty) _scheduler = ov;
                              _banner = '✓ 已新增积木「${titleCtrl.text.trim()}」';
                            });
                          }
                          Navigator.of(ctx).pop(true);
                        } else {
                          setDlg(() {
                            submitting = false;
                            inlineErr = '${res?['error'] ?? '保存失败'}';
                          });
                        }
                      },
                child: Text(submitting ? '保存中…' : '写入调度核'),
              ),
            ],
          ),
        ),
      );
      if (ok == true && mounted && _scheduler.isEmpty) await _refresh();
    } finally {
      disposeAfterRoute(titleCtrl);
      disposeAfterRoute(catCtrl);
      disposeAfterRoute(durCtrl);
      disposeAfterRoute(stepsCtrl);
    }
  }

  Future<void> _openAddRuleDialog() async {
    final nameCtrl = TextEditingController(text: '零碎窗优先抽原资料回忆卡');
    final condCtrl = TextEditingController(
      text: '{"and":[{"==":[{"var":"windowMode"},"fragmented_digest"]},{">=":[{"var":"dueStudyCards"},1]}]}',
    );
    final labelCtrl = TextEditingController(text: '抽 1 张微考卡');
    var trigger = 'tick';
    var actionType = 'draw_study';
    String? inlineErr;
    var submitting = false;

    void applyPreset(String presetKey, void Function(VoidCallback) setDlg) {
      setDlg(() {
        if (presetKey == 'study') {
          nameCtrl.text = '零碎窗自动抽复习卡';
          trigger = 'study_due';
          actionType = 'draw_study';
          labelCtrl.text = '抽 1 张微考卡';
          condCtrl.text = '{"and":[{"==":[{"var":"windowMode"},"fragmented_digest"]},{">=":[{"var":"dueStudyCards"},1]}]}';
        } else if (presetKey == 'moat') {
          nameCtrl.text = '桌前空转自动开 5m 节拍';
          trigger = 'tick';
          actionType = 'start_cadence';
          labelCtrl.text = '启动 5m 节拍';
          condCtrl.text = '{"and":[{"==":[{"var":"windowMode"},"desk_moat"]},{"!":{"var":"runningBout"}},{"!":{"var":"cadenceActive"}}]}';
        } else {
          nameCtrl.text = '低精力 L0 自动切轻量内务';
          trigger = 'energy_change';
          actionType = 'run_routine';
          labelCtrl.text = '执行 3m 轻量复位';
          condCtrl.text = '{"==":[{"var":"energyTier"},"L0"]}';
        }
        inlineErr = null;
      });
    }

    try {
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, setDlg) => AlertDialog(
            title: const Text('新增自动调度规则 (JSON Logic)'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('一键套用模板：', style: TextStyle(fontSize: 12)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      ActionChip(label: const Text('零碎窗抽复习卡'), onPressed: () => applyPreset('study', setDlg)),
                      ActionChip(label: const Text('桌前空转开节拍'), onPressed: () => applyPreset('moat', setDlg)),
                      ActionChip(label: const Text('L0 切轻量内务'), onPressed: () => applyPreset('l0', setDlg)),
                    ],
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: nameCtrl,
                    decoration: const InputDecoration(labelText: '规则名称', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: trigger,
                          decoration: const InputDecoration(labelText: '触发器', border: OutlineInputBorder()),
                          items: const [
                            DropdownMenuItem(value: 'tick', child: Text('定时巡检 tick')),
                            DropdownMenuItem(value: 'study_due', child: Text('复习到期')),
                            DropdownMenuItem(value: 'energy_change', child: Text('精力切档')),
                          ],
                          onChanged: (v) => setDlg(() => trigger = v ?? 'tick'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: actionType,
                          decoration: const InputDecoration(labelText: '动作类型', border: OutlineInputBorder()),
                          items: const [
                            DropdownMenuItem(value: 'draw_study', child: Text('抽原资料卡')),
                            DropdownMenuItem(value: 'start_cadence', child: Text('启动 5m 节拍')),
                            DropdownMenuItem(value: 'run_routine', child: Text('执行内务积木')),
                            DropdownMenuItem(value: 'open_quiz', child: Text('打开题库')),
                            DropdownMenuItem(value: 'open_lock', child: Text('打开锁控制台')),
                            DropdownMenuItem(value: 'open_plan', child: Text('打开三态计划')),
                            DropdownMenuItem(value: 'open_live', child: Text('打开 Live')),
                          ],
                          onChanged: (v) => setDlg(() => actionType = v ?? 'start_cadence'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: labelCtrl,
                    decoration: const InputDecoration(labelText: '按钮动作标签', border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: condCtrl,
                    maxLines: 3,
                    decoration: const InputDecoration(
                      labelText: '条件表达式（JSON Logic）',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  if (inlineErr != null) ...[
                    const SizedBox(height: 8),
                    Text('⚠️ $inlineErr', style: TextStyle(color: Theme.of(ctx).colorScheme.error, fontSize: 12.5)),
                  ],
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: submitting ? null : () => Navigator.of(ctx).pop(false), child: const Text('取消')),
              FilledButton(
                key: const ValueKey('v6-rule-save-btn'),
                onPressed: submitting
                    ? null
                    : () async {
                        setDlg(() {
                          submitting = true;
                          inlineErr = null;
                        });
                        final res = await _channel.v6Op({
                          'action': 'rule_upsert',
                          'rule': {
                            'name': nameCtrl.text.trim(),
                            'trigger': trigger,
                            'condition': condCtrl.text.trim(),
                            'action': {'type': actionType, 'label': labelCtrl.text.trim()},
                            'priority': 75,
                            'cooldownMin': 15,
                          },
                        });
                        if (!ctx.mounted) return;
                        if (res?['ok'] == true) {
                          final ov = _asMap(res?['overview']);
                          if (mounted) {
                            setState(() {
                              if (ov.isNotEmpty) _scheduler = ov;
                              _banner = '✓ 已新增调度规则「${nameCtrl.text.trim()}」';
                            });
                          }
                          Navigator.of(ctx).pop(true);
                        } else {
                          setDlg(() {
                            submitting = false;
                            inlineErr = '${res?['error'] ?? '规则校验未通过'}';
                          });
                        }
                      },
                child: Text(submitting ? '校验中…' : '保存规则'),
              ),
            ],
          ),
        ),
      );
      if (ok == true && mounted && _scheduler.isEmpty) await _refresh();
    } finally {
      disposeAfterRoute(nameCtrl);
      disposeAfterRoute(condCtrl);
      disposeAfterRoute(labelCtrl);
    }
  }

  List<Widget> _buildSchedulerTab(DshColors colors) {
    final sched = _scheduler;
    final nextAction = _asMap(sched['nextAction']);
    final winMode = _asMap(sched['windowMode']);
    final horizons = _asMap(sched['horizons']);
    final longList = _asList(horizons['long']);
    final medList = _asList(horizons['medium']);
    final dailyBlocks = _asList(sched['dailyBlocks']);
    final microList = _asList(sched['microRoutines']);
    final longRoutines = _asList(sched['longRoutines']);
    final rules = _asList(sched['rules']);
    final matchedRules = _asList(sched['matchedRules']);
    final plugins = _asList(sched['plugins']);
    final energyTier = '${sched['energyTier'] ?? 'L2'}';

    final allRoutines = [
      ...microList,
      ..._asList(sched['routines']).where((r) => '${r['tier']}' == 'daily'),
      ...longRoutines,
    ];
    final filteredRoutines = _horizonFilter == 'all'
        ? allRoutines
        : allRoutines.where((r) => '${r['tier']}' == _horizonFilter).toList();

    final pluginDefs = plugins.isNotEmpty
        ? plugins
        : const [
            {'id': 'lock', 'title': '锁与余额', 'badge': 'P6', 'statusText': '白名单护航', 'active': false},
            {'id': 'quiz', 'title': '题库刷题', 'badge': '10题5分', 'statusText': '刷题挣余额', 'active': false},
            {'id': 'study', 'title': '原资料复习', 'badge': '待学 0', 'statusText': '60s 主动回忆', 'active': false},
            {'id': 'live', 'title': 'Live 护航', 'badge': '待命', 'statusText': '声麦/看屏拉回', 'active': false},
            {'id': 'plan', 'title': '三态计划', 'badge': '今日', 'statusText': '长线/时间盒/验收', 'active': false},
          ];

    return [
      _v6Card(
        child: Column(
          key: const ValueKey('v6-scheduler-now-card'),
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(Icons.hub_outlined, size: 19, color: Color(0xFFE8CF82)),
                const SizedBox(width: 8),
                const Expanded(
                  child: Text('此刻唯一指令 + 能力坞', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600)),
                ),
                StatusChip(tone: StatusTone.ok, label: '$energyTier · ${winMode['label'] ?? '调度中'}'),
              ],
            ),
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(12),
                color: const Color(0x1AC5A059),
                border: Border.all(color: const Color(0x55C5A059)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${nextAction['title'] ?? '开启下一轮 5 分钟推进切片'}',
                          style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: Color(0xFFF6E7BE)),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${nextAction['reason'] ?? '聚合长线战役、今日块、内务积木与规则引擎实时裁决'}',
                          style: TextStyle(fontSize: 12, color: colors.textTertiary, height: 1.35),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 10),
                  FilledButton(
                    key: const ValueKey('v6-scheduler-run-next-btn'),
                    onPressed: _busy
                        ? null
                        : () => unawaited(
                              _runSchedulerAction(
                                '${nextAction['actionType'] ?? 'start_cadence'}',
                                targetId: '${nextAction['targetId'] ?? ''}',
                                title: '${nextAction['title'] ?? ''}',
                              ),
                            ),
                    child: Text('${nextAction['actionLabel'] ?? '执行'}'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            const Text('内置全能力直达坞', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600)),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: pluginDefs.map((p) {
                final pid = '${p['id'] ?? ''}';
                final action = switch (pid) {
                  'lock' => 'open_lock',
                  'quiz' => 'open_quiz',
                  'study' => 'draw_study',
                  'live' => 'open_live',
                  'plan' => 'open_plan',
                  _ => 'open_plan',
                };
                final prefix = switch (pid) {
                  'lock' => '🔒',
                  'quiz' => '📝',
                  'study' => '🧠',
                  'live' => '🎙',
                  'plan' => '📅',
                  _ => '⚡',
                };
                return ActionChip(
                  avatar: p['active'] == true ? const Icon(Icons.bolt, size: 15, color: Color(0xFFE8CF82)) : null,
                  label: Text('$prefix ${p['title']} · ${p['badge']}'),
                  tooltip: '${p['statusText'] ?? ''}',
                  onPressed: _busy ? null : () => unawaited(_runSchedulerAction(action)),
                );
              }).toList(),
            ),
          ],
        ),
      ),
      _v6Card(
        child: Column(
          key: const ValueKey('v6-scheduler-horizons-card'),
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text('长 · 日 · 内务 三层积木', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600)),
                ),
                OutlinedButton.icon(
                  key: const ValueKey('v6-scheduler-add-routine-btn'),
                  onPressed: _busy ? null : () => unawaited(_openAddRoutineDialog()),
                  icon: const Icon(Icons.add, size: 16),
                  label: const Text('新增积木'),
                ),
              ],
            ),
            const SizedBox(height: 8),
            InkWell(
              onTap: () => unawaited(_runSchedulerAction('open_horizons')),
              borderRadius: BorderRadius.circular(10),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(10),
                  color: Colors.black12,
                  border: Border.all(color: Colors.white12),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        '长线 ${longList.length + medList.length} 条 · 今日时间块 ${dailyBlocks.length} 项 · 节点预警 ${horizons['alertsCount'] ?? 0}',
                        style: TextStyle(fontSize: 12.5, color: colors.textTertiary),
                      ),
                    ),
                    Icon(Icons.chevron_right, size: 18, color: colors.textTertiary),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              children: [
                for (final pair in const [
                  ('all', '全部'),
                  ('micro', '短期内务'),
                  ('daily', '每日执行'),
                  ('long', '长期战役'),
                ])
                  ChoiceChip(
                    label: Text(pair.$2),
                    selected: _horizonFilter == pair.$1,
                    onSelected: (_) => setState(() => _horizonFilter = pair.$1),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            if (filteredRoutines.isEmpty)
              Text('当前筛选下暂无积木，点右上角「新增积木」随时拼装。', style: TextStyle(fontSize: 12.5, color: colors.textTertiary))
            else
              for (final r in filteredRoutines) ...[
                Builder(builder: (_) {
                  final id = '${r['id'] ?? ''}';
                  final doneToday = r['doneToday'] == true;
                  final steps = (r['steps'] is List) ? (r['steps'] as List).map((e) => '$e').toList() : const <String>[];
                  final doneSteps = (r['doneStepsToday'] is List)
                      ? (r['doneStepsToday'] as List).whereType<num>().map((e) => e.toInt()).toSet()
                      : <int>{};
                  final pAction = _asMap(r['pluginAction']);
                  final pType = '${pAction['type'] ?? 'checklist'}';
                  final tierLabel = switch ('${r['tier']}') {
                    'long' => '长线',
                    'daily' => '每日',
                    _ => '内务',
                  };
                  return Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(10),
                      color: doneToday ? const Color(0x184CA87A) : Colors.black12,
                      border: Border.all(color: doneToday ? const Color(0x664CA87A) : Colors.white12),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            IconButton(
                              key: ValueKey('v6-routine-complete-$id'),
                              padding: EdgeInsets.zero,
                              constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
                              icon: Icon(
                                doneToday ? Icons.check_circle : Icons.radio_button_unchecked,
                                size: 20,
                                color: doneToday ? const Color(0xFF56D396) : colors.textTertiary,
                              ),
                              onPressed: _busy ? null : () => unawaited(_toggleOrCompleteRoutine(id)),
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${r['title'] ?? ''}',
                                    style: TextStyle(
                                      fontSize: 13.5,
                                      fontWeight: FontWeight.w600,
                                      decoration: doneToday ? TextDecoration.lineThrough : null,
                                    ),
                                  ),
                                  Text(
                                    '$tierLabel · ${r['category'] ?? ''} · ${r['durationMin'] ?? 5}m · 最低${r['energyMin'] ?? 'L0'} · 连胜${r['streak'] ?? 0}',
                                    style: TextStyle(fontSize: 11.5, color: colors.textTertiary),
                                  ),
                                ],
                              ),
                            ),
                            if (pType != 'checklist')
                              TextButton(
                                onPressed: _busy
                                    ? null
                                    : () => unawaited(_runSchedulerAction('run_routine', targetId: id, title: '${r['title'] ?? ''}')),
                                child: const Text('执行'),
                              ),
                            IconButton(
                              icon: Icon(Icons.delete_outline, size: 17, color: colors.textTertiary),
                              onPressed: _busy ? null : () => unawaited(_deleteRoutine(id)),
                            ),
                          ],
                        ),
                        if (steps.isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              for (var si = 0; si < steps.length; si++)
                                FilterChip(
                                  label: Text(steps[si], style: const TextStyle(fontSize: 11.5)),
                                  selected: doneSteps.contains(si),
                                  onSelected: _busy ? null : (_) => unawaited(_toggleOrCompleteRoutine(id, stepIndex: si)),
                                ),
                            ],
                          ),
                        ],
                      ],
                    ),
                  );
                }),
              ],
          ],
        ),
      ),
      _v6Card(
        child: Column(
          key: const ValueKey('v6-scheduler-rules-card'),
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('极度灵活规则引擎 (TCA · JSON Logic)', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600)),
                      Text(
                        '当前命中 ${matchedRules.length}/${rules.length} 条 · 按优先级自动裁决下一步',
                        style: TextStyle(fontSize: 12, color: colors.textTertiary),
                      ),
                    ],
                  ),
                ),
                TextButton(
                  key: const ValueKey('v6-scheduler-eval-rules-btn'),
                  onPressed: _busy ? null : () => unawaited(_evaluateRulesNow()),
                  child: const Text('试跑'),
                ),
                OutlinedButton(
                  key: const ValueKey('v6-scheduler-add-rule-btn'),
                  onPressed: _busy ? null : () => unawaited(_openAddRuleDialog()),
                  child: const Text('+ 规则'),
                ),
              ],
            ),
            const SizedBox(height: 10),
            for (final rule in rules) ...[
              Builder(builder: (_) {
                final rid = '${rule['id'] ?? ''}';
                final enabled = rule['enabled'] != false;
                final matched = rule['matched'] == true;
                final act = _asMap(rule['action']);
                return Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(10),
                    color: matched ? const Color(0x1AC5A059) : Colors.black12,
                    border: Border.all(color: matched ? const Color(0x88C5A059) : Colors.white12),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                StatusChip(
                                  tone: matched ? StatusTone.warn : (enabled ? StatusTone.ok : StatusTone.idle),
                                  label: matched ? '命中' : (enabled ? '待机' : '停用'),
                                ),
                                const SizedBox(width: 6),
                                Expanded(
                                  child: Text(
                                    '${rule['name'] ?? ''}',
                                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '触发: ${rule['trigger'] ?? 'tick'} → ${act['label'] ?? act['type'] ?? ''} · P${rule['priority'] ?? 60}',
                              style: TextStyle(fontSize: 11.5, color: colors.textTertiary),
                            ),
                          ],
                        ),
                      ),
                      Switch(
                        key: ValueKey('v6-rule-toggle-$rid'),
                        value: enabled,
                        onChanged: _busy ? null : (v) => unawaited(_toggleRule(rid, v)),
                      ),
                      IconButton(
                        icon: Icon(Icons.delete_outline, size: 17, color: colors.textTertiary),
                        onPressed: _busy ? null : () => unawaited(_deleteRule(rid)),
                      ),
                    ],
                  ),
                );
              }),
            ],
          ],
        ),
      ),
    ];
  }

  Widget _hwLamp(String label, bool on) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(999),
          color: on ? const Color(0x244CA87A) : Colors.black12,
          border: Border.all(color: on ? const Color(0xFF4CA87A) : Colors.white12),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 7,
              height: 7,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: on ? const Color(0xFF56D396) : Colors.grey,
              ),
            ),
            const SizedBox(width: 6),
            Text(label, style: const TextStyle(fontSize: 11.5)),
          ],
        ),
      );

  Widget _numSlider(String label, int value, int min, int max, ValueChanged<int> onChanged) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(label, style: const TextStyle(fontSize: 13)),
              const Spacer(),
              Text('$value', style: const TextStyle(color: Color(0xFFE8CF82), fontWeight: FontWeight.w600)),
            ],
          ),
          Slider(
            value: value.clamp(min, max).toDouble(),
            min: min.toDouble(),
            max: max.toDouble(),
            divisions: (max - min) > 40 ? 20 : (max - min),
            onChanged: (d) => onChanged(d.round()),
          ),
        ],
      );
}

/// 金液水波知识海储量动效绘制器。
class _KnowledgePoolRingPainter extends CustomPainter {
  const _KnowledgePoolRingPainter({required this.progress, required this.fillRatio});

  final double progress;
  final double fillRatio;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = math.min(size.width, size.height) / 2 - 4;

    canvas.drawCircle(
      center,
      radius,
      Paint()
        ..color = const Color(0x30C5A059)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2.2,
    );

    canvas.save();
    canvas.clipPath(Path()..addOval(Rect.fromCircle(center: center, radius: radius - 2)));

    final waterTop = size.height * (1.0 - fillRatio);
    final wavePath = Path()..moveTo(0, size.height);
    for (double x = 0; x <= size.width; x += 4) {
      final y = waterTop + math.sin((x / size.width) * math.pi * 2 + progress * math.pi * 2) * 3.5;
      wavePath.lineTo(x, y);
    }
    wavePath
      ..lineTo(size.width, size.height)
      ..close();

    canvas.drawPath(
      wavePath,
      Paint()
        ..color = const Color(0x42C5A059)
        ..style = PaintingStyle.fill,
    );
    canvas.restore();

    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius),
      -math.pi / 2,
      math.pi * 2 * fillRatio,
      false,
      Paint()
        ..color = const Color(0xFFE8CF82)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3
        ..strokeCap = StrokeCap.round,
    );
  }

  @override
  bool shouldRepaint(covariant _KnowledgePoolRingPainter oldDelegate) =>
      oldDelegate.progress != progress || oldDelegate.fillRatio != fillRatio;
}
