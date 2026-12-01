part of 'locks_balance_page.dart';

class _SpendBalanceDialog extends StatefulWidget {
  const _SpendBalanceDialog({this.baseFunMin = 30});

  final int baseFunMin;

  @override
  State<_SpendBalanceDialog> createState() => _SpendBalanceDialogState();
}

class _SpendBalanceDialogState extends State<_SpendBalanceDialog> {
  static const _purposeChips = <String>['B站', '知乎', '抖音/短视频', '游戏', '听歌/播客', '小说/漫画'];
  static const _minutePresets = <int>[10, 15, 20, 30];

  final _minCtrl = TextEditingController(text: '15');
  final _whatCtrl = TextEditingController();
  final _whyCtrl = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _minCtrl.dispose();
    _whatCtrl.dispose();
    _whyCtrl.dispose();
    super.dispose();
  }

  void _submit() {
    final mins = int.tryParse(_minCtrl.text.trim()) ?? 0;
    final what = _whatCtrl.text.trim();
    final why = _whyCtrl.text.trim();
    if (mins < 5 || mins > 60) {
      setState(() => _error = '每次报备时长须在 5–60 分钟之间');
      return;
    }
    if (what.isEmpty && why.length < 4) {
      setState(() => _error = '请填写要玩什么（如 B站看视频）或写清至少 4 字理由');
      return;
    }
    if (what.isNotEmpty && what.length < 2 && why.length < 4) {
      setState(() => _error = '请写清具体玩什么（至少 2 个字）');
      return;
    }
    final combinedReason = why.isNotEmpty
        ? (what.isNotEmpty ? '玩「$what」：$why' : why)
        : '娱乐报备：$what';
    if (combinedReason.length < 4) {
      setState(() => _error = '用途与说明总计至少 4 个字');
      return;
    }
    Navigator.of(context).pop((mins, combinedReason, what.isNotEmpty ? what : combinedReason));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = DshColors.of(context);
    return AlertDialog(
      key: const ValueKey('locks-spend-dialog'),
      title: const Text('娱乐报备（扣基础积分 / 余额）'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              '每天自带 ${widget.baseFunMin} 分基础娱乐积分（刷题/完成一局可加挣）。进入娱乐前须先报备要玩什么，到点自动恢复拦截。',
              style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
            ),
            const SizedBox(height: 10),
            Text('快捷选择用途：', style: theme.textTheme.labelMedium),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final tag in _purposeChips)
                  ActionChip(
                    label: Text(tag, style: theme.textTheme.labelSmall),
                    onPressed: () {
                      setState(() {
                        _error = null;
                        _whatCtrl.text = tag;
                        _whatCtrl.selection = TextSelection.collapsed(offset: tag.length);
                      });
                    },
                  ),
              ],
            ),
            const SizedBox(height: 10),
            TextField(
              key: const ValueKey('locks-spend-what'),
              controller: _whatCtrl,
              autofocus: true,
              maxLength: 60,
              decoration: const InputDecoration(
                labelText: '玩什么 / 娱乐用途（必填）',
                hintText: '例如：B站看科技视频 / 王者打一把',
              ),
              onChanged: (_) => setState(() => _error = null),
            ),
            const SizedBox(height: 8),
            TextField(
              key: const ValueKey('locks-spend-minutes'),
              controller: _minCtrl,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(labelText: '时长（5–60 分钟 / 积分）'),
              onChanged: (_) => setState(() => _error = null),
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: [
                for (final p in _minutePresets)
                  ActionChip(
                    label: Text('${p}m', style: theme.textTheme.labelSmall),
                    onPressed: () => setState(() {
                      _error = null;
                      _minCtrl.text = '$p';
                    }),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              key: const ValueKey('locks-spend-reason'),
              controller: _whyCtrl,
              maxLength: 120,
              decoration: const InputDecoration(
                labelText: '补充说明 / 为什么现在（可选）',
                hintText: '例如：刚做完一套行测，放松 15 分钟',
              ),
              onChanged: (_) => setState(() => _error = null),
            ),
            if (_error != null) ...[
              const SizedBox(height: 6),
              Text(_error!, style: TextStyle(color: colors.danger, fontSize: 12)),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('算了')),
        FilledButton(
          key: const ValueKey('locks-spend-submit'),
          onPressed: _submit,
          child: const Text('报备并放行'),
        ),
      ],
    );
  }
}

class _DailySilentExamDialog extends StatefulWidget {
  const _DailySilentExamDialog({required this.initialStartMin});

  final int initialStartMin;

  @override
  State<_DailySilentExamDialog> createState() => _DailySilentExamDialogState();
}

class _DailySilentExamDialogState extends State<_DailySilentExamDialog> {
  static const _presets = <int>[
    9 * 60,
    12 * 60,
    14 * 60,
    16 * 60,
    20 * 60,
  ];

  late int _startMin = widget.initialStartMin.clamp(7 * 60, 22 * 60);
  String? _error;

  String _hm(int min) {
    final m = ((min % 1440) + 1440) % 1440;
    final h = (m ~/ 60).toString().padLeft(2, '0');
    final mm = (m % 60).toString().padLeft(2, '0');
    return '$h:$mm';
  }

  Future<void> _pickCustomTime() async {
    final picked = await showTimePicker(
      context: context,
      initialTime: TimeOfDay(hour: _startMin ~/ 60, minute: _startMin % 60),
    );
    if (picked == null || !mounted) return;
    final cand = picked.hour * 60 + picked.minute;
    if (cand < 7 * 60 || cand > 22 * 60) {
      setState(() {
        _error = '不可设在深夜睡眠时段（23:00–07:00 / 24 点后）！请选择 07:00–22:00 之间的开始时间。';
      });
      return;
    }
    setState(() {
      _error = null;
      _startMin = cand;
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = DshColors.of(context);
    final windowText = '${_hm(_startMin)}–${_hm(_startMin + 60)}';
    return AlertDialog(
      key: const ValueKey('locks-silent-exam-dialog'),
      title: const Text('每日固定 1 小时考试静默模态'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              '期间模拟考场：只能用纸和笔交流，手机功能全面锁定，双鱼与推送全部完全静默。\n'
              '默认 12:00–13:00，可调整到其它白天时段，但严禁设在 23:00–07:00（24 点后睡觉时间）。',
              style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: theme.colorScheme.surfaceContainerLow,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Text(
                '已选每日静默 1 小时：$windowText',
                style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
              ),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final start in _presets)
                  ChoiceChip(
                    label: Text('${_hm(start)}–${_hm(start + 60)}${start == 12 * 60 ? ' 默认' : ''}'),
                    selected: _startMin == start,
                    onSelected: (_) => setState(() {
                      _error = null;
                      _startMin = start;
                    }),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: _pickCustomTime,
              icon: const Icon(AppIcons.queued, size: 16),
              label: const Text('自定义白天开始时间（07:00–22:00）'),
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(_error!, style: TextStyle(color: colors.danger, fontSize: 12)),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('取消')),
        FilledButton(
          key: const ValueKey('locks-silent-exam-confirm'),
          onPressed: () => Navigator.of(context).pop(_startMin),
          child: const Text('保存每日静默时段'),
        ),
      ],
    );
  }
}

class _SubmitDeliveryDialog extends StatefulWidget {
  const _SubmitDeliveryDialog({
    required this.title,
    required this.deliverable,
    this.initialText = '',
  });

  final String title;
  final String deliverable;
  final String initialText;

  @override
  State<_SubmitDeliveryDialog> createState() => _SubmitDeliveryDialogState();
}

class _SubmitDeliveryDialogState extends State<_SubmitDeliveryDialog> {
  late final TextEditingController _ctrl = TextEditingController(text: widget.initialText);
  String? _error;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  void _submit() {
    final text = _ctrl.text.trim();
    if (text.length < 12) {
      setState(() => _error = '交付说明至少 12 个字（当前 ${text.length} 字），请写清物理产出或结论');
      return;
    }
    Navigator.of(context).pop(text);
  }

  @override
  Widget build(BuildContext context) {
    final colors = DshColors.of(context);
    return AlertDialog(
      key: const ValueKey('locks-delivery-dialog'),
      title: Text('提交交付 · ${widget.title}'),
      content: SizedBox(
        width: 380,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('约定交付：${widget.deliverable}', style: Theme.of(context).textTheme.bodySmall),
              const SizedBox(height: 10),
              TextField(
                key: const ValueKey('locks-delivery-input'),
                controller: _ctrl,
                autofocus: true,
                minLines: 3,
                maxLines: 6,
                decoration: const InputDecoration(
                  labelText: '真实交付内容 / 题量 / 文件增量（至少 12 字）',
                  border: OutlineInputBorder(),
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 6),
                Text(_error!, style: TextStyle(color: colors.danger, fontSize: 12)),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('取消')),
        FilledButton(
          key: const ValueKey('locks-delivery-submit'),
          onPressed: _submit,
          child: const Text('提交交付'),
        ),
      ],
    );
  }
}
