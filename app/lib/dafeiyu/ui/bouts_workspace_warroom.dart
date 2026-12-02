part of 'bouts_workspace_page.dart';

extension _BoutsWorkspaceWarRoom on _BoutsWorkspacePageState {
  Map<String, dynamic> _asMapWr(Object? raw) {
    if (raw is Map<String, dynamic>) return raw;
    if (raw is Map) {
      return {
        for (final e in raw.entries)
          if (e.key is String) e.key as String: e.value,
      };
    }
    return const {};
  }

  Future<void> _createCampaignDialog() async {
    final titleCtrl = TextEditingController();
    final noteCtrl = TextEditingController();
    var horizon = 'long';
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: const Text('新建战略战役'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              SegmentedPill<String>(
                segments: const [
                  PillSegment('long', '长期北极星'),
                  PillSegment('medium', '阶段战役'),
                ],
                selected: horizon,
                onChanged: (v) => setDlg(() => horizon = v),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: titleCtrl,
                decoration: const InputDecoration(
                  labelText: '战役名称（例：12月考前真题冲刺 / 副业最小原型）',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: noteCtrl,
                decoration: const InputDecoration(
                  labelText: '判断准则 / 备注（可选）',
                  border: OutlineInputBorder(),
                ),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('取消')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('立项')),
          ],
        ),
      ),
    );
    final title = titleCtrl.text.trim();
    final note = noteCtrl.text.trim();
    titleCtrl.dispose();
    noteCtrl.dispose();
    if (confirmed != true || title.isEmpty || !mounted) return;
    _mutate(() => _busy = true);
    try {
      await _channel.horizonsOp({
        'action': 'upsert',
        'horizon': horizon,
        'title': title,
        if (note.isNotEmpty) 'note': note,
        'targetSteps': horizon == 'long' ? 8 : 5,
      });
      await _refresh();
      _mutate(() => _banner = '✓ 已建立战役「$title」');
    } finally {
      _mutate(() => _busy = false);
    }
  }

  Future<void> _addNodeDialog(Map<String, dynamic> camp) async {
    final campId = '${camp['id'] ?? ''}';
    final horizon = '${camp['horizon'] ?? 'long'}';
    if (campId.isEmpty) return;
    final titleCtrl = TextEditingController();
    final delivCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('为「${camp['title']}」加里程碑节点'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: titleCtrl,
              decoration: const InputDecoration(labelText: '节点动作（例：完成20题资料分析）', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: delivCtrl,
              decoration: const InputDecoration(labelText: '物理交付物（可选）', border: OutlineInputBorder()),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('加入节点')),
        ],
      ),
    );
    final nodeTitle = titleCtrl.text.trim();
    final deliv = delivCtrl.text.trim();
    titleCtrl.dispose();
    delivCtrl.dispose();
    if (ok != true || nodeTitle.isEmpty || !mounted) return;
    _mutate(() => _busy = true);
    try {
      await _channel.horizonsOp({
        'action': 'node_upsert',
        'horizon': horizon,
        'goalId': campId,
        'title': nodeTitle,
        if (deliv.isNotEmpty) 'deliverable': deliv,
        'status': 'planned',
      });
      await _refresh();
      _mutate(() => _banner = '✓ 已追加节点「$nodeTitle」');
    } finally {
      _mutate(() => _busy = false);
    }
  }

  Future<void> _showNodeActionsSheet(Map<String, dynamic> camp, Map<String, dynamic> node) async {
    final campId = '${camp['id'] ?? ''}';
    final horizon = '${camp['horizon'] ?? 'long'}';
    final nodeId = '${node['id'] ?? ''}';
    final nodeTitle = '${node['title'] ?? ''}';
    if (campId.isEmpty || nodeId.isEmpty) return;
    final picked = await showModalBottomSheet<String>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('节点：$nodeTitle', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
              const SizedBox(height: 10),
              FilledButton.icon(
                onPressed: () => Navigator.pop(ctx, 'start'),
                icon: const Icon(AppIcons.play),
                label: const Text('以此节点开一局（立刻开工）'),
              ),
              const SizedBox(height: 6),
              OutlinedButton.icon(
                onPressed: () => Navigator.pop(ctx, 'passed'),
                icon: const Icon(AppIcons.verified),
                label: const Text('标为已完成 (passed)'),
              ),
              const SizedBox(height: 6),
              OutlinedButton.icon(
                onPressed: () => Navigator.pop(ctx, 'active'),
                icon: const Icon(AppIcons.running),
                label: const Text('标为推进中 (active)'),
              ),
              const SizedBox(height: 6),
              OutlinedButton.icon(
                onPressed: () => Navigator.pop(ctx, 'slipped'),
                icon: const Icon(AppIcons.warning),
                label: const Text('标为停滞卡住 (slipped)'),
              ),
            ],
          ),
        ),
      ),
    );
    if (picked == null || !mounted) return;
    _mutate(() => _busy = true);
    try {
      if (picked == 'start') {
        await _channel.horizonsOp({
          'action': 'node_start',
          'horizon': horizon,
          'goalId': campId,
          'nodeId': nodeId,
          'minutes': 45,
        });
        _mutate(() => _workspaceTab = 0);
      } else {
        await _channel.horizonsOp({
          'action': 'node_status',
          'horizon': horizon,
          'goalId': campId,
          'nodeId': nodeId,
          'status': picked,
        });
      }
      await _refresh();
    } finally {
      _mutate(() => _busy = false);
    }
  }

  Future<void> _addIntelFromDialog({String? prefill}) async {
    final ctrl = TextEditingController(text: prefill ?? '');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('录入情报 / 信息切片'),
        content: TextField(
          controller: ctrl,
          maxLines: 4,
          decoration: const InputDecoration(
            hintText: '粘贴真实新闻、真题规律、市场反馈或思考结论…',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('归档进战局')),
        ],
      ),
    );
    final text = ctrl.text.trim();
    ctrl.dispose();
    if (ok != true || text.isEmpty || !mounted) return;
    _mutate(() => _busy = true);
    try {
      await _channel.v6Op({'action': 'staging_add', 'category': '战略情报', 'text': text});
      await _refresh();
      _mutate(() => _banner = '✓ 情报已入暂存池并关联战局匹配');
    } finally {
      _mutate(() => _busy = false);
    }
  }

  Future<void> _exportWarRoomCanvas() async {
    if (_busy) return;
    _mutate(() => _busy = true);
    try {
      final res = await _channel.v6Op({'action': 'war_room_export_canvas'});
      final jsonText = '${res?['jsonText'] ?? ''}'.trim();
      final saved = res?['savedToVault'] == true;
      if (jsonText.isNotEmpty) {
        await Clipboard.setData(ClipboardData(text: jsonText));
      }
      _mutate(() {
        _banner = saved
            ? '✓ 已写入 Obsidian「战略战局沙盘.canvas」并复制 JSON'
            : (jsonText.isNotEmpty ? '✓ 已复制战局 .canvas 白板 JSON（可粘贴进 Obsidian .canvas 文件）' : '导出失败');
      });
    } finally {
      _mutate(() => _busy = false);
    }
  }

  Future<void> _launchWarRoomGeminiReview() async {
    if (_busy) return;
    _mutate(() => _busy = true);
    try {
      final res = await _channel.v6Op({'action': 'war_room_gemini_brief'});
      final prompt = '${res?['prompt'] ?? ''}'.trim();
      final topic = '${res?['topic'] ?? '战略战局复盘 · 限时文本议事窗'}'.trim();
      if (prompt.isNotEmpty) {
        await Clipboard.setData(ClipboardData(text: prompt));
        await _channel.triggerGeminiAutoLive(
          topic: topic,
          brief: prompt,
          voiceLine: '已带四层战局与冷数据进入限时文本议事窗，只谈取舍与采数。',
          autoClickLive: false,
        );
      }
      _mutate(() => _banner = prompt.isNotEmpty ? '✓ 已带全盘战局进 Gemini 复盘会（限时议事）' : '拉取复盘剧本失败');
    } finally {
      _mutate(() => _busy = false);
    }
  }

  Future<void> _exportPortableArchive({required bool forGemini}) async {
    if (_busy) return;
    _mutate(() => _busy = true);
    try {
      final res = await _channel.v6Op({'action': 'archive_export'});
      final payload = forGemini ? '${res?['geminiMemo'] ?? ''}'.trim() : '${res?['jsonText'] ?? ''}'.trim();
      if (payload.isEmpty) {
        _mutate(() => _banner = '导出失败：引擎未返回档案内容');
        return;
      }
      await Clipboard.setData(ClipboardData(text: payload));
      if (forGemini) {
        await _channel.triggerGeminiAutoLive(
          topic: '接续大肥鱼长期档案备忘',
          brief: '这是我大肥鱼系统的最新全量档案交接（供新版本/跨设备连续记忆），请先确认收到并点出 1 个最该优先推进的节点：\n\n$payload',
          voiceLine: '已把长期档案与近期战绩交接文本塞进剪贴板，发给 Gemini 存底即可。',
          autoClickLive: false,
        );
      }
      final saved = res?['savedToVault'] == true;
      _mutate(() {
        _banner = forGemini
            ? '✓ 长期档案交接文本已复制并唤起 Gemini（贴出即可接续记录）'
            : (saved ? '✓ 全量 JSON 备份已复制剪贴板并同步写入 Obsidian 笔记库' : '✓ 全量 JSON 备份已复制剪贴板（请妥善保存）');
      });
    } finally {
      _mutate(() => _busy = false);
    }
  }

  Future<void> _openImportArchiveDialog() async {
    final clip = await Clipboard.getData(Clipboard.kTextPlain);
    if (!mounted) return;
    final ctrl = TextEditingController(text: clip?.text?.trim() ?? '');
    var fromVault = false;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: const Text('导入 / 恢复历史记录'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('支持粘贴「全量 JSON 备份」或「【大肥鱼长期档案交接 v1】」文本，采用无损合并绝不覆盖当前新数据。', style: TextStyle(fontSize: 12.5)),
                const SizedBox(height: 8),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: fromVault,
                  onChanged: (v) => setDlg(() => fromVault = v == true),
                  title: const Text('直接从 Obsidian「系统全量备份.json」恢复', style: TextStyle(fontSize: 13)),
                ),
                if (!fromVault)
                  TextField(
                    controller: ctrl,
                    maxLines: 6,
                    decoration: const InputDecoration(
                      hintText: '粘贴 JSON 备份或 Gemini 返回的【大肥鱼长期档案交接 v1】…',
                      border: OutlineInputBorder(),
                    ),
                  ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('取消')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('合并恢复')),
          ],
        ),
      ),
    );
    final text = ctrl.text.trim();
    ctrl.dispose();
    if (ok != true || !mounted) return;
    if (!fromVault && text.isEmpty) {
      _mutate(() => _banner = '导入文本为空');
      return;
    }
    _mutate(() => _busy = true);
    try {
      final res = await _channel.v6Op({
        'action': 'archive_import',
        if (fromVault) 'fromVault': true else 'text': text,
      });
      await _refresh();
      _mutate(() {
        _banner = res?['ok'] == true
            ? '✓ ${res?['message'] ?? '已恢复历史记录'}'
            : '导入失败：${res?['error'] ?? '格式未识别'}';
      });
    } finally {
      _mutate(() => _busy = false);
    }
  }

  Widget _buildWarRoomTab(DshColors colors) {
    final theme = Theme.of(context);
    final wr = _warRoom.isNotEmpty ? _warRoom : const <String, dynamic>{};
    final cm = _asMapWr(wr['coldMetrics']);
    final wg = _asMapWr(wr['wallGovernance']);
    final campaigns = wr['campaigns'] is List
        ? [for (final e in wr['campaigns'] as List) if (e is Map) _asMapWr(e)]
        : const <Map<String, dynamic>>[];
    final intelFeed = wr['intelFeed'] is List
        ? [for (final e in wr['intelFeed'] as List) if (e is Map) _asMapWr(e)]
        : const <Map<String, dynamic>>[];
    final bars = cm['dailyBars'] is List
        ? [for (final e in cm['dailyBars'] as List) if (e is Map) _asMapWr(e)]
        : const <Map<String, dynamic>>[];
    final alerts = wg['alerts'] is List ? [for (final a in wg['alerts'] as List) '$a'] : const <String>[];

    final focus7d = (cm['focusMin7d'] as num?)?.toInt() ?? 0;
    final fun7d = (cm['funMin7d'] as num?)?.toInt() ?? 0;
    final deliverRate = (cm['deliverRate7d'] as num?)?.toInt() ?? 0;
    final lockHits = (cm['lockHits7d'] as num?)?.toInt() ?? 0;
    final maxBarVal = bars.fold<int>(
      30,
      (m, b) => math.max(m, math.max((b['focusMin'] as num?)?.toInt() ?? 0, (b['funMin'] as num?)?.toInt() ?? 0)),
    );

    Widget inset(Widget child, {double bottom = 12}) =>
        Padding(padding: EdgeInsets.fromLTRB(16, 0, 16, bottom), child: child);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // 1. 7 天冷数据战报卡
        inset(
          OverviewCard(
            key: const ValueKey('warroom-metrics-card'),
            leading: const OverviewGlyph(AppIcons.chart, tint: 1),
            title: Text('7 天冷数据 · 专注 ${focus7d}m / 娱乐 ${fun7d}m'),
            subtitle: Text('交付率 $deliverRate% · 撞锁 $lockHits 次 · 今日专注 ${(cm['focusMinToday'] as num?)?.toInt() ?? 0}m'),
            trailing: StatusChip(
              tone: fun7d > focus7d ? StatusTone.warn : StatusTone.ok,
              label: fun7d > focus7d ? '娱乐偏高' : '专注占优',
            ),
            onTap: () => unawaited(UsageAnalyticsPage.open(context, channel: _channel)),
            footer: bars.isEmpty
                ? null
                : Padding(
                    padding: const EdgeInsets.only(left: OverviewCard.inset),
                    child: SizedBox(
                      height: 68,
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          for (final b in bars)
                            Expanded(
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.end,
                                children: [
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    crossAxisAlignment: CrossAxisAlignment.end,
                                    children: [
                                      Container(
                                        width: 7,
                                        height: math.max(4.0, (((b['focusMin'] as num?)?.toDouble() ?? 0) / maxBarVal) * 42),
                                        decoration: BoxDecoration(color: colors.success, borderRadius: BorderRadius.circular(3)),
                                      ),
                                      const SizedBox(width: 2),
                                      Container(
                                        width: 7,
                                        height: math.max(4.0, (((b['funMin'] as num?)?.toDouble() ?? 0) / maxBarVal) * 42),
                                        decoration: BoxDecoration(color: colors.warning, borderRadius: BorderRadius.circular(3)),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
                                  Text('${b['label'] ?? ''}', style: TextStyle(fontSize: 10, color: colors.textTertiary)),
                                ],
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
          ),
        ),

        // 2. 可视化战役拓扑卡
        inset(
          GlassSurface(
            key: const ValueKey('warroom-campaigns-card'),
            tier: GlassTier.card,
            borderRadius: AppShape.radiusLg,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text('战略战役拓扑 (${campaigns.length})', style: theme.textTheme.titleMedium),
                      ),
                      FilledButton.tonalIcon(
                        key: const ValueKey('warroom-new-campaign-btn'),
                        onPressed: _busy ? null : () => unawaited(_createCampaignDialog()),
                        icon: const Icon(AppIcons.add, size: 16),
                        label: const Text('新建战役'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  if (campaigns.isEmpty)
                    Text(
                      '还没有建立主线战役。点右上角「新建战役」，再拆 1 个 5 分钟起步节点。',
                      style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
                    )
                  else
                    for (final c in campaigns) ...[
                      Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: theme.colorScheme.surfaceContainerHighest.withValues(alpha: 0.45),
                          borderRadius: AppShape.radiusMd,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    '${c['title'] ?? ''}',
                                    style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                                  ),
                                ),
                                StatusChip(
                                  tone: switch ('${c['health'] ?? ''}') {
                                    'done' || 'advancing' => StatusTone.ok,
                                    'stalled' => StatusTone.error,
                                    _ => StatusTone.warn,
                                  },
                                  label: '${c['healthLabel'] ?? '推进中'}',
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(4),
                              child: LinearProgressIndicator(
                                value: (((c['progressPct'] as num?)?.toDouble() ?? 0) / 100.0).clamp(0.0, 1.0),
                                minHeight: 5,
                              ),
                            ),
                            const SizedBox(height: 6),
                            Text(
                              '${c['horizon'] == 'medium' ? '阶段' : '北极星'} · 节点 ${c['doneSteps'] ?? 0}/${c['targetSteps'] ?? 0} · 投入 ${c['spentMinutes'] ?? 0}m · 情报 ${c['intelCount'] ?? 0} 条',
                              style: TextStyle(fontSize: 11.5, color: colors.textTertiary),
                            ),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: [
                                for (final rawNode in (c['nodes'] is List ? c['nodes'] as List : const []))
                                  if (rawNode is Map)
                                    ActionChip(
                                      label: Text(
                                        '${rawNode['status'] == 'passed' ? '✅' : (rawNode['status'] == 'active' ? '🔵' : (rawNode['status'] == 'slipped' ? '🔴' : '⚪'))} ${rawNode['title'] ?? ''}',
                                      ),
                                      onPressed: _busy ? null : () => unawaited(_showNodeActionsSheet(c, _asMapWr(rawNode))),
                                    ),
                                ActionChip(
                                  avatar: const Icon(AppIcons.add, size: 14),
                                  label: const Text('加节点'),
                                  onPressed: _busy ? null : () => unawaited(_addNodeDialog(c)),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                ],
              ),
            ),
          ),
        ),

        // 3. 情报收集池卡
        inset(
          GlassSurface(
            key: const ValueKey('warroom-intel-card'),
            tier: GlassTier.card,
            borderRadius: AppShape.radiusLg,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(child: Text('情报与沉淀池 (${intelFeed.length})', style: theme.textTheme.titleMedium)),
                      OutlinedButton.icon(
                        key: const ValueKey('warroom-add-intel-btn'),
                        onPressed: _busy ? null : () => unawaited(_addIntelFromDialog()),
                        icon: const Icon(AppIcons.add, size: 15),
                        label: const Text('录情报'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  if (intelFeed.isEmpty)
                    Text('暂无收集情报；可点「录情报」粘贴市场/真题切片。', style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary))
                  else
                    for (final item in intelFeed.take(5))
                      Padding(
                        padding: const EdgeInsets.only(bottom: 5),
                        child: Text(
                          '• [${item['kind'] ?? '情报'}] ${item['text'] ?? ''}',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall,
                        ),
                      ),
                ],
              ),
            ),
          ),
        ),

        // 4. 墙的战略对齐 + Obsidian 导出 + Gemini 复盘会
        inset(
          GlassSurface(
            key: const ValueKey('warroom-wall-card'),
            tier: GlassTier.card,
            borderRadius: AppShape.radiusLg,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(child: Text('墙的战略对齐与推演出口', style: theme.textTheme.titleMedium)),
                      StatusChip(
                        tone: alerts.isNotEmpty ? StatusTone.warn : StatusTone.ok,
                        label: '${wg['priority'] ?? 'P6'} · ${wg['winnerHand'] ?? '自由'}',
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  if (alerts.isNotEmpty) ...[
                    for (final a in alerts)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Text('⚠️ $a', style: theme.textTheme.bodySmall?.copyWith(color: colors.warning)),
                      ),
                    const SizedBox(height: 6),
                  ],
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      FilledButton.icon(
                        key: const ValueKey('warroom-export-canvas-btn'),
                        onPressed: _busy ? null : () => unawaited(_exportWarRoomCanvas()),
                        icon: const Icon(AppIcons.diagram, size: 16),
                        label: const Text('导出 Obsidian 战局白板'),
                      ),
                      FilledButton.tonalIcon(
                        key: const ValueKey('warroom-gemini-review-btn'),
                        onPressed: _busy ? null : () => unawaited(_launchWarRoomGeminiReview()),
                        icon: const Icon(AppIcons.askAi, size: 16),
                        label: const Text('带战局去 Gemini 复盘'),
                      ),
                      OutlinedButton.icon(
                        onPressed: () => unawaited(V6CommandPage.open(context, channel: _channel, initialTab: V6CommandTab.framework)),
                        icon: const Icon(AppIcons.lock, size: 16),
                        label: const Text('调禁机硬窗'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildGovernanceArchiveTab(
    DshColors colors,
    TimeLedgerView? timeLedger,
    DailyVerdictView? verdict,
  ) {
    final theme = Theme.of(context);
    Widget inset(Widget child, {double bottom = 12}) =>
        Padding(padding: EdgeInsets.fromLTRB(16, 0, 16, bottom), child: child);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        inset(
          GlassSurface(
            key: const ValueKey('archive-backup-card'),
            tier: GlassTier.card,
            borderRadius: AppShape.radiusLg,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(child: Text('全量记录防丢失 & Gemini 接续档案', style: theme.textTheme.titleMedium)),
                      const StatusChip(tone: StatusTone.ok, label: '无损迁移'),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '重装或换新包后可用下面任意一种方式无损还原主线战役、知识海、禁机规则、历史天数与核心记忆。',
                    style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      FilledButton.icon(
                        key: const ValueKey('archive-export-json-btn'),
                        onPressed: _busy ? null : () => unawaited(_exportPortableArchive(forGemini: false)),
                        icon: const Icon(AppIcons.save, size: 16),
                        label: const Text('导出全量备份 (JSON)'),
                      ),
                      FilledButton.tonalIcon(
                        key: const ValueKey('archive-export-gemini-btn'),
                        onPressed: _busy ? null : () => unawaited(_exportPortableArchive(forGemini: true)),
                        icon: const Icon(AppIcons.askAi, size: 16),
                        label: const Text('交给 Gemini 记账'),
                      ),
                      OutlinedButton.icon(
                        key: const ValueKey('archive-import-btn'),
                        onPressed: _busy ? null : () => unawaited(_openImportArchiveDialog()),
                        icon: const Icon(Icons.restore, size: 16),
                        label: const Text('导入恢复记录'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),

        Padding(
          padding: const EdgeInsets.fromLTRB(24, 4, 24, 8),
          child: Semantics(header: true, child: Text('治理与子系统入口', style: groupTitleStyle(context))),
        ),
        TileGrid(
          columns: 2,
          spacing: 12,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          children: [
            FeatureCard(
              key: const ValueKey('today-capsule-locks'),
              icon: AppIcons.balance,
              tint: 5,
              badge: '6只手',
              title: '锁与余额',
              subtitle: '实时锁源 · 硬锁护盾 · 余额',
              onTap: () => unawaited(LocksBalancePage.open(context, channel: _channel)),
            ),
            FeatureCard(
              key: const ValueKey('today-capsule-company-dag'),
              icon: AppIcons.planMode,
              tint: 3,
              badge: 'OS',
              title: '公司经营台',
              subtitle: 'NextTodo轨道 · PiBot · 损益',
              onTap: () => unawaited(CompanyWarRoomPage.open(context, channel: _channel)),
            ),
            FeatureCard(
              key: const ValueKey('today-capsule-self-os'),
              icon: AppIcons.allFeatures,
              tint: 6,
              badge: '内阁',
              title: 'SELF OS 内阁',
              subtitle: '极简减法 · 拆弹 · 技能表',
              onTap: () => unawaited(SelfOsCabinetPage.open(context, channel: _channel)),
            ),
            FeatureCard(
              key: const ValueKey('today-capsule-plan'),
              icon: AppIcons.planMode,
              tint: 4,
              badge: '三态',
              title: '计划与托管',
              subtitle: '准备 · 时间盒 · 托管冲刺',
              onTap: () => unawaited(PlanModalityPage.open(context, channel: _channel, loopChannel: _loop)),
            ),
            FeatureCard(
              key: const ValueKey('today-capsule-bank'),
              icon: AppIcons.skill,
              tint: 2,
              badge: '10题5分',
              title: '题库与复习',
              subtitle: '刷题挣余额 · FSRS 复习',
              onTap: () => unawaited(BankManagerPage.open(context, channel: _channel)),
            ),
            FeatureCard(
              key: const ValueKey('today-capsule-bridge'),
              icon: AppIcons.link,
              tint: 1,
              badge: 'MCP',
              title: 'Gemini 桥',
              subtitle: '电脑双桥 · 6场景直呼',
              onTap: () => unawaited(
                Navigator.of(context).push(
                  MaterialPageRoute<void>(builder: (_) => GeminiBridgePage(channel: _channel)),
                ),
              ),
            ),
            FeatureCard(
              key: const ValueKey('today-capsule-hub'),
              icon: AppIcons.settings,
              tint: 6,
              badge: '中枢',
              title: '调度核与设置',
              subtitle: '禁机硬窗 · 双鱼 · 诊断',
              onTap: () => unawaited(V6CommandPage.open(context, channel: _channel, initialTab: V6CommandTab.scheduler)),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Padding(
          key: const ValueKey('today-secondary-strip'),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              ActionChip(
                key: const ValueKey('today-capsule-dice'),
                avatar: const Icon(AppIcons.overlayBall, size: 15),
                label: const Text('🎲 零决策随机一局'),
                onPressed: _busy ? null : () => unawaited(_rollDice()),
              ),
              ActionChip(
                key: const ValueKey('today-capsule-analytics'),
                avatar: const Icon(AppIcons.chart, size: 15),
                label: const Text('365天统计总报'),
                onPressed: () => unawaited(UsageAnalyticsPage.open(context, channel: _channel)),
              ),
              ActionChip(
                key: const ValueKey('today-capsule-records'),
                avatar: const Icon(AppIcons.history, size: 15),
                label: const Text('执行记录'),
                onPressed: () => unawaited(RecordsPage.open(context)),
              ),
              ActionChip(
                key: const ValueKey('today-capsule-companion-hub'),
                avatar: const Icon(AppIcons.settings, size: 15),
                label: const Text('伴侣设置'),
                onPressed: () => unawaited(CompanionHubPage.open(context, channel: _channel)),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        LockReadinessCard(channel: _channel),
        inset(TaskCardPanel(channel: _channel)),
        TodayUsageCard(
          today: _today,
          verdict: verdict,
          ledger: timeLedger,
          onTap: () => unawaited(UsageAnalyticsPage.open(context, channel: _channel)),
        ),
        _buildMainlineCard(colors),
      ],
    );
  }
}
