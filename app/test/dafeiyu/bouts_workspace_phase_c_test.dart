import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:dsh_app/dafeiyu/ui/bouts_workspace_page.dart';
import 'package:dsh_app/dafeiyu/ui/strategy_horizons_page.dart';
import 'package:dsh_app/ui/theme/theme.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const proactiveChannel = MethodChannel('dsh/proactive');
  const loopChannel = MethodChannel('dsh/loop');
  final List<Map<String, Object?>> toolkitCalls = [];
  String currentEnergy = 'normal';

  setUp(() {
    toolkitCalls.clear();
    currentEnergy = 'normal';
    SharedPreferences.setMockInitialValues({});
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      proactiveChannel,
      (call) async {
        switch (call.method) {
          case 'todayStatus':
            return <String, Object?>{
              'v': 1,
              'tasks': const <Object>[],
              'horizons': const {'long': <Object>[], 'medium': <Object>[]},
            };
          case 'boutsStatus':
            return const <String, Object?>{'ok': true, 'queue': <Object>[]};
          case 'clockList':
            return const <Object>[];
          case 'sealsOp':
            return const <String, Object?>{'ok': true, 'seals': <Object>[]};
          case 'invincibleStatus':
            return const <String, Object?>{'ok': true, 'invincibleEnabled': false};
          case 'dagOp':
            return const <String, Object?>{'ok': true, 'board': {'tasks': <Object>[], 'runState': <String, Object?>{}}};
          case 'selfOsOp':
            return const <String, Object?>{'ok': true, 'selfOs': {'lifeRiskDesk': {'risks': <Object>[]}}};
          case 'ebbinghausOp':
            return const <String, Object?>{'ok': true, 'dueNowCount': 0};
          case 'vaultHealth':
            return const <String, Object?>{'mounted': true, 'pendingOutbox': 0};
          case 'horizonsOp':
            return const <String, Object?>{'ok': true, 'horizons': {'long': <Object>[], 'medium': <Object>[]}};
          case 'v6Op':
            return const <String, Object?>{'ok': true};
          case 'toolkitOp':
            final args = call.arguments is Map ? Map<String, Object?>.from(call.arguments as Map) : const <String, Object?>{};
            toolkitCalls.add(args);
            if (args['action'] == 'energy_level' && args['energyLevel'] != null) {
              currentEnergy = '${args['energyLevel']}';
            }
            return <String, Object?>{
              'ok': true,
              'energyLevel': currentEnergy,
              'proactiveQueue': const <Object>[],
            };
          default:
            return const <String, Object?>{'ok': true};
        }
      },
    );
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      loopChannel,
      (call) async => call.method == 'installedApps' ? const <Object>[] : null,
    );
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(proactiveChannel, null);
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(loopChannel, null);
  });

  testWidgets('Energy selector switches to low energy via toolkitOp and shows banner', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildLightTheme(),
        home: const BoutsWorkspacePage(asTab: true),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.byKey(const ValueKey('today-energy-selector')), findsOneWidget);
    await tester.ensureVisible(find.byKey(const ValueKey('today-energy-low')));
    await tester.tap(find.byKey(const ValueKey('today-energy-low')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(
      toolkitCalls.any((c) => c['action'] == 'energy_level' && c['energyLevel'] == 'low'),
      isTrue,
    );
    expect(find.textContaining('残血低电量'), findsOneWidget);
  });

  testWidgets('Default standard density shows all 8 standalone pages and opens StrategyHorizonsPage', (tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildLightTheme(),
        home: const BoutsWorkspacePage(asTab: true),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    final scroller = find.byType(Scrollable).first;
    for (final k in const [
      'today-entry-company-war-room',
      'today-entry-horizons',
      'today-tile-plan',
      'today-entry-analytics',
      'today-entry-journal-capture',
      'today-entry-self-os-cabinet',
      'today-entry-locks-bank',
      'today-entry-bridge-health',
    ]) {
      await tester.scrollUntilVisible(find.byKey(ValueKey(k)), 220, scrollable: scroller);
      await tester.pump();
      expect(find.byKey(ValueKey(k)), findsOneWidget, reason: 'Missing standalone entry $k');
    }

    await tester.scrollUntilVisible(find.byKey(const ValueKey('today-entry-horizons')), -220, scrollable: scroller);
    await tester.ensureVisible(find.byKey(const ValueKey('today-entry-horizons')));
    await tester.pump();
    await tester.tap(find.byKey(const ValueKey('today-entry-horizons')));
    await tester.pumpAndSettle(const Duration(milliseconds: 350));
    expect(find.byType(StrategyHorizonsPage), findsOneWidget);
  });

  testWidgets('Density selector toggles minimal (4 core) and full (extra direct chips)', (tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildLightTheme(),
        home: const BoutsWorkspacePage(asTab: true),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    final densityPill = find.byKey(const ValueKey('today-density-selector'));
    await tester.ensureVisible(densityPill);
    await tester.pump();
    await tester.tap(find.descendant(of: densityPill, matching: find.text('极简')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));

    expect(find.byKey(const ValueKey('today-entry-company-war-room')), findsOneWidget);
    expect(find.byKey(const ValueKey('today-entry-horizons')), findsOneWidget);
    expect(find.byKey(const ValueKey('today-tile-plan')), findsOneWidget);
    expect(find.byKey(const ValueKey('today-entry-analytics')), findsOneWidget);
    expect(find.byKey(const ValueKey('today-entry-locks-bank')), findsNothing);
    expect(find.byKey(const ValueKey('today-entry-bridge-health')), findsNothing);

    await tester.ensureVisible(densityPill);
    await tester.pump();
    await tester.tap(find.descendant(of: densityPill, matching: find.text('全能')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));

    await tester.scrollUntilVisible(find.byKey(const ValueKey('today-entry-bank-direct')), 220, scrollable: find.byType(Scrollable).first);
    await tester.pump();
    expect(find.byKey(const ValueKey('today-entry-bank-direct')), findsOneWidget);
    expect(find.byKey(const ValueKey('today-entry-health-direct')), findsOneWidget);
  });
}
