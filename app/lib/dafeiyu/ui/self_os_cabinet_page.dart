import 'dart:async';

import 'package:flutter/material.dart';

import '../channels/proactive_state.dart';
import 'wanshiming_page.dart';
import 'widgets/editorial_theme.dart';

/// SELF OS 个人内阁与第 9 部门现实风控拆弹台（融合 SELF_OS_public × 舒时杂念池 × PiBot Skill 生命周期）。
/// 支持顶部一键切换「极简(5) / 常规(9) / 完整内阁」做减法（隐藏入口绝不删历史数据）。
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
  Map<String, dynamic> _selfOs = const {};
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
      final pol = EditorialTokens.asMap(cRes?['policy']);
      _skills = EditorialTokens.asListOfMaps(pol['skills']);
    });
  }

  Future<void> _setPreset(String preset) async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await _channel.selfOsOp({'action': 'workspace_config', 'preset': preset});
    await _refresh();
    if (!mounted) return;
    setState(() => _busy = false);
    final label = preset == 'minimal' ? '极简执行态 (5项)' : (preset == 'standard' ? '常规推进态 (9项)' : '完整内阁全开');
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      SnackBar(content: Text(res?['ok'] == true ? '✓ 已切为「$label」（隐藏不删数据）' : '切换失败')),
    );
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
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      SnackBar(
        content: Text(
          res?['ok'] == true
              ? '✓ 已拆成 3 步照稿轨道写入 NextTodo！去作战大盘即可按步开窗'
              : '生成失败：${res?['error'] ?? '引擎未应答'}',
        ),
      ),
    );
  }

  Future<void> _runRadarScanner() async {
    final picked = <String>{};
    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      backgroundColor: EditorialTokens.surface,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text('第 9 部 · 双周 5 秒扫雷勾选', style: TextStyle(color: EditorialTokens.goldBright, fontSize: 18, fontWeight: FontWeight.w800)),
              const SizedBox(height: 6),
              const Text('只要心里有一点发毛没核实过，直接打勾建档（不靠主动想起）。', style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12.5)),
              const SizedBox(height: 12),
              for (final item in _radarCatalog)
                CheckboxListTile(
                  value: picked.contains('${item['id'] ?? ''}'),
                  activeColor: EditorialTokens.gold,
                  checkColor: EditorialTokens.bg,
                  title: Text('${item['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w600)),
                  subtitle: Text('潜在拖延损失约 ¥${item['defaultLossYuan'] ?? 0}', style: const TextStyle(color: EditorialTokens.crimson, fontSize: 11.5)),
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
                style: FilledButton.styleFrom(backgroundColor: EditorialTokens.gold, foregroundColor: EditorialTokens.bg),
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('一键写入拆弹队列'),
              ),
            ],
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
        title: const Text('新增推进台「问题 → 方案」', style: TextStyle(color: EditorialTokens.ink, fontSize: 16)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: titleCtrl,
              style: const TextStyle(color: EditorialTokens.ink),
              decoration: const InputDecoration(labelText: '卡住的问题 *', labelStyle: TextStyle(color: EditorialTokens.inkMuted)),
            ),
            TextField(
              controller: solCtrl,
              style: const TextStyle(color: EditorialTokens.ink),
              decoration: const InputDecoration(labelText: '先试一个解法（可选）', labelStyle: TextStyle(color: EditorialTokens.inkMuted)),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('保存')),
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
          title: Text(isMetric ? '记录今日电量与专注度' : '写入编年史 / 事实碎记', style: const TextStyle(color: EditorialTokens.ink, fontSize: 16)),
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
            FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('写入')),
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

  @override
  Widget build(BuildContext context) {
    final wc = EditorialTokens.asMap(_selfOs['workspaceConfig']);
    final preset = '${wc['preset'] ?? 'cabinet'}';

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
          title: const Text('SELF OS 个人内阁', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
          actions: [
            PopupMenuButton<String>(
              color: EditorialTokens.surfaceRaised,
              tooltip: '一键做减法预设',
              onSelected: (p) => unawaited(_setPreset(p)),
              itemBuilder: (_) => const [
                PopupMenuItem(value: 'minimal', child: Text('极简执行态（5 项核心 · 做减法）')),
                PopupMenuItem(value: 'standard', child: Text('常规推进态（9 项）')),
                PopupMenuItem(value: 'cabinet', child: Text('完整内阁全开（全量）')),
              ],
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                child: EditorialTokens.pillBadge(
                  preset == 'minimal' ? '极简档' : (preset == 'standard' ? '常规档' : '完整内阁'),
                  color: EditorialTokens.gold,
                ),
              ),
            ),
            IconButton(onPressed: () => unawaited(_refresh()), icon: const Icon(Icons.refresh_rounded)),
          ],
          bottom: TabBar(
            controller: _tabs,
            isScrollable: true,
            labelColor: EditorialTokens.goldBright,
            unselectedLabelColor: EditorialTokens.inkMuted,
            indicatorColor: EditorialTokens.gold,
            tabs: const [
              Tab(text: '推进台'),
              Tab(text: '风控拆弹(第9部)'),
              Tab(text: '杂念匣 & 指标'),
              Tab(text: '习惯 & 清单'),
              Tab(text: '成就 & Skill'),
            ],
          ),
        ),
        body: _loading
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
    );
  }

  Widget _buildPracticeTab() {
    final pr = EditorialTokens.asMap(_selfOs['practice']);
    final domains = EditorialTokens.asListOfMaps(pr['domains']);
    final problems = EditorialTokens.asListOfMaps(pr['problems']);
    final solutions = EditorialTokens.asListOfMaps(pr['solutions']);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const Text('领域 → 问题 → 方案（来自 SELF_OS_public 核心推演树）', style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12)),
        const SizedBox(height: 12),
        for (final d in domains) ...[
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(14),
            decoration: EditorialTokens.cardDeco(),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text('${d['name'] ?? ''}', style: const TextStyle(color: EditorialTokens.goldBright, fontSize: 16, fontWeight: FontWeight.w800)),
                    const Spacer(),
                    TextButton.icon(
                      onPressed: () => unawaited(_addPracticeProblem('${d['id']}')),
                      icon: const Icon(Icons.add, size: 16, color: EditorialTokens.gold),
                      label: const Text('新增问题', style: TextStyle(color: EditorialTokens.gold, fontSize: 12)),
                    ),
                  ],
                ),
                const Divider(color: EditorialTokens.hairline, height: 14),
                for (final p in problems.where((x) => x['domainId'] == d['id'])) ...[
                  Text('• 问题：${p['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w700)),
                  for (final sol in solutions.where((s) => s['problemId'] == p['id']))
                    Padding(
                      padding: const EdgeInsets.only(left: 14, top: 4),
                      child: Text('↳ 方案：${sol['title'] ?? ''} [${sol['status'] ?? 'trying'}]', style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 12)),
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
        Container(
          padding: const EdgeInsets.all(14),
          decoration: EditorialTokens.cardDeco(highlighted: true),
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
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: EditorialTokens.crimson, foregroundColor: Colors.white),
                onPressed: _busy ? null : () => unawaited(_runRadarScanner()),
                child: const Text('5秒扫雷'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        for (final r in risks)
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(14),
            decoration: EditorialTokens.cardDeco(),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text('${r['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 14.5, fontWeight: FontWeight.w800)),
                    ),
                    EditorialTokens.pillBadge('潜在损失 ¥${r['estimatedLossYuan'] ?? 0}', color: EditorialTokens.crimson),
                  ],
                ),
                const SizedBox(height: 6),
                Text('${r['notes'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 12, height: 1.4)),
                const SizedBox(height: 10),
                Row(
                  children: [
                    if ('${r['linkedFolderId'] ?? ''}'.isNotEmpty)
                      EditorialTokens.pillBadge('已转入 DAG 轨道', color: EditorialTokens.emerald)
                    else
                      FilledButton.icon(
                        style: FilledButton.styleFrom(backgroundColor: EditorialTokens.gold, foregroundColor: EditorialTokens.bg),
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

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => unawaited(_addJournalOrMetric(isMetric: true)),
                icon: const Icon(Icons.battery_charging_full, size: 16),
                label: const Text('记录今日电量'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: EditorialTokens.gold, foregroundColor: EditorialTokens.bg),
                onPressed: () => unawaited(_addJournalOrMetric(isMetric: false)),
                icon: const Icon(Icons.edit_note, size: 16),
                label: const Text('记编年史'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 14),
        Text('舒时 · 待部署杂念中转匣 (${_inspirations.where((x) => x['status'] == 'pending').length})',
            style: const TextStyle(color: EditorialTokens.goldBright, fontSize: 14, fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        for (final ins in _inspirations.where((x) => x['status'] == 'pending'))
          Container(
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.all(12),
            decoration: EditorialTokens.cardDeco(),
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
          const Text('近期生理与精神指标', style: TextStyle(color: EditorialTokens.ink, fontSize: 14, fontWeight: FontWeight.w800)),
          const SizedBox(height: 6),
          for (final m in metrics.reversed.take(5))
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Text(
                '${m['day']} · 体力 ${m['energy']}/5 · 专注 ${m['focus']}/5 ${m['note'] ?? ''}',
                style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 12),
              ),
            ),
        ],
        const SizedBox(height: 14),
        const Text('编年史摘要', style: TextStyle(color: EditorialTokens.ink, fontSize: 14, fontWeight: FontWeight.w800)),
        const SizedBox(height: 6),
        for (final j in journal.take(8))
          Container(
            margin: const EdgeInsets.only(bottom: 6),
            padding: const EdgeInsets.all(10),
            decoration: EditorialTokens.cardDeco(),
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
        Row(
          children: [
            const Text('外部硬死线日历', style: TextStyle(color: EditorialTokens.goldBright, fontSize: 14, fontWeight: FontWeight.w800)),
            const Spacer(),
            TextButton(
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
              child: const Text('+ 死线', style: TextStyle(color: EditorialTokens.gold)),
            ),
          ],
        ),
        for (final d in days)
          Container(
            margin: const EdgeInsets.only(bottom: 8),
            padding: const EdgeInsets.all(12),
            decoration: EditorialTokens.cardDeco(),
            child: Row(
              children: [
                Expanded(child: Text('${d['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontWeight: FontWeight.w700))),
                Text('${d['date'] ?? ''}', style: const TextStyle(color: EditorialTokens.gold, fontWeight: FontWeight.w700)),
              ],
            ),
          ),
        const SizedBox(height: 14),
        const Text('准备清单（出门 / 考前 / 办事看一眼就勾）', style: TextStyle(color: EditorialTokens.goldBright, fontSize: 14, fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        for (final cl in preps)
          Container(
            margin: const EdgeInsets.only(bottom: 12),
            padding: const EdgeInsets.all(12),
            decoration: EditorialTokens.cardDeco(),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text('${cl['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w700)),
                    const Spacer(),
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
        Row(
          children: [
            const Text('规则版本化习惯', style: TextStyle(color: EditorialTokens.goldBright, fontSize: 14, fontWeight: FontWeight.w800)),
            const Spacer(),
            TextButton(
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
              child: const Text('+ 习惯', style: TextStyle(color: EditorialTokens.gold)),
            ),
          ],
        ),
        for (final h in habits)
          ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 12),
            tileColor: EditorialTokens.surface,
            title: Text('${h['title'] ?? ''}', style: const TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w700)),
            subtitle: Text('${h['rule'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 11.5)),
            trailing: FilledButton(
              onPressed: () async {
                await _channel.selfOsOp({'action': 'habit_checkin', 'habitId': h['id']});
                await _refresh();
              },
              child: const Text('打卡'),
            ),
          ),
      ],
    );
  }

  Widget _buildSkillsAchievementsTab() {
    final achs = EditorialTokens.asListOfMaps(_selfOs['achievements']);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            const Text('PiBot 式 Skill 生命周期治理论', style: TextStyle(color: EditorialTokens.goldBright, fontSize: 14, fontWeight: FontWeight.w800)),
            const Spacer(),
            TextButton(
              onPressed: () => unawaited(WanshimingPage.open(context, channel: _channel)),
              child: const Text('打开原版《万世铭》馆 →', style: TextStyle(color: EditorialTokens.gold, fontSize: 12)),
            ),
          ],
        ),
        const SizedBox(height: 8),
        for (final sk in _skills)
          Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(12),
            decoration: EditorialTokens.cardDeco(),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text('${sk['name'] ?? ''} (v${sk['currentRev'] ?? 1})', style: const TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w700)),
                    ),
                    EditorialTokens.pillBadge(
                      '${sk['status'] ?? 'active'}',
                      color: '${sk['status']}' == 'active' ? EditorialTokens.emerald : EditorialTokens.inkMuted,
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text('${sk['summary'] ?? ''}', style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 12)),
                const SizedBox(height: 8),
                Row(
                  children: [
                    FilterChip(
                      label: const Text('Pin 永不过期', style: TextStyle(fontSize: 11)),
                      selected: sk['pinned'] == true,
                      onSelected: (_) async {
                        await _channel.companyOp({'action': 'skills_manage', 'skillId': sk['id'], 'skillAction': 'pin'});
                        await _refresh();
                      },
                    ),
                    const SizedBox(width: 8),
                    FilterChip(
                      label: const Text('Lock 禁改写', style: TextStyle(fontSize: 11)),
                      selected: sk['locked'] == true,
                      onSelected: (_) async {
                        await _channel.companyOp({'action': 'skills_manage', 'skillId': sk['id'], 'skillAction': 'lock'});
                        await _refresh();
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),
        const SizedBox(height: 12),
        Row(
          children: [
            const Text('近期实战成就（一键立碑《万世铭》）', style: TextStyle(color: EditorialTokens.goldBright, fontSize: 14, fontWeight: FontWeight.w800)),
            const Spacer(),
            TextButton(
              onPressed: () async {
                final c = TextEditingController();
                final ok = await showDialog<bool>(
                  context: context,
                  builder: (ctx) => AlertDialog(
                    backgroundColor: EditorialTokens.surface,
                    title: const Text('录入实战结项成就（同步《万世铭》）'),
                    content: TextField(controller: c, decoration: const InputDecoration(labelText: '完成了哪场真实硬仗 *')),
                    actions: [
                      TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
                      FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('刻碑入馆')),
                    ],
                  ),
                );
                if (ok == true && c.text.trim().isNotEmpty) {
                  await _channel.selfOsOp({'action': 'achievement_add', 'title': c.text.trim(), 'engraveToWanshiming': true});
                  await _refresh();
                }
                c.dispose();
              },
              child: const Text('+ 成就立碑', style: TextStyle(color: EditorialTokens.gold)),
            ),
          ],
        ),
        for (final a in achs.take(6))
          Container(
            margin: const EdgeInsets.only(bottom: 6),
            padding: const EdgeInsets.all(10),
            decoration: EditorialTokens.cardDeco(),
            child: Text('🏆 ${a['date']} · ${a['title']}', style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 12.5)),
          ),
      ],
    );
  }
}
