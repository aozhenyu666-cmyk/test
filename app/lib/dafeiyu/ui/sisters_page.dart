import 'dart:async';

import 'package:flutter/material.dart';

import '../channels/proactive_state.dart';
import '../../ui/common/list_page_row.dart';
import '../../ui/common/segmented_pill.dart';
import '../../ui/common/status_chip.dart';
import '../../ui/shell/page_frame.dart';
import '../../ui/theme/app_icons.dart';
import '../../ui/theme/theme.dart';
import 'deposit_page.dart';
import 'wall_page.dart';
import 'plan_page.dart';

/// C2：四个基本操作的显示名和图标。键是插件给的 op 码，不在这里造第二套命名。
const _opLabels = <String, (String, IconData)>{
  'recall': ('回想', AppIcons.history),
  'brief': ('精简', AppIcons.edit),
  'predict': ('预判', AppIcons.info),
  'ask': ('提问', AppIcons.chat),
};

/// 设置 → 手机操控 → 姐妹（R4-5）。
///
/// 姐妹两张角色卡，用分段胶囊切换：选中谁就显示谁的一句话定位和人设。
/// 记忆和最近说过的话是共享的，各自一块卡。
///
/// 墙不做成角色卡，只在下面占一块「今日审计」：今天立了几件、有证据完成几件、
/// 近 14 天完成率。
///
/// 这一页刻意没有任何能放松规则的入口。放松只能走晚上对账后的申请窗口——在这里放个按钮，
/// 就等于把墙开在设置里。
class SistersPage extends StatefulWidget {
  const SistersPage({super.key, this.channel});

  final ProactiveChannel? channel;

  @override
  State<SistersPage> createState() => _SistersPageState();
}

class _SistersPageState extends State<SistersPage> {
  late final ProactiveChannel _channel = widget.channel ?? ProactiveChannel();
  SistersView? _view;
  DepositView? _deposit;
  bool _loading = true;
  int _index = 0;
  Map<String, dynamic>? _memoryXray;
  List<Map<String, dynamic>> _stagingInbox = const [];
  bool _xrayBusy = false;
  bool _hidePromotedStaging = false;

  @override
  void initState() {
    super.initState();
    unawaited(_refresh());
  }

  Future<void> _loadMemoryXray({bool reroll = false}) async {
    if (_xrayBusy && reroll) return;
    if (reroll && mounted) setState(() => _xrayBusy = true);
    try {
      final res = await _channel
          .v6Op({'action': 'memory_xray', if (reroll) 'reroll': true})
          .catchError((_) => null);
      if (!mounted || res == null || res['ok'] != true) return;
      final explainRaw = res['explain'];
      final stagingRaw = res['stagingInbox'];
      setState(() {
        if (explainRaw is Map) {
          _memoryXray = {
            for (final e in explainRaw.entries)
              if (e.key is String) e.key as String: e.value,
          };
        }
        if (stagingRaw is List) {
          _stagingInbox = [
            for (final x in stagingRaw)
              if (x is Map)
                {
                  for (final e in x.entries)
                    if (e.key is String) e.key as String: e.value,
                },
          ];
        }
      });
    } finally {
      if (reroll && mounted) setState(() => _xrayBusy = false);
    }
  }

  Future<void> _openAddStagingDialog() async {
    final ctrl = TextEditingController();
    String cat = '随手记';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: const Text('写入临时数据库（不直接污染长期记忆）'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: cat,
                decoration: const InputDecoration(labelText: '分类'),
                items: const ['随手记', '刷题卡点', '申论素材', '人物/现实观察', '必须回答']
                    .map((c) => DropdownMenuItem(value: c, child: Text(c)))
                    .toList(),
                onChanged: (v) => setDlg(() => cat = v ?? '随手记'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: ctrl,
                maxLines: 3,
                autofocus: true,
                decoration: const InputDecoration(
                  labelText: '一句话事实/结论（>=4字）',
                  hintText: '例：资料分析基期比重比较忘了先判 a-b 符号',
                  border: OutlineInputBorder(),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
            FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('存入临时库')),
          ],
        ),
      ),
    );
    final txt = ctrl.text.trim();
    ctrl.dispose();
    if (ok == true && txt.length >= 4) {
      await _channel.v6Op({'action': 'staging_add', 'category': cat, 'text': txt});
      await _loadMemoryXray();
    }
  }

  Future<void> _promoteStagingItem(String id) async {
    await _channel.v6Op({'action': 'staging_promote', 'id': id});
    await _loadMemoryXray();
  }

  Future<void> _promoteStagingToStele(String id) async {
    await _channel.v6Op({'action': 'staging_to_stele', 'id': id});
    await _loadMemoryXray();
  }

  Future<void> _deleteStagingItem(String id) async {
    await _channel.v6Op({'action': 'staging_delete', 'id': id});
    await _loadMemoryXray();
  }

  Future<void> _openStagingActionSheet(Map<String, dynamic> item) async {
    final id = '${item['id'] ?? ''}';
    if (id.isEmpty) return;
    final promoted = item['promoted'] == true;
    await showModalBottomSheet<void>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
              child: Text(
                '${item['text'] ?? ''}',
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600),
              ),
            ),
            const Divider(height: 1),
            if (!promoted)
              ListTile(
                leading: const Icon(Icons.memory_outlined),
                title: const Text('转入永久记忆 + 导出 Obsidian'),
                onTap: () {
                  Navigator.of(ctx).pop();
                  unawaited(_promoteStagingItem(id));
                },
              ),
            ListTile(
              leading: const Icon(Icons.auto_awesome),
              title: const Text('升格镌刻进《万世铭》长卷星图'),
              onTap: () {
                Navigator.of(ctx).pop();
                unawaited(_promoteStagingToStele(id));
              },
            ),
            ListTile(
              leading: const Icon(Icons.delete_outline),
              title: const Text('移除此条临时记录'),
              onTap: () {
                Navigator.of(ctx).pop();
                unawaited(_deleteStagingItem(id));
              },
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _refresh() async {
    if (mounted) setState(() => _loading = true);
    unawaited(_loadMemoryXray());
    try {
      final view = await _channel.sisters();
      final deposit = await _channel.deposit();
      if (!mounted) return;
      setState(() {
        _view = view;
        _deposit = deposit;
        // 刷新后当前这张可能已经不存在（比如双人格被关掉），回到第一张。
        if (_index >= (view?.cards.length ?? 0)) _index = 0;
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final view = _view;
    return AppPage.list(
      title: '姐妹',
      subtitle: const Text('她们记得的你、最近说过的话，还有墙今天的审计和该交的四段'),
      actions: [
        GlassIconButton(
          icon: AppIcons.refresh,
          tooltip: '刷新',
          onPressed: () => unawaited(_refresh()),
        ),
      ],
      children: [
        // 第九轮 B1：今天还没有计划——先把他带到计划界面。三个角色谁在场都是这一张。
        if (view?.planGate ?? false) ...[
          ListPageCard(
            children: [
              ListPageRow(
                icon: AppIcons.calendar,
                title: '今天还没有计划',
                subtitle: '先把今天几局、每局用哪些 App 定下来；不定就一直挂着这张',
                subtitleMaxLines: 2,
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => const PlanPage()),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
        ],
        if (view == null)
          ListPageCard(
            children: _loading
                ? const [
                    ListPageRow(
                      icon: AppIcons.refresh,
                      title: '正在连接大肥鱼…',
                      subtitle: '正在读取姐妹角色卡、近期记忆与墙的审计记录',
                      subtitleMaxLines: 2,
                    ),
                  ]
                : [
                    const ListPageRow(
                      icon: AppIcons.info,
                      title: '连不上大肥鱼，稍后再试',
                      subtitle: '请先确认大肥鱼引擎与伴侣插件已经启动，然后点击下方重试',
                      titleMaxLines: 2,
                      subtitleMaxLines: 2,
                    ),
                    ListPageRow(
                      icon: AppIcons.refresh,
                      iconColor: DshColors.of(context).info,
                      title: '重新连接并读取',
                      onTap: () => unawaited(_refresh()),
                    ),
                  ],
          )
        else if (!view.ok)
          ListPageCard(
            children: [
              ListPageRow(icon: AppIcons.info, title: _errorText(view.error), titleMaxLines: 2),
              ListPageRow(
                icon: AppIcons.refresh,
                iconColor: DshColors.of(context).info,
                title: '重新连接并读取',
                onTap: () => unawaited(_refresh()),
              ),
            ],
          )
        else if (view.cards.isEmpty)
          ListPageCard(
            children: [
              const ListPageRow(
                icon: AppIcons.info,
                title: '还没有角色卡',
                subtitle: '双人格可能暂未开启，或伴侣引擎尚未完成初始化',
                titleMaxLines: 2,
                subtitleMaxLines: 2,
              ),
              ListPageRow(
                icon: AppIcons.refresh,
                iconColor: DshColors.of(context).info,
                title: '重新读取角色卡',
                onTap: () => unawaited(_refresh()),
              ),
            ],
          )
        else ...[
          if (view.cards.length > 1) ...[_selector(view), const SizedBox(height: 12)],
          ..._sisterSection(view.cards[_indexSafe(view)]),
          const SizedBox(height: 12),
          _memoryCard(view),
          const SizedBox(height: 12),
          if (_memoryXray != null) ...[
            _memoryXrayCard(),
            const SizedBox(height: 12),
            _stagingDbCard(),
            const SizedBox(height: 12),
          ],
          _timelineCard(view),
          const SizedBox(height: 24),
          _auditCard(view.audit),
          const SizedBox(height: 12),
          _opsCard(view.drillOps),
          const SizedBox(height: 12),
          _depositCard(),
        ],
      ],
    );
  }

  int _indexSafe(SistersView view) => _index < view.cards.length ? _index : 0;

  /// 两张角色卡之间切换。和设置页里别处的「二选一」是同一个控件。
  ///
  /// 只有一张卡时不出现——一个只有一段的胶囊等于没有选择。
  Widget _selector(SistersView view) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16),
      child: SegmentedPill<String>(
        segments: [for (final card in view.cards) PillSegment(card.role, card.name)],
        selected: view.cards[_indexSafe(view)].role,
        onChanged: (role) => setState(() {
          final i = view.cards.indexWhere((card) => card.role == role);
          if (i >= 0) _index = i;
        }),
      ),
    );
  }

  /// 当前这张：名字 + 角色徽章 + 一句话定位，人设单独一块。
  List<Widget> _sisterSection(SistersCard card) {
    final isStrategist = card.role == 'strategist';
    final tint = isStrategist ? DshColors.of(context).info : DshColors.of(context).warning;
    return [
      ListPageCard(
        title: isStrategist ? '谋士姐姐 · 角色卡' : '陪伴妹妹 · 角色卡',
        children: [
          ListPageRow(
            icon: isStrategist ? AppIcons.calendar : AppIcons.chat,
            iconColor: tint,
            title: card.name,
            titleMaxLines: 2,
            badge: StatusChip(
              tone: isStrategist ? StatusTone.ok : StatusTone.warn,
              label: isStrategist ? '正事 / 推演' : '陪伴 / 在场',
            ),
            subtitle: card.line.isEmpty ? null : card.line,
            subtitleMaxLines: 3,
          ),
        ],
      ),
      if (card.persona.isNotEmpty) ...[
        const SizedBox(height: 12),
        ListPageCard(
          title: '人设与日常',
          children: [ListPageRow(icon: AppIcons.info, iconColor: tint, title: card.persona, titleMaxLines: 8)],
        ),
      ],
    ];
  }

  Widget _memoryCard(SistersView view) {
    return ListPageCard(
      title: '她们记得的你',
      children: view.memory.isEmpty
          ? const [ListPageRow(icon: AppIcons.info, title: '还没记住关于你的事', subtitle: '多聊几句')]
          : [
              for (final note in view.memory)
                ListPageRow(
                  icon: AppIcons.info,
                  title: note.title,
                  titleMaxLines: 2,
                  subtitle: note.subtitle.isEmpty ? null : note.subtitle,
                ),
            ],
    );
  }

  Future<void> _flushMemoryRepeat() async {
    if (_xrayBusy) return;
    setState(() => _xrayBusy = true);
    try {
      final res = await _channel.v6Op({'action': 'memory_flush_repeat'}).catchError((_) => null);
      if (!mounted || res == null || res['ok'] != true) return;
      final explainRaw = res['explain'];
      final stagingRaw = res['stagingInbox'];
      setState(() {
        if (explainRaw is Map) {
          _memoryXray = {
            for (final e in explainRaw.entries)
              if (e.key is String) e.key as String: e.value,
          };
        }
        if (stagingRaw is List) {
          _stagingInbox = [
            for (final x in stagingRaw)
              if (x is Map)
                {
                  for (final e in x.entries)
                    if (e.key is String) e.key as String: e.value,
                },
          ];
        }
      });
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
        const SnackBar(content: Text('已清除近期复读记忆并换一批新鲜话题')),
      );
    } finally {
      if (mounted) setState(() => _xrayBusy = false);
    }
  }

  Widget _memoryXrayCard() {
    final x = _memoryXray!;
    final injected = (x['injectedTokens'] as num?)?.round() ?? 0;
    final budget = (x['budgetTokens'] as num?)?.round() ?? 900;
    final savedPct = (x['savedPct'] as num?)?.round() ?? 0;
    final totalPool = (x['totalPoolCount'] as num?)?.round() ?? 0;
    final loreHits = (x['lorebookHitCount'] as num?)?.round() ?? 0;
    final deduped = x['dedupedLegacyBlocks'] == true;
    final precise = x['preciseHits'] is List ? (x['preciseHits'] as List) : const [];
    final sparks = x['randomSparks'] is List ? (x['randomSparks'] as List) : const [];
    final limits = x['memoryLimits'] is Map
        ? {
            for (final e in (x['memoryLimits'] as Map).entries)
              if (e.key is String) e.key as String: e.value,
          }
        : const <String, dynamic>{};
    final factsCount = (limits['sqliteFactsCount'] as num?)?.round() ?? 0;
    final factsMax = (limits['sqliteFactsMax'] as num?)?.round() ?? 5000;
    final stgCount = (limits['stagingCount'] as num?)?.round() ?? _stagingInbox.length;
    final stgMax = (limits['stagingMax'] as num?)?.round() ?? 120;
    final poolActive = (limits['knowledgePoolActive'] as num?)?.round() ?? 0;
    final poolMax = (limits['knowledgePoolMax'] as num?)?.round() ?? 400;
    final charCap = (limits['perTurnCharBudget'] as num?)?.round() ?? 5600;
    final cooled = (limits['antiRepeatCooledCount'] as num?)?.round() ?? 0;

    return ListPageCard(
      key: const ValueKey('sisters-memory-xray-card'),
      title: '双鱼记忆 X 光 · 省 Token × 精准 + 随机',
      children: [
        ListPageRow(
          icon: AppIcons.info,
          iconColor: DshColors.of(context).info,
          title: '本轮注入 $injected / $budget tokens（比全量省 $savedPct%）',
          subtitle: '总记忆原料 $totalPool 条 · 情境命中 $loreHits 条${deduped ? ' · 已合并去重旧记忆块' : ''} · 15m 确定性随机抽卡',
          subtitleMaxLines: 2,
          value: _xrayBusy ? '重抽中' : '试抽下一轮',
          onTap: _xrayBusy ? null : () => unawaited(_loadMemoryXray(reroll: true)),
        ),
        ListPageRow(
          key: const ValueKey('sisters-memory-limits-row'),
          icon: AppIcons.balance,
          title: '记忆上限 · 本地 $factsCount/$factsMax · 临时 $stgCount/$stgMax · 知识海 $poolActive/$poolMax',
          titleMaxLines: 2,
          subtitle: '每轮注入上限 $budget tok（总拼装 $charCap 字）· 防复读本轮压制 $cooled 条旧念叨',
          subtitleMaxLines: 2,
        ),
        ListPageRow(
          key: const ValueKey('sisters-memory-flush-repeat-btn'),
          icon: AppIcons.refresh,
          iconColor: DshColors.of(context).warning,
          title: '防复读重置 · 换一批新鲜记忆',
          subtitle: '清掉刚才老提的旧话并重抽（已过期自动抽取计划会自动隐藏）',
          subtitleMaxLines: 2,
          value: _xrayBusy ? '处理中' : '换新',
          onTap: _xrayBusy ? null : () => unawaited(_flushMemoryRepeat()),
        ),
        for (final p in precise)
          if (p is Map)
            ListPageRow(
              icon: AppIcons.allowed,
              iconColor: DshColors.of(context).success,
              title: '🎯 精准命中：${p['text'] ?? ''}',
              titleMaxLines: 2,
              subtitle: p['reasons'] is List ? (p['reasons'] as List).join(' · ') : null,
            ),
        for (final r in sparks)
          if (r is Map)
            ListPageRow(
              icon: AppIcons.automation,
              iconColor: DshColors.of(context).warning,
              title: '🎲 随机涌现：${r['text'] ?? ''}',
              titleMaxLines: 2,
              subtitle: '${r['reason'] ?? ''}',
            ),
      ],
    );
  }

  Widget _stagingDbCard() {
    final colors = DshColors.of(context);
    final visibleList = _hidePromotedStaging
        ? _stagingInbox.where((item) => item['promoted'] != true).toList()
        : _stagingInbox;
    return ListPageCard(
      key: const ValueKey('sisters-staging-db-card'),
      title: '临时信息投喂箱（临时数据库 · 先沉淀再转正）',
      children: [
        ListPageRow(
          icon: AppIcons.edit,
          iconColor: colors.info,
          title: '+ 随手丢 1 条进临时数据库',
          subtitle: '固执申报与 5m 验收产出会自动留痕于此；点条目可转正进永久记忆 / 升格万世铭',
          subtitleMaxLines: 2,
          onTap: () => unawaited(_openAddStagingDialog()),
        ),
        if (_stagingInbox.isNotEmpty)
          ListPageRow(
            key: const ValueKey('sisters-staging-toggle-promoted'),
            icon: AppIcons.history,
            title: _hidePromotedStaging ? '仅看未转正条目（点击显示全部）' : '显示全部临时记录（点击隐藏已转正）',
            value: '${visibleList.length}/${_stagingInbox.length}',
            onTap: () => setState(() => _hidePromotedStaging = !_hidePromotedStaging),
          ),
        if (visibleList.isEmpty)
          const ListPageRow(
            icon: AppIcons.info,
            title: '临时数据库暂无条目',
            subtitle: '去 V6 调度器申报当下动作或跑一轮 5m 节拍就会自动沉淀到这里',
            subtitleMaxLines: 2,
          )
        else
          for (final item in visibleList.take(5))
            ListPageRow(
              icon: item['promoted'] == true ? AppIcons.allowed : AppIcons.history,
              iconColor: item['promoted'] == true ? colors.success : null,
              title: '${item['text'] ?? ''}',
              titleMaxLines: 2,
              subtitle: '${item['category'] ?? '临时'} · ${item['promoted'] == true ? '已转正永久记忆（可升格万世铭）' : '点击可转正永久记忆 / 升格万世铭'}',
              value: '操作',
              onTap: () => unawaited(_openStagingActionSheet(item)),
            ),
      ],
    );
  }

  Widget _timelineCard(SistersView view) {
    return ListPageCard(
      title: '最近说过的话',
      children: view.timeline.isEmpty
          ? const [ListPageRow(icon: AppIcons.info, title: '还没有记录')]
          : [
              for (final note in view.timeline)
                ListPageRow(
                  icon: AppIcons.info,
                  title: note.title,
                  titleMaxLines: 3,
                  subtitle: note.subtitle.isEmpty ? null : note.subtitle,
                  subtitleMaxLines: 2,
                  iconColor: _toneColor(note.tone),
                ),
            ],
    );
  }

  /// 墙：一块不带表情、也没有任何放松按钮的审计面板。
  Widget _auditCard(SistersAudit audit) {
    final colors = DshColors.of(context);
    return ListPageCard(
      title: '〔墙〕今日审计',
      children: [
        if (!audit.hasToday && !audit.hasRate)
          const ListPageRow(icon: AppIcons.info, title: '今天还没有审计记录')
        else ...[
          if (audit.hasToday)
            ListPageRow(
              icon: AppIcons.today,
              title: '今天立了 ${audit.promised} 件',
              value: '完成 ${audit.done} 件',
            ),
          if (audit.hasRate)
            ListPageRow(
              icon: AppIcons.allowed,
              iconColor: colors.success,
              title: '近 ${audit.rateDays} 天完成率',
              value: '${audit.rateDone}/${audit.rateTotal}（${audit.ratePct}%）',
            ),
        ],
        if (audit.text.isNotEmpty)
          ListPageRow(icon: AppIcons.info, title: audit.text, titleMaxLines: 8),
        // A3：审查记录（提交 / 判定 / 规则变更）和申诉入口。墙不聊天，所以这里只是看一眼。
        ListPageRow(
          icon: AppIcons.history,
          title: '审查记录',
          value: '看判定',
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(builder: (_) => const WallPage()),
          ),
        ),
      ],
    );
  }

  /// C2：四个基本操作的近 14 天通过率。
  ///
  /// 只把插件算好的数字摆出来：没练过的操作写「还没练过」，不写成 0%（那会被当成满分）。
  Widget _opsCard(Map<String, DrillOpStat> stats) {
    final rows = <Widget>[];
    for (final e in stats.entries) {
      final label = _opLabels[e.key];
      if (label == null) continue;
      final stat = e.value;
      rows.add(ListPageRow(
        icon: label.$2,
        title: label.$1,
        value: !stat.tried ? '还没练过' : '${stat.passed}/${stat.asked}（${(stat.rate * 100).round()}%）',
      ));
    }
    return ListPageCard(
      title: '〔四个基本操作〕近 14 天',
      children: [
        if (rows.isEmpty)
          const ListPageRow(icon: AppIcons.info, title: '还没有练过')
        else
          ...rows,
      ],
    );
  }

  /// 三个对象里的第三个：墙。这里只有一条通往「今天该交什么」的路。
  ///
  /// 四段没交齐 = 当天没有放风额度，这个判断在插件里做，这里只把「还缺几段」说清楚。
  Widget _depositCard() {
    final d = _deposit;
    final colors = DshColors.of(context);
    final complete = d?.complete == true;
    return ListPageCard(
      children: [
        ListPageRow(
          icon: complete ? AppIcons.allowed : AppIcons.today,
          iconColor: d == null ? null : (complete ? colors.success : colors.warning),
          title: '每日四部门',
          subtitle: d == null
              ? '连不上大肥鱼，读不到今天交了几段'
              : complete
                  ? '今天四段都交了：信息收集、谋划思考、行为管理、统筹规划'
                  : '今天交了 ${d.done} / ${d.total} 段，交齐之前不放额度${d.missingText.isEmpty ? '' : '：${d.missingText}'}',
          subtitleMaxLines: 3,
          value: d == null ? null : '${d.done}/${d.total}',
          chevron: d != null,
          onTap: d == null ? null : () => _pushDeposit(),
        ),
      ],
    );
  }

  Future<void> _pushDeposit() async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const DepositPage()));
    // 回来把四段的状态和墙的审计一起刷新，免得面板还停在旧数字。
    if (mounted) await _refresh();
  }

  Color? _toneColor(String tone) {
    final colors = DshColors.of(context);
    return switch (tone) {
      'good' => colors.success,
      'warn' => colors.warning,
      'bad' => colors.danger,
      'info' => colors.info,
      _ => null,
    };
  }

  String _errorText(String? code) => switch (code) {
    'no_transport' => '连不上大肥鱼：引擎还没连上',
    'no_answer' => '大肥鱼没回应，稍后再试',
    'timeout' => '大肥鱼超时了，稍后再试',
    _ => '读不到姐妹（$code）',
  };
}
