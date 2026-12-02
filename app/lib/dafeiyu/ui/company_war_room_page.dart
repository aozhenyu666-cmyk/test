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

/// DSH Go · 完整公司制超级调度大盘 & NextTodo 地铁依赖轨道（MengTo 暗墨玻璃与工程边框设计系统）。
class CompanyWarRoomPage extends StatefulWidget {
  const CompanyWarRoomPage({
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
          builder: (_) => CompanyWarRoomPage(channel: channel, initialTab: initialTab),
        ),
      );

  @override
  State<CompanyWarRoomPage> createState() => _CompanyWarRoomPageState();
}

class _CompanyWarRoomPageState extends State<CompanyWarRoomPage> {
  late final ProactiveChannel _channel = widget.channel ?? ProactiveChannel();

  bool _loading = true;
  bool _busy = false;
  String _selectedFolderId = '';
  String _layerFilter = ''; // '' | 'initial' | 'trial' | 'iterate'
  String _energyGear = 'normal'; // 'full' | 'normal' | 'rescue3m'
  bool _showLegacyHorizons = false;
  bool _showDailyPnl = false;

  Map<String, dynamic> _dagBoard = const {};
  Map<String, dynamic> _company = const {};
  Map<String, dynamic> _selfOs = const {};
  Map<String, dynamic> _jitStatus = const {};
  Map<String, dynamic> _horizons = const {};
  Map<String, dynamic> _invincible = const {};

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

  static const _geminiPlaybookPromptTemplate = '''
请把这件事拆成可直接导入大肥鱼 NextTodo 轨道的分步剧本（严格按此格式，不要写多余说教）：
【大肥鱼分析剧本】<任务总标题>
Step 1 | 目标：<最小物理动作> | 需调用：<所需App 如 微信/浏览器/电话> 15m | 奖励：+15m
揭示材料：<这一步需要的清单、话术或避坑要点>
思考验收：<做完后必须回答的具体数字/事实>
Step 2 | 目标：<下一步> | 需调用：<所需App> 20m | 奖励：+20m
揭示材料：<第2步关键细节>
思考验收：<第2步客观验收点>
''';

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
      _channel.invincibleStatus().catchError((_) => null),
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
      if (results[5] != null) _invincible = EditorialTokens.asMap(results[5]);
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
    if (!next && _invincible['invincibleEnabled'] == true && _invincible['pendingReady'] != true) {
      _toast('Mindful Invincible 硬锁运行中：关闭近变砖底态请先在下方护盾卡走延迟解锁冷却');
      return;
    }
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
      _toast(next ? '已启用默认近变砖底态：未申请节点或余额前仅留 5 生存通道' : '已调整底态');
    }
  }

  Future<void> _onShieldChanged() async {
    await _refresh();
    final brickMap = EditorialTokens.asMap(_jitStatus['brick']);
    if (_invincible['invincibleEnabled'] == true && brickMap['invincibleBrick'] != true) {
      await _channel.jitLeaseOp({
        'action': 'toggle_brick',
        'enabled': true,
        'reason': 'Mindful 硬锁联动开启近变砖底态',
      });
      await _refresh();
    }
  }

  Future<void> _copyGeminiPlaybookPrompt() async {
    await Clipboard.setData(const ClipboardData(text: _geminiPlaybookPromptTemplate));
    _toast('已复制【大肥鱼分析剧本】拆解指令，直接粘贴发给 Gemini 即可');
  }

  Future<void> _openQuickAddTaskDialog() async {
    final res = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _QuickAddDagTaskDialog(
        channel: _channel,
        folderId: _selectedFolderId,
        quickApps: _quickApps,
      ),
    );
    if (res != null && res['ok'] == true) {
      await _refresh();
      _toast('已添加单步「${EditorialTokens.asMap(res['task'])['title'] ?? ''}」到依赖轨道');
    }
  }

  Future<void> _openCreateFolderDialog() async {
    final res = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _CreateFolderDialog(channel: _channel),
    );
    if (res != null && res['ok'] == true) {
      final folder = EditorialTokens.asMap(res['folder']);
      setState(() => _selectedFolderId = '${folder['id'] ?? _selectedFolderId}');
      await _refresh();
      _toast('已创建新轨道「${folder['name'] ?? ''}」');
    }
  }

  Future<void> _openCloneFolderDialog() async {
    if (_selectedFolderId.isEmpty) {
      _toast('请先在下方轨道条点击选中一条要复制的轨道');
      return;
    }
    final newName = await MengToPromptDialog.show(
      context,
      title: '克隆当前轨道模板',
      subtitle: '连同步骤节点与前置依赖连线一键复制到新战役（自动重置为待做状态）。',
      labelText: '新轨道名称 *',
      hintText: '如：2026 国考二轮套题冲刺',
      confirmLabel: '确认克隆',
    );
    if (newName == null || newName.isEmpty) return;
    setState(() => _busy = true);
    final res = await _channel.dagOp({
      'action': 'clone_template',
      'folderId': _selectedFolderId,
      'newName': newName,
    });
    await _refresh();
    if (!mounted) return;
    setState(() => _busy = false);
    if (res?['ok'] == true) {
      final f = EditorialTokens.asMap(res?['folder']);
      if ('${f['id'] ?? ''}'.isNotEmpty) setState(() => _selectedFolderId = '${f['id']}');
      _toast('已克隆轨道模板「$newName」');
    } else {
      _toast('${res?['error'] ?? '克隆失败'}');
    }
  }

  Future<void> _openManageEdgesSheet(Map<String, dynamic> task, List<Map<String, dynamic>> folderTasks, List<List<String>> edges) async {
    final tid = '${task['id'] ?? ''}';
    final peers = folderTasks.where((t) => '${t['id'] ?? ''}' != tid).toList();
    if (peers.isEmpty) {
      _toast('同一轨道至少需要 2 个步骤才可建立前置依赖连线');
      return;
    }
    final existingBefores = {
      for (final e in edges)
        if (e.length >= 2 && e[1] == tid) e[0],
    };

    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(12, 0, 12, MediaQuery.viewInsetsOf(ctx).bottom + 14),
        child: MengToFrostedShell(
          highlighted: true,
          radius: 24,
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 20),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SheetDragHandle(
                  eyebrow: 'NEXTTODO // KAHN DAG EDGES',
                  title: '前置连线 · ${task['title'] ?? ''}',
                ),
                const SizedBox(height: 6),
                const Text(
                  '勾选必须先完成的步骤（自动运行 Kahn 环路检测 + 传递约简）',
                  style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12),
                ),
                const SizedBox(height: 10),
                for (final p in peers)
                  CheckboxListTile(
                    value: existingBefores.contains('${p['id']}'),
                    activeColor: EditorialTokens.goldBright,
                    contentPadding: EdgeInsets.zero,
                    title: Text('${p['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 13)),
                    onChanged: (v) async {
                      final beforeId = '${p['id'] ?? ''}';
                      final act = v == true ? 'add_edge' : 'remove_edge';
                      final res = await _channel.dagOp({'action': act, 'beforeId': beforeId, 'afterId': tid});
                      if (!ctx.mounted) return;
                      if (res?['ok'] == true) {
                        Navigator.of(ctx).pop();
                        await _refresh();
                        _toast(v == true ? '已连接前置依赖' : '已移除前置依赖');
                      } else {
                        _toast('${res?['error'] ?? '连线被 DAG 环路保护拦截'}');
                      }
                    },
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _openLogOfflineDialog() async {
    final res = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _LogOfflineSessionDialog(channel: _channel),
    );
    if (res != null && res['ok'] == true) {
      await _refresh();
      _toast('已记入 Tally 时间损益与推进台（实然时段，不影响真验收计数）');
    }
  }

  Future<void> _openSingleStepFocusPage(Map<String, dynamic> activeTask, Map<String, dynamic> runState) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => _SingleStepFocusPage(
          task: activeTask,
          runState: runState,
          onThrowInspiration: () => unawaited(_throwInspirationQuick('${activeTask['id'] ?? ''}')),
          onStop: () async {
            await _channel.dagOp({'action': 'stop_run'});
            if (mounted) await _refresh();
          },
          onVerify: () => unawaited(_openVerifySheet(activeTask)),
        ),
      ),
    );
    if (mounted) unawaited(_refresh());
  }

  Future<void> _setWorkspacePreset(String preset) async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.selfOsOp({'action': 'workspace_config', 'preset': preset});
    await _refresh();
    if (!mounted) return;
    setState(() => _busy = false);
    final label = preset == 'minimal' ? '极简 5 项' : (preset == 'standard' ? '常规 9 项' : '完整内阁');
    _toast(res?['ok'] == true ? '已切为「$label」（做减法不删数据）' : '切换未成功');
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
    _toast(res?['ok'] == true ? '已切至${gear == 'rescue3m' ? '残血 3m 保火种' : (gear == 'full' ? '满电攻坚' : '常规推进')}' : '切换未成功');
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

  Future<void> _openBotInspectorSheet(Map<String, dynamic> bot) async {
    final bid = '${bot['id'] ?? ''}';
    final st = '${bot['state'] ?? 'idle'}';
    final (stCode, stColor) = switch (st) {
      'needs_you' => ('NEEDS YOU', EditorialTokens.crimson),
      'working' => ('WORKING', EditorialTokens.gold),
      'review' => ('REVIEW', EditorialTokens.sky),
      _ => ('IDLE', EditorialTokens.inkMuted),
    };
    final pol = EditorialTokens.asMap(_company['policy']);
    final floorMin = EditorialTokens.asInt(pol['dailyFloorMinutes'], 60);
    final cooldownMin = EditorialTokens.asInt(pol['popupCooldownMinutes'], 25);
    final adaptiveMode = '${pol['adaptiveMode'] ?? 'standard'}';
    final pendingT1 = (pol['pendingT1Relaxations'] is List) ? (pol['pendingT1Relaxations'] as List).length : 0;
    final watchdogAlert = '${_company['watchdogAlert'] ?? ''}';

    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(12, 0, 12, MediaQuery.viewInsetsOf(ctx).bottom + 14),
        child: MengToFrostedShell(
          highlighted: st == 'needs_you',
          accent: stColor,
          radius: 24,
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 20),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                SheetDragHandle(
                  eyebrow: 'PIBOT // AGENT INSPECTOR',
                  title: '${bot['name'] ?? ''}',
                  trailing: MonoTag(text: stCode, color: stColor),
                ),
                const SizedBox(height: 14),
                MengToGlassCard(
                  leftAccentColor: stColor,
                  radius: 14,
                  padding: const EdgeInsets.all(12),
                  elevation: MengToElevation.none,
                  child: Text(
                    '${bot['summary'] ?? ''}',
                    style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 13, height: 1.45),
                  ),
                ),
                const SizedBox(height: 10),
                MengToGlassCard(
                  radius: 14,
                  padding: const EdgeInsets.all(12),
                  elevation: MengToElevation.none,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'SAFETY ENVELOPE // 策略包络线',
                        style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkMuted, fontSize: 10, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          MonoTag(text: 'FLOOR ${floorMin}m', color: EditorialTokens.gold),
                          MonoTag(text: 'COOLDOWN ${cooldownMin}m', color: EditorialTokens.sky),
                          MonoTag(text: 'MODE $adaptiveMode', color: EditorialTokens.emerald),
                          if (pendingT1 > 0) MonoTag(text: 'T+1 PENDING ($pendingT1)', color: EditorialTokens.crimson),
                        ],
                      ),
                      if (watchdogAlert.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Text(watchdogAlert, style: const TextStyle(color: EditorialTokens.crimson, fontSize: 11.5, height: 1.35)),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                if (bid == 'life-risk-desk')
                  FilledButton.icon(
                    style: FilledButton.styleFrom(backgroundColor: EditorialTokens.primaryCta, foregroundColor: Colors.white),
                    onPressed: () {
                      Navigator.of(ctx).pop();
                      unawaited(SelfOsCabinetPage.open(context, channel: _channel, initialTab: 1).then((_) => _refresh()));
                    },
                    icon: const Icon(Icons.radar_rounded, size: 17),
                    label: const Text('打开第 9 部现实风控拆弹台'),
                  )
                else if (bid == 'fish-verifier')
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton(
                          style: FilledButton.styleFrom(backgroundColor: EditorialTokens.primaryCta, foregroundColor: Colors.white),
                          onPressed: () {
                            Navigator.of(ctx).pop();
                            unawaited(SelfOsCabinetPage.open(context, channel: _channel, initialTab: 4).then((_) => _refresh()));
                          },
                          child: const Text('PiBot 技能 & 审计'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () {
                            Navigator.of(ctx).pop();
                            unawaited(_openBoardroomModal());
                          },
                          child: const Text('周度董事会'),
                        ),
                      ),
                    ],
                  )
                else if (bid == 'pc-deeptutor')
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text(
                        '本机电脑端 DeepTutor 端口 :3782（离线自动安全退回 pc_unknown，绝不误判摸鱼）。',
                        style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 11.5, height: 1.4),
                      ),
                      const SizedBox(height: 10),
                      FilledButton.icon(
                        style: FilledButton.styleFrom(backgroundColor: EditorialTokens.primaryCta, foregroundColor: Colors.white),
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          unawaited(_refresh());
                        },
                        icon: const Icon(Icons.sync_rounded, size: 17),
                        label: const Text('立即拉取 :3782 验卷回执与微题'),
                      ),
                    ],
                  )
                else
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton(
                          style: FilledButton.styleFrom(backgroundColor: EditorialTokens.primaryCta, foregroundColor: Colors.white),
                          onPressed: () {
                            Navigator.of(ctx).pop();
                            unawaited(_openBoardroomModal());
                          },
                          child: const Text('打开周度董事会'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () {
                            Navigator.of(ctx).pop();
                            unawaited(_openImportPlaybookDialog());
                          },
                          child: const Text('导入 Gemini 剧本'),
                        ),
                      ),
                    ],
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _openJitLaunchSheet(Map<String, dynamic> task) async {
    final initApps = (task['allowApps'] is List) ? {for (final x in task['allowApps'] as List) '$x'} : <String>{};
    var mins = EditorialTokens.asInt(task['leaseMinutes'], 20).clamp(5, 120);
    final customCtrl = TextEditingController();
    final revealBody = '${task['visibleRevealBody'] ?? task['revealBody'] ?? ''}';
    final thinkPrompt = '${task['thinkPrompt'] ?? ''}';

    final ok = await showModalBottomSheet<bool>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Padding(
          padding: EdgeInsets.fromLTRB(12, 0, 12, MediaQuery.viewInsetsOf(ctx).bottom + 14),
          child: MengToFrostedShell(
            highlighted: true,
            radius: 24,
            padding: const EdgeInsets.fromLTRB(18, 14, 18, 20),
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  SheetDragHandle(
                    eyebrow: 'JIT WHITELIST // POINT-TO-POINT',
                    title: '${task['title'] ?? '单步开工单'}',
                  ),
                  if (revealBody.isNotEmpty) ...[
                    const SizedBox(height: 10),
                    MengToGlassCard(
                      highlighted: true,
                      radius: 12,
                      padding: const EdgeInsets.all(10),
                      elevation: MengToElevation.none,
                      child: Text(revealBody, style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 12.5, height: 1.45)),
                    ),
                  ],
                  if (thinkPrompt.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text('验收问题：$thinkPrompt', style: const TextStyle(color: EditorialTokens.gold, fontSize: 12, fontWeight: FontWeight.w600)),
                  ],
                  const SizedBox(height: 12),
                  const SectionHeaderRule(index: '01', title: '精确调用 App（其余全锁，到点瞬间回砖）'),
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
                  const SizedBox(height: 12),
                  const SectionHeaderRule(index: '02', title: '单步租约时限'),
                  Wrap(
                    spacing: 6,
                    children: [
                      for (final m in const [10, 15, 25, 45])
                        ChoiceChip(
                          label: Text('${m}m', style: EditorialTokens.monoStyle.copyWith(fontSize: 11.5)),
                          selected: mins == m,
                          onSelected: (_) => setSheet(() => mins = m),
                        ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: EditorialTokens.primaryCta,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                    onPressed: () => Navigator.of(ctx).pop(true),
                    child: Text('批准这 ${mins}m 白名单并单轨开工', style: const TextStyle(fontWeight: FontWeight.w800)),
                  ),
                ],
              ),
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
        _toast(res?['ok'] == true ? '已开单轨与 ${mins}m 点对点白名单' : '${res?['error'] ?? '开窗失败'}');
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
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Padding(
          padding: EdgeInsets.fromLTRB(12, 0, 12, MediaQuery.viewInsetsOf(ctx).bottom + 14),
          child: MengToFrostedShell(
            highlighted: true,
            accent: EditorialTokens.emerald,
            radius: 24,
            padding: const EdgeInsets.fromLTRB(18, 14, 18, 20),
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  SheetDragHandle(
                    eyebrow: 'COLD VERIFIER // 90% PRE-FILLED',
                    title: '${task['title'] ?? '交货验收'}',
                  ),
                  if (thinkPrompt.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text('固定追问：$thinkPrompt', style: const TextStyle(color: EditorialTokens.gold, fontSize: 12.5)),
                  ],
                  const SizedBox(height: 12),
                  const SectionHeaderRule(index: '01', title: '点选本次真实状况'),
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
                  const SizedBox(height: 12),
                  const SectionHeaderRule(index: '02', title: '客观结论（拒收敷衍词）'),
                  TextField(
                    controller: evidenceCtrl,
                    maxLines: 3,
                    style: const TextStyle(color: EditorialTokens.ink, fontSize: 13),
                    decoration: const InputDecoration(
                      hintText: '写 1 句真实事实、数字或卡片要点...',
                      hintStyle: TextStyle(color: EditorialTokens.inkSubtle, fontSize: 12),
                    ),
                  ),
                  const SizedBox(height: 12),
                  const SectionHeaderRule(index: '03', title: '下次 10 秒物理起步断点'),
                  TextField(
                    controller: bpCtrl,
                    style: const TextStyle(color: EditorialTokens.ink, fontSize: 12.5),
                    decoration: const InputDecoration(
                      hintText: '写下断点文件、页码或下一个微动作...',
                      hintStyle: TextStyle(color: EditorialTokens.inkSubtle, fontSize: 12),
                    ),
                  ),
                  if (errMsg != null) ...[
                    const SizedBox(height: 8),
                    Text(errMsg!, style: const TextStyle(color: EditorialTokens.crimson, fontSize: 12)),
                  ],
                  const SizedBox(height: 16),
                  FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: EditorialTokens.emerald,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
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
                    child: Text(
                      '提交验收 · +${task['rewardMinutes'] ?? 15}m 奖励并点亮下一步',
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    evidenceCtrl.dispose();
    bpCtrl.dispose();
    if (passed == true) {
      await _refresh();
      _toast('验真过关！已点亮后续轨道并打入奖励余额池');
    }
  }

  Future<void> _openImportPlaybookDialog() async {
    final rawText = await MengToPromptDialog.show(
      context,
      title: '导入 Gemini【大肥鱼分析剧本】',
      subtitle: '粘贴 Gemini 生成的分步剧本，自动解析成 NextTodo 依赖轨道并开启逐步揭示锁。',
      hintText: '【大肥鱼分析剧本】省考选岗\nStep 1 | 目标：... | 需调用：浏览器 15m | 奖励：+15m\n揭示材料：...\n思考验收：...',
      maxLines: 7,
      confirmLabel: '解析导入轨道',
      showPasteButton: true,
    );
    if (rawText != null && rawText.isNotEmpty) {
      setState(() => _busy = true);
      final res = await _channel.dagOp({'action': 'import_playbook', 'rawText': rawText, 'track': 'primary'});
      await _refresh();
      if (mounted) {
        setState(() => _busy = false);
        _toast(res?['ok'] == true ? '已导入轨道并锁定未解锁步骤' : '${res?['error'] ?? '导入被 CFO WIP 闸门拦截'}');
      }
    }
  }

  Future<void> _openBoardroomModal() async {
    final res = await _channel.companyOp({'action': 'weekly_boardroom'});
    if (!mounted) return;
    final br = EditorialTokens.asMap(res?['boardroom']);
    final questions = (br['questions'] is List) ? (br['questions'] as List).map((e) => '$e').toList() : const <String>[];
    final campaigns = EditorialTokens.asListOfMaps(br['campaigns']);

    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(12, 0, 12, MediaQuery.viewInsetsOf(ctx).bottom + 14),
        child: MengToFrostedShell(
          highlighted: true,
          radius: 24,
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 20),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                const SheetDragHandle(
                  eyebrow: 'WEEKLY BOARDROOM // 董事长裁决',
                  title: '周度经营董事会',
                ),
                const SizedBox(height: 12),
                for (final q in questions)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Text('• $q', style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 13, height: 1.4)),
                  ),
                const SizedBox(height: 10),
                for (final c in campaigns)
                  MengToGlassCard(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(10),
                    elevation: MengToElevation.none,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text('${c['title']}', style: const TextStyle(color: EditorialTokens.ink, fontWeight: FontWeight.w700)),
                            ),
                            MonoTag(text: '${c['doneCount']}/${c['totalCount']}', color: EditorialTokens.gold),
                          ],
                        ),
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
      ),
    );
    await _refresh();
  }

  Future<void> _throwInspirationQuick(String activeTaskId) async {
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
      _toast('已扔进舒时待部署杂念池，继续当前一棒');
      await _refresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final folders = EditorialTokens.asListOfMaps(_dagBoard['folders']).where((f) => f['archived'] != true).toList();
    final allTasks = EditorialTokens.asListOfMaps(_dagBoard['tasks']);
    final folderTasks = _selectedFolderId.isEmpty
        ? allTasks
        : allTasks.where((t) => '${t['folderId'] ?? ''}' == _selectedFolderId).toList();
    final filteredTasks = _layerFilter.isEmpty
        ? folderTasks
        : folderTasks.where((t) => '${t['layer'] ?? 'trial'}' == _layerFilter).toList();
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
    final dtReceipts = EditorialTokens.asListOfMaps(rewardPool['deepTutorReceipts']);
    final patinaLogs = EditorialTokens.asListOfMaps(rewardPool['patinaLogs']);
    final pnlRows = EditorialTokens.asListOfMaps(pnl7d['rows']);
    final wc = EditorialTokens.asMap(_selfOs['workspaceConfig']);
    final preset = '${wc['preset'] ?? 'cabinet'}';
    final brickOn = brickMap['invincibleBrick'] == true;
    final balMin = EditorialTokens.asInt(rewardPool['balanceMinutes']);
    final mainlineVerifiedToday = rewardPool['mainlineVerifiedToday'] == true || brickMap['mainlineVerifiedToday'] == true;
    final todayYmd = '${_dagBoard['today'] ?? DateTime.now().toIso8601String().substring(0, 10)}';

    return Theme(
      data: EditorialTokens.lightTheme(),
      child: Scaffold(
        backgroundColor: EditorialTokens.bg,
        appBar: AppBar(
          backgroundColor: EditorialTokens.bg,
          foregroundColor: EditorialTokens.ink,
          elevation: 0,
          scrolledUnderElevation: 0,
          title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'DAFEIYU // WHITE-PAPER OS',
                style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.goldBright, fontSize: 9.5, fontWeight: FontWeight.w800),
              ),
              const Text('公司调度台', style: TextStyle(color: EditorialTokens.ink, fontSize: 16.5, fontWeight: FontWeight.w800)),
            ],
          ),
          actions: [
            PopupMenuButton<String>(
              key: const ValueKey('warroom-preset-menu'),
              color: EditorialTokens.surface,
              tooltip: '一键做减法预设',
              onSelected: (p) => unawaited(_setWorkspacePreset(p)),
              itemBuilder: (_) => const [
                PopupMenuItem(value: 'minimal', child: Text('极简执行态（5 项核心 · 做减法）')),
                PopupMenuItem(value: 'standard', child: Text('常规推进态（9 项）')),
                PopupMenuItem(value: 'cabinet', child: Text('完整内阁全开（全量）')),
              ],
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
                child: MonoTag(
                  text: preset == 'minimal' ? '极简 5' : (preset == 'standard' ? '常规 9' : '完整内阁'),
                  color: EditorialTokens.goldBright,
                ),
              ),
            ),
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
        body: ContainerGuideFrame(
          child: _loading
              ? const Center(child: CircularProgressIndicator(color: EditorialTokens.gold))
              : Column(
                  children: [
                    Expanded(
                      child: RefreshIndicator(
                        onRefresh: _refresh,
                        child: ListView(
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 92),
                          children: [
                            // Hero Command Deck: JIT Brick Shield + Balance + 3-Gear Preset
                            MengToGlassCard(
                              highlighted: brickOn,
                              showCorners: true,
                              elevation: MengToElevation.md,
                              padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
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
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              'JIT BRICK SHIELD // 底态锁',
                                              style: EditorialTokens.monoStyle.copyWith(
                                                color: brickOn ? EditorialTokens.gold : EditorialTokens.inkSubtle,
                                                fontSize: 9.5,
                                                fontWeight: FontWeight.w700,
                                              ),
                                            ),
                                            const SizedBox(height: 1),
                                            Text(
                                              brickOn ? '近变砖底态守护中（仅留 5 生存通道）' : '默认近变砖底态未开启',
                                              style: const TextStyle(color: EditorialTokens.ink, fontSize: 12.5, fontWeight: FontWeight.w700),
                                            ),
                                          ],
                                        ),
                                      ),
                                      Switch.adaptive(
                                        value: brickOn,
                                        activeTrackColor: EditorialTokens.gold,
                                        onChanged: _busy ? null : (v) => unawaited(_toggleBrick(v)),
                                      ),
                                    ],
                                  ),
                                  const Padding(
                                    padding: EdgeInsets.symmetric(vertical: 10),
                                    child: Divider(color: EditorialTokens.hairline, height: 1),
                                  ),
                                  SizedBox(
                                    width: double.infinity,
                                    child: Wrap(
                                      alignment: WrapAlignment.spaceBetween,
                                      crossAxisAlignment: WrapCrossAlignment.center,
                                      spacing: 10,
                                      runSpacing: 10,
                                      children: [
                                        Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Column(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              children: [
                                                Text(
                                                  'REWARD POOL',
                                                  style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkSubtle, fontSize: 9.5),
                                                ),
                                                Row(
                                                  crossAxisAlignment: CrossAxisAlignment.baseline,
                                                  textBaseline: TextBaseline.alphabetic,
                                                  children: [
                                                    Text(
                                                      '$balMin',
                                                      style: EditorialTokens.monoStyle.copyWith(
                                                        color: EditorialTokens.goldBright,
                                                        fontSize: 22,
                                                        fontWeight: FontWeight.w800,
                                                      ),
                                                    ),
                                                    const SizedBox(width: 3),
                                                    Text(
                                                      'min',
                                                      style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.gold, fontSize: 11),
                                                    ),
                                                  ],
                                                ),
                                                const SizedBox(height: 2),
                                                Text(
                                                  mainlineVerifiedToday ? '主线已推 · 自由池全额可用' : '主线未推 · 杂题限 10m 短租',
                                                  style: EditorialTokens.monoStyle.copyWith(
                                                    color: mainlineVerifiedToday ? EditorialTokens.emerald : EditorialTokens.crimson,
                                                    fontSize: 9.5,
                                                    fontWeight: FontWeight.w700,
                                                  ),
                                                ),
                                              ],
                                            ),
                                            const SizedBox(width: 10),
                                            OutlinedButton(
                                              style: OutlinedButton.styleFrom(
                                                foregroundColor: EditorialTokens.ink,
                                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                                minimumSize: const Size(0, 30),
                                                side: const BorderSide(color: EditorialTokens.hairlineGold),
                                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                                              ),
                                              onPressed: balMin <= 0 || _busy ? null : () => unawaited(_redeemReward()),
                                              child: const Text('兑换 15m', style: TextStyle(fontSize: 11.5)),
                                            ),
                                          ],
                                        ),
                                        SegmentedButton<String>(
                                          showSelectedIcon: false,
                                          style: SegmentedButton.styleFrom(
                                            padding: const EdgeInsets.symmetric(horizontal: 6),
                                            visualDensity: VisualDensity.compact,
                                            textStyle: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700),
                                          ),
                                          segments: const [
                                            ButtonSegment(value: 'rescue3m', label: Text('3m 残血')),
                                            ButtonSegment(value: 'normal', label: Text('常规')),
                                            ButtonSegment(value: 'full', label: Text('满电')),
                                          ],
                                          selected: {_energyGear},
                                          onSelectionChanged: (s) => unawaited(_setEnergyGear(s.first)),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 12),
                            InvincibleShieldCard(
                              channel: _channel,
                              status: _invincible,
                              onChanged: () => unawaited(_onShieldChanged()),
                              onMessage: _toast,
                            ),
                            const SizedBox(height: 16),
                            if (_enabled('bot_board') && bots.isNotEmpty) ...[
                              const SectionHeaderRule(
                                index: '01',
                                title: 'Agent 协同看板',
                                trailing: MonoTag(text: 'PIBOT 4-STATE', color: EditorialTokens.inkMuted),
                              ),
                              BotBoardStrip(
                                bots: bots,
                                onTapBot: (b) => unawaited(_openBotInspectorSheet(b)),
                              ),
                              const SizedBox(height: 14),
                            ],
                            if (_enabled('cfo_pnl') && pnl7d.isNotEmpty) ...[
                              CfoTimePnlBar(pnl7d: pnl7d, drift: drift),
                              const SizedBox(height: 8),
                              Wrap(
                                spacing: 6,
                                runSpacing: 6,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                children: [
                                  ActionChip(
                                    key: const ValueKey('warroom-log-offline-btn'),
                                    avatar: const Icon(Icons.edit_calendar_outlined, size: 14, color: EditorialTokens.goldBright),
                                    label: const Text('+ 补录纸质学习', style: TextStyle(fontSize: 11)),
                                    onPressed: _busy ? null : () => unawaited(_openLogOfflineDialog()),
                                  ),
                                  ActionChip(
                                    key: const ValueKey('warroom-toggle-daily-pnl-btn'),
                                    avatar: Icon(_showDailyPnl ? Icons.expand_less : Icons.list_alt_rounded, size: 14, color: EditorialTokens.inkMuted),
                                    label: Text(_showDailyPnl ? '收起 7D 明细' : '7D 每日时间账本', style: const TextStyle(fontSize: 11)),
                                    onPressed: () => setState(() => _showDailyPnl = !_showDailyPnl),
                                  ),
                                ],
                              ),
                              if (_showDailyPnl && pnlRows.isNotEmpty) ...[
                                const SizedBox(height: 6),
                                MengToGlassCard(
                                  padding: const EdgeInsets.all(10),
                                  elevation: MengToElevation.none,
                                  child: Column(
                                    children: [
                                      for (final row in pnlRows.reversed)
                                        Padding(
                                          padding: const EdgeInsets.symmetric(vertical: 3),
                                          child: Row(
                                            children: [
                                              Text('${row['day'] ?? ''}', style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.ink, fontSize: 11, fontWeight: FontWeight.w700)),
                                              const SizedBox(width: 8),
                                              Expanded(
                                                child: Text(
                                                  '主线 ${row['primaryMin'] ?? 0}m · 辅线 ${row['secondaryBdMin'] ?? 0}m · 泄漏 ${row['leakageMin'] ?? 0}m',
                                                  maxLines: 1,
                                                  overflow: TextOverflow.ellipsis,
                                                  style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkMuted, fontSize: 10.5),
                                                ),
                                              ),
                                              MonoTag(text: '${row['verifiedDone'] ?? 0}步', color: EditorialTokens.emerald),
                                            ],
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              ],
                              const SizedBox(height: 10),
                            ],
                            // PC DeepTutor & Patina Receipt Card (with pc_unknown zero-penalty fallback)
                            MengToGlassCard(
                              key: const ValueKey('warroom-pc-bridge-card'),
                              padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
                              elevation: MengToElevation.none,
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  SectionHeaderRule(
                                    index: '02B',
                                    title: 'PC 协同 · DeepTutor / Patina',
                                    trailing: MonoTag(
                                      text: dtReceipts.isNotEmpty || patinaLogs.isNotEmpty ? 'PC SYNCED' : 'PC_UNKNOWN',
                                      color: dtReceipts.isNotEmpty || patinaLogs.isNotEmpty ? EditorialTokens.emerald : EditorialTokens.inkMuted,
                                    ),
                                  ),
                                  if (dtReceipts.isEmpty && patinaLogs.isEmpty)
                                    const Text(
                                      '电脑未开机或尚未回传回执（pc_unknown 零扣分保护生效中 · 在 PC 运行 tooling/pc-companion-sync/sync.mjs 自动同步）',
                                      style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 11.5, height: 1.4),
                                    )
                                  else ...[
                                    if (dtReceipts.isNotEmpty)
                                      Text(
                                        'DeepTutor 最近验卷：${dtReceipts.last['score'] ?? 0} 分 · ${dtReceipts.last['focusMinutes'] ?? 0}m${dtReceipts.last['passed'] == true ? ' · 已自动点亮轨道' : ''}',
                                        style: const TextStyle(color: EditorialTokens.ink, fontSize: 12, fontWeight: FontWeight.w700),
                                      ),
                                    if (patinaLogs.isNotEmpty) ...[
                                      const SizedBox(height: 3),
                                      Text(
                                        'Patina PC专注（${patinaLogs.last['day'] ?? ''}）：主线 ${patinaLogs.last['primaryMinutes'] ?? 0}m · 听课音频活跃 ${patinaLogs.last['audioActiveMinutes'] ?? 0}m',
                                        style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 11.5),
                                      ),
                                    ],
                                  ],
                                ],
                              ),
                            ),
                            const SizedBox(height: 12),
                            if (campaigns.isNotEmpty) ...[
                              CampaignGanttChart(campaigns: campaigns, folders: folders, todayYmd: todayYmd),
                              const SizedBox(height: 12),
                              HillChartCard(campaigns: campaigns),
                              const SizedBox(height: 12),
                            ],
                            if (_enabled('important_days') && importantDays.isNotEmpty) ...[
                              SizedBox(
                                height: 28,
                                child: ListView(
                                  scrollDirection: Axis.horizontal,
                                  children: [
                                    for (final d in importantDays)
                                      Padding(
                                        padding: const EdgeInsets.only(right: 6),
                                        child: MonoTag(text: 'DDL ${d['date']} · ${d['title']}', color: EditorialTokens.sky),
                                      ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 12),
                            ],
                            SectionHeaderRule(
                              index: '04',
                              title: 'NextTodo 依赖轨道',
                              trailing: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  _GhostActionPill(
                                    icon: Icons.playlist_add,
                                    label: '导入剧本',
                                    color: EditorialTokens.gold,
                                    onTap: () => unawaited(_openImportPlaybookDialog()),
                                  ),
                                  const SizedBox(width: 6),
                                  _GhostActionPill(
                                    icon: Icons.gavel_rounded,
                                    label: '董事会',
                                    color: EditorialTokens.inkMuted,
                                    onTap: () => unawaited(_openBoardroomModal()),
                                  ),
                                ],
                              ),
                            ),
                            Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: Wrap(
                                spacing: 6,
                                runSpacing: 6,
                                children: [
                                  ActionChip(
                                    key: const ValueKey('warroom-copy-gemini-prompt-btn'),
                                    avatar: const Icon(Icons.copy_all_rounded, size: 14, color: EditorialTokens.goldBright),
                                    label: const Text('复制 Gemini 拆解词', style: TextStyle(fontSize: 11)),
                                    onPressed: _busy ? null : () => unawaited(_copyGeminiPlaybookPrompt()),
                                  ),
                                  ActionChip(
                                    key: const ValueKey('warroom-quick-add-step-btn'),
                                    avatar: const Icon(Icons.add_task_rounded, size: 14, color: EditorialTokens.sky),
                                    label: const Text('+ 单步入轨', style: TextStyle(fontSize: 11)),
                                    onPressed: _busy ? null : () => unawaited(_openQuickAddTaskDialog()),
                                  ),
                                  ActionChip(
                                    key: const ValueKey('warroom-new-folder-btn'),
                                    avatar: const Icon(Icons.create_new_folder_outlined, size: 14, color: EditorialTokens.emerald),
                                    label: const Text('+ 新轨道', style: TextStyle(fontSize: 11)),
                                    onPressed: _busy ? null : () => unawaited(_openCreateFolderDialog()),
                                  ),
                                  if (_selectedFolderId.isNotEmpty)
                                    ActionChip(
                                      key: const ValueKey('warroom-clone-folder-btn'),
                                      avatar: const Icon(Icons.copy_rounded, size: 14, color: EditorialTokens.inkMuted),
                                      label: const Text('克隆模板', style: TextStyle(fontSize: 11)),
                                      onPressed: _busy ? null : () => unawaited(_openCloneFolderDialog()),
                                    ),
                                ],
                              ),
                            ),
                            Padding(
                              padding: const EdgeInsets.only(bottom: 8),
                              child: Wrap(
                                spacing: 6,
                                runSpacing: 4,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                children: [
                                  Text('舒时层级:', style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkSubtle, fontSize: 10)),
                                  for (final item in const [
                                    ('', '全部'),
                                    ('initial', '初稿'),
                                    ('trial', '试跑'),
                                    ('iterate', '迭代'),
                                  ])
                                    ChoiceChip(
                                      label: Text(item.$2, style: const TextStyle(fontSize: 10.5)),
                                      visualDensity: VisualDensity.compact,
                                      selected: _layerFilter == item.$1,
                                      onSelected: (_) => setState(() => _layerFilter = item.$1),
                                    ),
                                ],
                              ),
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
                              onEdgeTap: (t) => unawaited(_openManageEdgesSheet(t, folderTasks, rawEdges)),
                              onDropTap: (t) async {
                                await _channel.dagOp({'action': 'drop_task', 'taskId': '${t['id']}', 'dropped': true});
                                await _refresh();
                                _toast('已放弃「${t['title']}」（保留记录且不挡后续）');
                              },
                            ),
                            const SizedBox(height: 16),
                            MengToGlassCard(
                              radius: 14,
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                              elevation: MengToElevation.none,
                              onTap: () => setState(() => _showLegacyHorizons = !_showLegacyHorizons),
                              child: Row(
                                children: [
                                  const Text('传统长期/中期节点档案 (horizons)', style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12.5)),
                                  const Spacer(),
                                  Icon(_showLegacyHorizons ? Icons.expand_less : Icons.expand_more, color: EditorialTokens.inkMuted, size: 18),
                                ],
                              ),
                            ),
                            if (_showLegacyHorizons) ...[
                              const SizedBox(height: 8),
                              for (final h in [
                                ...EditorialTokens.asListOfMaps(_horizons['long']),
                                ...EditorialTokens.asListOfMaps(_horizons['medium']),
                              ])
                                MengToGlassCard(
                                  margin: const EdgeInsets.only(bottom: 6),
                                  radius: 12,
                                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                                  elevation: MengToElevation.none,
                                  onTap: () => unawaited(HorizonDossierPage.open(context, horizonId: '${h['id']}', channel: _channel)),
                                  child: Row(
                                    children: [
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text('${h['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 13, fontWeight: FontWeight.w600)),
                                            const SizedBox(height: 2),
                                            Text(
                                              '${h['doneSteps'] ?? 0}/${h['targetSteps'] ?? 5} · ${h['due'] ?? ''}',
                                              style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkMuted, fontSize: 11),
                                            ),
                                          ],
                                        ),
                                      ),
                                      const Icon(Icons.chevron_right, color: EditorialTokens.inkMuted, size: 18),
                                    ],
                                  ),
                                ),
                            ],
                          ],
                        ),
                      ),
                    ),
                    ShushiRunDock(
                      activeTask: activeTask,
                      runState: runState,
                      onFocusTap: activeTask == null ? null : () => unawaited(_openSingleStepFocusPage(activeTask, runState)),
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
      ),
    );
  }
}

class _GhostActionPill extends StatelessWidget {
  const _GhostActionPill({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(999),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: color.withValues(alpha: 0.35), width: 0.9),
          color: color.withValues(alpha: 0.08),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 13, color: color),
            const SizedBox(width: 4),
            Text(label, style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w700)),
          ],
        ),
      ),
    );
  }
}

class _QuickAddDagTaskDialog extends StatefulWidget {
  const _QuickAddDagTaskDialog({
    required this.channel,
    required this.folderId,
    required this.quickApps,
  });

  final ProactiveChannel channel;
  final String folderId;
  final List<(String label, String pkg)> quickApps;

  @override
  State<_QuickAddDagTaskDialog> createState() => _QuickAddDagTaskDialogState();
}

class _QuickAddDagTaskDialogState extends State<_QuickAddDagTaskDialog> {
  final _titleCtrl = TextEditingController();
  final _appsCtrl = TextEditingController();
  final Set<String> _pickedApps = {};
  int _leaseMin = 20;
  int _rewardMin = 15;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _titleCtrl.dispose();
    _appsCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_submitting) return;
    final title = _titleCtrl.text.trim();
    if (title.isEmpty) {
      setState(() => _error = '请填写这一步要做的最小物理动作');
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });
    final extra = _appsCtrl.text.split(RegExp(r'[,，\s]+')).map((e) => e.trim()).where((e) => e.isNotEmpty);
    final allow = {..._pickedApps, ...extra}.toList();
    final res = await widget.channel.dagOp({
      'action': 'upsert_task',
      'title': title,
      if (widget.folderId.isNotEmpty) 'folderId': widget.folderId,
      'allowApps': allow,
      'leaseMinutes': _leaseMin,
      'rewardMinutes': _rewardMin,
      'hillPhase': 'uphill',
    });
    if (!mounted) return;
    if (res?['ok'] == true) {
      Navigator.of(context).pop(res);
    } else {
      setState(() {
        _submitting = false;
        _error = '${res?['error'] ?? '添加失败，请重试'}';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: EditorialTokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: EditorialTokens.hairlineStrong),
      ),
      title: const Text(
        '新增单步任务入轨',
        style: TextStyle(color: EditorialTokens.ink, fontSize: 15.5, fontWeight: FontWeight.w800),
      ),
      content: SingleChildScrollView(
        child: SizedBox(
          width: double.maxFinite,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                key: const ValueKey('quick-add-task-title-field'),
                controller: _titleCtrl,
                autofocus: true,
                style: const TextStyle(color: EditorialTokens.ink, fontSize: 13),
                decoration: const InputDecoration(
                  labelText: '步骤标题（最小可验收动作）*',
                  hintText: '如：核对资料分析错题 10 道',
                ),
              ),
              const SizedBox(height: 10),
              Text(
                '点对点白名单 App（可不选，则仅留生存通道）',
                style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkMuted, fontSize: 10.5),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final app in widget.quickApps.take(6))
                    FilterChip(
                      label: Text(app.$1, style: const TextStyle(fontSize: 11)),
                      selected: _pickedApps.contains(app.$2),
                      onSelected: (v) => setState(() {
                        if (v) {
                          _pickedApps.add(app.$2);
                        } else {
                          _pickedApps.remove(app.$2);
                        }
                      }),
                    ),
                ],
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _appsCtrl,
                style: const TextStyle(color: EditorialTokens.ink, fontSize: 12.5),
                decoration: const InputDecoration(labelText: '额外包名（逗号分隔，可选）'),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text('租约:', style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkMuted, fontSize: 11)),
                  for (final m in const [15, 20, 30, 45])
                    ChoiceChip(
                      label: Text('${m}m', style: EditorialTokens.monoStyle.copyWith(fontSize: 11)),
                      selected: _leaseMin == m,
                      onSelected: (_) => setState(() {
                        _leaseMin = m;
                        _rewardMin = m >= 30 ? 20 : 15;
                      }),
                    ),
                ],
              ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Text(_error!, style: const TextStyle(color: EditorialTokens.crimson, fontSize: 11.5)),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(null),
          child: const Text('取消', style: TextStyle(color: EditorialTokens.inkMuted)),
        ),
        FilledButton(
          key: const ValueKey('quick-add-task-submit-btn'),
          style: FilledButton.styleFrom(
            backgroundColor: EditorialTokens.primaryCta,
            foregroundColor: Colors.white,
          ),
          onPressed: _submitting ? null : () => unawaited(_submit()),
          child: const Text('入轨'),
        ),
      ],
    );
  }
}

class _CreateFolderDialog extends StatefulWidget {
  const _CreateFolderDialog({required this.channel});
  final ProactiveChannel channel;

  @override
  State<_CreateFolderDialog> createState() => _CreateFolderDialogState();
}

class _CreateFolderDialogState extends State<_CreateFolderDialog> {
  final _nameCtrl = TextEditingController();
  final _ddlCtrl = TextEditingController();
  String _track = 'primary';
  int _appetiteMin = 600;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _nameCtrl.dispose();
    _ddlCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_submitting) return;
    final name = _nameCtrl.text.trim();
    if (name.isEmpty) {
      setState(() => _error = '请输入战役轨道名称');
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });
    final res = await widget.channel.dagOp({
      'action': 'upsert_folder',
      'name': name,
      'track': _track,
      'appetiteMinutes': _appetiteMin,
      if (_ddlCtrl.text.trim().isNotEmpty) 'externalDeadline': _ddlCtrl.text.trim(),
    });
    if (!mounted) return;
    if (res?['ok'] == true) {
      Navigator.of(context).pop(res);
    } else {
      setState(() {
        _submitting = false;
        _error = '${res?['error'] ?? '创建轨道被 WIP 闸门拦截'}';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: EditorialTokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: EditorialTokens.hairlineStrong),
      ),
      title: const Text('新建 NextTodo 战役轨道', style: TextStyle(color: EditorialTokens.ink, fontSize: 15.5, fontWeight: FontWeight.w800)),
      content: SingleChildScrollView(
        child: SizedBox(
          width: double.maxFinite,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: _nameCtrl,
                autofocus: true,
                style: const TextStyle(color: EditorialTokens.ink, fontSize: 13),
                decoration: const InputDecoration(labelText: '轨道/战役名称 *', hintText: '如：国考资料分析 14 天突击'),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                children: [
                  for (final tr in const [('primary', '主航道'), ('risk_desk', '风控拆弹'), ('secondary', '辅线')])
                    ChoiceChip(
                      label: Text(tr.$2, style: const TextStyle(fontSize: 11)),
                      selected: _track == tr.$1,
                      onSelected: (_) => setState(() => _track = tr.$1),
                    ),
                ],
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _ddlCtrl,
                style: const TextStyle(color: EditorialTokens.ink, fontSize: 12.5),
                decoration: const InputDecoration(labelText: '外部硬截止日期（YYYY-MM-DD，可选）'),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text('食欲预算:', style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkMuted, fontSize: 10.5)),
                  for (final m in const [180, 360, 600, 1200])
                    ChoiceChip(
                      label: Text('${m ~/ 60}h', style: EditorialTokens.monoStyle.copyWith(fontSize: 11)),
                      selected: _appetiteMin == m,
                      onSelected: (_) => setState(() => _appetiteMin = m),
                    ),
                ],
              ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Text(_error!, style: const TextStyle(color: EditorialTokens.crimson, fontSize: 11.5)),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(null), child: const Text('取消')),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: EditorialTokens.primaryCta, foregroundColor: Colors.white),
          onPressed: _submitting ? null : () => unawaited(_submit()),
          child: const Text('创建轨道'),
        ),
      ],
    );
  }
}

class _LogOfflineSessionDialog extends StatefulWidget {
  const _LogOfflineSessionDialog({required this.channel});
  final ProactiveChannel channel;

  @override
  State<_LogOfflineSessionDialog> createState() => _LogOfflineSessionDialogState();
}

class _LogOfflineSessionDialogState extends State<_LogOfflineSessionDialog> {
  final _noteCtrl = TextEditingController();
  int _minutes = 30;
  bool _submitting = false;

  @override
  void dispose() {
    _noteCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_submitting) return;
    setState(() => _submitting = true);
    final res = await widget.channel.selfOsOp({
      'action': 'practice_session',
      'domainId': 'dom-exam',
      'minutes': _minutes,
      'note': _noteCtrl.text.trim().isEmpty ? '离线纸质学习 ${_minutes}m' : _noteCtrl.text.trim(),
    });
    if (!mounted) return;
    Navigator.of(context).pop(res);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: EditorialTokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: EditorialTokens.hairlineStrong),
      ),
      title: const Text('补录离线纸质学习时段', style: TextStyle(color: EditorialTokens.ink, fontSize: 15.5, fontWeight: FontWeight.w800)),
      content: SingleChildScrollView(
        child: SizedBox(
          width: double.maxFinite,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 6,
                children: [
                  for (final m in const [15, 30, 45, 60, 90])
                    ChoiceChip(
                      label: Text('${m}m', style: EditorialTokens.monoStyle.copyWith(fontSize: 11)),
                      selected: _minutes == m,
                      onSelected: (_) => setState(() => _minutes = m),
                    ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _noteCtrl,
                maxLines: 2,
                style: const TextStyle(color: EditorialTokens.ink, fontSize: 13),
                decoration: const InputDecoration(labelText: '客观产出记录（可选）', hintText: '如：纸质行测套卷资料分析 20 题'),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(null), child: const Text('取消')),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: EditorialTokens.primaryCta, foregroundColor: Colors.white),
          onPressed: _submitting ? null : () => unawaited(_submit()),
          child: const Text('记入时间账本'),
        ),
      ],
    );
  }
}

/// 舒时 Shushi 无干扰单步极简专注屏：仅保留当前这一步与 1 秒杂念采集。
class _SingleStepFocusPage extends StatelessWidget {
  const _SingleStepFocusPage({
    required this.task,
    required this.runState,
    required this.onThrowInspiration,
    required this.onStop,
    required this.onVerify,
  });

  final Map<String, dynamic> task;
  final Map<String, dynamic> runState;
  final VoidCallback onThrowInspiration;
  final VoidCallback onStop;
  final VoidCallback onVerify;

  @override
  Widget build(BuildContext context) {
    final allowApps = (runState['allowApps'] is List) ? (runState['allowApps'] as List).map((e) => '$e').toList() : const <String>[];
    final revealBody = '${task['revealBody'] ?? task['description'] ?? ''}';
    final thinkPrompt = '${task['thinkPrompt'] ?? ''}';
    final leaseUntil = EditorialTokens.asInt(runState['leaseUntilMs']);
    final remMin = leaseUntil > 0
        ? ((leaseUntil - DateTime.now().millisecondsSinceEpoch) / 60000).ceil().clamp(0, 999)
        : EditorialTokens.asInt(task['leaseMinutes'], 15);

    return Theme(
      data: EditorialTokens.lightTheme(),
      child: Scaffold(
        backgroundColor: EditorialTokens.bg,
        appBar: AppBar(
          backgroundColor: EditorialTokens.bg,
          foregroundColor: EditorialTokens.ink,
          elevation: 0,
          title: Text('SHUSHI // SINGLE-STEP FOCUS', style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.goldBright, fontSize: 11, fontWeight: FontWeight.w800)),
        ),
        body: ContainerGuideFrame(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                MengToGlassCard(
                  highlighted: true,
                  showCorners: true,
                  elevation: MengToElevation.md,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      MonoTag(text: 'JIT LEASE · REMAINING ${remMin}M', color: EditorialTokens.goldBright),
                      const SizedBox(height: 10),
                      Text(
                        '${task['title'] ?? '单步聚焦'}',
                        style: const TextStyle(color: EditorialTokens.ink, fontSize: 20, fontWeight: FontWeight.w800, height: 1.3),
                      ),
                      if (allowApps.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [
                            for (final a in allowApps) MonoTag(text: a, color: EditorialTokens.sky),
                          ],
                        ),
                      ],
                      if (revealBody.isNotEmpty) ...[
                        const Divider(color: EditorialTokens.hairline, height: 22),
                        Text(revealBody, style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 13.5, height: 1.55)),
                      ],
                      if (thinkPrompt.isNotEmpty) ...[
                        const SizedBox(height: 12),
                        Text('思考验收点：$thinkPrompt', style: const TextStyle(color: EditorialTokens.emerald, fontSize: 12.5, fontWeight: FontWeight.w700)),
                      ],
                    ],
                  ),
                ),
                const Spacer(),
                OutlinedButton.icon(
                  onPressed: onThrowInspiration,
                  icon: const Icon(Icons.bolt_rounded, color: EditorialTokens.sky),
                  label: const Text('突发杂念 · 1 秒丢进中转匣（绝不切出当下）'),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: () {
                          onStop();
                          Navigator.of(context).pop();
                        },
                        child: const Text('暂停并回砖'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      flex: 2,
                      child: FilledButton(
                        style: FilledButton.styleFrom(backgroundColor: EditorialTokens.emerald, foregroundColor: Colors.white),
                        onPressed: () {
                          Navigator.of(context).pop();
                          onVerify();
                        },
                        child: const Text('完成 · 交货验收', style: TextStyle(fontWeight: FontWeight.w800)),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
