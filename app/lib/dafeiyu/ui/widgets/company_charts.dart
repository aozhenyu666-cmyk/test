import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'editorial_theme.dart';

/// PiBot 干净室 4 态 Bot 看板条：需要你 / 工作中 / 待查看 / 空闲。
class BotBoardStrip extends StatelessWidget {
  const BotBoardStrip({super.key, required this.bots, required this.onTapBot});

  final List<Map<String, dynamic>> bots;
  final ValueChanged<Map<String, dynamic>> onTapBot;

  @override
  Widget build(BuildContext context) {
    if (bots.isEmpty) return const SizedBox.shrink();
    return SizedBox(
      height: 76,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: bots.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (ctx, i) {
          final b = bots[i];
          final st = '${b['state'] ?? 'idle'}';
          final (label, color) = switch (st) {
            'needs_you' => ('需要你', EditorialTokens.crimson),
            'working' => ('工作中', EditorialTokens.gold),
            'review' => ('待查看', EditorialTokens.sky),
            _ => ('空闲', EditorialTokens.inkMuted),
          };
          return InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: () => onTapBot(b),
            child: Container(
              width: 162,
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: EditorialTokens.cardDeco(highlighted: st == 'needs_you', radius: 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Container(width: 7, height: 7, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
                      const SizedBox(width: 5),
                      Expanded(
                        child: Text(
                          '${b['name'] ?? ''}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: EditorialTokens.ink, fontSize: 11.5, fontWeight: FontWeight.w700),
                        ),
                      ),
                      Text(label, style: TextStyle(color: color, fontSize: 10.5, fontWeight: FontWeight.w700)),
                    ],
                  ),
                  const SizedBox(height: 5),
                  Text(
                    '${b['summary'] ?? ''}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 10.5, height: 1.25),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

/// Tally 风格 7 天 CFO 时间 P&L 堆叠图（金=主航道 / 灰=辅线与微题 / 红=失血坏账）。
class CfoTimePnlBar extends StatelessWidget {
  const CfoTimePnlBar({super.key, required this.pnl7d, required this.drift});

  final Map<String, dynamic> pnl7d;
  final Map<String, dynamic> drift;

  @override
  Widget build(BuildContext context) {
    final rows = EditorialTokens.asListOfMaps(pnl7d['rows']);
    final totals = EditorialTokens.asMap(pnl7d['totals']);
    final share = EditorialTokens.asInt(totals['mainlineSharePct'], 100);
    final primaryMin = EditorialTokens.asInt(totals['primaryMin']);
    final verifiedDone = EditorialTokens.asInt(totals['verifiedDone']);
    final spentNoVerify = EditorialTokens.asInt(totals['spentNotVerifiedMin']);
    final cfoWarn = '${pnl7d['cfoWarning'] ?? ''}';
    final drifting = drift['drifting'] == true;

    var maxDayTotal = 30;
    for (final r in rows) {
      final t = EditorialTokens.asInt(r['primaryMin']) +
          EditorialTokens.asInt(r['secondaryBdMin']) +
          EditorialTokens.asInt(r['leakageMin']);
      if (t > maxDayTotal) maxDayTotal = t;
    }

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: EditorialTokens.cardDeco(highlighted: drifting),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Text('CFO · 7 天时间损益 (P&L)', style: TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w800)),
              const Spacer(),
              EditorialTokens.pillBadge(
                '主线占 $share%',
                color: share < 50 ? EditorialTokens.crimson : EditorialTokens.gold,
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Text('主营 ${primaryMin}m · 验真 $verifiedDone 步', style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 12)),
              if (spentNoVerify > 0) ...[
                const SizedBox(width: 8),
                Text('待验收 ${spentNoVerify}m', style: const TextStyle(color: EditorialTokens.gold, fontSize: 11.5)),
              ],
            ],
          ),
          const SizedBox(height: 10),
          SizedBox(
            height: 52,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                for (final r in rows)
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 3),
                      child: _DayBarColumn(row: r, maxTotal: maxDayTotal),
                    ),
                  ),
              ],
            ),
          ),
          if (cfoWarn.isNotEmpty || drifting) ...[
            const SizedBox(height: 8),
            Text(
              cfoWarn.isNotEmpty ? cfoWarn : '${drift['reason'] ?? ''}',
              style: const TextStyle(color: EditorialTokens.crimson, fontSize: 11.5, height: 1.35),
            ),
          ],
        ],
      ),
    );
  }
}

class _DayBarColumn extends StatelessWidget {
  const _DayBarColumn({required this.row, required this.maxTotal});
  final Map<String, dynamic> row;
  final int maxTotal;

  @override
  Widget build(BuildContext context) {
    final p = EditorialTokens.asInt(row['primaryMin']);
    final s = EditorialTokens.asInt(row['secondaryBdMin']);
    final l = EditorialTokens.asInt(row['leakageMin']);
    final dayLabel = '${row['day'] ?? ''}'.length >= 10 ? '${row['day']}'.substring(8, 10) : '';
    const maxH = 34.0;
    double hOf(int v) => v <= 0 ? 0 : math.max(2.0, (v / maxTotal) * maxH);

    return Column(
      mainAxisAlignment: MainAxisAlignment.end,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(3),
          child: Column(
            children: [
              if (l > 0) Container(height: hOf(l), color: EditorialTokens.crimson),
              if (s > 0) Container(height: hOf(s), color: EditorialTokens.inkMuted.withValues(alpha: 0.65)),
              Container(height: math.max(2.0, hOf(p)), color: EditorialTokens.gold),
            ],
          ),
        ),
        const SizedBox(height: 4),
        Text(dayLabel, style: const TextStyle(color: EditorialTokens.inkSubtle, fontSize: 9.5)),
      ],
    );
  }
}

/// Basecamp Shape Up 山丘图：左半坡「上坡破盲区」 vs 右半坡「下坡猛推量」。
class HillChartCard extends StatelessWidget {
  const HillChartCard({super.key, required this.campaigns});

  final List<Map<String, dynamic>> campaigns;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: EditorialTokens.cardDeco(),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Text('Shape Up · 战役山丘位置', style: TextStyle(color: EditorialTokens.ink, fontSize: 13.5, fontWeight: FontWeight.w800)),
              const Spacer(),
              Text('${campaigns.length}/2 活跃周期', style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 11.5)),
            ],
          ),
          const SizedBox(height: 8),
          SizedBox(
            height: 76,
            width: double.infinity,
            child: CustomPaint(painter: _HillPainter(campaigns: campaigns)),
          ),
          if (campaigns.isNotEmpty) ...[
            const SizedBox(height: 6),
            for (final c in campaigns.take(2))
              Padding(
                padding: const EdgeInsets.only(top: 3),
                child: Row(
                  children: [
                    Container(
                      width: 7,
                      height: 7,
                      decoration: BoxDecoration(
                        color: '${c['circuitStatus'] ?? ''}' == 'tripped' ? EditorialTokens.crimson : EditorialTokens.gold,
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        '${c['title'] ?? ''} · ${c['hillLabel'] ?? ''}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 11.5),
                      ),
                    ),
                    Text(
                      '${c['doneCount'] ?? 0}/${c['totalCount'] ?? 0} · ${c['spentMinutes'] ?? 0}/${c['appetiteMinutes'] ?? 600}m',
                      style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 11),
                    ),
                  ],
                ),
              ),
          ],
        ],
      ),
    );
  }
}

class _HillPainter extends CustomPainter {
  const _HillPainter({required this.campaigns});
  final List<Map<String, dynamic>> campaigns;

  double _hillY(double t, double h) => h * 0.85 - (h * 0.65) * math.sin(math.pi * t);

  @override
  void paint(Canvas canvas, Size size) {
    final curve = Path();
    for (var i = 0; i <= 40; i++) {
      final t = i / 40.0;
      final x = t * size.width;
      final y = _hillY(t, size.height);
      if (i == 0) {
        curve.moveTo(x, y);
      } else {
        curve.lineTo(x, y);
      }
    }
    canvas.drawPath(
      curve,
      Paint()
        ..color = EditorialTokens.hairlineGold
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2,
    );
    // Midline separating uphill vs downhill
    canvas.drawLine(
      Offset(size.width * 0.5, 6),
      Offset(size.width * 0.5, size.height - 6),
      Paint()
        ..color = EditorialTokens.hairline
        ..strokeWidth = 1,
    );

    for (var i = 0; i < campaigns.length; i++) {
      final pos = (EditorialTokens.asDouble(campaigns[i]['hillPos'], 20) / 100.0).clamp(0.05, 0.95);
      final x = pos * size.width;
      final y = _hillY(pos, size.height);
      final tripped = '${campaigns[i]['circuitStatus'] ?? ''}' == 'tripped';
      canvas.drawCircle(Offset(x, y), 6, Paint()..color = tripped ? EditorialTokens.crimson : EditorialTokens.gold);
      canvas.drawCircle(
        Offset(x, y),
        9,
        Paint()
          ..color = (tripped ? EditorialTokens.crimson : EditorialTokens.gold).withValues(alpha: 0.25)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _HillPainter oldDelegate) => oldDelegate.campaigns != campaigns;
}

/// 舒时 Shushi 式底部单轨运行胶囊：只照亮当前 1 步 + 1 秒把杂念扔进待部署灵感池 + 交货验收。
class ShushiRunDock extends StatelessWidget {
  const ShushiRunDock({
    super.key,
    required this.activeTask,
    required this.runState,
    required this.onThrowInspiration,
    required this.onVerifyTap,
    required this.onStopTap,
  });

  final Map<String, dynamic>? activeTask;
  final Map<String, dynamic> runState;
  final VoidCallback onThrowInspiration;
  final VoidCallback onVerifyTap;
  final VoidCallback onStopTap;

  @override
  Widget build(BuildContext context) {
    if (activeTask == null) return const SizedBox.shrink();
    final allowApps = (runState['allowApps'] is List) ? (runState['allowApps'] as List).map((e) => '$e').toList() : const <String>[];
    final leaseUntil = EditorialTokens.asInt(runState['leaseUntilMs']);
    final remMin = leaseUntil > 0
        ? math.max(0, ((leaseUntil - DateTime.now().millisecondsSinceEpoch) / 60000).ceil())
        : 0;

    return Container(
      margin: const EdgeInsets.fromLTRB(12, 0, 12, 10),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: EditorialTokens.surfaceRaised,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: EditorialTokens.gold, width: 1.2),
        boxShadow: const [BoxShadow(color: Colors.black54, blurRadius: 16, offset: Offset(0, 6))],
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  '🔥 单轨执行：${activeTask!['title'] ?? ''}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: EditorialTokens.goldBright, fontSize: 13, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 3),
                Text(
                  'JIT 放行：${allowApps.isEmpty ? '仅生存通道' : allowApps.join(' / ')} · 剩 ${remMin}m',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 11),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: '1 秒扔杂念进中转匣',
            onPressed: onThrowInspiration,
            icon: const Icon(Icons.bolt_rounded, color: EditorialTokens.sky, size: 20),
          ),
          IconButton(
            tooltip: '暂停收起并回砖',
            onPressed: onStopTap,
            icon: const Icon(Icons.stop_circle_outlined, color: EditorialTokens.inkMuted, size: 20),
          ),
          const SizedBox(width: 4),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: EditorialTokens.emerald,
              foregroundColor: EditorialTokens.bg,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800),
            ),
            onPressed: onVerifyTap,
            child: const Text('交货验收'),
          ),
        ],
      ),
    );
  }
}
