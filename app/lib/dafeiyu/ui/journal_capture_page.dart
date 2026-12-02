import 'dart:async';

import 'package:flutter/material.dart';

import '../channels/proactive_state.dart';
import 'widgets/editorial_theme.dart';

/// 日记 · 信息收集与艾宾浩斯复习中枢（白纸 Editorial 风格）
/// 融合：
/// 1) Cang-yun/Mnemo：标签计数过滤（含自动「薄弱」标签）、关键词检索、4 态复习反馈；
/// 2) YouMingKaMi/SELF_OS：零表单单口速记（语音键盘听写友好）、3 秒体征打点、retro_log 事后补录；
/// 3) Kotlin 原生离线 Outbox 兜底与 `/sdcard/Documents/obsidian/test/大肥鱼/` 显式挂载自检。
class JournalCapturePage extends StatefulWidget {
  const JournalCapturePage({super.key, this.channel});

  final ProactiveChannel? channel;

  static Future<void> open(BuildContext context, {ProactiveChannel? channel}) =>
      Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => JournalCapturePage(channel: channel),
        ),
      );

  @override
  State<JournalCapturePage> createState() => _JournalCapturePageState();
}

class _JournalCapturePageState extends State<JournalCapturePage> {
  late final ProactiveChannel _channel = widget.channel ?? ProactiveChannel();
  final _inputCtrl = TextEditingController();
  final _searchCtrl = TextEditingController();

  bool _loading = true;
  bool _submitting = false;
  String? _statusMsg;

  String _selectedKind = 'thought';
  int _retroMinutes = 25;
  bool _mirrorEbbinghaus = false;
  String _selectedTag = '';
  String _searchQuery = '';

  Map<String, dynamic> _vaultHealth = const {};
  Map<String, dynamic> _captureSummary = const {};
  Map<String, dynamic> _ebbinghaus = const {};

  static const _kindOptions = <(String key, String label)>[
    ('thought', '想法'),
    ('chronicle', '纪事'),
    ('raw', '素材'),
    ('chore', '杂事'),
    ('retro_log', '事后补录'),
  ];

  @override
  void initState() {
    super.initState();
    unawaited(_refresh());
  }

  @override
  void dispose() {
    _inputCtrl.dispose();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _refresh({bool silent = false}) async {
    if (!silent && mounted) setState(() => _loading = true);
    final results = await Future.wait<Map<String, dynamic>?>([
      _channel.vaultHealth().catchError((_) => null),
      _channel.captureOp({'action': 'summary'}).catchError((_) => null),
      _channel.ebbinghausOp({
        'action': 'list',
        if (_selectedTag.isNotEmpty) 'tag': _selectedTag,
        if (_searchQuery.isNotEmpty) 'q': _searchQuery,
      }).catchError((_) => null),
    ]);
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (results[0] != null) _vaultHealth = results[0]!;
      if (results[1] != null) _captureSummary = results[1]!;
      if (results[2] != null) _ebbinghaus = results[2]!;
    });
  }

  Future<void> _setMetric(String key, int val) async {
    final res = await _channel.captureOp({'action': 'metrics', key: val});
    if (!mounted) return;
    if (res != null && res['ok'] == true) {
      setState(() {
        _captureSummary = res;
        _statusMsg = '已记录今日体征（3 秒打点）';
      });
    }
  }

  Future<void> _submitCapture() async {
    final text = _inputCtrl.text.trim();
    if (text.isEmpty || _submitting) return;
    setState(() => _submitting = true);

    Map<String, dynamic>? res;
    if (_selectedKind == 'retro_log') {
      res = await _channel.captureOp({
        'action': 'retro_log',
        'title': text,
        'minutes': _retroMinutes,
        'evidence': text,
      });
    } else {
      res = await _channel.captureOp({
        'action': 'capture',
        'kind': _selectedKind,
        'text': text,
        'mirrorEbbinghaus': _mirrorEbbinghaus,
      });
    }

    if (res != null && res['ok'] == true) {
      _inputCtrl.clear();
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _captureSummary = res!;
        _statusMsg = _selectedKind == 'retro_log'
            ? '事后补录已记账（+${res['breakCreditMinutes'] ?? 8} 分钟时间奖励）'
            : '已收入当日日流';
      });
      if (_mirrorEbbinghaus) unawaited(_refresh(silent: true));
      return;
    }

    // DSH 引擎离线时自动降级写入 Kotlin Outbox（并直写 Obsidian L1）
    final fallback = await _channel.enqueueOfflineCapture(
      kind: _selectedKind,
      text: text,
      tags: _selectedKind == 'retro_log' ? const ['事后补录'] : const [],
    );
    if (!mounted) return;
    if (fallback != null && fallback['ok'] == true) {
      _inputCtrl.clear();
      setState(() {
        _submitting = false;
        _vaultHealth = {
          ..._vaultHealth,
          'pendingOutbox': fallback['pendingOutbox'] ?? fallback['pendingCount'] ?? 1,
        };
        _statusMsg = fallback['obsidianWritten'] == true
            ? '引擎离线：已写入原生 Outbox 并直写 Obsidian L1'
            : '引擎离线：已暂存原生 Outbox（联网后自动回灌）';
      });
    } else {
      setState(() {
        _submitting = false;
        _statusMsg = '发送未成功，请重试';
      });
    }
  }

  Future<void> _reviewEbbinghaus(String id, String feedback) async {
    final res = await _channel.ebbinghausOp({
      'action': 'review',
      'id': id,
      'feedback': feedback,
      if (_selectedTag.isNotEmpty) 'tag': _selectedTag,
      if (_searchQuery.isNotEmpty) 'q': _searchQuery,
    });
    if (!mounted || res == null) return;
    setState(() {
      _ebbinghaus = res;
      _statusMsg = '已更新复习节奏（$feedback）';
    });
  }

  Future<void> _flushOutbox() async {
    final res = await _channel.flushOfflineOutbox();
    if (!mounted) return;
    setState(() {
      _statusMsg = res?['ok'] == true
          ? '已同步 ${res?['flushed'] ?? 0} 条离线记录'
          : '引擎暂不可用，离线队列继续保留';
    });
    await _refresh(silent: true);
  }

  @override
  Widget build(BuildContext context) {
    final vhFromSummary = EditorialTokens.asMap(_captureSummary['vaultHealth']);
    final effectiveVh = _vaultHealth.isNotEmpty ? _vaultHealth : vhFromSummary;
    final mountedOk = effectiveVh['mounted'] == true;
    final pendingOutbox = EditorialTokens.asInt(effectiveVh['pendingOutbox'] ?? _vaultHealth['pendingOutbox'], 0);
    final vaultPath = '${effectiveVh['path'] ?? '/sdcard/Documents/obsidian/test/大肥鱼'}';

    final metrics = EditorialTokens.asMap(_captureSummary['metrics']);
    final dueQueue = EditorialTokens.asListOfMaps(_ebbinghaus['dueQueue']);
    final topDue = dueQueue.isNotEmpty ? dueQueue.first : null;
    final ebItems = EditorialTokens.asListOfMaps(_ebbinghaus['items']);
    final captureItems = EditorialTokens.asListOfMaps(_captureSummary['items']);
    final tagCounts = EditorialTokens.asMap(_ebbinghaus['tagCounts']);

    return Theme(
      data: EditorialTokens.lightTheme(),
      child: Scaffold(
        backgroundColor: EditorialTokens.bg,
        appBar: AppBar(
          title: const Text('日记 · 信息收集与复习', style: TextStyle(fontWeight: FontWeight.w800)),
          actions: [
            IconButton(
              tooltip: '刷新',
              onPressed: () => unawaited(_refresh()),
              icon: const Icon(Icons.refresh_rounded),
            ),
          ],
        ),
        body: RefreshIndicator(
          onRefresh: () => _refresh(silent: true),
          child: SingleChildScrollView(
            key: const ValueKey('journal-capture-scroll'),
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 36),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
              // 1. Obsidian 主库挂载健康条 + 离线 Outbox
              MengToGlassCard(
                key: const ValueKey('journal-vault-health-card'),
                highlighted: !mountedOk || pendingOutbox > 0,
                accent: mountedOk ? EditorialTokens.emerald : EditorialTokens.crimson,
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    Icon(
                      mountedOk ? Icons.verified_outlined : Icons.warning_amber_rounded,
                      color: mountedOk ? EditorialTokens.emerald : EditorialTokens.crimson,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            mountedOk ? 'Obsidian 主库已就绪（L1 日流直写）' : 'Obsidian 主库未挂载（不静默降级）',
                            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: EditorialTokens.ink),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            mountedOk
                                ? '$vaultPath · Outbox 待冲刷 $pendingOutbox 条'
                                : '${effectiveVh['error'] ?? vaultPath}',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 13, color: EditorialTokens.inkMuted),
                          ),
                        ],
                      ),
                    ),
                    if (pendingOutbox > 0)
                      FilledButton.tonal(
                        onPressed: () => unawaited(_flushOutbox()),
                        child: Text('同步 $pendingOutbox'),
                      ),
                  ],
                ),
              ),
              if (_statusMsg != null) ...[
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: EditorialTokens.surfaceRaised,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: EditorialTokens.hairlineStrong),
                  ),
                  child: Text(_statusMsg!, style: const TextStyle(fontSize: 13.5, color: EditorialTokens.inkBody)),
                ),
              ],
              const SizedBox(height: 12),

              // 2. SELF_OS 3 秒体征打点
              MengToGlassCard(
                key: const ValueKey('journal-metrics-card'),
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const SectionHeaderRule(index: '3S', title: '今日体征快记（点数字即落盘）'),
                    for (final row in const [
                      ('energy', '精力'),
                      ('sleep', '睡眠'),
                      ('mood', '情绪'),
                      ('focus', '专注'),
                    ])
                      Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Row(
                          children: [
                            SizedBox(
                              width: 48,
                              child: Text(row.$2, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: EditorialTokens.ink)),
                            ),
                            for (var v = 1; v <= 5; v++)
                              Padding(
                                padding: const EdgeInsets.only(right: 6),
                                child: ChoiceChip(
                                  label: Text('$v'),
                                  selected: EditorialTokens.asInt(metrics[row.$1], 3) == v,
                                  onSelected: (_) => unawaited(_setMetric(row.$1, v)),
                                ),
                              ),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // 3. 零表单单口速记 / retro_log 事后补录
              MengToGlassCard(
                key: const ValueKey('journal-capture-bar'),
                highlighted: true,
                accent: EditorialTokens.goldBright,
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const SectionHeaderRule(index: 'IN', title: '零表单单口收集（支持输入法语音听写）'),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        for (final opt in _kindOptions)
                          ChoiceChip(
                            label: Text(opt.$2),
                            selected: _selectedKind == opt.$1,
                            onSelected: (_) => setState(() => _selectedKind = opt.$1),
                          ),
                      ],
                    ),
                    if (_selectedKind == 'retro_log') ...[
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 6,
                        children: [
                          for (final mins in const [15, 25, 45, 60])
                            ChoiceChip(
                              label: Text('${mins}m 补录'),
                              selected: _retroMinutes == mins,
                              onSelected: (_) => setState(() => _retroMinutes = mins),
                            ),
                        ],
                      ),
                    ],
                    const SizedBox(height: 10),
                    TextField(
                      key: const ValueKey('journal-capture-input'),
                      controller: _inputCtrl,
                      minLines: 2,
                      maxLines: 5,
                      decoration: InputDecoration(
                        hintText: _selectedKind == 'retro_log'
                            ? '写下刚才已经做完的事与依据，补录即挣回休整额度…'
                            : '记下此刻关键事实、想法、家人医嘱或待复盘素材…',
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: CheckboxListTile(
                            dense: true,
                            contentPadding: EdgeInsets.zero,
                            controlAffinity: ListTileControlAffinity.leading,
                            title: const Text('同时进入艾宾浩斯复习', style: TextStyle(fontSize: 13.5)),
                            value: _mirrorEbbinghaus,
                            onChanged: (v) => setState(() => _mirrorEbbinghaus = v == true),
                          ),
                        ),
                        FilledButton.icon(
                          key: const ValueKey('journal-capture-submit'),
                          onPressed: _submitting ? null : () => unawaited(_submitCapture()),
                          icon: const Icon(Icons.send_rounded, size: 18),
                          label: Text(_submitting ? '写入中…' : '立即记下'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // 4. Mnemo 艾宾浩斯到期复习卡（4 态反馈）
              MengToGlassCard(
                key: const ValueKey('journal-ebbinghaus-card'),
                leftAccentColor: EditorialTokens.sky,
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    SectionHeaderRule(
                      index: 'MEM',
                      title: '艾宾浩斯到期口头复习',
                      trailing: MonoTag(
                        text: 'DUE ${dueQueue.length}',
                        color: dueQueue.isNotEmpty ? EditorialTokens.crimson : EditorialTokens.emerald,
                      ),
                    ),
                    if (_loading && topDue == null)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 10),
                        child: Text('加载记忆曲线队列…', style: TextStyle(fontSize: 14, color: EditorialTokens.inkMuted)),
                      )
                    else if (topDue == null)
                      const Text(
                        '今日到期卡片已清完。在上方勾选「同时进入艾宾浩斯复习」即可随时入池。',
                        style: TextStyle(fontSize: 14.5, color: EditorialTokens.inkMuted),
                      )
                    else ...[
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${topDue['title'] ?? ''}',
                              style: const TextStyle(fontSize: 17.5, fontWeight: FontWeight.w800, color: EditorialTokens.ink),
                            ),
                          ),
                          MonoTag(text: '${topDue['stageLabel'] ?? '20分'}'),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        '${topDue['content'] ?? ''}',
                        style: const TextStyle(fontSize: 15, height: 1.5, color: EditorialTokens.inkBody),
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          FilledButton(
                            onPressed: () => unawaited(_reviewEbbinghaus('${topDue['id']}', 'remembered')),
                            child: const Text('记得'),
                          ),
                          FilledButton.tonal(
                            onPressed: () => unawaited(_reviewEbbinghaus('${topDue['id']}', 'fuzzy')),
                            child: const Text('模糊 · 标薄弱'),
                          ),
                          OutlinedButton(
                            onPressed: () => unawaited(_reviewEbbinghaus('${topDue['id']}', 'forgotten')),
                            child: const Text('忘了 · 重学'),
                          ),
                          TextButton(
                            onPressed: () => unawaited(_reviewEbbinghaus('${topDue['id']}', 'skipped')),
                            child: const Text('跳过 2h'),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // 5. Mnemo 标签计数过滤 + 关键词搜索 + 今日日记流
              MengToGlassCard(
                key: const ValueKey('journal-list-card'),
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const SectionHeaderRule(index: 'LOG', title: '信息收集日流 & 记忆笔记本'),
                    TextField(
                      controller: _searchCtrl,
                      decoration: InputDecoration(
                        hintText: '搜索关键词或 #标签…',
                        prefixIcon: const Icon(Icons.search),
                        suffixIcon: _searchQuery.isNotEmpty
                            ? IconButton(
                                icon: const Icon(Icons.clear),
                                onPressed: () {
                                  _searchCtrl.clear();
                                  setState(() => _searchQuery = '');
                                  unawaited(_refresh(silent: true));
                                },
                              )
                            : null,
                      ),
                      onChanged: (v) {
                        setState(() => _searchQuery = v.trim());
                        unawaited(_refresh(silent: true));
                      },
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        FilterChip(
                          label: const Text('全部'),
                          selected: _selectedTag.isEmpty,
                          onSelected: (_) {
                            setState(() => _selectedTag = '');
                            unawaited(_refresh(silent: true));
                          },
                        ),
                        for (final e in tagCounts.entries)
                          FilterChip(
                            label: Text('${e.key} (${e.value})'),
                            selected: _selectedTag == e.key,
                            onSelected: (_) {
                              setState(() => _selectedTag = _selectedTag == e.key ? '' : e.key);
                              unawaited(_refresh(silent: true));
                            },
                          ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    if (captureItems.isEmpty && ebItems.isEmpty)
                      const Text(
                        '暂无记录，从上方单口输入框写下第一句即可。',
                        style: TextStyle(fontSize: 14.5, color: EditorialTokens.inkMuted),
                      ),
                    for (final c in captureItems.take(20))
                      Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: EditorialTokens.surfaceRaised,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: EditorialTokens.hairline),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                MonoTag(text: '${c['kind'] ?? 'thought'}'),
                                const Spacer(),
                                Text('${c['day'] ?? ''}', style: const TextStyle(fontSize: 12, color: EditorialTokens.inkSubtle)),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text('${c['text'] ?? ''}', style: const TextStyle(fontSize: 14.5, color: EditorialTokens.inkBody)),
                          ],
                        ),
                      ),
                    for (final item in ebItems.take(20))
                      Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: EditorialTokens.surface,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: item['isWeak'] == true ? EditorialTokens.crimson : EditorialTokens.hairlineStrong,
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    '${item['title'] ?? ''}',
                                    style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: EditorialTokens.ink),
                                  ),
                                ),
                                MonoTag(text: '${item['stageLabel'] ?? '20分'}'),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text('${item['content'] ?? ''}', style: const TextStyle(fontSize: 14, color: EditorialTokens.inkBody)),
                          ],
                        ),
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
  }
}
