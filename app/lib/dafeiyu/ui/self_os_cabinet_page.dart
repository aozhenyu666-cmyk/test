import 'dart:async';

import 'package:flutter/material.dart';

import '../channels/proactive_state.dart';
import 'wanshiming_page.dart';
import 'widgets/editorial_theme.dart';

/// SELF OS 个人内阁与第 9 部门现实风控拆弹台（MengTo 暗墨玻璃系统 × PiBot Skill 生命周期治理）。
/// 支持顶部一键切换「极简 5 / 常规 9 / 完整内阁」做减法（隐藏入口绝不删历史数据）。
class SelfOsCabinetPage extends StatefulWidget {
  const SelfOsCabinetPage({super.key, this.channel, this.initialTab = 0});

  final ProactiveChannel? channel;
  final int initialTab;

  static Future<void> open(BuildContext context, {ProactiveChannel? channel, int initialTab = 0}) =>
      Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => SelfOsCabinetPage(channel: channel, initialTab: initialTab)),
      );

  @override
  State<SelfOsCabinetPage> createState() => _SelfOsCabinetPageState();
}

class _SelfOsCabinetPageState extends State<SelfOsCabinetPage> with SingleTickerProviderStateMixin {
  late final ProactiveChannel _channel = widget.channel ?? ProactiveChannel();
  late final TabController _tabs = TabController(length: 5, vsync: this, initialIndex: widget.initialTab.clamp(0, 4));

  bool _loading = true;
  bool _busy = false;
  bool _showModuleToggles = false;
  Map<String, dynamic> _selfOs = const {};
  Map<String, dynamic> _policy = const {};
  String _watchdogAlert = '';
  List<Map<String, dynamic>> _radarCatalog = const [];
  List<Map<String, dynamic>> _inspirations = const [];
  List<Map<String, dynamic>> _skills = const [];

  @override
  void initState() {
    super.initState();
    unawaited(_refresh());
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    final res = await Future.wait<Map<String, dynamic>?>([
      _channel.selfOsOp({'action': 'snapshot'}).catchError((_) => null),
      _channel.dagOp({'action': 'list'}).catchError((_) => null),
      _channel.companyOp({'action': 'overview'}).catchError((_) => null),
    ]);
    if (!mounted) return;
    setState(() {
      _loading = false;
      final sRes = res[0];
      if (sRes != null && sRes['selfOs'] is Map) {
        _selfOs = EditorialTokens.asMap(sRes['selfOs']);
        _radarCatalog = EditorialTokens.asListOfMaps(sRes['radarCatalog']);
      }
      final dRes = res[1];
      final board = EditorialTokens.asMap(dRes?['board']);
      _inspirations = EditorialTokens.asListOfMaps(board['inspirations']);
      final cRes = res[2];
      _policy = EditorialTokens.asMap(cRes?['policy']);
      _watchdogAlert = '${cRes?['watchdogAlert'] ?? ''}';
      _skills = EditorialTokens.asListOfMaps(_policy['skills']);
    });
  }

  void _toast(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(msg)));
  }

  Future<void> _setPreset(String preset) async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.selfOsOp({'action': 'workspace_config', 'preset': preset});
    await _refresh();
    if (!mounted) return;
    setState(() => _busy = false);
    final label = preset == 'minimal' ? '极简 5 项' : (preset == 'standard' ? '常规 9 项' : '完整内阁');
    _toast(res?['ok'] == true ? '已切为「$label」（隐藏不删数据）' : '切换失败');
  }

  Future<void> _exportRiskToDag(Map<String, dynamic> risk) async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.selfOsOp({
      'action': 'risk_export_dag',
      'riskId': '${risk['id'] ?? ''}',
      'title': '${risk['title'] ?? ''}',
    });
    await _refresh();
    if (!mounted) return;
    setState(() => _busy = false);
    _toast(res?['ok'] == true ? '已拆成 3 步照稿轨道写入 NextTodo，回作战台即可按步开窗' : '生成失败：${res?['error'] ?? '引擎未应答'}');
  }

  Future<void> _runRadarScanner() async {
    final picked = <String>{};
    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Padding(
          padding: EdgeInsets.fromLTRB(12, 0, 12, MediaQuery.viewInsetsOf(ctx).bottom + 14),
          child: MengToFrostedShell(
            highlighted: true,
            accent: EditorialTokens.crimson,
            radius: 24,
            padding: const EdgeInsets.fromLTRB(18, 14, 18, 20),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const SheetDragHandle(
                    eyebrow: 'DEPT 09 // BIWEEKLY RADAR',
                    title: '第 9 部 · 双周 5 秒扫雷勾选',
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    '只要心里有一点发毛没核实过，直接打勾建档（不靠主动想起）。',
                    style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12.5),
                  ),
                  const SizedBox(height: 10),
                  for (final item in _radarCatalog)
                    CheckboxListTile(
                      value: picked.contains('${item['id'] ?? ''}'),
                      activeColor: EditorialTokens.goldBright,
                      checkColor: Colors.white,
                      contentPadding: EdgeInsets.zero,
                      title: Text('${item['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w600)),
                      subtitle: Text(
                        '潜在拖延损失约 ¥${item['defaultLossYuan'] ?? 0}',
                        style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.crimson, fontSize: 11),
                      ),
                      onChanged: (v) => setSheet(() {
                        final id = '${item['id'] ?? ''}';
                        if (v == true) {
                          picked.add(id);
                        } else {
                          picked.remove(id);
                        }
                      }),
                    ),
                  const SizedBox(height: 12),
                  FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: EditorialTokens.primaryCta,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                    onPressed: () => Navigator.of(ctx).pop(true),
                    child: const Text('一键写入拆弹队列', style: TextStyle(fontWeight: FontWeight.w800)),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    if (confirmed != true || picked.isEmpty) return;
    setState(() => _busy = true);
    await _channel.selfOsOp({'action': 'risk_radar_scan', 'pickedIds': picked.toList()});
    await _refresh();
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _addPracticeProblem(String domainId) async {
    final titleCtrl = TextEditingController();
    final solCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: EditorialTokens.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: const BorderSide(color: EditorialTokens.hairline),
        ),
        title: const Text('新增推进台「问题 -> 方案」', style: TextStyle(color: EditorialTokens.ink, fontSize: 15.5, fontWeight: FontWeight.w700)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: titleCtrl,
              style: const TextStyle(color: EditorialTokens.ink),
              decoration: const InputDecoration(labelText: '卡住的问题 *', labelStyle: TextStyle(color: EditorialTokens.inkMuted)),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: solCtrl,
              style: const TextStyle(color: EditorialTokens.ink),
              decoration: const InputDecoration(labelText: '先试一个解法（可选）', labelStyle: TextStyle(color: EditorialTokens.inkMuted)),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: EditorialTokens.primaryCta, foregroundColor: Colors.white),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('保存'),
          ),
        ],
      ),
    );
    if (ok == true && titleCtrl.text.trim().isNotEmpty) {
      final pRes = await _channel.selfOsOp({'action': 'practice_problem', 'domainId': domainId, 'title': titleCtrl.text.trim()});
      final pid = '${EditorialTokens.asMap(pRes?['entity'])['id'] ?? ''}';
      if (pid.isNotEmpty && solCtrl.text.trim().isNotEmpty) {
        await _channel.selfOsOp({'action': 'practice_solution', 'problemId': pid, 'title': solCtrl.text.trim()});
      }
      await _refresh();
    }
    titleCtrl.dispose();
    solCtrl.dispose();
  }

  Future<void> _addJournalOrMetric({required bool isMetric}) async {
    final ctrl = TextEditingController();
    int energy = 3;
    int focus = 3;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          backgroundColor: EditorialTokens.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
            side: const BorderSide(color: EditorialTokens.hairline),
          ),
          title: Text(isMetric ? '记录今日电量与专注度' : '写入编年史 / 事实碎记', style: const TextStyle(color: EditorialTokens.ink, fontSize: 15.5, fontWeight: FontWeight.w700)),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (isMetric) ...[
                Row(
                  children: [
                    const Text('体力电量 ', style: TextStyle(color: EditorialTokens.inkBody, fontSize: 13)),
                    Expanded(
                      child: Slider(
                        value: energy.toDouble(),
                        min: 1,
                        max: 5,
                        divisions: 4,
                        label: '$energy',
                        onChanged: (v) => setD(() => energy = v.round()),
                      ),
                    ),
                  ],
                ),
                Row(
                  children: [
                    const Text('精神聚焦 ', style: TextStyle(color: EditorialTokens.inkBody, fontSize: 13)),
                    Expanded(
                      child: Slider(
                        value: focus.toDouble(),
                        min: 1,
                        max: 5,
                        divisions: 4,
                        label: '$focus',
                        onChanged: (v) => setD(() => focus = v.round()),
                      ),
                    ),
                  ],
                ),
              ],
              TextField(
                controller: ctrl,
                maxLines: 3,
                style: const TextStyle(color: EditorialTokens.ink),
                decoration: InputDecoration(
                  hintText: isMetric ? '一句话备注（可选）' : '写一条真实事实或阶段总结...',
                  hintStyle: const TextStyle(color: EditorialTokens.inkSubtle),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: EditorialTokens.primaryCta, foregroundColor: Colors.white),
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('写入'),
            ),
          ],
        ),
      ),
    );
    if (ok == true) {
      if (isMetric) {
        await _channel.selfOsOp({'action': 'metrics_set', 'energy': energy, 'focus': focus, 'text': ctrl.text.trim()});
      } else if (ctrl.text.trim().isNotEmpty) {
        await _channel.selfOsOp({'action': 'journal_add', 'text': ctrl.text.trim()});
      }
      await _refresh();
    }
    ctrl.dispose();
  }

  Future<void> _openSkillReviseDialog(Map<String, dynamic> sk) async {
    if (sk['locked'] == true) {
      _toast('该 Skill 已锁定（Lock），请先解锁再修订');
      return;
    }
    final nextText = await MengToPromptDialog.show(
      context,
      title: '修订 Skill · ${sk['name'] ?? ''}',
      subtitle: '当前版本 v${sk['currentRev'] ?? 1} · 提交后生成不可变新版本',
      initialText: '${sk['summary'] ?? ''}',
      labelText: '新版约束/动作条款 *',
      confirmLabel: '生成新版本',
    );
    if (nextText != null && nextText.isNotEmpty) {
      final res = await _channel.companyOp({
        'action': 'skills_manage',
        'skillId': '${sk['id']}',
        'skillAction': 'revise',
        'summary': nextText,
      });
      await _refresh();
      _toast(res?['ok'] == true ? '已生成 v${EditorialTokens.asMap(res?['skill'])['currentRev'] ?? ''} 不可变修订' : '${res?['error'] ?? '修订失败'}');
    }
  }

  Future<void> _openSkillRevisionsSheet(Map<String, dynamic> sk) async {
    final revs = EditorialTokens.asListOfMaps(sk['revisions']).reversed.toList();
    final isLocked = sk['locked'] == true;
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
                SheetDragHandle(
                  eyebrow: 'PIBOT SKILL // REVISIONS',
                  title: '${sk['name'] ?? ''}',
                  trailing: MonoTag(text: 'v${sk['currentRev'] ?? 1}', color: EditorialTokens.gold),
                ),
                if (isLocked) ...[
                  const SizedBox(height: 8),
                  const Text('当前 Skill 已 Lock，回滚前请先解除锁定。', style: TextStyle(color: EditorialTokens.crimson, fontSize: 12)),
                ],
                const SizedBox(height: 12),
                for (final rev in revs)
                  MengToGlassCard(
                    margin: const EdgeInsets.only(bottom: 8),
                    padding: const EdgeInsets.all(11),
                    highlighted: rev['rev'] == sk['currentRev'],
                    elevation: MengToElevation.none,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            MonoTag(
                              text: 'v${rev['rev'] ?? 1}',
                              color: rev['rev'] == sk['currentRev'] ? EditorialTokens.emerald : EditorialTokens.inkMuted,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                '${rev['by'] ?? 'system'} · ${_formatMs(rev['at'])}',
                                style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkSubtle, fontSize: 10),
                              ),
                            ),
                            if (rev['rev'] != sk['currentRev'])
                              TextButton(
                                onPressed: isLocked
                                    ? null
                                    : () async {
                                        final res = await _channel.companyOp({
                                          'action': 'skills_manage',
                                          'skillId': '${sk['id']}',
                                          'skillAction': 'rollback',
                                          'targetRev': rev['rev'],
                                        });
                                        if (ctx.mounted) Navigator.of(ctx).pop();
                                        await _refresh();
                                        _toast(res?['ok'] == true ? '已回滚至 v${rev['rev']}' : '${res?['error'] ?? '回滚失败'}');
                                      },
                                child: const Text('回滚至此版', style: TextStyle(color: EditorialTokens.gold, fontSize: 11.5, fontWeight: FontWeight.w700)),
                              ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text('${rev['summary'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 12.5, height: 1.4)),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  String _formatMs(Object? raw) {
    final ms = EditorialTokens.asInt(raw);
    if (ms <= 0) return '-';
    final d = DateTime.fromMillisecondsSinceEpoch(ms);
    return '${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')} ${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final wc = EditorialTokens.asMap(_selfOs['workspaceConfig']);
    final preset = '${wc['preset'] ?? 'cabinet'}';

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
                'SELF OS // CABINET',
                style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.goldBright, fontSize: 9.5, fontWeight: FontWeight.w800),
              ),
              const Text('个人内阁与拆弹台', style: TextStyle(color: EditorialTokens.ink, fontSize: 16.5, fontWeight: FontWeight.w800)),
            ],
          ),
          actions: [
            PopupMenuButton<String>(
              color: EditorialTokens.surface,
              tooltip: '一键做减法预设',
              onSelected: (p) => unawaited(_setPreset(p)),
              itemBuilder: (_) => const [
                PopupMenuItem(value: 'minimal', child: Text('极简执行态（5 项核心 · 做减法）')),
                PopupMenuItem(value: 'standard', child: Text('常规推进态（9 项）')),
                PopupMenuItem(value: 'cabinet', child: Text('完整内阁全开（全量）')),
              ],
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                child: MonoTag(
                  text: preset == 'minimal' ? '极简 5' : (preset == 'standard' ? '常规 9' : '完整内阁'),
                  color: EditorialTokens.goldBright,
                ),
              ),
            ),
            IconButton(onPressed: () => unawaited(_refresh()), icon: const Icon(Icons.refresh_rounded)),
          ],
          bottom: PreferredSize(
            preferredSize: const Size.fromHeight(44),
            child: Container(
              margin: const EdgeInsets.fromLTRB(14, 0, 14, 6),
              padding: const EdgeInsets.all(3),
              decoration: BoxDecoration(
                color: EditorialTokens.surface,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: EditorialTokens.hairline, width: 0.9),
              ),
              child: TabBar(
                controller: _tabs,
                isScrollable: true,
                dividerColor: Colors.transparent,
                indicatorSize: TabBarIndicatorSize.tab,
                indicator: BoxDecoration(
                  color: EditorialTokens.primaryCta,
                  borderRadius: BorderRadius.circular(999),
                ),
                labelColor: Colors.white,
                unselectedLabelColor: EditorialTokens.inkMuted,
                labelStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                tabs: const [
                  Tab(text: '推进台'),
                  Tab(text: '风控拆弹'),
                  Tab(text: '杂念指标'),
                  Tab(text: '习惯清单'),
                  Tab(text: 'PiBot 技能'),
                ],
              ),
            ),
          ),
        ),
        body: ContainerGuideFrame(
          child: _loading
              ? const Center(child: CircularProgressIndicator(color: EditorialTokens.gold))
              : TabBarView(
                  controller: _tabs,
                  children: [
                    _buildPracticeTab(),
                    _buildRiskTab(),
                    _buildInspirationJournalTab(),
                    _buildHabitsPrepTab(),
                    _buildSkillsAchievementsTab(),
                  ],
                ),
        ),
      ),
    );
  }

  Widget _buildPracticeTab() {
    final pr = EditorialTokens.asMap(_selfOs['practice']);
    final domains = EditorialTokens.asListOfMaps(pr['domains']);
    final problems = EditorialTokens.asListOfMaps(pr['problems']);
    final solutions = EditorialTokens.asListOfMaps(pr['solutions']);
    final wc = EditorialTokens.asMap(_selfOs['workspaceConfig']);
    final disabledRaw = wc['disabledFeatures'];
    final disabled = disabledRaw is List ? {for (final x in disabledRaw) '$x'} : const <String>{};
    const featureLabels = <(String key, String label)>[
      ('dag_rail', 'DAG轨道'),
      ('jit_brick', 'JIT变砖锁'),
      ('run_dock', '舒时推进'),
      ('risk_desk', '第9部拆弹'),
      ('quiz_b', '题库B'),
      ('cfo_pnl', 'CFO账本'),
      ('practice', '推进台'),
      ('habits', '习惯'),
      ('important_days', '重要日'),
      ('bot_board', 'Bot看板'),
      ('skill_lifecycle', 'Skill库'),
      ('journal_metrics', '编年史'),
      ('achievements_stele', '万世铭'),
      ('prep_checklists', '出门清单'),
      ('card_lint', 'CardLint'),
    ];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        MengToGlassCard(
          key: const ValueKey('selfos-module-toggle-card'),
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
          elevation: MengToElevation.none,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              InkWell(
                onTap: () => setState(() => _showModuleToggles = !_showModuleToggles),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        'SELF OS 逐项模块减法开关（已启 ${featureLabels.length - disabled.length}/${featureLabels.length}）',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: EditorialTokens.ink, fontSize: 12.5, fontWeight: FontWeight.w700),
                      ),
                    ),
                    Icon(_showModuleToggles ? Icons.expand_less : Icons.expand_more, color: EditorialTokens.inkMuted, size: 18),
                  ],
                ),
              ),
              if (_showModuleToggles) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final f in featureLabels)
                      FilterChip(
                        label: Text(f.$2, style: const TextStyle(fontSize: 11)),
                        visualDensity: VisualDensity.compact,
                        selected: !disabled.contains(f.$1),
                        onSelected: _busy
                            ? null
                            : (_) async {
                                await _channel.selfOsOp({'action': 'workspace_config', 'toggleFeature': f.$1});
                                await _refresh();
                              },
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
        const SectionHeaderRule(
          index: '01',
          title: '领域 -> 问题 -> 方案推演树',
          trailing: MonoTag(text: 'SELF OS', color: EditorialTokens.inkMuted),
        ),
        const SizedBox(height: 4),
        for (final d in domains) ...[
          MengToGlassCard(
            margin: const EdgeInsets.only(bottom: 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text('${d['name'] ?? ''}', style: const TextStyle(color: EditorialTokens.goldBright, fontSize: 15.5, fontWeight: FontWeight.w800)),
                    ),
                    TextButton.icon(
                      onPressed: () => unawaited(_addPracticeProblem('${d['id']}')),
                      icon: const Icon(Icons.add, size: 16, color: EditorialTokens.gold),
                      label: const Text('新增问题', style: TextStyle(color: EditorialTokens.gold, fontSize: 12)),
                    ),
                  ],
                ),
                const Divider(color: EditorialTokens.hairline, height: 14),
                for (final p in problems.where((x) => x['domainId'] == d['id'])) ...[
                  Row(
                    children: [
                      Expanded(
                        child: Text('• 问题：${p['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w700)),
                      ),
                      TextButton(
                        onPressed: _busy
                            ? null
                            : () async {
                                final solTitle = await MengToPromptDialog.show(
                                  context,
                                  title: '追加解法：${p['title'] ?? ''}',
                                  labelText: '具体解法名称 *',
                                  confirmLabel: '保存方案',
                                );
                                if (solTitle != null && solTitle.isNotEmpty) {
                                  await _channel.selfOsOp({
                                    'action': 'practice_solution',
                                    'problemId': '${p['id']}',
                                    'title': solTitle,
                                    'status': 'trying',
                                  });
                                  await _refresh();
                                }
                              },
                        child: const Text('+ 方案', style: TextStyle(color: EditorialTokens.sky, fontSize: 11.5, fontWeight: FontWeight.w700)),
                      ),
                    ],
                  ),
                  for (final sol in solutions.where((s) => s['problemId'] == p['id']))
                    Padding(
                      padding: const EdgeInsets.only(left: 12, top: 4),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              '-> ${sol['title'] ?? ''}',
                              style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 12.5),
                            ),
                          ),
                          InkWell(
                            borderRadius: BorderRadius.circular(999),
                            onTap: _busy
                                ? null
                                : () async {
                                    final cur = '${sol['status'] ?? 'trying'}';
                                    final nextStatus = cur == 'trying' ? 'proven' : (cur == 'proven' ? 'dropped' : 'trying');
                                    await _channel.selfOsOp({
                                      'action': 'practice_solution',
                                      'id': '${sol['id']}',
                                      'problemId': '${p['id']}',
                                      'title': '${sol['title'] ?? ''}',
                                      'status': nextStatus,
                                    });
                                    await _refresh();
                                  },
                            child: MonoTag(
                              text: switch ('${sol['status'] ?? 'trying'}') {
                                'proven' => '已验证 (点切换)',
                                'dropped' => '已放弃 (点切换)',
                                _ => '试跑中 (点切换)',
                              },
                              color: switch ('${sol['status'] ?? 'trying'}') {
                                'proven' => EditorialTokens.emerald,
                                'dropped' => EditorialTokens.inkSubtle,
                                _ => EditorialTokens.goldBright,
                              },
                            ),
                          ),
                        ],
                      ),
                    ),
                  const SizedBox(height: 8),
                ],
                if (problems.every((x) => x['domainId'] != d['id']))
                  const Text('暂无在研问题，点右上角按具体卡点新增。', style: TextStyle(color: EditorialTokens.inkSubtle, fontSize: 12)),
              ],
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildRiskTab() {
    final lr = EditorialTokens.asMap(_selfOs['lifeRiskDesk']);
    final risks = EditorialTokens.asListOfMaps(lr['risks']);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        MengToGlassCard(
          highlighted: true,
          showCorners: true,
          accent: EditorialTokens.crimson,
          elevation: MengToElevation.md,
          child: Row(
            children: [
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('第 9 部门 · 现实风控拆弹台', style: TextStyle(color: EditorialTokens.goldBright, fontSize: 15, fontWeight: FontWeight.w800)),
                    SizedBox(height: 4),
                    Text('专治对母亲社保、档案证件等复杂社会任务的逃避拖拽。', style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12)),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: EditorialTokens.crimson,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                ),
                onPressed: _busy ? null : () => unawaited(_runRadarScanner()),
                child: const Text('5秒扫雷'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        const SectionHeaderRule(index: '02', title: '待拆爆风险单'),
        for (final r in risks)
          MengToGlassCard(
            margin: const EdgeInsets.only(bottom: 12),
            leftAccentColor: '${r['linkedFolderId'] ?? ''}'.isNotEmpty ? EditorialTokens.emerald : EditorialTokens.crimson,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text('${r['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 14.5, fontWeight: FontWeight.w800)),
                    ),
                    MonoTag(text: 'LOSS ¥${r['estimatedLossYuan'] ?? 0}', color: EditorialTokens.crimson),
                  ],
                ),
                const SizedBox(height: 6),
                Text('${r['notes'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 12, height: 1.4)),
                const SizedBox(height: 10),
                Row(
                  children: [
                    if ('${r['linkedFolderId'] ?? ''}'.isNotEmpty)
                      const MonoTag(text: 'IN DAG RAIL', color: EditorialTokens.emerald)
                    else
                      FilledButton.icon(
                        style: FilledButton.styleFrom(
                          backgroundColor: EditorialTokens.primaryCta,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        onPressed: _busy ? null : () => unawaited(_exportRiskToDag(r)),
                        icon: const Icon(Icons.account_tree_outlined, size: 16),
                        label: const Text('1键生成 3 步脱敏拆弹轨道'),
                      ),
                  ],
                ),
              ],
            ),
          ),
      ],
    );
  }

  Widget _buildInspirationJournalTab() {
    final journal = EditorialTokens.asListOfMaps(_selfOs['journal']);
    final metrics = EditorialTokens.asListOfMaps(_selfOs['metrics']);
    final pendingIns = _inspirations.where((x) => x['status'] == 'pending').toList();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: EditorialTokens.ink,
                  side: const BorderSide(color: EditorialTokens.hairlineGold),
                ),
                onPressed: () => unawaited(_addJournalOrMetric(isMetric: true)),
                icon: const Icon(Icons.battery_charging_full, size: 16),
                label: const Text('记录今日电量'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: EditorialTokens.primaryCta, foregroundColor: Colors.white),
                onPressed: () => unawaited(_addJournalOrMetric(isMetric: false)),
                icon: const Icon(Icons.edit_note, size: 16),
                label: const Text('记编年史'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        SectionHeaderRule(
          index: '01',
          title: '舒时 · 待部署杂念中转匣',
          trailing: MonoTag(text: '${pendingIns.length} PENDING', color: EditorialTokens.sky),
        ),
        for (final ins in pendingIns)
          MengToGlassCard(
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            child: Row(
              children: [
                Expanded(child: Text('${ins['text'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 13))),
                TextButton(
                  onPressed: () async {
                    await _channel.dagOp({'action': 'inspirations_deploy', 'id': ins['id']});
                    await _refresh();
                  },
                  child: const Text('转进轨道', style: TextStyle(color: EditorialTokens.gold, fontSize: 12)),
                ),
                TextButton(
                  onPressed: () async {
                    await _channel.dagOp({'action': 'inspirations_discard', 'id': ins['id']});
                    await _refresh();
                  },
                  child: const Text('废弃', style: TextStyle(color: EditorialTokens.inkSubtle, fontSize: 12)),
                ),
              ],
            ),
          ),
        if (metrics.isNotEmpty) ...[
          const SizedBox(height: 14),
          const SectionHeaderRule(index: '02', title: '近期生理与精神指标'),
          MengToGlassCard(
            padding: const EdgeInsets.all(12),
            elevation: MengToElevation.none,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final m in metrics.reversed.take(5))
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 3),
                    child: Text(
                      '${m['day']} · E:${m['energy']}/5 · F:${m['focus']}/5  ${m['note'] ?? ''}',
                      style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkMuted, fontSize: 11.5),
                    ),
                  ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 14),
        const SectionHeaderRule(index: '03', title: '编年史摘要'),
        for (final j in journal.take(8))
          MengToGlassCard(
            margin: const EdgeInsets.only(bottom: 6),
            padding: const EdgeInsets.all(11),
            elevation: MengToElevation.none,
            child: Text('[${j['day']}] ${j['text'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 12.5)),
          ),
      ],
    );
  }

  Widget _buildHabitsPrepTab() {
    final habits = EditorialTokens.asListOfMaps(_selfOs['habits']);
    final preps = EditorialTokens.asListOfMaps(_selfOs['prepChecklists']);
    final days = EditorialTokens.asListOfMaps(_selfOs['importantDays']);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        SectionHeaderRule(
          index: '01',
          title: '外部硬死线日历',
          trailing: TextButton(
            onPressed: () async {
              final titleCtrl = TextEditingController();
              final dateCtrl = TextEditingController(text: '2026-12-15');
              final ok = await showDialog<bool>(
                context: context,
                builder: (ctx) => AlertDialog(
                  backgroundColor: EditorialTokens.surface,
                  title: const Text('添加重要死线节点'),
                  content: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      TextField(controller: titleCtrl, decoration: const InputDecoration(labelText: '节点名称（如：省考报名截止）')),
                      const SizedBox(height: 8),
                      TextField(controller: dateCtrl, decoration: const InputDecoration(labelText: 'YYYY-MM-DD')),
                    ],
                  ),
                  actions: [
                    TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
                    FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('保存')),
                  ],
                ),
              );
              if (ok == true && titleCtrl.text.trim().isNotEmpty) {
                await _channel.selfOsOp({'action': 'important_day_upsert', 'title': titleCtrl.text.trim(), 'date': dateCtrl.text.trim()});
                await _refresh();
              }
              titleCtrl.dispose();
              dateCtrl.dispose();
            },
            child: const Text('+ 死线', style: TextStyle(color: EditorialTokens.gold, fontSize: 12)),
          ),
        ),
        for (final d in days)
          MengToGlassCard(
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.all(12),
            elevation: MengToElevation.none,
            child: Row(
              children: [
                Expanded(child: Text('${d['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontWeight: FontWeight.w700))),
                MonoTag(text: '${d['date'] ?? ''}', color: EditorialTokens.gold),
              ],
            ),
          ),
        const SizedBox(height: 14),
        SectionHeaderRule(
          index: '02',
          title: '准备清单（出门 / 办事核验）',
          trailing: TextButton(
            key: const ValueKey('selfos-add-prep-btn'),
            onPressed: _busy
                ? null
                : () async {
                    final title = await MengToPromptDialog.show(
                      context,
                      title: '新建准备检查清单',
                      labelText: '清单标题 *',
                      hintText: '如：考场出门 30 秒核验包',
                      confirmLabel: '创建',
                    );
                    if (title != null && title.isNotEmpty) {
                      await _channel.selfOsOp({'action': 'prep_upsert', 'title': title});
                      await _refresh();
                    }
                  },
            child: const Text('+ 新清单', style: TextStyle(color: EditorialTokens.gold, fontSize: 12)),
          ),
        ),
        for (final cl in preps)
          MengToGlassCard(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        '${cl['title'] ?? ''}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w700),
                      ),
                    ),
                    TextButton(
                      onPressed: _busy
                          ? null
                          : () async {
                              final itemLabel = await MengToPromptDialog.show(
                                context,
                                title: '向「${cl['title'] ?? ''}」加条目',
                                labelText: '检查项名称 *',
                                confirmLabel: '添加',
                              );
                              if (itemLabel != null && itemLabel.isNotEmpty) {
                                await _channel.selfOsOp({
                                  'action': 'prep_upsert',
                                  'checklistId': cl['id'],
                                  'addItemLabel': itemLabel,
                                });
                                await _refresh();
                              }
                            },
                      child: const Text('+ 加条目', style: TextStyle(color: EditorialTokens.sky, fontSize: 11.5)),
                    ),
                    TextButton(
                      onPressed: () async {
                        await _channel.selfOsOp({'action': 'prep_reset', 'checklistId': cl['id']});
                        await _refresh();
                      },
                      child: const Text('重置', style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 11.5)),
                    ),
                  ],
                ),
                for (final it in EditorialTokens.asListOfMaps(cl['items']))
                  CheckboxListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    value: it['done'] == true,
                    activeColor: EditorialTokens.emerald,
                    title: Text('${it['label'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 13)),
                    onChanged: (_) async {
                      await _channel.selfOsOp({'action': 'prep_toggle', 'checklistId': cl['id'], 'itemId': it['id']});
                      await _refresh();
                    },
                  ),
              ],
            ),
          ),
        SectionHeaderRule(
          index: '03',
          title: '规则版本化习惯',
          trailing: TextButton(
            onPressed: () async {
              final tCtrl = TextEditingController();
              final rCtrl = TextEditingController(text: '每日保底 15 分钟');
              final ok = await showDialog<bool>(
                context: context,
                builder: (ctx) => AlertDialog(
                  backgroundColor: EditorialTokens.surface,
                  title: const Text('新增习惯（含规则版本）'),
                  content: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      TextField(controller: tCtrl, decoration: const InputDecoration(labelText: '习惯名')),
                      const SizedBox(height: 8),
                      TextField(controller: rCtrl, decoration: const InputDecoration(labelText: '规则口径')),
                    ],
                  ),
                  actions: [
                    TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
                    FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('保存')),
                  ],
                ),
              );
              if (ok == true && tCtrl.text.trim().isNotEmpty) {
                await _channel.selfOsOp({'action': 'habit_upsert', 'title': tCtrl.text.trim(), 'rule': rCtrl.text.trim()});
                await _refresh();
              }
              tCtrl.dispose();
              rCtrl.dispose();
            },
            child: const Text('+ 习惯', style: TextStyle(color: EditorialTokens.gold, fontSize: 12)),
          ),
        ),
        for (final h in habits)
          MengToGlassCard(
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            elevation: MengToElevation.none,
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${h['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 2),
                      Text('${h['rule'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 11.5)),
                    ],
                  ),
                ),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: EditorialTokens.primaryCta, foregroundColor: Colors.white),
                  onPressed: () async {
                    await _channel.selfOsOp({'action': 'habit_checkin', 'habitId': h['id']});
                    await _refresh();
                  },
                  child: const Text('打卡'),
                ),
              ],
            ),
          ),
      ],
    );
  }

  Widget _buildSkillsAchievementsTab() {
    final achs = EditorialTokens.asListOfMaps(_selfOs['achievements']);
    final floorMin = EditorialTokens.asInt(_policy['dailyFloorMinutes'], 60);
    final cooldownMin = EditorialTokens.asInt(_policy['popupCooldownMinutes'], 25);
    final adaptiveMode = '${_policy['adaptiveMode'] ?? 'standard'}';
    final pendingT1 = EditorialTokens.asListOfMaps(_policy['pendingT1Relaxations']);
    final mutLog = EditorialTokens.asListOfMaps(_policy['mutationLog']);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const SectionHeaderRule(
          index: '01',
          title: '安全包络线 & 72h 审计',
          trailing: MonoTag(text: 'POLICY GUARD', color: EditorialTokens.gold),
        ),
        MengToGlassCard(
          highlighted: pendingT1.isNotEmpty || _watchdogAlert.isNotEmpty,
          accent: _watchdogAlert.isNotEmpty ? EditorialTokens.crimson : EditorialTokens.gold,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  MonoTag(text: 'FLOOR ${floorMin}m (>=3m)', color: EditorialTokens.gold),
                  MonoTag(text: 'COOLDOWN ${cooldownMin}m (>=15m)', color: EditorialTokens.sky),
                  MonoTag(text: 'MODE $adaptiveMode', color: EditorialTokens.emerald),
                ],
              ),
              if (_watchdogAlert.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text(_watchdogAlert, style: const TextStyle(color: EditorialTokens.crimson, fontSize: 12, height: 1.4)),
              ],
              if (pendingT1.isNotEmpty) ...[
                const Divider(color: EditorialTokens.hairline, height: 16),
                Text('待明日 T+1 生效的放宽申请 (${pendingT1.length})', style: const TextStyle(color: EditorialTokens.goldBright, fontSize: 12, fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                for (final t1 in pendingT1.take(3))
                  Text(
                    '• [${t1['applyDay'] ?? ''}] ${t1['reason'] ?? ''}',
                    style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 11.5),
                  ),
              ],
              if (mutLog.isNotEmpty) ...[
                const Divider(color: EditorialTokens.hairline, height: 16),
                Text(
                  'MUTATION AUDIT // 最近调参 (${mutLog.length})',
                  style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkSubtle, fontSize: 10),
                ),
                const SizedBox(height: 4),
                for (final m in mutLog.reversed.take(3))
                  Padding(
                    padding: const EdgeInsets.only(top: 3),
                    child: Row(
                      children: [
                        StatusPulseDot(
                          color: m['rolledBack'] == true ? EditorialTokens.crimson : EditorialTokens.emerald,
                          active: m['rolledBack'] != true,
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            '${m['rolledBack'] == true ? '[已自动回滚] ' : ''}${m['actor'] ?? ''}: ${m['reason'] ?? ''}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 11.5),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 16),
        SectionHeaderRule(
          index: '02',
          title: 'PiBot Skill 生命周期注册表',
          trailing: Wrap(
            spacing: 4,
            children: [
              TextButton(
                key: const ValueKey('selfos-create-skill-btn'),
                onPressed: _busy
                    ? null
                    : () async {
                        final ok = await showDialog<bool>(
                          context: context,
                          builder: (_) => _CreateSkillDialog(channel: _channel),
                        );
                        if (ok == true) await _refresh();
                      },
                child: const Text('+ 新Skill', style: TextStyle(color: EditorialTokens.sky, fontSize: 11.5, fontWeight: FontWeight.w700)),
              ),
              TextButton(
                onPressed: () => unawaited(WanshimingPage.open(context, channel: _channel)),
                child: const Text('《万世铭》-> ', style: TextStyle(color: EditorialTokens.gold, fontSize: 11.5)),
              ),
            ],
          ),
        ),
        for (final sk in _skills) _buildSkillCard(sk),
        const SizedBox(height: 14),
        SectionHeaderRule(
          index: '03',
          title: '近期实战成就（同步《万世铭》）',
          trailing: TextButton(
            onPressed: () async {
              final title = await MengToPromptDialog.show(
                context,
                title: '录入实战结项成就（同步《万世铭》）',
                labelText: '完成了哪场真实硬仗 *',
                maxLines: 2,
                confirmLabel: '刻碑入馆',
              );
              if (title != null && title.isNotEmpty) {
                await _channel.selfOsOp({'action': 'achievement_add', 'title': title, 'engraveToWanshiming': true});
                await _refresh();
              }
            },
            child: const Text('+ 成就立碑', style: TextStyle(color: EditorialTokens.gold, fontSize: 12)),
          ),
        ),
        for (final a in achs.take(6))
          MengToGlassCard(
            margin: const EdgeInsets.only(bottom: 6),
            padding: const EdgeInsets.all(11),
            leftAccentColor: EditorialTokens.gold,
            elevation: MengToElevation.none,
            child: Row(
              children: [
                MonoTag(text: '${a['date'] ?? ''}', color: EditorialTokens.gold),
                const SizedBox(width: 8),
                Expanded(child: Text('${a['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 12.5))),
              ],
            ),
          ),
      ],
    );
  }

  Widget _buildSkillCard(Map<String, dynamic> sk) {
    final st = '${sk['status'] ?? 'active'}';
    final (stText, stColor) = switch (st) {
      'active' => ('ACTIVE', EditorialTokens.emerald),
      'stale' => ('STALE 14D', EditorialTokens.gold),
      _ => ('ARCHIVED 30D', EditorialTokens.inkSubtle),
    };
    final isLocked = sk['locked'] == true;
    final isPinned = sk['pinned'] == true;

    return MengToGlassCard(
      margin: const EdgeInsets.only(bottom: 10),
      leftAccentColor: stColor,
      highlighted: isPinned,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text('${sk['name'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w700)),
              ),
              MonoTag(text: 'v${sk['currentRev'] ?? 1}', color: EditorialTokens.sky),
              const SizedBox(width: 6),
              MonoTag(text: stText, color: stColor),
            ],
          ),
          const SizedBox(height: 5),
          Text('${sk['summary'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 12, height: 1.4)),
          const SizedBox(height: 10),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              FilterChip(
                label: const Text('Pin', style: TextStyle(fontSize: 11)),
                visualDensity: VisualDensity.compact,
                selected: isPinned,
                onSelected: (_) async {
                  await _channel.companyOp({'action': 'skills_manage', 'skillId': sk['id'], 'skillAction': 'pin'});
                  await _refresh();
                },
              ),
              FilterChip(
                label: const Text('Lock', style: TextStyle(fontSize: 11)),
                visualDensity: VisualDensity.compact,
                selected: isLocked,
                onSelected: (_) async {
                  await _channel.companyOp({'action': 'skills_manage', 'skillId': sk['id'], 'skillAction': 'lock'});
                  await _refresh();
                },
              ),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 2),
                  minimumSize: const Size(0, 30),
                  side: BorderSide(color: isLocked ? EditorialTokens.hairline : EditorialTokens.hairlineGold),
                ),
                onPressed: () => unawaited(_openSkillReviseDialog(sk)),
                icon: Icon(isLocked ? Icons.lock_outline : Icons.edit_outlined, size: 13),
                label: const Text('修订', style: TextStyle(fontSize: 11)),
              ),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 2),
                  minimumSize: const Size(0, 30),
                  side: const BorderSide(color: EditorialTokens.hairline),
                ),
                onPressed: () => unawaited(_openSkillRevisionsSheet(sk)),
                icon: const Icon(Icons.history_rounded, size: 13),
                label: const Text('版本/回滚', style: TextStyle(fontSize: 11)),
              ),
              if (st != 'active')
                TextButton(
                  onPressed: () async {
                    await _channel.companyOp({'action': 'skills_manage', 'skillId': sk['id'], 'skillAction': 'touch'});
                    await _refresh();
                  },
                  child: const Text('唤醒', style: TextStyle(color: EditorialTokens.emerald, fontSize: 11.5, fontWeight: FontWeight.w700)),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _CreateSkillDialog extends StatefulWidget {
  const _CreateSkillDialog({required this.channel});
  final ProactiveChannel channel;

  @override
  State<_CreateSkillDialog> createState() => _CreateSkillDialogState();
}

class _CreateSkillDialogState extends State<_CreateSkillDialog> {
  final _nameCtrl = TextEditingController();
  final _sumCtrl = TextEditingController();
  bool _pinned = true;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _nameCtrl.dispose();
    _sumCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_submitting) return;
    final name = _nameCtrl.text.trim();
    final sum = _sumCtrl.text.trim();
    if (name.isEmpty || sum.isEmpty) {
      setState(() => _error = '请填写 Skill 名称和行动口诀');
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });
    final res = await widget.channel.companyOp({
      'action': 'skills_manage',
      'skillAction': 'create',
      'name': name,
      'summary': sum,
      'pinned': _pinned,
    });
    if (!mounted) return;
    if (res?['ok'] == true) {
      Navigator.of(context).pop(true);
    } else {
      setState(() {
        _submitting = false;
        _error = '${res?['error'] ?? '创建 Skill 失败'}';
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
      title: const Text('新建 PiBot 实战 Skill（注入双鱼每轮）', style: TextStyle(color: EditorialTokens.ink, fontSize: 15, fontWeight: FontWeight.w800)),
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
                decoration: const InputDecoration(labelText: 'Skill 名称 *', hintText: '如：申论大作文结构快检'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _sumCtrl,
                maxLines: 3,
                decoration: const InputDecoration(labelText: '触发条件与唯一刚性动作 *'),
              ),
              CheckboxListTile(
                value: _pinned,
                contentPadding: EdgeInsets.zero,
                title: const Text('Pin 常驻置顶（免于 14/30 天老化归档）', style: TextStyle(fontSize: 12)),
                onChanged: (v) => setState(() => _pinned = v == true),
              ),
              if (_error != null) Text(_error!, style: const TextStyle(color: EditorialTokens.crimson, fontSize: 11.5)),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('取消')),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: EditorialTokens.primaryCta, foregroundColor: Colors.white),
          onPressed: _submitting ? null : () => unawaited(_submit()),
          child: const Text('写入并激活'),
        ),
      ],
    );
  }
}
