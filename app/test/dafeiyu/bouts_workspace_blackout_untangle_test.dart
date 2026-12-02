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
  int warRoomCalls = 0;

  setUp(() {
    warRoomCalls = 0;
    todayPayload = <String, Object?>{
      'v': 1,
      'liveCore': {
        'alwaysOnLive': true,
        'textQuotaFromLive': true,
        'liveTextRatio': 3,
        'liveEarnedSecToday': 540,
        'liveEarnedMinToday': 9,
        'liveTextRemainingSec': 180,
        'liveTextRemainingMin': 3,
      },
      'unifiedMode': {
        'liveRequiredNow': true,
        'liveOnline': false,
      },
      'locksOverview': {
        'winnerPriority': 'P3',
        'winnerLabel': '验收锁待交付',
      },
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
          case 'invincibleStatus':
            return <String, Object?>{
              'ok': true,
              'invincibleEnabled': true,
              'deviceAdminActive': true,
              'delayUnlockMinutes': 15,
            };
          case 'dagOp':
            return <String, Object?>{
              'ok': true,
              'board': {
                'today': '2026-12-02',
                'tasks': [
                  {
                    'id': 't-run',
                    'title': '母亲社保缴费年限核查',
                    'status': 'ready',
                    'allowApps': ['com.tencent.mm'],
                    'leaseMinutes': 15,
                    'rewardMinutes': 15,
                  },
                ],
                'runState': {
                  'activeTaskId': 't-run',
                  'allowApps': ['com.tencent.mm'],
                  'leaseUntilMs': DateTime.now().add(const Duration(minutes: 10)).millisecondsSinceEpoch,
                },
              },
            };
          case 'selfOsOp':
            return <String, Object?>{
              'ok': true,
              'selfOs': {
                'lifeRiskDesk': {
                  'risks': [
                    {
                      'id': 'r-soc',
                      'title': '母亲社保断缴核查',
                      'estimatedLossYuan': 30000,
                      'linkedFolderId': '',
                    },
                  ],
                },
              },
            };
          case 'v6Op':
            if (call.arguments is Map && (call.arguments as Map)['action'] == 'war_room') {
              warRoomCalls += 1;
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

  testWidgets('BoutsWorkspacePage renders White-Paper OS Frame-1 entry, risk alert, Shushi dock & lazy-loads war_room', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildLightTheme(),
        home: const BoutsWorkspacePage(asTab: true),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    // 首屏 Tab 0 不请求战局沙盘（懒加载减法验证），且顶部直接呈现白色指挥台、主动拆弹条与舒时推进坞
    expect(warRoomCalls, 0);
    expect(find.byKey(const ValueKey('today-new-os-entry-card')), findsOneWidget);
    expect(find.byKey(const ValueKey('today-entry-company-war-room')), findsOneWidget);
    expect(find.byKey(const ValueKey('today-entry-self-os-cabinet')), findsOneWidget);
    expect(find.byKey(const ValueKey('today-risk-alert-strip')), findsOneWidget);
    expect(find.textContaining('母亲社保断缴核查'), findsOneWidget);
    expect(find.byKey(const ValueKey('today-shushi-run-dock')), findsOneWidget);
    expect(find.text('交货验收'), findsOneWidget);
    expect(find.text('INVINCIBLE ON'), findsOneWidget);
    expect(find.byKey(const ValueKey('today-live-core-card')), findsNothing);

    // 切到战局沙盘后才拉取 war_room
    final scroller = find.byType(Scrollable).first;
    await tester.scrollUntilVisible(find.text('战局沙盘'), -300, scrollable: scroller);
    await tester.pump();
    await tester.tap(find.text('战局沙盘'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));
    expect(warRoomCalls, greaterThanOrEqualTo(1));
  });
}
