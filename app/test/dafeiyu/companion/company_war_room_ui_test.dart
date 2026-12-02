import 'package:dsh_app/dafeiyu/channels/proactive_state.dart';
import 'package:dsh_app/dafeiyu/ui/company_war_room_page.dart';
import 'package:dsh_app/dafeiyu/ui/self_os_cabinet_page.dart';
import 'package:dsh_app/dafeiyu/ui/widgets/editorial_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../phone/harness.dart';

class _FakeCompanyChannel extends ProactiveChannel {
  final List<Map<String, Object?>> companyCalls = [];
  final List<Map<String, Object?>> dagCalls = [];
  final List<Map<String, Object?>> selfOsCalls = [];
  final List<Map<String, Object?>> jitCalls = [];
  final List<String> invincibleCalls = [];

  Map<String, dynamic> _invincibleState = {
    'ok': true,
    'invincibleEnabled': false,
    'delayUnlockMinutes': 15,
    'challengePhrase': '我确认放弃当前护盾并承担后果',
    'deviceAdminActive': false,
    'pendingUnlockId': null,
    'pendingUnlockTarget': null,
    'pendingUnlockReason': '',
    'pendingReady': false,
    'pendingRemainingSec': 0,
    'clockSkewPenalties': 0,
  };

  @override
  Future<Map<String, dynamic>?> invincibleStatus() async => _invincibleState;

  @override
  Future<Map<String, dynamic>?> setInvincibleArmed({int delayMinutes = 15}) async {
    invincibleCalls.add('arm:$delayMinutes');
    _invincibleState = {
      ..._invincibleState,
      'ok': true,
      'invincibleEnabled': true,
      'delayUnlockMinutes': delayMinutes,
      'pendingUnlockId': null,
    };
    return _invincibleState;
  }

  @override
  Future<Map<String, dynamic>?> requestDelayedUnlock({
    required String target,
    required String reason,
    required String phrase,
  }) async {
    invincibleCalls.add('request:$target');
    if (reason.trim().length < 6) {
      return {'ok': false, 'message': '请写至少 6 个字的真实理由'};
    }
    if (phrase.trim() != _invincibleState['challengePhrase']) {
      return {'ok': false, 'message': '承诺口令不匹配'};
    }
    _invincibleState = {
      ..._invincibleState,
      'ok': true,
      'pendingUnlockId': 'du-1',
      'pendingUnlockTarget': target,
      'pendingUnlockReason': reason.trim(),
      'pendingReady': false,
      'pendingRemainingSec': (_invincibleState['delayUnlockMinutes'] as int) * 60,
      'message': '已提交延迟解锁申请',
    };
    return _invincibleState;
  }

  @override
  Future<Map<String, dynamic>?> cancelDelayedUnlock() async {
    invincibleCalls.add('cancel');
    _invincibleState = {
      ..._invincibleState,
      'ok': true,
      'pendingUnlockId': null,
      'pendingUnlockTarget': null,
      'pendingUnlockReason': '',
      'pendingReady': false,
      'pendingRemainingSec': 0,
      'message': '已撤销延迟解锁申请',
    };
    return _invincibleState;
  }

  @override
  Future<Map<String, dynamic>?> horizonsOp([Map<String, Object?>? body]) async => {
        'ok': true,
        'horizons': {'long': const [], 'medium': const []},
      };

  @override
  Future<Map<String, dynamic>?> jitLeaseOp([Map<String, Object?>? body]) async {
    if (body != null) jitCalls.add(body);
    return {
      'ok': true,
      'brick': {'invincibleBrick': true},
      'rewardPool': {'balanceMinutes': 35},
    };
  }

  @override
  Future<Map<String, dynamic>?> dagOp([Map<String, Object?>? body]) async {
    if (body != null) dagCalls.add(body);
    return {
      'ok': true,
      'board': {
        'today': '2026-12-02',
        'folders': [
          {'id': 'f-main', 'name': '2026 省考上岸', 'archived': false, 'track': 'primary'},
        ],
        'tasks': [
          {
            'id': 't-1',
            'folderId': 'f-main',
            'title': '资料分析速算定界',
            'status': 'ready',
            'hillPhase': 'uphill',
            'leaseMinutes': 20,
            'rewardMinutes': 15,
            'allowApps': ['com.fenbi.android.servant'],
            'unlocksCount': 1,
          },
          {
            'id': 't-2',
            'folderId': 'f-main',
            'title': '错题本二刷归档',
            'status': 'waiting',
            'revealLocked': true,
            'hillPhase': 'downhill',
            'leaseMinutes': 25,
            'rewardMinutes': 20,
          },
        ],
        'edges': [
          ['t-1', 't-2'],
        ],
        'runState': {
          'activeTaskId': 't-1',
          'allowApps': ['com.fenbi.android.servant'],
          'leaseUntilMs': DateTime.now().add(const Duration(minutes: 12)).millisecondsSinceEpoch,
        },
        'inspirations': [
          {'id': 'ins-1', 'text': '核对准考证打印日期', 'status': 'pending'},
        ],
      },
    };
  }

  @override
  Future<Map<String, dynamic>?> selfOsOp([Map<String, Object?>? body]) async {
    if (body != null) selfOsCalls.add(body);
    return {
      'ok': true,
      'radarCatalog': [
        {'id': 'rad-1', 'title': '母亲城乡居民医保缴费核查', 'defaultLossYuan': 30000},
      ],
      'selfOs': {
        'workspaceConfig': {'preset': 'cabinet', 'disabledFeatures': const <String>[]},
        'importantDays': [
          {'id': 'd-1', 'title': '省考笔试', 'date': '2026-12-20'},
        ],
        'practice': {
          'domains': [
            {'id': 'dom-1', 'name': '行测主干'},
          ],
          'problems': const [],
          'solutions': const [],
        },
        'lifeRiskDesk': {
          'risks': [
            {'id': 'r-1', 'title': '母亲社保断缴核查', 'estimatedLossYuan': 30000, 'notes': '三步核查模板'},
          ],
        },
        'habits': const [],
        'prepChecklists': const [],
        'journal': const [],
        'metrics': const [],
        'achievements': [
          {'date': '2026-12-01', 'title': '完成模块一复盘'},
        ],
      },
    };
  }

  @override
  Future<Map<String, dynamic>?> companyOp([Map<String, Object?>? body]) async {
    if (body != null) companyCalls.add(body);
    return {
      'ok': true,
      'watchdogAlert': '',
      'botBoard': [
        {
          'id': 'fish-dispatch',
          'name': '鱼丸 · PMO调度',
          'state': 'working',
          'summary': '正在看守单轨推进胶囊与杂念中转匣',
        },
        {
          'id': 'fish-verifier',
          'name': '鲸澜 · QA验收',
          'state': 'needs_you',
          'summary': '主航道占比需持续监测，请勿用杂题充数',
        },
      ],
      'pnl7d': {
        'rows': [
          {'day': '2026-12-01', 'primaryMin': 90, 'secondaryBdMin': 20, 'leakageMin': 10},
          {'day': '2026-12-02', 'primaryMin': 60, 'secondaryBdMin': 10, 'leakageMin': 0},
        ],
        'totals': {'mainlineSharePct': 78, 'primaryMin': 150, 'verifiedDone': 3, 'spentNotVerifiedMin': 15},
        'cfoWarning': '',
      },
      'drift': {'drifting': false, 'reason': '航向稳定'},
      'campaigns': [
        {
          'folderId': 'f-main',
          'title': '2026 省考上岸',
          'hillPos': 42,
          'hillLabel': '上坡破盲区',
          'doneCount': 1,
          'totalCount': 3,
          'spentMinutes': 150,
          'appetiteMinutes': 600,
          'circuitStatus': 'running',
        },
      ],
      'policy': {
        'dailyFloorMinutes': 60,
        'popupCooldownMinutes': 25,
        'adaptiveMode': 'standard',
        'pendingT1Relaxations': const [],
        'mutationLog': [
          {'id': 'mut-1', 'actor': 'two_fish', 'reason': '常规守护基线', 'rolledBack': false, 'at': 1700000000000},
        ],
        'skills': [
          {
            'id': 'skill-cold-verifier',
            'name': '冷静反事实盘问官',
            'summary': '遇交付申请固定追问 1-2 个反事实细节。',
            'status': 'active',
            'pinned': true,
            'locked': false,
            'currentRev': 2,
            'revisions': [
              {'rev': 1, 'summary': '初版盘问口径', 'at': 1700000000000, 'by': 'system'},
              {'rev': 2, 'summary': '遇交付申请固定追问 1-2 个反事实细节。', 'at': 1700000060000, 'by': 'user'},
            ],
          },
        ],
      },
    };
  }
}

void main() {
  testWidgets('CompanyWarRoomPage uses white paper system and supports Invincible Shield + Blocker-App delayed unlock', (tester) async {
    final ch = _FakeCompanyChannel();
    await pumpPhone(tester, CompanyWarRoomPage(channel: ch));
    await settlePhone(tester);

    expect(EditorialTokens.bg, const Color(0xFFF7F6F2));
    expect(EditorialTokens.bg.computeLuminance(), greaterThan(0.85));
    expect(find.byKey(const ValueKey('invincible-shield-card')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('invincible-arm-btn')));
    await settlePhone(tester);
    expect(ch.invincibleCalls, contains('arm:15'));
    expect(find.byKey(const ValueKey('invincible-request-unlock-btn')), findsOneWidget);

    // 验证 Mindful Invincible 硬锁已与近变砖底态开关互锁：禁止绕过直关变砖底态
    await tester.tap(find.byType(Switch).first);
    await settlePhone(tester);
    expect(
      ch.jitCalls.any((c) => c['action'] == 'toggle_brick' && c['enabled'] == false),
      isFalse,
    );

    await tester.tap(find.byKey(const ValueKey('invincible-request-unlock-btn')));
    await settlePhone(tester);
    await tester.enterText(find.byKey(const ValueKey('delayed-unlock-reason-field')), '需要出门办理实名制政务材料');
    await tester.enterText(find.byKey(const ValueKey('delayed-unlock-phrase-field')), '我确认放弃当前护盾并承担后果');
    await tester.tap(find.byKey(const ValueKey('delayed-unlock-submit-btn')));
    await settlePhone(tester);

    expect(ch.invincibleCalls, contains('request:invincible_off'));
    expect(find.byKey(const ValueKey('invincible-cancel-unlock-btn')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('invincible-cancel-unlock-btn')));
    await settlePhone(tester);
    expect(ch.invincibleCalls, contains('cancel'));
    expect(find.byKey(const ValueKey('invincible-request-unlock-btn')), findsOneWidget);
  });

  testWidgets('CompanyWarRoomPage renders MengTo glass dashboard, DAG rail, Shushi dock, and PiBot Agent Inspector', (tester) async {
    final ch = _FakeCompanyChannel();
    await pumpPhone(tester, CompanyWarRoomPage(channel: ch));
    await settlePhone(tester);

    expect(find.text('公司调度台'), findsOneWidget);
    expect(find.text('鱼丸 · PMO调度'), findsOneWidget);
    expect(find.text('鲸澜 · QA验收'), findsOneWidget);
    expect(find.text('CFO 时间损益 · 7D P&L'), findsOneWidget);
    expect(find.text('Shape Up · 战役山丘'), findsOneWidget);
    expect(find.text('资料分析速算定界'), findsWidgets);
    expect(find.text('错题本二刷归档'), findsOneWidget);
    expect(find.text('交货验收'), findsOneWidget);

    await tester.tap(find.text('鲸澜 · QA验收'));
    await settlePhone(tester);
    expect(find.text('PIBOT // AGENT INSPECTOR'), findsOneWidget);
    expect(find.text('PiBot 技能 & 审计'), findsOneWidget);
    Navigator.of(tester.element(find.text('PIBOT // AGENT INSPECTOR'))).pop();
    await settlePhone(tester);

    // 验证 Gemini 拆解词一键复制、+ 单步入轨、顶栏一键做减法预设
    await tester.ensureVisible(find.byKey(const ValueKey('warroom-copy-gemini-prompt-btn')));
    await tester.tap(find.byKey(const ValueKey('warroom-copy-gemini-prompt-btn')));
    await settlePhone(tester);

    await tester.ensureVisible(find.byKey(const ValueKey('warroom-quick-add-step-btn')));
    await tester.tap(find.byKey(const ValueKey('warroom-quick-add-step-btn')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const ValueKey('quick-add-task-title-field')), '给社区社保窗口打核对电话');
    await tester.tap(find.byKey(const ValueKey('quick-add-task-submit-btn')));
    await tester.pumpAndSettle();
    expect(
      ch.dagCalls.any((c) => c['action'] == 'upsert_task' && c['title'] == '给社区社保窗口打核对电话'),
      isTrue,
    );

    await tester.tap(find.byKey(const ValueKey('warroom-preset-menu')));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('极简执行态'));
    await tester.pumpAndSettle();
    expect(
      ch.selfOsCalls.any((c) => c['action'] == 'workspace_config' && c['preset'] == 'minimal'),
      isTrue,
    );
  });

  testWidgets('SelfOsCabinetPage exposes Policy Safety Envelope and PiBot Skill revise/rollback lifecycle actions', (tester) async {
    final ch = _FakeCompanyChannel();
    await pumpPhone(tester, SelfOsCabinetPage(channel: ch));
    await settlePhone(tester);

    expect(find.text('完整内阁'), findsOneWidget);

    final tabFinder = find.text('PiBot 技能');
    await tester.ensureVisible(tabFinder);
    await tester.tap(tabFinder);
    await tester.pumpAndSettle();

    expect(find.text('安全包络线 & 72h 审计'), findsOneWidget);
    expect(find.text('冷静反事实盘问官'), findsOneWidget);
    expect(find.text('v2'), findsOneWidget);

    final reviseBtn = find.text('修订').first;
    await tester.ensureVisible(reviseBtn);
    await tester.tap(reviseBtn);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).last, '补充：必须核实具体时间与金额');
    await tester.tap(find.text('生成新版本'));
    await tester.pumpAndSettle();
    expect(
      ch.companyCalls.any((c) => c['action'] == 'skills_manage' && c['skillAction'] == 'revise'),
      isTrue,
    );

    final historyBtn = find.text('版本/回滚').first;
    await tester.ensureVisible(historyBtn);
    await tester.tap(historyBtn);
    await tester.pumpAndSettle();
    expect(find.text('PIBOT SKILL // REVISIONS'), findsOneWidget);
    await tester.tap(find.text('回滚至此版').first);
    await tester.pumpAndSettle();
    expect(
      ch.companyCalls.any(
        (c) => c['action'] == 'skills_manage' && c['skillAction'] == 'rollback' && c['targetRev'] == 1,
      ),
      isTrue,
    );
  });
}
