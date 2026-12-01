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
      height: 86,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: bots.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (ctx, i) {
          final b = bots[i];
          final st = '${b['state'] ?? 'idle'}';
          final (label, code, color) = switch (st) {
            'needs_you' => ('需要你', 'NEEDS YOU', EditorialTokens.crimson),
            'working' => ('工作中', 'ACTIVE', EditorialTokens.gold),
            'review' => ('待查看', 'REVIEW', EditorialTokens.sky),
            _ => ('空闲', 'IDLE', EditorialTokens.inkMuted),
          };
          final urgent = st == 'needs_you';
          return SizedBox(
            width: 174,
            child: MengToGlassCard(
              highlighted: urgent || st == 'working',
              accent: color,
              leftAccentColor: color,
              radius: 14,
              padding: const EdgeInsets.fromLTRB(12, 9, 10, 9),
              elevation: urgent ? MengToElevation.md : MengToElevation.sm,
              onTap: () => onTapBot(b),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      StatusPulseDot(color: color, active: urgent || st == 'working'),
                      const SizedBox(width: 5),
                      Expanded(
                        child: Text(
                          '${b['name'] ?? ''}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: EditorialTokens.ink, fontSize: 11.5, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 3),
                  Row(
                    children: [
                      Text(
                        code,
                        style: EditorialTokens.monoStyle.copyWith(color: color, fontSize: 9.5, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(width: 5),
                      Text(
                        label,
                        style: TextStyle(color: color.withValues(alpha: 0.88), fontSize: 10, fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Expanded(
                    child: Text(
                      '${b['summary'] ?? ''}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 10.5, height: 1.25),
                    ),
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

    return MengToGlassCard(
      highlighted: drifting,
      accent: drifting ? EditorialTokens.crimson : EditorialTokens.gold,
      elevation: drifting ? MengToElevation.md : MengToElevation.sm,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SectionHeaderRule(
            index: '02',
            title: 'CFO 时间损益 · 7D P&L',
            trailing: MonoTag(
              text: 'MAIN $share%',
              color: share < 50 ? EditorialTokens.crimson : EditorialTokens.gold,
            ),
          ),
          Row(
            children: [
              _KpiCell(label: 'PRIMARY', value: '${primaryMin}m', color: EditorialTokens.goldBright),
              const SizedBox(width: 14),
              _KpiCell(label: 'VERIFIED', value: '$verifiedDone步', color: EditorialTokens.emerald),
              if (spentNoVerify > 0) ...[
                const SizedBox(width: 14),
                _KpiCell(label: 'PENDING', value: '${spentNoVerify}m', color: EditorialTokens.gold),
              ],
            ],
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 68,
            child: Column(
              children: [
                Expanded(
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
              ],
            ),
          ),
          if (cfoWarn.isNotEmpty || drifting) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
              decoration: BoxDecoration(
                color: EditorialTokens.crimson.withValues(alpha: 0.10),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: EditorialTokens.crimson.withValues(alpha: 0.35), width: 0.8),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Padding(
                    padding: EdgeInsets.only(top: 1),
                    child: Icon(Icons.warning_amber_rounded, color: EditorialTokens.crimson, size: 14),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      (cfoWarn.isNotEmpty ? cfoWarn : '${drift['reason'] ?? ''}').replaceFirst('⚠️ ', ''),
                      style: const TextStyle(color: EditorialTokens.crimson, fontSize: 11.5, height: 1.35),
                    ),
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

class _KpiCell extends StatelessWidget {
  const _KpiCell({required this.label, required this.value, required this.color});
  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      children: [
        Text(
          label,
          style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkSubtle, fontSize: 9.5, fontWeight: FontWeight.w700),
        ),
        const SizedBox(width: 5),
        Text(
          value,
          style: EditorialTokens.monoStyle.copyWith(color: color, fontSize: 13.5, fontWeight: FontWeight.w800),
        ),
      ],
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
    const maxH = 36.0;
    double hOf(int v) => v <= 0 ? 0 : math.max(2.5, (v / maxTotal) * maxH);

    return Column(
      mainAxisAlignment: MainAxisAlignment.end,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(3.5),
          child: Column(
            children: [
              if (l > 0) Container(height: hOf(l), color: EditorialTokens.crimson),
              if (s > 0) Container(height: hOf(s), color: EditorialTokens.inkMuted.withValues(alpha: 0.55)),
              Container(
                height: math.max(2.5, hOf(p)),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      EditorialTokens.goldBright.withValues(alpha: p > 0 ? 0.9 : 0.25),
                      EditorialTokens.gold.withValues(alpha: p > 0 ? 0.92 : 0.25),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 3),
        Container(height: 1, color: EditorialTokens.hairline),
        const SizedBox(height: 3),
        Text(dayLabel, style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkSubtle, fontSize: 9.5)),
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
    return MengToGlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SectionHeaderRule(
            index: '03',
            title: 'Shape Up · 战役山丘',
            trailing: MonoTag(text: '${campaigns.length}/2 CYCLES', color: EditorialTokens.inkMuted),
          ),
          SizedBox(
            height: 82,
            width: double.infinity,
            child: CustomPaint(painter: _HillPainter(campaigns: campaigns)),
          ),
          if (campaigns.isNotEmpty) ...[
            const SizedBox(height: 8),
            for (final c in campaigns.take(2)) _CampaignHillRow(campaign: c),
          ],
        ],
      ),
    );
  }
}

class _CampaignHillRow extends StatelessWidget {
  const _CampaignHillRow({required this.campaign});
  final Map<String, dynamic> campaign;

  @override
  Widget build(BuildContext context) {
    final tripped = '${campaign['circuitStatus'] ?? ''}' == 'tripped';
    final color = tripped ? EditorialTokens.crimson : EditorialTokens.gold;
    final spent = EditorialTokens.asDouble(campaign['spentMinutes']);
    final appetite = math.max(1.0, EditorialTokens.asDouble(campaign['appetiteMinutes'], 600));
    final ratio = (spent / appetite).clamp(0.0, 1.0);
    final rawHill = '${campaign['hillLabel'] ?? ''}'.replaceAll('⛰️ ', '').replaceAll('⛷️ ', '');

    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Column(
        children: [
          Row(
            children: [
              StatusPulseDot(color: color, active: !tripped),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  '${campaign['title'] ?? ''} · $rawHill',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 11.5, fontWeight: FontWeight.w600),
                ),
              ),
              Text(
                '${campaign['doneCount'] ?? 0}/${campaign['totalCount'] ?? 0} · ${spent.round()}/${appetite.round()}m',
                style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkMuted, fontSize: 10.5),
              ),
            ],
          ),
          const SizedBox(height: 4),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: ratio,
              minHeight: 3,
              backgroundColor: EditorialTokens.hairline,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

class _HillPainter extends CustomPainter {
  const _HillPainter({required this.campaigns});
  final List<Map<String, dynamic>> campaigns;

  double _hillY(double t, double h) => h * 0.86 - (h * 0.64) * math.sin(math.pi * t);

  @override
  void paint(Canvas canvas, Size size) {
    final curve = Path();
    final area = Path()..moveTo(0, _hillY(0, size.height));
    for (var i = 0; i <= 48; i++) {
      final t = i / 48.0;
      final x = t * size.width;
      final y = _hillY(t, size.height);
      if (i == 0) {
        curve.moveTo(x, y);
      } else {
        curve.lineTo(x, y);
        area.lineTo(x, y);
      }
    }
    area
      ..lineTo(size.width, size.height * 0.88)
      ..lineTo(0, size.height * 0.88)
      ..close();

    canvas.drawPath(
      area,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            EditorialTokens.gold.withValues(alpha: 0.16),
            Colors.transparent,
          ],
        ).createShader(Rect.fromLTWH(0, 0, size.width, size.height)),
    );

    canvas.drawPath(
      curve,
      Paint()
        ..color = EditorialTokens.hairlineGold
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2,
    );

    // Dashed vertical apex divider separating UPHILL vs DOWNHILL
    final midX = size.width * 0.5;
    final dashPaint = Paint()
      ..color = EditorialTokens.hairline
      ..strokeWidth = 1;
    for (double y = 8; y < size.height - 10; y += 6) {
      canvas.drawLine(Offset(midX, y), Offset(midX, math.min(y + 3, size.height - 10)), dashPaint);
    }

    _drawLabel(canvas, 'UPHILL', Offset(8, size.height - 13));
    _drawLabel(canvas, 'DOWNHILL', Offset(size.width - 58, size.height - 13));

    for (var i = 0; i < campaigns.length; i++) {
      final pos = (EditorialTokens.asDouble(campaigns[i]['hillPos'], 20) / 100.0).clamp(0.05, 0.95);
      final x = pos * size.width;
      final y = _hillY(pos, size.height);
      final tripped = '${campaigns[i]['circuitStatus'] ?? ''}' == 'tripped';
      final dotColor = tripped ? EditorialTokens.crimson : EditorialTokens.gold;
      canvas.drawCircle(Offset(x, y), 11, Paint()..color = dotColor.withValues(alpha: 0.18));
      canvas.drawCircle(Offset(x, y), 5.5, Paint()..color = dotColor);
      canvas.drawCircle(Offset(x, y), 2.2, Paint()..color = EditorialTokens.bg);
    }
  }

  void _drawLabel(Canvas canvas, String text, Offset offset) {
    final tp = TextPainter(
      text: TextSpan(
        text: text,
        style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkSubtle, fontSize: 8.5, fontWeight: FontWeight.w700),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(canvas, offset);
  }

  @override
  bool shouldRepaint(covariant _HillPainter oldDelegate) => oldDelegate.campaigns != campaigns;
}

/// 舒时 Shushi 式底部单轨运行胶囊：真实毛玻璃浮动舱 + 只照亮当前 1 步 + 1 秒杂念采集 + 交货验收。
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

    return MengToFrostedShell(
      highlighted: true,
      radius: 22,
      margin: const EdgeInsets.fromLTRB(12, 0, 12, 10),
      padding: const EdgeInsets.fromLTRB(14, 10, 12, 10),
      child: Row(
        children: [
          const StatusPulseDot(color: EditorialTokens.gold, active: true),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  '${activeTask!['title'] ?? ''}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: EditorialTokens.goldBright, fontSize: 13, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 2),
                Text(
                  'JIT // ${allowApps.isEmpty ? '仅生存通道' : allowApps.join(' / ')} · ${remMin}m',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkMuted, fontSize: 10.5),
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
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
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
