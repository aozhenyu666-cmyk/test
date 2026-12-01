import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../channels/proactive_state.dart';
import 'horizon_dossier_page.dart';
import 'self_os_cabinet_page.dart';
import 'wanshiming_page.dart';
import 'widgets/company_charts.dart';
import 'widgets/dependency_rail_painter.dart';
import 'widgets/editorial_theme.dart';

/// DSH Go · 完整公司制超级调度大盘 & NextTodo 地铁依赖轨道（暗墨鎏金编辑风）。
/// 融合：NextTodo DAG 轨道 × SELF OS 预设裁剪 × 点对点 JIT 变砖锁 × CFO 7天损益 × Shape Up 山丘图 × 舒时单轨运行条。
class StrategyHorizonsPage extends StatefulWidget {
  const StrategyHorizonsPage({
    super.key,
    this.channel,
    this.initialTab = 2,
  });

  final ProactiveChannel? channel;
  final int initialTab;

  static Future<void> open(
    BuildContext context, {
    ProactiveChannel? channel,
    int initialTab = 2,
  }) =>
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => StrategyHorizonsPage(channel: channel, initialTab: initialTab),
        ),
      );

  @override
  State<StrategyHorizonsPage> createState() => _StrategyHorizonsPageState();
}

class _StrategyHorizonsPageState extends State<StrategyHorizonsPage> {
  late final ProactiveChannel _channel = widget.channel ?? ProactiveChannel();

  bool _loading = true;
  bool _busy = false;
  String _selectedFolderId = '';
  String _energyGear = 'normal'; // 'full' | 'normal' | 'rescue3m'
  bool _showLegacyHorizons = false;

  Map<String, dynamic> _dagBoard = const {};
  Map<String, dynamic> _company = const {};
  Map<String, dynamic> _selfOs = const {};
  Map<String, dynamic> _jitStatus = const {};
  Map<String, dynamic> _horizons = const {};

  static const _quickApps = <(String label, String pkg)>[
    ('微信', 'com.tencent.mm'),
    ('Gemini', 'com.google.android.apps.bard'),
    ('浏览器', 'com.android.browser'),
    ('电话', 'com.android.dialer'),
    ('相册', 'com.android.gallery3d'),
    ('粉笔', 'com.fenbi.android.servant'),
    ('Obsidian', 'md.obsidian'),
    ('小红书', 'com.xingin.xhs'),
  ];

  @override
  void initState() {
    super.initState();
    unawaited(_refresh());
  }

  Future<void> _refresh() async {
    final results = await Future.wait<Map<String, dynamic>?>([
      _channel.dagOp({'action': 'list'}).catchError((_) => null),
      _channel.companyOp({'action': 'overview'}).catchError((_) => null),
      _channel.selfOsOp({'action': 'snapshot'}).catchError((_) => null),
      _channel.jitLeaseOp({'action': 'status'}).catchError((_) => null),
      _channel.horizonsOp().catchError((_) => null),
    ]);
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (results[0]?['board'] is Map) _dagBoard = EditorialTokens.asMap(results[0]!['board']);
      if (results[1] != null) _company = EditorialTokens.asMap(results[1]);
      if (results[2]?['selfOs'] is Map) _selfOs = EditorialTokens.asMap(results[2]!['selfOs']);
      if (results[3] != null) _jitStatus = EditorialTokens.asMap(results[3]);
      if (results[4] != null) {
        final h = EditorialTokens.asMap(results[4]);
        _horizons = h['horizons'] is Map ? EditorialTokens.asMap(h['horizons']) : h;
      }
      final pol = EditorialTokens.asMap(_company['policy']);
      final floor = EditorialTokens.asInt(pol['dailyFloorMinutes'], 60);
      _energyGear = floor <= 5 ? 'rescue3m' : (floor >= 90 ? 'full' : 'normal');
    });
  }

  Set<String> get _disabledFeatures {
    final wc = EditorialTokens.asMap(_selfOs['workspaceConfig']);
    final list = wc['disabledFeatures'];
    return list is List ? {for (final x in list) '$x'} : const {};
  }

  bool _enabled(String feature) => !_disabledFeatures.contains(feature);

  void _toast(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _toggleBrick(bool next) async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.jitLeaseOp({
      'action': 'toggle_brick',
      'enabled': next,
      'reason': next ? '开启默认近变砖底态' : '暂停变砖底态',
    });
    await _refresh();
    if (!mounted) return;
    setState(() => _busy = false);
    if (res?['deferredT1'] == true) {
      _toast('${res?['message'] ?? '放松调整将在明日生效'}');
    } else {
      _toast(next ? '🧱 已启用「默认近变砖底态」：未申请节点或余额前仅留 5 生存通道' : '已调整底态');
    }
  }

  Future<void> _setEnergyGear(String gear) async {
    if (_busy || _energyGear == gear) return;
    final mins = gear == 'rescue3m' ? 3 : (gear == 'full' ? 90 : 60);
    setState(() => _busy = true);
    final res = await _channel.companyOp({
      'action': 'policy_mutate',
      'actor': 'two_fish',
      'dailyFloorMinutes': mins,
      'reason': '作战大盘三档电量切换 ($gear)',
    });
    await _refresh();
    if (!mounted) return;
    setState(() => _busy = false);
    _toast(res?['ok'] == true ? '✓ 已切至「${gear == 'rescue3m' ? '残血3m保火种' : (gear == 'full' ? '满电攻坚' : '常规推进')}」' : '切换未成功');
  }

  Future<void> _redeemReward() async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.jitLeaseOp({'action': 'redeem_reward', 'minutes': 15});
    await _refresh();
    if (!mounted) return;
    setState(() => _busy = false);
    _toast('${res?['note'] ?? res?['error'] ?? '兑换完成'}');
  }

  Future<void> _openJitLaunchSheet(Map<String, dynamic> task) async {
    final initApps = (task['allowApps'] is List) ? {for (final x in task['allowApps'] as List) '$x'} : <String>{};
    var mins = EditorialTokens.asInt(task['leaseMinutes'], 20).clamp(5, 120);
    final customCtrl = TextEditingController();
    final revealBody = '${task['visibleRevealBody'] ?? task['revealBody'] ?? ''}';
    final thinkPrompt = '${task['thinkPrompt'] ?? ''}';

    final ok = await showModalBottomSheet<bool>(
      context: context,
      backgroundColor: EditorialTokens.surface,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.viewInsetsOf(ctx).bottom + 24),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('JIT 点对点白名单开工单', style: TextStyle(color: EditorialTokens.goldBright, fontSize: 18, fontWeight: FontWeight.w800)),
                const SizedBox(height: 6),
                Text('${task['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 15, fontWeight: FontWeight.w700)),
                if (revealBody.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: EditorialTokens.cardDeco(highlighted: true, radius: 12),
                    child: Text(revealBody, style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 12.5, height: 1.45)),
                  ),
                ],
                if (thinkPrompt.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text('验收问题：$thinkPrompt', style: const TextStyle(color: EditorialTokens.gold, fontSize: 12, fontWeight: FontWeight.w600)),
                ],
                const SizedBox(height: 12),
                const Text('本步精确调用哪几个 App？（其余全锁，到点瞬间强拉回砖）', style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final app in _quickApps)
                      FilterChip(
                        label: Text(app.$1, style: const TextStyle(fontSize: 11.5)),
                        selected: initApps.contains(app.$2) || initApps.contains(app.$1),
                        selectedColor: EditorialTokens.gold.withValues(alpha: 0.25),
                        onSelected: (v) => setSheet(() {
                          if (v) {
                            initApps.add(app.$2);
                          } else {
                            initApps.remove(app.$2);
                            initApps.remove(app.$1);
                          }
                        }),
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: customCtrl,
                  style: const TextStyle(color: EditorialTokens.ink, fontSize: 12.5),
                  decoration: const InputDecoration(
                    labelText: '额外包名/工具（逗号分隔，可选）',
                    labelStyle: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12),
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    const Text('精确时限：', style: TextStyle(color: EditorialTokens.inkBody, fontSize: 13)),
                    for (final m in const [10, 15, 25, 45])
                      Padding(
                        padding: const EdgeInsets.only(right: 6),
                        child: ChoiceChip(
                          label: Text('${m}m', style: const TextStyle(fontSize: 11.5)),
                          selected: mins == m,
                          onSelected: (_) => setSheet(() => mins = m),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 14),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: EditorialTokens.gold, foregroundColor: EditorialTokens.bg),
                  onPressed: () => Navigator.of(ctx).pop(true),
                  child: Text('批准这 ${mins}m 白名单并单轨开工'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    if (ok == true) {
      final extra = customCtrl.text.split(RegExp(r'[,，\s]+')).map((e) => e.trim()).where((e) => e.isNotEmpty);
      initApps.addAll(extra);
      setState(() => _busy = true);
      final res = await _channel.dagOp({
        'action': 'start_step_lease',
        'taskId': '${task['id']}',
        'allowApps': initApps.toList(),
        'leaseMinutes': mins,
      });
      await _refresh();
      if (mounted) {
        setState(() => _busy = false);
        _toast(res?['ok'] == true ? '✓ 已开单轨与 ${mins}m 点对点白名单' : '${res?['error'] ?? '开窗失败'}');
      }
    }
    customCtrl.dispose();
  }

  Future<void> _openVerifySheet(Map<String, dynamic> task) async {
    const causes = [
      '已按预期拿到客观事实/结论',
      '卡在上坡：缺前置线索或不会做',
      '中途分神滑进信息流',
      '低电量仅推进局部，留断点下班接',
    ];
    var selectedCause = causes[0];
    final evidenceCtrl = TextEditingController();
    final bpCtrl = TextEditingController(text: '${task['lastBreakpoint'] ?? ''}');
    final thinkPrompt = '${task['thinkPrompt'] ?? ''}';
    String? errMsg;

    final passed = await showModalBottomSheet<bool>(
      context: context,
      backgroundColor: EditorialTokens.surface,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Padding(
          padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.viewInsetsOf(ctx).bottom + 24),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('冷静反敷衍验收台（90% 预填）', style: TextStyle(color: EditorialTokens.goldBright, fontSize: 18, fontWeight: FontWeight.w800)),
                const SizedBox(height: 6),
                Text('${task['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 14.5, fontWeight: FontWeight.w700)),
                if (thinkPrompt.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text('固定追问：$thinkPrompt', style: const TextStyle(color: EditorialTokens.gold, fontSize: 12.5)),
                ],
                const SizedBox(height: 10),
                const Text('1. 点选本次真实状况（免空白构思）', style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12)),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final c in causes)
                      ChoiceChip(
                        label: Text(c, style: const TextStyle(fontSize: 11.5)),
                        selected: selectedCause == c,
                        onSelected: (_) => setSheet(() => selectedCause = c),
                      ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: evidenceCtrl,
                  maxLines: 3,
                  style: const TextStyle(color: EditorialTokens.ink, fontSize: 13),
                  decoration: const InputDecoration(
                    labelText: '2. 客观结论 / 回答要点（拒收“嗯/还行”等敷衍词）*',
                    labelStyle: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12),
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: bpCtrl,
                  style: const TextStyle(color: EditorialTokens.ink, fontSize: 12.5),
                  decoration: const InputDecoration(
                    labelText: '3. 下次 10 秒物理起步断点（写回轨道永久记忆）',
                    labelStyle: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12),
                  ),
                ),
                if (errMsg != null) ...[
                  const SizedBox(height: 8),
                  Text(errMsg!, style: const TextStyle(color: EditorialTokens.crimson, fontSize: 12)),
                ],
                const SizedBox(height: 14),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: EditorialTokens.emerald, foregroundColor: EditorialTokens.bg),
                  onPressed: () async {
                    final res = await _channel.dagOp({
                      'action': 'complete_verified',
                      'taskId': '${task['id']}',
                      'rootCauseChoice': selectedCause,
                      'evidenceSummary': evidenceCtrl.text.trim(),
                      'breakpoint': bpCtrl.text.trim(),
                    });
                    if (!ctx.mounted) return;
                    if (res?['ok'] == true) {
                      Navigator.of(ctx).pop(true);
                    } else {
                      setSheet(() => errMsg = '${res?['error'] ?? '验收未通过，请补充真实结论'}');
                    }
                  },
                  child: Text('提交验收 · 领 +${task['rewardMinutes'] ?? 15}m 奖励并点亮下一步'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    evidenceCtrl.dispose();
    bpCtrl.dispose();
    if (passed == true) {
      await _refresh();
      _toast('✓ 验真过关！已点亮后续轨道并打入奖励余额池');
    }
  }

  Future<void> _openImportPlaybookDialog() async {
    final ctrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: EditorialTokens.surface,
        title: const Text('导入 Gemini【大肥鱼分析剧本】', style: TextStyle(color: EditorialTokens.ink, fontSize: 16)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              '粘贴 Gemini 生成的分步剧本，自动解析成 NextTodo 依赖轨道并开启逐步揭示锁。',
              style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12),
            ),
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: () async {
                  final data = await Clipboard.getData('text/plain');
                  if (data?.text != null) ctrl.text = data!.text!;
                },
                icon: const Icon(Icons.content_paste, size: 15),
                label: const Text('粘贴剪贴板'),
              ),
            ),
            TextField(
              controller: ctrl,
              maxLines: 7,
              style: const TextStyle(color: EditorialTokens.ink, fontSize: 12),
              decoration: const InputDecoration(
                hintText: '【大肥鱼分析剧本】省考选岗\nStep 1 | 目标：... | 需调用：浏览器 15m | 奖励：+15m\n揭示材料：...\n思考验收：...',
                hintStyle: TextStyle(color: EditorialTokens.inkSubtle, fontSize: 11),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('解析导入轨道')),
        ],
      ),
    );
    if (ok == true && ctrl.text.trim().isNotEmpty) {
      setState(() => _busy = true);
      final res = await _channel.dagOp({'action': 'import_playbook', 'rawText': ctrl.text.trim(), 'track': 'primary'});
      await _refresh();
      if (mounted) {
        setState(() => _busy = false);
        _toast(res?['ok'] == true ? '✓ 已导入轨道并锁定未解锁步骤' : '${res?['error'] ?? '导入被 CFO WIP 闸门拦截'}');
      }
    }
    ctrl.dispose();
  }

  Future<void> _openBoardroomModal() async {
    final res = await _channel.companyOp({'action': 'weekly_boardroom'});
    if (!mounted) return;
    final br = EditorialTokens.asMap(res?['boardroom']);
    final questions = (br['questions'] is List) ? (br['questions'] as List).map((e) => '$e').toList() : const <String>[];
    final campaigns = EditorialTokens.asListOfMaps(br['campaigns']);

    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: EditorialTokens.surface,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('周度经营董事会（董事长裁决）', style: TextStyle(color: EditorialTokens.goldBright, fontSize: 18, fontWeight: FontWeight.w800)),
              const SizedBox(height: 10),
              for (final q in questions)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Text('• $q', style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 13, height: 1.4)),
                ),
              const SizedBox(height: 10),
              for (final c in campaigns)
                Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.all(10),
                  decoration: EditorialTokens.cardDeco(),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${c['title']} (${c['doneCount']}/${c['totalCount']})', style: const TextStyle(color: EditorialTokens.ink, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 6),
                      Row(
                        children: [
                          TextButton(
                            onPressed: () async {
                              await _channel.companyOp({'action': 'boardroom_decide', 'folderId': c['folderId'], 'decision': 'continue'});
                              if (ctx.mounted) Navigator.of(ctx).pop();
                            },
                            child: const Text('续推'),
                          ),
                          TextButton(
                            onPressed: () async {
                              await _channel.companyOp({'action': 'boardroom_decide', 'folderId': c['folderId'], 'decision': 'circuit_break'});
                              if (ctx.mounted) Navigator.of(ctx).pop();
                            },
                            child: const Text('熔断止损', style: TextStyle(color: EditorialTokens.crimson)),
                          ),
                          TextButton(
                            onPressed: () async {
                              await _channel.companyOp({'action': 'boardroom_decide', 'folderId': c['folderId'], 'decision': 'archive_stele'});
                              if (ctx.mounted) Navigator.of(ctx).pop();
                            },
                            child: const Text('结项入万世铭', style: TextStyle(color: EditorialTokens.gold)),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
    await _refresh();
  }

  Future<void> _throwInspirationQuick(String activeTaskId) async {
    final ctrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: EditorialTokens.surface,
        title: const Text('1 秒杂念中转匣（绝不切出当下）', style: TextStyle(color: EditorialTokens.ink, fontSize: 15)),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          style: const TextStyle(color: EditorialTokens.ink),
          decoration: const InputDecoration(hintText: '突然想起来的事先丢进来，收工再部署...'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('暂存')),
        ],
      ),
    );
    if (ok == true && ctrl.text.trim().isNotEmpty) {
      await _channel.dagOp({'action': 'inspirations_add', 'text': ctrl.text.trim(), 'sourceTaskId': activeTaskId});
      _toast('✓ 已扔进舒时待部署杂念池，继续当前一棒');
      await _refresh();
    }
    ctrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final folders = EditorialTokens.asListOfMaps(_dagBoard['folders']).where((f) => f['archived'] != true).toList();
    final allTasks = EditorialTokens.asListOfMaps(_dagBoard['tasks']);
    final filteredTasks = _selectedFolderId.isEmpty
        ? allTasks
        : allTasks.where((t) => '${t['folderId'] ?? ''}' == _selectedFolderId).toList();
    final rawEdges = (_dagBoard['edges'] is List)
        ? [
            for (final e in _dagBoard['edges'] as List)
              if (e is List && e.length >= 2) ['${e[0]}', '${e[1]}'],
          ]
        : const <List<String>>[];

    final runState = EditorialTokens.asMap(_dagBoard['runState']);
    final activeTaskId = '${runState['activeTaskId'] ?? ''}';
    final activeTask = activeTaskId.isEmpty
        ? null
        : allTasks.cast<Map<String, dynamic>?>().firstWhere((t) => '${t?['id'] ?? ''}' == activeTaskId, orElse: () => null);

    final bots = EditorialTokens.asListOfMaps(_company['botBoard']);
    final pnl7d = EditorialTokens.asMap(_company['pnl7d']);
    final drift = EditorialTokens.asMap(_company['drift']);
    final campaigns = EditorialTokens.asListOfMaps(_company['campaigns']);
    final importantDays = EditorialTokens.asListOfMaps(_selfOs['importantDays']);
    final brickMap = EditorialTokens.asMap(_jitStatus['brick']);
    final rewardPool = EditorialTokens.asMap(_jitStatus['rewardPool']);
    final brickOn = brickMap['invincibleBrick'] == true;
    final balMin = EditorialTokens.asInt(rewardPool['balanceMinutes']);
    final todayYmd = '${_dagBoard['today'] ?? DateTime.now().toIso8601String().substring(0, 10)}';

    return Theme(
      data: ThemeData.dark(useMaterial3: true).copyWith(
        scaffoldBackgroundColor: EditorialTokens.bg,
        colorScheme: const ColorScheme.dark(
          primary: EditorialTokens.gold,
          secondary: EditorialTokens.emerald,
          surface: EditorialTokens.surface,
        ),
      ),
      child: Scaffold(
        backgroundColor: EditorialTokens.bg,
        appBar: AppBar(
          backgroundColor: EditorialTokens.bg,
          foregroundColor: EditorialTokens.ink,
          title: const Text('公司调度台 · 依赖轨道', style: TextStyle(fontSize: 16.5, fontWeight: FontWeight.w800)),
          actions: [
            IconButton(
              tooltip: 'SELF OS 个人内阁与拆弹',
              onPressed: () => unawaited(SelfOsCabinetPage.open(context, channel: _channel).then((_) => _refresh())),
              icon: const Icon(Icons.dashboard_customize_outlined, color: EditorialTokens.gold),
            ),
            IconButton(
              tooltip: '原版《万世铭》档案馆',
              onPressed: () => unawaited(WanshimingPage.open(context, channel: _channel)),
              icon: const Icon(Icons.auto_awesome_outlined, color: EditorialTokens.inkMuted),
            ),
            IconButton(
              tooltip: '刷新',
              onPressed: () => unawaited(_refresh()),
              icon: const Icon(Icons.refresh_rounded),
            ),
          ],
        ),
        body: _loading
            ? const Center(child: CircularProgressIndicator(color: EditorialTokens.gold))
            : Column(
                children: [
                  Expanded(
                    child: RefreshIndicator(
                      onRefresh: _refresh,
                      child: ListView(
                        padding: const EdgeInsets.fromLTRB(14, 6, 14, 90),
                        children: [
                          // 顶部 JIT 变砖锁 + 双池余额 + 快捷入口
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: EditorialTokens.cardDeco(highlighted: brickOn),
                            child: Column(
                              children: [
                                Row(
                                  children: [
                                    Icon(
                                      brickOn ? Icons.shield_rounded : Icons.shield_outlined,
                                      color: brickOn ? EditorialTokens.gold : EditorialTokens.inkMuted,
                                      size: 18,
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        brickOn ? '近变砖底态守护中（仅留 5 生存通道）' : '默认近变砖底态未开启',
                                        style: const TextStyle(color: EditorialTokens.ink, fontSize: 12.5, fontWeight: FontWeight.w700),
                                      ),
                                    ),
                                    Switch.adaptive(
                                      value: brickOn,
                                      activeTrackColor: EditorialTokens.gold,
                                      onChanged: _busy ? null : (v) => unawaited(_toggleBrick(v)),
                                    ),
                                  ],
                                ),
                                const Divider(color: EditorialTokens.hairline, height: 12),
                                Row(
                                  children: [
                                    Text('奖励池：$balMin m', style: const TextStyle(color: EditorialTokens.goldBright, fontSize: 13, fontWeight: FontWeight.w800)),
                                    const SizedBox(width: 8),
                                    OutlinedButton(
                                      style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4), minimumSize: const Size(0, 28)),
                                      onPressed: balMin <= 0 || _busy ? null : () => unawaited(_redeemReward()),
                                      child: const Text('兑换 15m', style: TextStyle(fontSize: 11.5)),
                                    ),
                                    const Spacer(),
                                    SegmentedButton<String>(
                                      showSelectedIcon: false,
                                      style: SegmentedButton.styleFrom(
                                        padding: const EdgeInsets.symmetric(horizontal: 6),
                                        visualDensity: VisualDensity.compact,
                                        textStyle: const TextStyle(fontSize: 10.5),
                                      ),
                                      segments: const [
                                        ButtonSegment(value: 'rescue3m', label: Text('残血3m')),
                                        ButtonSegment(value: 'normal', label: Text('常规')),
                                        ButtonSegment(value: 'full', label: Text('满电')),
                                      ],
                                      selected: {_energyGear},
                                      onSelectionChanged: (s) => unawaited(_setEnergyGear(s.first)),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 10),
                          if (_enabled('bot_board') && bots.isNotEmpty) ...[
                            BotBoardStrip(
                              bots: bots,
                              onTapBot: (b) {
                                if ('${b['id']}' == 'life-risk-desk') {
                                  unawaited(SelfOsCabinetPage.open(context, channel: _channel, initialTab: 1));
                                } else {
                                  unawaited(_openBoardroomModal());
                                }
                              },
                            ),
                            const SizedBox(height: 10),
                          ],
                          if (_enabled('cfo_pnl') && pnl7d.isNotEmpty) ...[
                            CfoTimePnlBar(pnl7d: pnl7d, drift: drift),
                            const SizedBox(height: 10),
                          ],
                          if (campaigns.isNotEmpty) ...[
                            HillChartCard(campaigns: campaigns),
                            const SizedBox(height: 10),
                          ],
                          if (_enabled('important_days') && importantDays.isNotEmpty) ...[
                            SizedBox(
                              height: 32,
                              child: ListView(
                                scrollDirection: Axis.horizontal,
                                children: [
                                  for (final d in importantDays)
                                    Padding(
                                      padding: const EdgeInsets.only(right: 6),
                                      child: EditorialTokens.pillBadge('📅 ${d['title']} · ${d['date']}', color: EditorialTokens.sky),
                                    ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 10),
                          ],
                          // 轨道头部操作与文件夹筛选
                          Row(
                            children: [
                              const Text('NextTodo 地铁依赖轨道', style: TextStyle(color: EditorialTokens.ink, fontSize: 15, fontWeight: FontWeight.w800)),
                              const Spacer(),
                              TextButton.icon(
                                onPressed: () => unawaited(_openImportPlaybookDialog()),
                                icon: const Icon(Icons.playlist_add, size: 17, color: EditorialTokens.gold),
                                label: const Text('导入剧本', style: TextStyle(color: EditorialTokens.gold, fontSize: 12)),
                              ),
                              TextButton.icon(
                                onPressed: () => unawaited(_openBoardroomModal()),
                                icon: const Icon(Icons.gavel_rounded, size: 16, color: EditorialTokens.inkMuted),
                                label: const Text('董事会', style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12)),
                              ),
                            ],
                          ),
                          if (folders.isNotEmpty)
                            SizedBox(
                              height: 36,
                              child: ListView(
                                scrollDirection: Axis.horizontal,
                                children: [
                                  Padding(
                                    padding: const EdgeInsets.only(right: 6),
                                    child: ChoiceChip(
                                      label: const Text('全部轨道', style: TextStyle(fontSize: 11.5)),
                                      selected: _selectedFolderId.isEmpty,
                                      onSelected: (_) => setState(() => _selectedFolderId = ''),
                                    ),
                                  ),
                                  for (final f in folders)
                                    Padding(
                                      padding: const EdgeInsets.only(right: 6),
                                      child: ChoiceChip(
                                        label: Text('${f['name'] ?? ''}', style: const TextStyle(fontSize: 11.5)),
                                        selected: _selectedFolderId == '${f['id']}',
                                        onSelected: (_) => setState(() => _selectedFolderId = '${f['id']}'),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          const SizedBox(height: 8),
                          DependencyRailList(
                            tasks: filteredTasks,
                            edges: rawEdges,
                            activeTaskId: activeTaskId,
                            todayYmd: todayYmd,
                            onStartTap: (t) => unawaited(_openJitLaunchSheet(t)),
                            onVerifyTap: (t) => unawaited(_openVerifySheet(t)),
                            onDropTap: (t) async {
                              await _channel.dagOp({'action': 'drop_task', 'taskId': '${t['id']}', 'dropped': true});
                              await _refresh();
                              _toast('已放弃「${t['title']}」（保留记录且不挡后续）');
                            },
                          ),
                          const SizedBox(height: 16),
                          // 兼容原三层长期目标档案入口（折叠保留，零丢失）
                          InkWell(
                            onTap: () => setState(() => _showLegacyHorizons = !_showLegacyHorizons),
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                              decoration: EditorialTokens.cardDeco(),
                              child: Row(
                                children: [
                                  const Text('传统长期/中期节点档案 (horizons)', style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12.5)),
                                  const Spacer(),
                                  Icon(_showLegacyHorizons ? Icons.expand_less : Icons.expand_more, color: EditorialTokens.inkMuted, size: 18),
                                ],
                              ),
                            ),
                          ),
                          if (_showLegacyHorizons) ...[
                            const SizedBox(height: 8),
                            for (final h in [
                              ...EditorialTokens.asListOfMaps(_horizons['long']),
                              ...EditorialTokens.asListOfMaps(_horizons['medium']),
                            ])
                              ListTile(
                                tileColor: EditorialTokens.surface,
                                title: Text('${h['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 13)),
                                subtitle: Text('${h['doneSteps'] ?? 0}/${h['targetSteps'] ?? 5} · ${h['due'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 11.5)),
                                trailing: const Icon(Icons.chevron_right, color: EditorialTokens.inkMuted),
                                onTap: () => unawaited(HorizonDossierPage.open(context, horizonId: '${h['id']}', channel: _channel)),
                              ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  ShushiRunDock(
                    activeTask: activeTask,
                    runState: runState,
                    onThrowInspiration: () {
                      if (activeTask != null) unawaited(_throwInspirationQuick('${activeTask['id']}'));
                    },
                    onStopTap: () async {
                      await _channel.dagOp({'action': 'stop_run'});
                      await _refresh();
                      _toast('已暂停单轨并立即收回白名单回砖态');
                    },
                    onVerifyTap: () {
                      if (activeTask != null) unawaited(_openVerifySheet(activeTask));
                    },
                  ),
                ],
              ),
      ),
    );
  }
}
