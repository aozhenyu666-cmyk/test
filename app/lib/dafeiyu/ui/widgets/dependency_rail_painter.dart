import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'editorial_theme.dart';

/// 左侧地铁依赖轨道几何结果（移植自 JunieXD/NextTodo `apps/web/src/domain/rail.ts` · MIT License）。
class RailEdgePath {
  const RailEdgePath({
    required this.key,
    required this.path,
    required this.live,
  });

  final String key;
  final Path path;
  final bool live;
}

class RailLayoutResult {
  const RailLayoutResult({
    required this.lanes,
    required this.gutterWidth,
    required this.totalHeight,
    required this.paths,
    required this.taskCenterX,
  });

  final int lanes;
  final double gutterWidth;
  final double totalHeight;
  final List<RailEdgePath> paths;
  final Map<String, double> taskCenterX;
}

const double _kRowHeight = 98.0;
const double _kLaneGap = 20.0;
const double _kBaseX = 16.0;
const double _kClear = 14.0;

double _laneX(int col) => _kBaseX + col * _kLaneGap;

class _PlacedSpec {
  const _PlacedSpec({required this.lanes, required this.col, required this.lineLane, required this.crossings});
  final int lanes;
  final Map<String, int> col;
  final Map<String, int> lineLane;
  final int crossings;
}

/// 纯 Dart 实现 NextTodo 地铁线路依赖布局：最少交叉、最少车道，只高亮可执行 (`ready`) 出边。
RailLayoutResult? computeRailLayout({
  required List<Map<String, dynamic>> tasks,
  required List<List<String>> edges,
  int maxLanes = 5,
  double rowHeight = _kRowHeight,
}) {
  if (tasks.isEmpty) return null;
  final index = <String, int>{};
  final statusById = <String, String>{};
  for (var i = 0; i < tasks.length; i++) {
    final id = '${tasks[i]['id'] ?? ''}';
    if (id.isNotEmpty) {
      index[id] = i;
      statusById[id] = '${tasks[i]['status'] ?? 'ready'}';
    }
  }

  final visibleEdges = <List<String>>[
    for (final e in edges)
      if (e.length >= 2 && index.containsKey(e[0]) && index.containsKey(e[1]) && index[e[0]]! < index[e[1]]!)
        [e[0], e[1]],
  ];

  final outs = <String, int>{};
  for (final e in visibleEdges) {
    outs[e[0]] = (outs[e[0]] ?? 0) + 1;
  }
  bool fanOut(List<String> e) => (outs[e[0]] ?? 0) > 1;

  final strategies = <String Function(List<String>)>[
    (e) => fanOut(e) ? 'from:${e[0]}' : 'to:${e[1]}',
    (e) => fanOut(e) ? 'from:${e[0]}' : '${e[0]}>${e[1]}',
    (e) => fanOut(e) ? '${e[0]}>${e[1]}' : 'to:${e[1]}',
    (e) => '${e[0]}>${e[1]}',
  ];

  _PlacedSpec? best;
  for (final lineOf in strategies) {
    final placed = _placeLanes(tasks, index, visibleEdges, lineOf, maxLanes, rowHeight);
    if (placed == null) continue;
    if (best == null ||
        placed.crossings < best.crossings ||
        (placed.crossings == best.crossings && placed.lanes < best.lanes)) {
      best = placed;
    }
  }
  if (best == null) return null;

  final paths = <RailEdgePath>[];
  for (final e in visibleEdges) {
    final a = e[0];
    final b = e[1];
    final ek = '$a>$b';
    final xu = _laneX(best.col[a] ?? 0);
    final xl = _laneX(best.lineLane[ek] ?? 0);
    final xv = _laneX(best.col[b] ?? 0);
    final idxA = index[a]!;
    final idxB = index[b]!;
    final midA = idxA * rowHeight + rowHeight * 0.5;
    final bottomA = (idxA + 1) * rowHeight;
    final topB = idxB * rowHeight;
    final midB = idxB * rowHeight + rowHeight * 0.5;

    final p = Path()..moveTo(xu, midA);
    if (xl != xu) {
      final y0 = midA + _kClear;
      final y1 = bottomA;
      p.lineTo(xu, y0);
      p.cubicTo(xu, y0 + 0.6 * (y1 - y0), xl, y0 + 0.4 * (y1 - y0), xl, y1);
    }
    p.lineTo(xl, topB);
    if (xl != xv) {
      final y0 = topB;
      final y1 = midB - _kClear;
      p.cubicTo(xl, y0 + 0.6 * (y1 - y0), xv, y0 + 0.4 * (y1 - y0), xv, y1);
    }
    p.lineTo(xv, midB);
    paths.add(RailEdgePath(key: ek, path: p, live: statusById[a] == 'ready'));
  }
  paths.sort((x, y) => (x.live ? 1 : 0).compareTo(y.live ? 1 : 0));

  return RailLayoutResult(
    lanes: best.lanes,
    gutterWidth: math.max(42.0, _kBaseX + best.lanes * _kLaneGap + 10.0),
    totalHeight: tasks.length * rowHeight,
    paths: paths,
    taskCenterX: {for (final entry in best.col.entries) entry.key: _laneX(entry.value)},
  );
}

_PlacedSpec? _placeLanes(
  List<Map<String, dynamic>> tasks,
  Map<String, int> index,
  List<List<String>> edges,
  String Function(List<String>) lineOf,
  int maxLanes,
  double rowHeight,
) {
  final lines = <String, ({int start, int end, Set<String> from})>{};
  for (final e in edges) {
    final k = lineOf(e);
    final prev = lines[k];
    final r0 = index[e[0]]!;
    final r1 = index[e[1]]!;
    if (prev == null) {
      lines[k] = (start: r0, end: r1, from: {e[0]});
    } else {
      lines[k] = (start: math.min(prev.start, r0), end: math.max(prev.end, r1), from: {...prev.from, e[0]});
    }
  }

  final starting = List<List<String>>.generate(tasks.length, (_) => []);
  final ending = List<List<String>>.generate(tasks.length, (_) => []);
  for (final entry in lines.entries) {
    starting[entry.value.start].add(entry.key);
    ending[entry.value.end].add(entry.key);
  }

  final laneOfKey = <String, int>{};
  final col = <String, int>{};
  final taken = <String?>[];
  int freeLane([int? avoid]) {
    var i = 0;
    while (i < taken.length && (taken[i] != null || i == avoid)) {
      i++;
    }
    if (i == avoid) {
      i++;
      while (i < taken.length && taken[i] != null) {
        i++;
      }
    }
    while (taken.length <= i) {
      taken.add(null);
    }
    return i;
  }

  var maxUsed = 1;
  for (var r = 0; r < tasks.length; r++) {
    final tid = '${tasks[r]['id'] ?? ''}';
    final ends = ending[r].map((k) => laneOfKey[k]!).toList();
    final c = ends.isNotEmpty ? ends.reduce(math.min) : freeLane();
    while (taken.length <= c) {
      taken.add(null);
    }
    col[tid] = c;
    for (final idx in ends) {
      taken[idx] = null;
    }
    final ordered = [...starting[r]]
      ..sort((x, y) {
        final mx = lines[x]!.from.length > 1 ? 1 : 0;
        final my = lines[y]!.from.length > 1 ? 1 : 0;
        if (mx != my) return mx - my;
        return lines[x]!.end - lines[y]!.end;
      });
    for (var n = 0; n < ordered.length; n++) {
      final k = ordered[n];
      final isMerge = lines[k]!.from.length > 1;
      final lane = (n == 0 && !isMerge && taken[c] == null) ? c : freeLane(c);
      if (lane >= maxLanes) return null;
      while (taken.length <= lane) {
        taken.add(null);
      }
      taken[lane] = k;
      laneOfKey[k] = lane;
      maxUsed = math.max(maxUsed, lane + 1);
    }
    maxUsed = math.max(maxUsed, c + 1);
    if (maxUsed > maxLanes) return null;
  }

  var cross = 0;
  for (final e in edges) {
    final l = laneOfKey[lineOf(e)] ?? 0;
    final ca = col[e[0]] ?? 0;
    final cb = col[e[1]] ?? 0;
    if (ca != l) cross += (ca - l).abs();
    if (cb != l) cross += (cb - l).abs();
  }

  final lineLane = <String, int>{
    for (final e in edges) '${e[0]}>${e[1]}': laneOfKey[lineOf(e)] ?? 0,
  };
  return _PlacedSpec(lanes: maxUsed, col: col, lineLane: lineLane, crossings: cross);
}

class _RailPainter extends CustomPainter {
  const _RailPainter({
    required this.tasks,
    required this.layout,
    required this.rowHeight,
    required this.activeTaskId,
  });

  final List<Map<String, dynamic>> tasks;
  final RailLayoutResult layout;
  final double rowHeight;
  final String activeTaskId;

  @override
  void paint(Canvas canvas, Size size) {
    final dimPaint = Paint()
      ..color = EditorialTokens.hairline
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.3
      ..strokeCap = StrokeCap.round;

    final glowPaint = Paint()
      ..color = EditorialTokens.gold.withValues(alpha: 0.18)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 5.0
      ..strokeCap = StrokeCap.round;

    final livePaint = Paint()
      ..color = EditorialTokens.gold.withValues(alpha: 0.90)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.1
      ..strokeCap = StrokeCap.round;

    for (final ep in layout.paths) {
      if (ep.live) {
        canvas.drawPath(ep.path, glowPaint);
        canvas.drawPath(ep.path, livePaint);
      } else {
        canvas.drawPath(ep.path, dimPaint);
      }
    }

    for (var i = 0; i < tasks.length; i++) {
      final t = tasks[i];
      final id = '${t['id'] ?? ''}';
      final cx = layout.taskCenterX[id] ?? _laneX(0);
      final cy = i * rowHeight + rowHeight * 0.5;
      final st = '${t['status'] ?? 'ready'}';
      final isRunning = id == activeTaskId;

      if (isRunning) {
        canvas.drawCircle(
          Offset(cx, cy),
          11,
          Paint()..color = EditorialTokens.gold.withValues(alpha: 0.24),
        );
      }

      if (st == 'done') {
        canvas.drawCircle(Offset(cx, cy), 6.2, Paint()..color = EditorialTokens.emerald);
      } else if (st == 'dropped') {
        canvas.drawCircle(Offset(cx, cy), 5.0, Paint()..color = EditorialTokens.inkSubtle);
      } else if (st == 'waiting') {
        canvas.drawCircle(Offset(cx, cy), 5.8, Paint()..color = EditorialTokens.bg);
        canvas.drawCircle(
          Offset(cx, cy),
          5.8,
          Paint()
            ..color = EditorialTokens.inkSubtle
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.5,
        );
      } else {
        canvas.drawCircle(Offset(cx, cy), 7.2, Paint()..color = EditorialTokens.gold);
        canvas.drawCircle(Offset(cx, cy), 3.0, Paint()..color = EditorialTokens.bg);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _RailPainter oldDelegate) =>
      oldDelegate.tasks != tasks || oldDelegate.activeTaskId != activeTaskId || oldDelegate.layout != layout;
}

/// 地铁依赖轨道列表组件：左轨画依赖流向，右卡展示单步状态、坡位、奖励与倒计时。
class DependencyRailList extends StatelessWidget {
  const DependencyRailList({
    super.key,
    required this.tasks,
    required this.edges,
    required this.activeTaskId,
    required this.todayYmd,
    required this.onStartTap,
    required this.onVerifyTap,
    required this.onDropTap,
    this.onEdgeTap,
  });

  final List<Map<String, dynamic>> tasks;
  final List<List<String>> edges;
  final String activeTaskId;
  final String todayYmd;
  final ValueChanged<Map<String, dynamic>> onStartTap;
  final ValueChanged<Map<String, dynamic>> onVerifyTap;
  final ValueChanged<Map<String, dynamic>> onDropTap;
  final ValueChanged<Map<String, dynamic>>? onEdgeTap;

  @override
  Widget build(BuildContext context) {
    if (tasks.isEmpty) {
      return const MengToGlassCard(
        padding: EdgeInsets.all(18),
        child: Text(
          '当前轨道为空。点击「导入剧本」或去「SELF OS 内阁 → 风控拆弹」一键生成母亲社保 / 备考步骤轨道。',
          style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 12.5, height: 1.5),
        ),
      );
    }

    const rowHeight = _kRowHeight;
    final layout = computeRailLayout(tasks: tasks, edges: edges, rowHeight: rowHeight);
    final gutterW = layout?.gutterWidth ?? 40.0;

    return SizedBox(
      height: tasks.length * rowHeight,
      child: Stack(
        children: [
          if (layout != null)
            Positioned(
              left: 0,
              top: 0,
              width: gutterW,
              height: tasks.length * rowHeight,
              child: CustomPaint(
                painter: _RailPainter(
                  tasks: tasks,
                  layout: layout,
                  rowHeight: rowHeight,
                  activeTaskId: activeTaskId,
                ),
              ),
            ),
          Column(
            children: [
              for (final t in tasks)
                SizedBox(
                  height: rowHeight,
                  child: Padding(
                    padding: EdgeInsets.only(left: gutterW, top: 4, bottom: 4),
                    child: _DagTaskRowCard(
                      task: t,
                      isRunning: '${t['id'] ?? ''}' == activeTaskId,
                      todayYmd: todayYmd,
                      onStartTap: () => onStartTap(t),
                      onVerifyTap: () => onVerifyTap(t),
                      onDropTap: () => onDropTap(t),
                      onEdgeTap: onEdgeTap == null ? null : () => onEdgeTap!(t),
                    ),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _DagTaskRowCard extends StatelessWidget {
  const _DagTaskRowCard({
    required this.task,
    required this.isRunning,
    required this.todayYmd,
    required this.onStartTap,
    required this.onVerifyTap,
    required this.onDropTap,
    this.onEdgeTap,
  });

  final Map<String, dynamic> task;
  final bool isRunning;
  final String todayYmd;
  final VoidCallback onStartTap;
  final VoidCallback onVerifyTap;
  final VoidCallback onDropTap;
  final VoidCallback? onEdgeTap;

  String _dueLabel() {
    final eff = '${task['effectiveDue'] ?? ''}';
    if (eff.isEmpty) return '';
    final d = DateTime.tryParse(eff);
    final t = DateTime.tryParse(todayYmd);
    if (d == null || t == null) return eff;
    final diff = d.difference(t).inDays;
    if (diff < 0) return 'T+${-diff} 逾期';
    if (diff == 0) return 'TODAY';
    return 'D-$diff';
  }

  @override
  Widget build(BuildContext context) {
    final st = '${task['status'] ?? 'ready'}';
    final title = '${task['title'] ?? ''}';
    final isDownhill = '${task['hillPhase'] ?? 'uphill'}' == 'downhill';
    final reward = EditorialTokens.asInt(task['rewardMinutes'], 15);
    final leaseMin = EditorialTokens.asInt(task['leaseMinutes'], 20);
    final unlocks = EditorialTokens.asInt(task['unlocksCount']);
    final dueText = _dueLabel();
    final apps = (task['allowApps'] is List) ? (task['allowApps'] as List).map((e) => '$e').toList() : const <String>[];
    final revealLocked = task['revealLocked'] == true || st == 'waiting';

    final leftAccent = isRunning
        ? EditorialTokens.gold
        : (st == 'done' ? EditorialTokens.emerald : null);

    return MengToGlassCard(
      highlighted: isRunning || st == 'ready',
      accent: isRunning ? EditorialTokens.gold : EditorialTokens.hairlineGold,
      leftAccentColor: leftAccent,
      radius: 14,
      padding: const EdgeInsets.fromLTRB(12, 8, 10, 8),
      fillColor: isRunning
          ? EditorialTokens.surfaceRaised
          : (st == 'waiting' ? EditorialTokens.surfaceInset : EditorialTokens.surface),
      elevation: isRunning ? MengToElevation.md : MengToElevation.sm,
      onTap: st == 'ready' ? (isRunning ? onVerifyTap : onStartTap) : null,
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: st == 'done' || st == 'dropped' ? EditorialTokens.inkMuted : EditorialTokens.ink,
                          fontSize: 13.5,
                          fontWeight: FontWeight.w700,
                          decoration: st == 'dropped' ? TextDecoration.lineThrough : null,
                        ),
                      ),
                    ),
                    if (dueText.isNotEmpty) ...[
                      const SizedBox(width: 6),
                      Text(
                        dueText,
                        style: EditorialTokens.monoStyle.copyWith(
                          color: dueText.contains('逾期') || dueText == 'TODAY'
                              ? EditorialTokens.crimson
                              : EditorialTokens.inkMuted,
                          fontSize: 10,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 5),
                Row(
                  children: [
                    Text(
                      isDownhill ? 'DOWNHILL' : 'UPHILL',
                      style: EditorialTokens.monoStyle.copyWith(
                        color: isDownhill ? EditorialTokens.emerald : EditorialTokens.inkSubtle,
                        fontSize: 9.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(width: 7),
                    if (revealLocked) ...[
                      const Icon(Icons.lock_outline, size: 12, color: EditorialTokens.inkSubtle),
                      const SizedBox(width: 3),
                      const Text('前置未过，细节锁定', style: TextStyle(color: EditorialTokens.inkSubtle, fontSize: 11)),
                    ] else
                      Flexible(
                        child: Text(
                          '${apps.isEmpty ? '待选App' : apps.take(2).join('/')} · ${leaseMin}m -> +${reward}m',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: EditorialTokens.monoStyle.copyWith(
                            color: EditorialTokens.gold,
                            fontSize: 10.5,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    if (unlocks > 0 && st == 'ready') ...[
                      const SizedBox(width: 6),
                      Text(
                        '+$unlocks',
                        style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.sky, fontSize: 10, fontWeight: FontWeight.w700),
                      ),
                    ],
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          if (st == 'ready')
            Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                FilledButton(
                  style: FilledButton.styleFrom(
                    backgroundColor: isRunning ? EditorialTokens.emerald : EditorialTokens.primaryCta,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 4),
                    minimumSize: const Size(56, 28),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                    textStyle: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800),
                  ),
                  onPressed: isRunning ? onVerifyTap : onStartTap,
                  child: Text(isRunning ? '验收' : '开窗'),
                ),
                const SizedBox(height: 3),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (onEdgeTap != null) ...[
                      GestureDetector(
                        onTap: onEdgeTap,
                        child: const Text('连线', style: TextStyle(color: EditorialTokens.sky, fontSize: 10, fontWeight: FontWeight.w700)),
                      ),
                      const Text('·', style: TextStyle(color: EditorialTokens.inkSubtle, fontSize: 10)),
                    ],
                    GestureDetector(
                      onTap: onDropTap,
                      child: const Text('放弃不堵', style: TextStyle(color: EditorialTokens.inkSubtle, fontSize: 10)),
                    ),
                  ],
                ),
              ],
            )
          else if (st == 'done')
            const MonoTag(text: 'VERIFIED', color: EditorialTokens.emerald)
          else if (st == 'dropped')
            const MonoTag(text: 'DROPPED', color: EditorialTokens.inkSubtle)
          else
            const MonoTag(text: 'LOCKED', color: EditorialTokens.inkSubtle),
        ],
      ),
    );
  }
}
