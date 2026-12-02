import 'package:dsh_app/dafeiyu/channels/proactive_state.dart';
import 'package:dsh_app/dafeiyu/ui/journal_capture_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeJournalChannel extends ProactiveChannel {
  final List<Map<String, Object?>> captureCalls = [];
  final List<Map<String, Object?>> ebbinghausCalls = [];
  bool offlineMode = false;
  int offlineQueued = 0;

  @override
  Future<Map<String, dynamic>?> vaultHealth() async => {
        'mounted': false,
        'path': '/sdcard/Documents/obsidian/test/大肥鱼',
        'error': '测试环境未挂载外部存储',
        'pendingOutbox': offlineQueued,
      };

  @override
  Future<Map<String, dynamic>?> captureOp([Map<String, Object?>? body]) async {
    if (body != null) captureCalls.add(body);
    if (offlineMode) return null;
    return {
      'ok': true,
      'day': '2026-12-02',
      'metrics': {'day': '2026-12-02', 'energy': 4, 'sleep': 3, 'mood': 4, 'focus': 5},
      'items': [
        {'id': 'cap-1', 'kind': 'chronicle', 'text': '晨起完成行测 15 题', 'day': '2026-12-02'},
      ],
      'vaultHealth': {
        'mounted': false,
        'path': '/sdcard/Documents/obsidian/test/大肥鱼',
        'error': '测试环境未挂载外部存储',
      },
    };
  }

  @override
  Future<Map<String, dynamic>?> ebbinghausOp([Map<String, Object?>? body]) async {
    if (body != null) ebbinghausCalls.add(body);
    return {
      'ok': true,
      'dueNowCount': 1,
      'tagCounts': {'申论': 1, '薄弱': 1},
      'dueQueue': [
        {
          'id': 'eb-1',
          'title': '依法行政三项制度',
          'content': '公示、全过程记录、法制审核',
          'stageLabel': '20分',
          'isWeak': true,
        },
      ],
      'items': [
        {
          'id': 'eb-1',
          'title': '依法行政三项制度',
          'content': '公示、全过程记录、法制审核',
          'stageLabel': '20分',
          'isWeak': true,
        },
      ],
    };
  }

  @override
  Future<Map<String, dynamic>?> enqueueOfflineCapture({
    required String kind,
    required String text,
    List<String> tags = const [],
  }) async {
    offlineQueued += 1;
    return {'ok': true, 'pendingOutbox': offlineQueued, 'obsidianWritten': false};
  }
}

void main() {
  testWidgets('JournalCapturePage renders vault banner, 3s metrics, capture bar, Ebbinghaus 4-state & tag pills', (tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.0;
    addTearDown(tester.view.reset);
    final ch = _FakeJournalChannel();
    await tester.pumpWidget(MaterialApp(home: JournalCapturePage(channel: ch)));
    await tester.pumpAndSettle();

    expect(find.byKey(const ValueKey('journal-vault-health-card')), findsOneWidget);
    expect(find.byKey(const ValueKey('journal-metrics-card')), findsOneWidget);
    expect(find.byKey(const ValueKey('journal-capture-bar')), findsOneWidget);

    await tester.ensureVisible(find.byKey(const ValueKey('journal-ebbinghaus-card')));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('journal-ebbinghaus-card')), findsOneWidget);
    expect(find.text('依法行政三项制度'), findsWidgets);

    await tester.ensureVisible(find.text('记得'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('记得'));
    await tester.pumpAndSettle();
    expect(ch.ebbinghausCalls.any((c) => c['action'] == 'review' && c['feedback'] == 'remembered'), isTrue);

    await tester.ensureVisible(find.text('薄弱 (1)'));
    await tester.pumpAndSettle();
    expect(find.text('薄弱 (1)'), findsOneWidget);

    ch.offlineMode = true;
    await tester.ensureVisible(find.byKey(const ValueKey('journal-capture-input')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('journal-capture-input')), '离线验证记录');
    await tester.ensureVisible(find.byKey(const ValueKey('journal-capture-submit')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('journal-capture-submit')));
    await tester.pumpAndSettle();
    expect(ch.offlineQueued, 1);
  });
}
