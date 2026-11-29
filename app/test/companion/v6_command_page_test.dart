import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:dsh_app/dafeiyu/channels/proactive_state.dart';
import 'package:dsh_app/dafeiyu/ui/live_core_atlas_page.dart';
import 'package:dsh_app/dafeiyu/ui/v6_command_page.dart';
import 'package:dsh_app/dafeiyu/ui/wanshiming_page.dart';
import 'package:dsh_app/ui/theme/theme.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channelName = 'dsh/proactive';
  const messenger = MethodChannel(channelName);

  setUp(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      messenger,
      (call) async {
        if (call.method == 'v6Op') {
          return <String, Object?>{
            'v': 1,
            'ok': true,
            'windowMode': {'label': '桌前护城河窗 · 禁谈空泛体系'},
            'telemetry': {
              'total': 16,
              'active': 15,
              'dedupeRate72h': 98,
              'bySource': {'gemini': 4, 'quiz': 8, 'obsidian': 3},
            },
            'appeals': {'day': '2026-11-26', 'total': 1, 'physio': 0},
            'nineGrid': [
              {'id': 'g0', 'kind': 'knowledge', 'title': '另有他因削弱', 'subtitle': '5m攻克', 'badge': '弹药 15'},
              {'id': 'g1', 'kind': 'grocery', 'title': '买菜 9 宫格', 'subtitle': '防折返', 'badge': '生活'},
            ],
            'steles': [
              {
                'id': 's1',
                'title': '立《万世铭》与 V6 调度框架',
                'date': '2026-11-26',
                'epoch': '丙午',
                'category': '纪元',
                'body': '双路并进。',
                'starred': true,
              },
            ],
            'framework': {
              'wakeQuizEnabled': true,
              'wakeQuizCooldownMin': 10,
              'liveKeepAliveUnlock': true,
              'liveDropGraceSec': 90,
              'fiveMinBoutSec': 300,
              'strictLockGraceSec': 45,
              'dailyAppealLimit': 3,
              'dailyPhysioRestLimit': 1,
              'poolCooldownHours': 18,
              'stubbornGateEnabled': true,
              'stubbornCooldownMin': 20,
              'fragmentedWindows': ['11:30-13:30'],
              'deskMoatWindows': ['09:00-11:30'],
            },
            'stubbornGate': {
              'required': true,
              'reason': 'missing_declaration',
              'suggestedAnchors': [
                {'id': 'k1', 'claim': '判断推理削弱论证之另有他因 15 题', 'source': 'quiz'},
              ],
            },
            'stagingCount': 2,
          };
        }
        if (call.method == 'v6LiveSignals') {
          return <String, Object?>{
            'liveOnline': true,
            'audioInComm': true,
            'micRecording': true,
            'virtualDisplayActive': true,
            'summary': '音频通话态占用 · 虚拟共享副屏在线',
          };
        }
        return null;
      },
    );
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(messenger, null);
  });

  testWidgets('V6CommandPage renders animated knowledge pool and Live monitor lamps cleanly', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: V6CommandPage(channel: ProactiveChannel()),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(find.text('V6 双模态调度中枢'), findsWidgets);
    expect(find.byKey(const ValueKey('v6-stubborn-checkin-card')), findsOneWidget);
    final verticalScrollable = find.byWidgetPredicate(
      (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
    );
    await tester.scrollUntilVisible(
      find.text('Live 在线免锁常驻中'),
      180,
      scrollable: verticalScrollable.first,
    );
    expect(find.text('Live 在线免锁常驻中'), findsOneWidget);
    expect(find.text('摄像头占用'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('读剪贴板喂鱼 / 吸契约'),
      200,
      scrollable: verticalScrollable.first,
    );
    expect(find.text('15'), findsOneWidget);
    expect(find.text('读剪贴板喂鱼 / 吸契约'), findsOneWidget);

    await tester.drag(verticalScrollable.first, const Offset(0, 700));
    await tester.pump();
    await tester.tap(find.text('免发版框架'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.text('免发版 · 长久可调参动态规则框架'), findsOneWidget);
  });

  testWidgets('WanshimingPage renders Claude bold constellation map and focuses neighbor stars cleanly', (tester) async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      messenger,
      (call) async {
        if (call.method == 'v6Op') {
          return <String, Object?>{
            'v': 1,
            'ok': true,
            'steles': [
              {
                'id': 's1',
                'title': '立实证底律星点',
                'date': '2026-11-19',
                'stage': '筑基 · 底律',
                'category': '悟道',
                'body': '先查基准率再推演。',
                'links': ['s2'],
                'starred': true,
              },
              {
                'id': 's2',
                'title': 'Gemini Live 真通话护航',
                'date': '2026-11-27',
                'stage': '破壁 · 外脑',
                'category': '战役',
                'body': '用硬件语音麦与摄像头占用稳住高压交互。',
                'links': ['s1'],
                'starred': true,
              },
            ],
          };
        }
        return null;
      },
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: WanshimingPage(channel: ProactiveChannel()),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(find.text('万世铭'), findsOneWidget);
    expect(find.text('长期核心路径星图'), findsOneWidget);
    expect(find.byKey(const ValueKey('wsm-star-map')), findsOneWidget);
    expect(find.byKey(const ValueKey('wsm-focus-card')), findsOneWidget);
    expect(find.text('先查基准率再推演。'), findsOneWidget);

    // Click neighbor star to switch focus cleanly
    await tester.tap(find.byKey(const ValueKey('wsm-star-node-s2')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.text('用硬件语音麦与摄像头占用稳住高压交互。'), findsOneWidget);
    expect(find.byKey(const ValueKey('wsm-export-kb-btn')), findsOneWidget);
  });

  testWidgets('V6CommandPage submits stubborn activity declaration into v6Op', (tester) async {
    final actions = <String?>[];
    String? declaredTask;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      messenger,
      (call) async {
        if (call.method == 'v6Op') {
          final args = call.arguments as Map?;
          final act = args?['action'] as String?;
          actions.add(act);
          if (act == 'declare_activity') {
            declaredTask = args?['task'] as String?;
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'message': '已纳入体系并写入临时库：$declaredTask',
              'cadence': {'active': true, 'phase': 'running', 'round': 1},
            };
          }
          return <String, Object?>{
            'v': 1,
            'ok': true,
            'windowMode': {'label': '常规自由调配窗'},
            'telemetry': {'total': 16, 'active': 15, 'dedupeRate72h': 98, 'bySource': {'quiz': 15}},
            'appeals': {'day': '2026-11-27', 'total': 0, 'physio': 0},
            'stubbornGate': {'required': true, 'suggestedAnchors': const []},
            'stagingCount': 0,
            'framework': {'wakeQuizEnabled': true, 'stubbornGateEnabled': true, 'stubbornCooldownMin': 20},
          };
        }
        return null;
      },
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: V6CommandPage(channel: ProactiveChannel()),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    await tester.enterText(find.byKey(const ValueKey('v6-declare-task-input')), '粉笔资料分析基期速算 15 题');
    await tester.tap(find.byKey(const ValueKey('v6-declare-submit-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(actions, contains('declare_activity'));
    expect(declaredTask, '粉笔资料分析基期速算 15 题');
  });

  testWidgets('LiveCoreAtlasPage merges V6 cadence and 3-signal Live monitor lamps', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: LiveCoreAtlasPage(channel: ProactiveChannel()),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(find.byKey(const ValueKey('atlas-live-lamps-row')), findsOneWidget);
    expect(find.text('Live 在线（免锁）'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('atlas-v6-cadence-card')),
      220,
      scrollable: find.byType(Scrollable).last,
    );
    expect(find.byKey(const ValueKey('atlas-v6-cadence-start-btn')), findsOneWidget);
    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('atlas-v6-hub-card')),
      220,
      scrollable: find.byType(Scrollable).last,
    );
    expect(find.byKey(const ValueKey('atlas-v6-hub-card')), findsOneWidget);
  });

  testWidgets('V6CommandPage shows desk-moat shield when mode == desk_moat and supports nine-grid roll', (tester) async {
    final actions = <String?>[];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      messenger,
      (call) async {
        if (call.method == 'v6Op') {
          final args = call.arguments as Map?;
          final act = args?['action'] as String?;
          actions.add(act);
          if (act == 'nine_grid_roll') {
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'cadenceArmed': true,
              'roll': {
                'tile': {'id': 'g0', 'title': '另有他因削弱'},
                'diceFace': 6,
                'diceName': '替代解释',
                'diceAsk': '如果最顺嘴解释错了怎么解释？',
                'recommendedAction': 'cadence_5m',
                'target': '做对5题判断推理并排除另有他因',
              },
            };
          }
          return <String, Object?>{
            'v': 1,
            'ok': true,
            'windowMode': {'mode': 'desk_moat', 'label': '桌前护城河窗 · 禁谈空泛体系'},
            'telemetry': {'total': 16, 'active': 15, 'dedupeRate72h': 98, 'bySource': {'gemini': 4, 'quiz': 8, 'obsidian': 3}},
            'appeals': {'day': '2026-11-27', 'total': 0, 'physio': 0},
            'nineGrid': [
              {'id': 'g0', 'kind': 'knowledge', 'diceFace': 6, 'title': '另有他因削弱', 'subtitle': '5m攻克', 'badge': '弹药 15'},
            ],
            'framework': {'wakeQuizEnabled': true, 'wakeQuizCooldownMin': 10, 'liveKeepAliveUnlock': true, 'liveDropGraceSec': 15, 'fiveMinBoutSec': 300},
          };
        }
        return null;
      },
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: V6CommandPage(channel: ProactiveChannel()),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    await tester.tap(find.text('免发版框架'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.byKey(const ValueKey('v6-desk-moat-shield')), findsOneWidget);

    await tester.tap(find.text('九宫格与申诉'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    await tester.tap(find.byKey(const ValueKey('v6-nine-grid-roll-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(actions, contains('nine_grid_roll'));
  });

  testWidgets('V6CommandPage nine_grid_roll with flaw_spot opens flaw-spot dialog without _busy deadlock', (tester) async {
    final actions = <String>[];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      messenger,
      (call) async {
        if (call.method == 'v6Op') {
          final args = call.arguments as Map?;
          final action = args?['action'] as String? ?? '';
          actions.add(action);
          if (action == 'nine_grid_roll') {
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'cadenceArmed': false,
              'roll': {
                'tile': {'id': 'grid-data', 'title': '资料错题重榨'},
                'diceFace': 4,
                'diceName': '关键提问',
                'diceAsk': '哪一个未知条件变了结论会翻盘？',
                'recommendedAction': 'flaw_spot',
                'target': '资料分析找基数偷换',
              },
            };
          }
          if (action == 'flaw_draw') {
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'challenge': {
                'id': 'flaw-1',
                'topic': '偷换概念',
                'stem': '测试题干',
                'steps': ['步骤一', '步骤二', '步骤三', '步骤四'],
              },
            };
          }
          if (action == 'flaw_verify') {
            final idx = args?['pickedIndex'];
            if (idx == 0) {
              return <String, Object?>{
                'v': 1,
                'ok': true,
                'correct': false,
                'explanation': '第1步不是漏洞',
                'nextChallenge': {
                  'id': 'flaw-2',
                  'topic': '强加因果',
                  'stem': '第二题干',
                  'steps': ['新一步', '新二步', '新三步', '新四步'],
                },
              };
            }
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'correct': true,
              'explanation': '抓准基数偷换',
            };
          }
          return <String, Object?>{
            'v': 1,
            'ok': true,
            'windowMode': {'mode': 'general', 'label': '常规自由调配窗'},
            'telemetry': {'total': 10, 'active': 10, 'dedupeRate72h': 100, 'bySource': {'quiz': 10}},
            'appeals': {'day': '2026-11-27', 'total': 0, 'physio': 0},
            'nineGrid': [
              {'id': 'grid-data', 'kind': 'bout', 'diceFace': 4, 'title': '资料错题重榨', 'subtitle': '抓坑', 'badge': '提分'},
            ],
            'framework': {'wakeQuizEnabled': true, 'wakeQuizCooldownMin': 10, 'liveKeepAliveUnlock': true, 'liveDropGraceSec': 15, 'fiveMinBoutSec': 300},
          };
        }
        return null;
      },
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: V6CommandPage(channel: ProactiveChannel(), initialTab: V6CommandTab.nineGridAndAppeal),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    await tester.tap(find.byKey(const ValueKey('v6-nine-grid-roll-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(actions, containsAll(['nine_grid_roll', 'flaw_draw']));
    expect(find.textContaining('残局挑刺 · 偷换概念'), findsOneWidget);

    // Wrong pick displays inline feedback and swaps to nextChallenge
    await tester.tap(find.text('1. 步骤一'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.textContaining('没抓准：第1步不是漏洞'), findsOneWidget);
    expect(find.textContaining('残局挑刺 · 强加因果'), findsOneWidget);

    // Right pick closes dialog
    await tester.tap(find.text('2. 新二步'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.textContaining('残局挑刺 · 强加因果'), findsNothing);
  });

  testWidgets('V6CommandPage nine_grid_roll displays scalpel and supports keepTileId reroll', (tester) async {
    final rollCalls = <Map?>[];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      messenger,
      (call) async {
        if (call.method == 'v6Op') {
          final args = call.arguments as Map?;
          final act = args?['action'] as String?;
          if (act == 'nine_grid_roll') {
            rollCalls.add(args);
            final isKeep = args?['keepTileId'] != null;
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'cadenceArmed': !isKeep,
              'roll': {
                'tile': {'id': 'g0', 'title': '另有他因削弱'},
                'diceFace': isKeep ? 3 : 6,
                'diceName': isKeep ? '联想比较' : '替代解释',
                'diceAsk': '换把手术刀怎么拆这题？',
                'energyTier': 'L2',
                'scalpel': {
                  'id': isKeep ? 'analogy' : 'perturb',
                  'name': isKeep ? '④ 同构联想' : '③ 变更要素预测结果',
                  'rule': '锁死其余条件只改一个变量',
                },
                'recommendedAction': 'cadence_5m',
                'target': '做对5题判断推理并排除另有他因',
              },
            };
          }
          return <String, Object?>{
            'v': 1,
            'ok': true,
            'windowMode': {'mode': 'general', 'label': '常规自由调配窗'},
            'telemetry': {'total': 16, 'active': 15, 'dedupeRate72h': 98, 'bySource': {'quiz': 15}},
            'appeals': {'day': '2026-11-28', 'total': 0, 'physio': 0},
            'nineGrid': [
              {'id': 'g0', 'kind': 'knowledge', 'diceFace': 6, 'title': '另有他因削弱', 'subtitle': '5m攻克', 'badge': '弹药 15'},
            ],
            'framework': {'wakeQuizEnabled': true, 'liveDropGraceSec': 15, 'fiveMinBoutSec': 300},
          };
        }
        return null;
      },
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: V6CommandPage(channel: ProactiveChannel(), initialTab: V6CommandTab.nineGridAndAppeal),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    await tester.tap(find.byKey(const ValueKey('v6-nine-grid-roll-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.byKey(const ValueKey('v6-reroll-scalpel-btn')), findsOneWidget);
    expect(find.textContaining('变更要素预测结果'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('v6-reroll-scalpel-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    expect(rollCalls.length, 2);
    expect(rollCalls.last?['keepTileId'], 'g0');
    expect(find.textContaining('同构联想'), findsOneWidget);
  });

  testWidgets('原资料学习流：60s 微卡先被敷衍拦回弹窗不关，真思考后过关入库', (tester) async {
    final submitAnswers = <String>[];

    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      messenger,
      (call) async {
        if (call.method == 'v6LiveSignals') {
          return <String, Object?>{'v': 1, 'liveOnline': false};
        }
        if (call.method == 'v6Op') {
          final args = (call.arguments as Map?)?.cast<String, dynamic>() ?? const {};
          final action = '${args['action'] ?? ''}';
          if (action == 'study_draw') {
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'energyTier': 'L2',
              'card': {
                'id': 'sc-widget-1',
                'title': '混合增长率偏大方向',
                'cardKind': 'perturb',
                'clue': '混合增长率一定偏向基期量较大的一方',
                'prompt': '如果两期基期量颠倒，增速会往哪一侧偏？',
                'timeLimitSec': 60,
              },
            };
          }
          if (action == 'study_submit') {
            final ans = '${args['answer'] ?? ''}';
            submitAnswers.add(ans);
            if (ans == '对对对') {
              return <String, Object?>{
                'v': 1,
                'ok': false,
                'rejected': true,
                'code': 'perfunctory_phrase',
                'error': '拒收敷衍词',
                'hint': '写出具体因为什么偏向哪边',
              };
            }
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'passed': true,
              'memoryIncrement': '【记忆增量·变更要素】混合增长率偏大方向 -> 因为基期权重更大所以结果偏向基期较大的一边',
              'message': '✓ 过关',
            };
          }
          return <String, Object?>{
            'v': 1,
            'ok': true,
            'windowMode': {'label': '桌前护城河窗'},
            'telemetry': {
              'total': 12,
              'active': 10,
              'dedupeRate72h': 99,
              'bySource': {'gemini': 4, 'quiz': 4, 'obsidian': 2},
            },
            'studyStats': {
              'total': 3,
              'active': 3,
              'due': 2,
              'mastered': 0,
              'misconceptionsCount': 1,
            },
            'recentMisconceptions': [
              {'title': '混合增长率', 'reason': '拒收敷衍词'},
            ],
            'appeals': {'day': '2026-11-28', 'total': 0, 'physio': 0},
            'nineGrid': const <Object?>[],
            'framework': <String, Object?>{},
            'cadence': {'active': false},
          };
        }
        return null;
      },
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: V6CommandPage(channel: ProactiveChannel(), initialTab: V6CommandTab.poolAndBus),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    final verticalScrollable = find.byWidgetPredicate(
      (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
    );
    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('v6-study-pipeline-card')),
      220,
      scrollable: verticalScrollable.first,
    );
    expect(find.byKey(const ValueKey('v6-study-pipeline-card')), findsOneWidget);
    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('v6-study-draw-btn')),
      180,
      scrollable: verticalScrollable.first,
    );
    await tester.ensureVisible(find.byKey(const ValueKey('v6-study-draw-btn')));
    await tester.pump();
    await tester.tap(find.byKey(const ValueKey('v6-study-draw-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(find.byKey(const ValueKey('v6-study-timer-text')), findsOneWidget);
    await tester.enterText(find.byKey(const ValueKey('v6-study-answer-input')), '对对对');
    await tester.tap(find.byKey(const ValueKey('v6-study-submit-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.byKey(const ValueKey('v6-study-reject-text')), findsOneWidget);
    expect(find.byKey(const ValueKey('v6-study-answer-input')), findsOneWidget);

    await tester.enterText(
      find.byKey(const ValueKey('v6-study-answer-input')),
      '因为基期权重更大所以结果偏向基期较大的一边',
    );
    await tester.tap(find.byKey(const ValueKey('v6-study-submit-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(submitAnswers, ['对对对', '因为基期权重更大所以结果偏向基期较大的一边']);
    expect(find.byKey(const ValueKey('v6-study-pass-text')), findsOneWidget);
    expect(find.byKey(const ValueKey('v6-study-next-btn')), findsOneWidget);

    await tester.tap(find.text('收工'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
  });

  testWidgets('V6CommandPage scheduler tab renders horizons/routines/rules and triggers CRUD + evaluate', (tester) async {
    final calledActions = <String>[];
    Map<String, Object?> buildOverview({bool completed = false, bool ruleEnabled = true}) => <String, Object?>{
          'v': 1,
          'ok': true,
          'energyTier': 'L2',
          'windowMode': {'mode': 'desk_moat', 'label': '桌前护城河窗'},
          'context': {
            'completedMicroCount': completed ? 1 : 0,
            'pendingMicroCount': completed ? 0 : 1,
          },
          'nextAction': {
            'source': 'rule',
            'title': '桌前防空转 · 自动开 5m 节拍',
            'reason': '命中桌前规则',
            'actionType': 'start_cadence',
            'actionLabel': '启动 5m 节拍',
          },
          'horizons': {
            'longCount': 1,
            'mediumCount': 1,
            'alertsCount': 1,
            'long': [{'id': 'h1', 'title': '省考上岸'}],
            'medium': [{'id': 'h2', 'title': '资料速算'}],
          },
          'dailyBlocks': [
            {'id': 'd1', 'title': '行测专项 45m', 'minutes': 45, 'done': false},
          ],
          'microRoutines': [
            {
              'id': 'rt-micro-desk-reset',
              'title': '桌前 3 分钟清场复位',
              'tier': 'micro',
              'category': '内务',
              'durationMin': 3,
              'energyMin': 'L0',
              'streak': completed ? 1 : 0,
              'doneToday': completed,
              'steps': ['清空桌面', '开防分心锁'],
              'doneStepsToday': completed ? [0, 1] : const <int>[],
              'pluginAction': {'type': 'checklist'},
            },
          ],
          'routines': [
            {
              'id': 'rt-micro-desk-reset',
              'title': '桌前 3 分钟清场复位',
              'tier': 'micro',
              'category': '内务',
              'durationMin': 3,
              'energyMin': 'L0',
              'streak': completed ? 1 : 0,
              'doneToday': completed,
              'steps': ['清空桌面', '开防分心锁'],
              'doneStepsToday': completed ? [0, 1] : const <int>[],
              'pluginAction': {'type': 'checklist'},
            },
          ],
          'longRoutines': const <Object?>[],
          'rules': [
            {
              'id': 'rule-desk-idle-kick',
              'name': '桌前防空转 · 自动开 5m 节拍',
              'trigger': 'tick',
              'priority': 80,
              'enabled': ruleEnabled,
              'matched': ruleEnabled,
              'action': {'type': 'start_cadence', 'label': '启动 5m 节拍'},
            },
          ],
          'matchedRules': ruleEnabled
              ? [
                  {'id': 'rule-desk-idle-kick', 'name': '桌前防空转 · 自动开 5m 节拍'},
                ]
              : const <Object?>[],
          'plugins': [
            {'id': 'lock', 'title': '锁与余额', 'badge': 'P4', 'statusText': '护航中', 'active': true},
            {'id': 'quiz', 'title': '题库刷题', 'badge': '10题5分', 'statusText': '可刷题', 'active': false},
            {'id': 'study', 'title': '原资料复习', 'badge': '待学 2', 'statusText': '2 张待练', 'active': true},
            {'id': 'live', 'title': 'Live 护航', 'badge': '在线', 'statusText': '真通话在线', 'active': true},
            {'id': 'plan', 'title': '三态计划', 'badge': '今日 1 块', 'statusText': '主线推进中', 'active': true},
          ],
        };

    var doneState = false;
    var ruleOn = true;

    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      messenger,
      (call) async {
        if (call.method == 'v6Op') {
          final args = Map<String, Object?>.from((call.arguments as Map?) ?? const {});
          final action = '${args['action'] ?? 'status'}';
          calledActions.add(action);
          if (action == 'scheduler_overview') {
            return buildOverview(completed: doneState, ruleEnabled: ruleOn);
          }
          if (action == 'routine_complete') {
            doneState = !doneState;
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'message': '已完成内务积木',
              'overview': buildOverview(completed: doneState, ruleEnabled: ruleOn),
            };
          }
          if (action == 'routine_upsert') {
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'overview': buildOverview(completed: doneState, ruleEnabled: ruleOn),
            };
          }
          if (action == 'rule_toggle') {
            ruleOn = args['enabled'] == true;
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'overview': buildOverview(completed: doneState, ruleEnabled: ruleOn),
            };
          }
          if (action == 'rule_evaluate') {
            return <String, Object?>{
              'v': 1,
              'ok': true,
              'matchedRules': [
                {'id': 'rule-desk-idle-kick', 'name': '桌前防空转 · 自动开 5m 节拍'},
              ],
              'rules': buildOverview(completed: doneState, ruleEnabled: ruleOn)['rules'],
            };
          }
          return <String, Object?>{
            'v': 1,
            'ok': true,
            'windowMode': {'label': '桌前护城河窗'},
            'telemetry': {'total': 16, 'active': 15, 'dedupeRate72h': 98},
            'appeals': {'day': '2026-11-28', 'total': 0, 'physio': 0},
            'nineGrid': const <Object?>[],
            'framework': <String, Object?>{},
            'cadence': {'active': false},
          };
        }
        if (call.method == 'v6LiveSignals') {
          return <String, Object?>{'liveOnline': true};
        }
        return null;
      },
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildDarkTheme(),
        home: V6CommandPage(channel: ProactiveChannel(), initialTab: V6CommandTab.scheduler),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));

    expect(find.byKey(const ValueKey('v6-scheduler-now-card')), findsOneWidget);
    expect(find.byKey(const ValueKey('v6-scheduler-horizons-card')), findsOneWidget);
    final verticalScrollable = find.byWidgetPredicate(
      (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
    );

    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('v6-routine-complete-rt-micro-desk-reset')),
      180,
      scrollable: verticalScrollable.first,
    );
    await tester.ensureVisible(find.byKey(const ValueKey('v6-routine-complete-rt-micro-desk-reset')));
    await tester.pump();
    await tester.tap(find.byKey(const ValueKey('v6-routine-complete-rt-micro-desk-reset')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(calledActions.contains('routine_complete'), isTrue);

    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('v6-scheduler-add-routine-btn')),
      180,
      scrollable: verticalScrollable.first,
    );
    await tester.ensureVisible(find.byKey(const ValueKey('v6-scheduler-add-routine-btn')));
    await tester.pump();
    await tester.tap(find.byKey(const ValueKey('v6-scheduler-add-routine-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 200));
    await tester.enterText(find.byKey(const ValueKey('v6-routine-title-input')), '午后清桌喝水复位');
    await tester.tap(find.byKey(const ValueKey('v6-routine-save-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 700));
    expect(calledActions.contains('routine_upsert'), isTrue);

    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('v6-scheduler-rules-card')),
      220,
      scrollable: verticalScrollable.first,
    );
    expect(find.byKey(const ValueKey('v6-scheduler-rules-card')), findsOneWidget);

    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('v6-rule-toggle-rule-desk-idle-kick')),
      160,
      scrollable: verticalScrollable.first,
    );
    await tester.ensureVisible(find.byKey(const ValueKey('v6-rule-toggle-rule-desk-idle-kick')));
    await tester.pump();
    await tester.tap(find.byKey(const ValueKey('v6-rule-toggle-rule-desk-idle-kick')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(calledActions.contains('rule_toggle'), isTrue);

    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('v6-scheduler-eval-rules-btn')),
      160,
      scrollable: verticalScrollable.first,
    );
    await tester.ensureVisible(find.byKey(const ValueKey('v6-scheduler-eval-rules-btn')));
    await tester.pump();
    await tester.tap(find.byKey(const ValueKey('v6-scheduler-eval-rules-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(calledActions.contains('rule_evaluate'), isTrue);
  });
}
