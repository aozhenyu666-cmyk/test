import 'dart:async';

import 'package:flutter/material.dart';

import '../../ui/shell/page_frame.dart';
import '../../ui/theme/app_icons.dart';
import '../channels/proactive_state.dart';
import 'widgets/editorial_theme.dart';

/// App 内全屏白纸大字「思考汇报台」：
/// 把「主动说话、晨间排程、2分钟破冰、真实思考汇报、语锚Live、受控临时放假」收在一屏内，
/// 让低专注力用户在 App 内也能零思考成本跟着唯一一步往前推。
class ThinkingBriefingPage extends StatefulWidget {
  const ThinkingBriefingPage({
    super.key,
    required this.channel,
    this.initialBrief,
  });

  final ProactiveChannel channel;
  final Map<String, dynamic>? initialBrief;

  static Future<void> open(
    BuildContext context, {
    required ProactiveChannel channel,
    Map<String, dynamic>? initialBrief,
  }) =>
      Navigator.of(context).push<void>(
        MaterialPageRoute<void>(
          builder: (_) => ThinkingBriefingPage(channel: channel, initialBrief: initialBrief),
        ),
      );

  @override
  State<ThinkingBriefingPage> createState() => _ThinkingBriefingPageState();
}

class _ThinkingBriefingPageState extends State<ThinkingBriefingPage> {
  final _replyCtrl = TextEditingController();
  bool _loading = true;
  bool _busy = false;
  String? _status;
  Map<String, dynamic> _catalog = const {};
  Map<String, dynamic> _morning = const {};
  Map<String, dynamic> _selfOs = const {};

  @override
  void initState() {
    super.initState();
    unawaited(_refresh());
  }

  @override
  void dispose() {
    _replyCtrl.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    setState(() => _loading = true);
    final res = await Future.wait([
      widget.channel.toolkitOp(),
      widget.channel.toolkitOp({'action': 'morning_boot_brief'}),
      widget.channel.selfOsOp(),
    ]);
    if (!mounted) return;
    setState(() {
      _loading = false;
      _catalog = res[0] ?? const {};
      _morning = res[1] ?? const {};
      _selfOs = EditorialTokens.asMap(res[2]?['selfOs']);
    });
  }

  Future<void> _applyMorningSchedule() async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await widget.channel.toolkitOp({'action': 'morning_boot_brief', 'applyToDag': true});
    if (!mounted) return;
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _status = res != null && res['ok'] == true
          ? '已对齐今日前 2–3 步并写入推进轨道：${res['headline'] ?? ''}'
          : '生成失败：${res?['error'] ?? '引擎未应答'}';
    });
  }

  Future<void> _breakIntoTwoMinutes(String taskId, String title) async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await widget.channel.toolkitOp({
      'action': 'micro_step_breaker',
      if (taskId.isNotEmpty) 'taskId': taskId,
      if (title.isNotEmpty) 'title': title,
    });
    if (!mounted) return;
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _status = res != null && res['ok'] == true
          ? '已拆出 2 分钟最小物理动作：「${EditorialTokens.asMap(res['starterTask'])['title'] ?? ''}」'
          : '拆解失败：${res?['error'] ?? '请重试'}';
    });
  }

  Future<void> _submitThought(String briefId) async {
    final text = _replyCtrl.text.trim();
    if (text.replaceAll(RegExp(r'\s+'), '').length < 6) {
      setState(() => _status = '请至少写 6 个字说明具体进展、判断或卡点，拒绝嗯/好/还行');
      return;
    }
    setState(() => _busy = true);
    await widget.channel.selfOsOp({'action': 'journal_add', 'text': '【思考汇报台】$text'});
    if (briefId.isNotEmpty) {
      await widget.channel.toolkitOp({'action': 'ack_proactive_brief', 'id': briefId});
    }
    _replyCtrl.clear();
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _status = '✓ 已记录真实思考汇报并同步双鱼记忆';
    });
  }

  Future<void> _openHolidayDialog() async {
    final hol = EditorialTokens.asMap(_catalog['holidayStatus']);
    final active = EditorialTokens.asMap(hol['active']);
    if (active.isNotEmpty) {
      await widget.channel.toolkitOp({'action': 'controlled_holiday_valve', 'subAction': 'end'});
      await _refresh();
      if (!mounted) return;
      setState(() => _status = '已提前结束临时放假，恢复专心推进锁');
      return;
    }
    final quotas = EditorialTokens.asMap(hol['quotas']);
    var pickedKind = 'rest_30m';
    final reasonCtrl = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('受控「临时放假 / 缓一缓」', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  '调度器仍握总控权，允许你在压力过大或家庭突发情况时受控减压，到点自动恢复锁定。',
                  style: TextStyle(fontSize: 14.5, color: EditorialTokens.inkBody, height: 1.45),
                ),
                const SizedBox(height: 12),
                for (final k in const ['rest_30m', 'half_day_4h', 'day_holiday'])
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    onTap: () => setLocal(() => pickedKind = k),
                    leading: Icon(
                      pickedKind == k ? Icons.radio_button_checked : Icons.radio_button_unchecked,
                      color: pickedKind == k ? EditorialTokens.goldBright : EditorialTokens.inkSubtle,
                    ),
                    title: Text(
                      '${EditorialTokens.asMap(quotas[k])['label'] ?? k}（${EditorialTokens.asMap(quotas[k])['limitLabel'] ?? ''}）',
                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                    ),
                    subtitle: Text(
                      '剩余 ${EditorialTokens.asInt(EditorialTokens.asMap(quotas[k])['remaining'], 0)} 次',
                      style: const TextStyle(fontSize: 13),
                    ),
                  ),
                const SizedBox(height: 8),
                TextField(
                  controller: reasonCtrl,
                  maxLines: 2,
                  style: const TextStyle(fontSize: 15),
                  decoration: const InputDecoration(
                    labelText: '真实原因（至少 6 字，必填）',
                    hintText: '例如：医院陪床需要接医生电话并办转院手续',
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
            FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('批准放假')),
          ],
        ),
      ),
    );
    final reason = reasonCtrl.text.trim();
    reasonCtrl.dispose();
    if (confirmed != true || !mounted) return;
    setState(() => _busy = true);
    final res = await widget.channel.toolkitOp({
      'action': 'controlled_holiday_valve',
      'subAction': 'request',
      'kind': pickedKind,
      'reason': reason,
    });
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _status = res != null && res['ok'] == true
          ? '🌿 临时放假已生效：${res['active']?['reason'] ?? reason}（到期自动恢复锁定）'
          : '未批准：${res?['error'] ?? '原因过短或额度已用完'}';
    });
  }

  @override
  Widget build(BuildContext context) {
    final queue = EditorialTokens.asListOfMaps(_catalog['proactiveQueue']);
    final currentBrief = queue.isNotEmpty
        ? queue.last
        : (widget.initialBrief != null && widget.initialBrief!.isNotEmpty ? widget.initialBrief! : null);
    final briefId = '${currentBrief?['id'] ?? ''}';
    final focusStep = EditorialTokens.asMap(_morning['focusStep']);
    final focusId = '${focusStep['id'] ?? ''}';
    final focusTitle = '${focusStep['title'] ?? _morning['headline'] ?? '先生成一个今日最小起步动作'}';
    final risks = EditorialTokens.asListOfMaps(_morning['unresolvedRisks']);
    final holidayActive = EditorialTokens.asMap(EditorialTokens.asMap(_catalog['holidayStatus'])['active']);
    final remMin = EditorialTokens.asInt(_catalog['holidayStatus']?['remainingMinutes'], 0);

    return AppPage(
      title: '双鱼思考汇报台',
      subtitle: const Text('不弹窗也能随时看汇报、被推进与一键连线'),
      actions: [
        IconButton(
          tooltip: '刷新汇报',
          onPressed: _loading ? null : () => unawaited(_refresh()),
          icon: const Icon(AppIcons.refresh),
        ),
      ],
      slivers: [
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
          sliver: SliverList.list(
            children: [
              if (_status != null) ...[
                MengToGlassCard(
                  highlighted: true,
                  accent: EditorialTokens.emerald,
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  child: Text(
                    _status!,
                    style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: EditorialTokens.ink),
                  ),
                ),
                const SizedBox(height: 12),
              ],
              if (holidayActive.isNotEmpty) ...[
                MengToGlassCard(
                  highlighted: true,
                  accent: EditorialTokens.goldBright,
                  child: Row(
                    children: [
                      const Icon(Icons.spa_outlined, color: EditorialTokens.goldBright, size: 22),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          '临时放假进行中（剩 ${remMin}m · ${holidayActive['reason'] ?? ''}）',
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: EditorialTokens.ink),
                        ),
                      ),
                      TextButton(
                        onPressed: _busy ? null : () => unawaited(_openHolidayDialog()),
                        child: const Text('提前收假'),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
              ],
              if (_loading)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 48),
                  child: Center(child: CircularProgressIndicator()),
                )
              else ...[
                if (currentBrief != null) ...[
                  const SectionHeaderRule(index: '01', title: '双鱼主动汇报'),
                  MengToGlassCard(
                    highlighted: true,
                    accent: EditorialTokens.goldBright,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            MonoTag(text: '${currentBrief['speaker'] ?? '🐋 大鱼·鲸澜'}'),
                            const Spacer(),
                            if (currentBrief['mandatory'] == true)
                              const MonoTag(text: '必推节点', color: EditorialTokens.crimson),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Text(
                          '${currentBrief['headline'] ?? '当前调度简报'}',
                          style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: EditorialTokens.ink),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          '${currentBrief['body'] ?? ''}',
                          style: const TextStyle(fontSize: 16, height: 1.5, color: EditorialTokens.inkBody),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
                const SectionHeaderRule(index: '02', title: '此刻唯一必推一步'),
                MengToGlassCard(
                  highlighted: true,
                  leftAccentColor: EditorialTokens.ink,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        focusTitle,
                        style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: EditorialTokens.ink),
                      ),
                      if ('${_morning['briefText'] ?? ''}'.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Text(
                          '${_morning['briefText']}',
                          style: const TextStyle(fontSize: 15, height: 1.5, color: EditorialTokens.inkMuted),
                        ),
                      ],
                      if (risks.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        Text(
                          '⚠️ 最高优先现实风控：${risks.first['title']}（潜在损失 ¥${risks.first['estimatedLossYuan'] ?? 0}）',
                          style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: EditorialTokens.crimson),
                        ),
                      ],
                      const SizedBox(height: 14),
                      Wrap(
                        spacing: 10,
                        runSpacing: 10,
                        children: [
                          FilledButton.icon(
                            onPressed: _busy ? null : () => unawaited(_breakIntoTwoMinutes(focusId, focusTitle)),
                            icon: const Icon(Icons.bolt, size: 18),
                            label: const Text('卡住了？拆 2 分钟微步'),
                          ),
                          OutlinedButton.icon(
                            onPressed: _busy ? null : () => unawaited(_applyMorningSchedule()),
                            icon: const Icon(Icons.auto_fix_high, size: 18),
                            label: const Text('一键排入今日前 2 步'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                const SectionHeaderRule(index: '03', title: '写一句真实进展 / 卡点（同步双鱼）'),
                MengToGlassCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      TextField(
                        controller: _replyCtrl,
                        maxLines: 3,
                        style: const TextStyle(fontSize: 16, height: 1.45),
                        decoration: const InputDecoration(
                          hintText: '不用长篇大论，写清楚你刚推进了什么或卡在哪个动作（至少 6 字）…',
                        ),
                      ),
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: _busy ? null : () => unawaited(_submitThought(briefId)),
                        child: const Text('提交思考汇报并推进', style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700)),
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: _busy
                                  ? null
                                  : () => unawaited(
                                        widget.channel.triggerGeminiAutoLive(
                                          topic: focusTitle,
                                          brief: '${_morning['briefText'] ?? focusTitle}',
                                          voiceLine: '思考台接入语锚陪跑：$focusTitle',
                                        ),
                                      ),
                              icon: const Icon(Icons.mic, size: 18),
                              label: const Text('语锚 Live 陪伴'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: _busy ? null : () => unawaited(_openHolidayDialog()),
                              icon: const Icon(Icons.spa_outlined, size: 18),
                              label: Text(holidayActive.isNotEmpty ? '结束临时放假' : '临时放假 / 缓一缓'),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                if (EditorialTokens.asListOfMaps(_selfOs['journals']).isNotEmpty) ...[
                  const SectionHeaderRule(index: '04', title: '近期思考日志'),
                  for (final j in EditorialTokens.asListOfMaps(_selfOs['journals']).take(3))
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: MengToGlassCard(
                        padding: const EdgeInsets.all(12),
                        child: Text(
                          '${j['day'] ?? ''} · ${j['text'] ?? ''}',
                          style: const TextStyle(fontSize: 14.5, height: 1.45, color: EditorialTokens.inkBody),
                        ),
                      ),
                    ),
                ],
              ],
            ],
          ),
        ),
      ],
    );
  }
}
