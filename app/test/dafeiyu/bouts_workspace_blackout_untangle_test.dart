import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:dsh_app/dafeiyu/ui/bouts_workspace_page.dart';
import 'package:dsh_app/ui/theme/theme.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const proactiveChannel = MethodChannel('dsh/proactive');
  const loopChannel = MethodChannel('dsh/loop');
  Map<String, Object?> todayPayload = <String, Object?>{};

  setUp(() {
    todayPayload = <String, Object?>{
      'v': 1,
      'overdose': {
        'enabled': true,
        'continuousMin': 10,
        'continuousCap': 25,
        'dailyMin': 30,
        'dailyCap': 120,
        'severity': 'ok',
      },
      'blackout': {
        'active': true,
        'remainingMin': 38,
        'allowGemini': false,
        'reason': '绝对考场禁机 40 分钟（全面禁用手机）',
      },
      'chaos': {
        'chaotic': false,
        'kind': 'clear',
      },
    };
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      proactiveChannel,
      (call) async {
        switch (call.method) {
          case 'todayStatus':
            return todayPayload;
          case 'boutsStatus':
            return <String, Object?>{'ok': true, 'queue': const <Object>[]};
          case 'clockList':
            return const <Object>[];
          case 'sealsOp':
            return <String, Object?>{'ok': true, 'seals': const <Object>[]};
          case 'v6Op':
            if (call.arguments is Map && (call.arguments as Map)['action'] == 'war_room') {
              return <String, Object?>{
                'ok': true,
                'warRoom': {
                  'campaigns': [
                    {
                      'id': 'c1',
                      'horizon': 'long',
                      'title': '资料分析冲刺战役',
                      'doneSteps': 1,
                      'targetSteps': 3,
                      'progressPct': 33,
                      'spentMinutes': 45,
                      'intelCount': 2,
                      'health': 'advancing',
                      'healthLabel': '推进中',
                      'nodes': [
                        {'id': 'n1', 'title': '基期速算', 'status': 'passed'},
                        {'id': 'n2', 'title': '增长率套题', 'status': 'active'},
                      ],
                    },
                  ],
                  'intelFeed': [
                    {'id': 'i1', 'kind': '情报', 'text': '资料分析卡在两期比重速算'},
                  ],
                  'coldMetrics': {
                    'focusMinToday': 45,
                    'funMinToday': 10,
                    'focusMin7d': 180,
                    'funMin7d': 60,
                    'deliverRate7d': 75,
                    'lockHits7d': 2,
                    'dailyBars': [
                      {'day': '2026-11-29', 'label': '11-29', 'focusMin': 90, 'funMin': 20},
                      {'day': '2026-11-30', 'label': '11-30', 'focusMin': 45, 'funMin': 10},
                    ],
                  },
                  'wallGovernance': {
                    'winnerHand': '自主推进态',
                    'priority': 'P6',
                    'alerts': ['主攻战线保持收敛'],
                  },
                },
              };
            }
            return <String, Object?>{
              'ok': true,
              'nextAction': {'title': '聚焦今日第一项', 'reason': '执行即可'},
              'context': {'completedMicroCount': 0},
              'horizons': {'longCount': 1, 'mediumCount': 0},
              'microRoutines': const <Object>[],
              'dailyBlocks': const <Object>[],
              'matchedRules': const <Object>[],
            };
          default:
            return null;
        }
      },
    );
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      loopChannel,
      (call) async {
        if (call.method == 'installedApps') return const <Object>[];
        return null;
      },
    );
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(proactiveChannel, null);
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(loopChannel, null);
  });

  testWidgets('BoutsWorkspacePage shows hard blackout P1.1 & untangle / blackout buttons', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: const BoutsWorkspacePage(),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.byKey(const ValueKey('today-scheduler-cockpit-card')), findsOneWidget);
    expect(find.byKey(const ValueKey('today-untangle-btn')), findsOneWidget);
    expect(find.byKey(const ValueKey('today-blackout-btn')), findsOneWidget);
    expect(find.textContaining('硬禁机 剩 38m'), findsOneWidget);
    expect(find.textContaining('绝对禁机 P1.1'), findsOneWidget);
  });

  testWidgets('BoutsWorkspacePage shows chaos warning chip when chaotic & not in blackout', (tester) async {
    todayPayload = <String, Object?>{
      'v': 1,
      'overdose': {
        'enabled': true,
        'continuousMin': 8,
        'continuousCap': 25,
        'dailyMin': 20,
        'dailyCap': 120,
        'severity': 'ok',
      },
      'blackout': {'active': false, 'remainingMin': 0},
      'chaos': {
        'chaotic': true,
        'kind': 'app_hopping',
        'summary': '高频切屏游荡：90秒切 7 次',
      },
    };
    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: const BoutsWorkspacePage(),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.text('切屏混乱 · 建议脱困'), findsOneWidget);
    expect(find.textContaining('高频切屏游荡：90秒切 7 次'), findsOneWidget);
  });

  testWidgets('BoutsWorkspacePage switches cleanly to 战局沙盘 & 治理与档案 tabs', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: const BoutsWorkspacePage(),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.byKey(const ValueKey('today-workspace-tabs')), findsOneWidget);

    await tester.tap(find.text('战局沙盘'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));
    expect(find.byKey(const ValueKey('warroom-metrics-card')), findsOneWidget);
    expect(find.byKey(const ValueKey('warroom-campaigns-card')), findsOneWidget);
    expect(find.textContaining('资料分析冲刺战役'), findsOneWidget);
    expect(find.byKey(const ValueKey('warroom-export-canvas-btn')), findsOneWidget);

    await tester.tap(find.text('治理与档案'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));
    expect(find.byKey(const ValueKey('archive-backup-card')), findsOneWidget);
    expect(find.byKey(const ValueKey('archive-export-json-btn')), findsOneWidget);
    expect(find.byKey(const ValueKey('archive-export-gemini-btn')), findsOneWidget);
    expect(find.byKey(const ValueKey('archive-import-btn')), findsOneWidget);
  });
}
