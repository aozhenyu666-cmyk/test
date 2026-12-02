part of 'plan_modality_page.dart';

extension _PlanModalityPrepare on _PlanModalityPageState {
  Widget _buildVerifyModalStatusCard(ThemeData theme, DshColors colors) {
    final state = _verifyLockArmedState();
    final armed = state.armed;
    final draftBlocks = _planModal?['draftBlocks'] is List
        ? _mapList(_planModal!['draftBlocks'])
        : const <Map<String, dynamic>>[];

    return GlassSurface(
      key: const ValueKey('plan-modal-status-card'),
      tier: GlassTier.card,
      borderRadius: AppShape.radiusLg,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Icon(
                  armed ? AppIcons.lockActive : AppIcons.warning,
                  size: 18,
                  color: armed ? colors.success : colors.warning,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    armed ? '今日验收锁已武装（${state.count} 块）' : '今日尚未建计划 · 验收锁未激活',
                    key: const ValueKey('plan-verify-lock-badge'),
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: armed ? colors.success : colors.danger,
                    ),
                  ),
                ),
                StatusChip(
                  tone: armed ? StatusTone.ok : StatusTone.warn,
                  label: armed ? '已武装' : '未激活',
                ),
              ],
            ),
            if (!armed && draftBlocks.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(
                '待确认草案：${draftBlocks.take(3).map((b) => '${b['title'] ?? ''}').where((s) => s.isNotEmpty).join(' · ')}',
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
              ),
            ],
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.icon(
                  key: const ValueKey('plan-negotiate-modal-btn'),
                  onPressed: _busy ? null : () => unawaited(_negotiatePlanModalLock()),
                  icon: const Icon(AppIcons.chat, size: 16),
                  label: const Text('立即沟通构建今日计划'),
                ),
                FilledButton.tonalIcon(
                  key: const ValueKey('plan-confirm-modal-btn'),
                  onPressed: _busy ? null : () => unawaited(_confirmPlanModalLock()),
                  icon: const Icon(AppIcons.verified, size: 16),
                  label: const Text('一键确认草案激活验收锁'),
                ),
                OutlinedButton.icon(
                  key: const ValueKey('plan-sync-morning-brief-btn'),
                  onPressed: _busy
                      ? null
                      : () async {
                          final res = await _channel.toolkitOp({'action': 'morning_boot_brief', 'applyToDag': true});
                          if (!mounted) return;
                          await _refresh(silent: true);
                          if (mounted) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: Text(
                                  res != null && res['ok'] == true
                                      ? '✓ 已同步双鱼晨间简报到今日主线：${res['headline'] ?? ''}'
                                      : '同步失败：${res?['error'] ?? '引擎未就绪'}',
                                ),
                              ),
                            );
                          }
                        },
                  icon: const Icon(Icons.auto_fix_high, size: 16),
                  label: const Text('同步双鱼晨间简报并排入主线', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                ),
              ],
            ),
            const SizedBox(height: 12),
            const Divider(height: 1),
            const SizedBox(height: 10),
            () {
              final um = _unifiedMode;
              final presetRaw = '${um['preset'] ?? 'plan_live_strict'}';
              final preset = const ['rest_l0', 'plan_verify', 'plan_live_strict'].contains(presetRaw)
                  ? presetRaw
                  : 'plan_live_strict';
              final liveOn = um['liveOnline'] == true;
              final droppedToText = um['liveDroppedToText'] == true;
              final summary = '${um['interactionSummary'] ?? '三档一体联动：计划模态 / 验收锁 / Gemini Live 长连'}';
              return Column(
                key: const ValueKey('plan-unified-live-bar'),
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SegmentedPill<String>(
                    selected: preset,
                    segments: const [
                      PillSegment('rest_l0', '🟢 休息'),
                      PillSegment('plan_verify', '🟡 计划验收'),
                      PillSegment('plan_live_strict', '🔴 计划×Live长连'),
                    ],
                    onChanged: (p) {
                      if (!_busy) unawaited(_setModalityPreset(p));
                    },
                  ),
                  const SizedBox(height: 6),
                  Text(
                    summary,
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: droppedToText ? colors.danger : (liveOn ? colors.success : colors.textTertiary),
                      fontWeight: droppedToText || liveOn ? FontWeight.w700 : FontWeight.w500,
                    ),
                  ),
                ],
              );
            }(),
          ],
        ),
      ),
    );
  }

  Widget _buildCustodyPolicyCard(ThemeData theme, DshColors colors) {
    final custody = _custody ?? const <String, dynamic>{};
    final custodyActive = custody['active'] == true;
    final autoKick = _custodyPolicy?['autoKickoffEnabled'] == true;
    final adaptiveOn = _custodyPolicy?['adaptiveSplitEnabled'] != false;
    final mandatoryModalOn = _custodyPolicy?['mandatoryPlanModalEnabled'] != false;
    final rebriefCount = _asInt(custody['rebriefCount'], 0);
    return GlassSurface(
      key: const ValueKey('plan-custody-policy-card'),
      tier: GlassTier.card,
      borderRadius: AppShape.radiusLg,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    '路径 2 托管冲刺与自动哨兵',
                    style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
                StatusChip(
                  tone: custodyActive ? StatusTone.error : (autoKick ? StatusTone.ok : StatusTone.idle),
                  label: custodyActive
                      ? '托管中（至 ${custody['untilHm'] ?? '--:--'}）'
                      : (autoKick ? '哨兵值守' : '手动'),
                ),
              ],
            ),
            if (custodyActive) ...[
              const SizedBox(height: 10),
              Container(
                key: const ValueKey('plan-custody-active-banner'),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: colors.dangerContainer.withValues(alpha: 0.45),
                  borderRadius: AppShape.radiusMd,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      '托管冲刺轨护航中：「${custody['title'] ?? '冲刺轨'}」（至 ${custody['untilHm'] ?? '--:--'}${rebriefCount > 0 ? ' · 已改签 $rebriefCount 次' : ''}）',
                      style: theme.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '托管期间不可擅自删块、清空或降级为温和放行，仅可通过下方「受控改签」填写原因重排。',
                      style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
                    ),
                    const SizedBox(height: 8),
                    Align(
                      alignment: Alignment.centerLeft,
                      child: OutlinedButton.icon(
                        key: const ValueKey('plan-custody-rebrief-btn'),
                        onPressed: _busy ? null : () => unawaited(_openRebriefCustodyDialog()),
                        icon: const Icon(AppIcons.edit, size: 15),
                        label: const Text('受控改签 (Re-brief)'),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('09:15 / 14:45 自动开局哨兵', style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                      Text(
                        '当日尚无任何验收块时，自动钉入 25m 验收块并拉入昨日未完',
                        style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Switch(
                  key: const ValueKey('plan-auto-kickoff-switch'),
                  value: autoKick,
                  onChanged: _busy ? null : (v) => unawaited(_setCustodyPolicy(autoKickoffEnabled: v)),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('打回 / 逾期自动缩块 (2×25m)', style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                      Text(
                        '验收被打回或 P3 逾期后，自动把下个大块拆成 2×25m 短块并收窄白名单${_adaptiveLog.isNotEmpty ? ' · 今日已触发 ${_adaptiveLog.length} 次' : ''}',
                        style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Switch(
                  key: const ValueKey('plan-adaptive-split-switch'),
                  value: adaptiveOn,
                  onChanged: _busy ? null : (v) => unawaited(_setCustodyPolicy(adaptiveSplitEnabled: v)),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('未建计划强制计划模态拦截', style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                      Text(
                        '工作清醒时段尚未武装今日验收锁时，自动弹窗引导构建并激活验收锁',
                        style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Switch(
                  key: const ValueKey('plan-mandatory-modal-switch'),
                  value: mandatoryModalOn,
                  onChanged: _busy ? null : (v) => unawaited(_setCustodyPolicy(mandatoryPlanModalEnabled: v)),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildModalitySpecCard(ThemeData theme, DshColors colors) {
    final spec = _planModalitySpec;
    final sup = spec['supervision'] is Map
        ? Map<String, dynamic>.from(spec['supervision'] as Map)
        : const <String, dynamic>{};
    final sig = _liveSignals.isNotEmpty ? _liveSignals : sup;
    final probeTier = '${sig['probeTier'] ?? sup['probeTier'] ?? 'hardware_notif'}';
    final tierBadge = switch (probeTier) {
      'kernel_shizuku' => '🛡️ Shizuku内核实名',
      'fgs_traffic' => '📡 FGS+流量实名',
      _ => '🎙️ 硬件+通知',
    };
    final tierTone = probeTier == 'kernel_shizuku'
        ? StatusTone.ok
        : (probeTier == 'fgs_traffic' ? StatusTone.busy : StatusTone.idle);
    final mutedSuspect = sig['liveMutedOrIdleSuspect'] == true || sup['liveMutedOrIdleSuspect'] == true;
    final checkMode = '${spec['liveCheckMode'] ?? 'any_live'}';
    final verifyType = '${spec['defaultVerifyType'] ?? 'causal_text'}';
    final planGraceSec = _asInt(spec['planGraceSec'], 60);
    final liveDropGraceSec = _asInt(spec['liveDropGraceSec'], 15);
    final lunchWin = '${spec['lunchFreeWindow'] ?? '12:00-14:00'}';
    final sleepWin = '${spec['sleepCurfewWindow'] ?? '23:00-07:00'}';

    return GlassSurface(
      key: const ValueKey('plan-modality-spec-card'),
      tier: GlassTier.card,
      borderRadius: AppShape.radiusLg,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    '计划模态 · 四项硬设定总控',
                    style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
                StatusChip(
                  key: const ValueKey('plan-live-probe-tier-chip'),
                  tone: tierTone,
                  label: tierBadge,
                ),
              ],
            ),
            if (mutedSuspect) ...[
              const SizedBox(height: 8),
              Container(
                key: const ValueKey('plan-live-muted-warning'),
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                decoration: BoxDecoration(
                  color: colors.dangerContainer.withValues(alpha: 0.45),
                  borderRadius: AppShape.radiusMd,
                ),
                child: Text(
                  '⚠️ 检测到 Gemini 通知仍在但无内核占麦/流量心跳，疑似静音挂机',
                  style: theme.textTheme.bodySmall?.copyWith(color: colors.danger, fontWeight: FontWeight.w700),
                ),
              ),
            ],
            const SizedBox(height: 10),
            Text('Live 监督要求', style: theme.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w600)),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final pair in const [
                  ('any_live', '语音即可'),
                  ('visual_live', '录屏或摄像头'),
                  ('screen_share_required', '必须录屏'),
                  ('camera_required', '必须摄像头'),
                ])
                  ChoiceChip(
                    key: ValueKey('plan-spec-check-${pair.$1}'),
                    label: Text(pair.$2, style: const TextStyle(fontSize: 12)),
                    selected: checkMode == pair.$1,
                    onSelected: _busy ? null : (_) => unawaited(_savePlanModalitySpec({'liveCheckMode': pair.$1})),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            Text('默认过关硬标准', style: theme.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w600)),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final pair in const [
                  ('causal_text', '防敷衍因果交付'),
                  ('quiz_10', '锁屏刷10题'),
                  ('study_recall', '60s原资料回忆'),
                  ('live_accompany', 'Live伴随+结论'),
                ])
                  ChoiceChip(
                    key: ValueKey('plan-spec-verify-${pair.$1}'),
                    label: Text(pair.$2, style: const TextStyle(fontSize: 12)),
                    selected: verifyType == pair.$1,
                    onSelected: _busy ? null : (_) => unawaited(_savePlanModalitySpec({'defaultVerifyType': pair.$1})),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              '逾期缓冲 ${planGraceSec}s → P3严锁 · 掉麦宽限 ${liveDropGraceSec}s → P2拉回 · 午休 $lunchWin 放风 · 深夜 $sleepWin 睡锁',
              style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
            ),
          ],
        ),
      ),
    );
  }

  // --------------------------------------------------------------------------
  // 1. 准备态：精力三选一 + 四项硬设定总控 + 拉 Gemini 挑硬骨头 + 昨日未完结一键移入 + 红旗体检
  // --------------------------------------------------------------------------
  List<Widget> _buildPrepareStage(ThemeData theme, DshColors colors) {
    final unmoved = _carryoverItems.where((c) => c['moved'] != true).toList();
    return [
      GlassSurface(
        key: const ValueKey('plan-energy-card'),
        tier: GlassTier.card,
        borderRadius: AppShape.radiusLg,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(child: Text('今日精力档位', style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700))),
                  StatusChip(tone: StatusTone.busy, label: _energyLabel(_energyLevel)),
                ],
              ),
              const SizedBox(height: 8),
              SegmentedPill<String>(
                key: const ValueKey('plan-energy-pill'),
                segments: const [
                  PillSegment('low', '低电量保底'),
                  PillSegment('mid', '标准'),
                  PillSegment('high', '冲刺'),
                ],
                selected: _energyLevel,
                onChanged: (v) => unawaited(_selectEnergy(v)),
              ),
              const SizedBox(height: 8),
              Text(
                switch (_energyLevel) {
                  'low' => '建议 2 个温和保底短块（30m），保留 12:00–14:00 午休放风，先求不断档。',
                  'high' => '建议 5 个 45–60m 深水块，启用严格/验收锁闭环交付。',
                  _ => '建议 4 个 45m 标准专注块 + 12:00–14:00 午休合法放风，稳步推进主线。',
                },
                style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
              ),
              const SizedBox(height: 10),
              OutlinedButton.icon(
                key: const ValueKey('plan-apply-energy-template'),
                onPressed: () async {
                  await _rebuildByEnergy();
                  if (mounted) _mutate(() => _tab = _PlanTab.build);
                },
                icon: const Icon(AppIcons.planMode, size: 16),
                label: const Text('按当前精力生成时间盒并去构建'),
              ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 14),
      _buildModalitySpecCard(theme, colors),
      const SizedBox(height: 14),
      GlassSurface(
        tier: GlassTier.card,
        borderRadius: AppShape.radiusLg,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const OverviewGlyph(AppIcons.askAi, tint: 0, size: 42),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('拉 Gemini 挑今天 1–3 件硬骨头', style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                        const SizedBox(height: 2),
                        Text(
                          '自动打包精力档位、昨日遗留与娱乐预算（${_funBudgetMin()}m）',
                          style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              FilledButton.icon(
                key: const ValueKey('plan-gemini-hard-tasks-btn'),
                onPressed: () => unawaited(_askGeminiPickHardTasks()),
                icon: const Icon(AppIcons.askAi, size: 16),
                label: const Text('拉 Gemini 挑今天 1–3 件硬骨头'),
              ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 14),
      GlassSurface(
        key: const ValueKey('plan-carryover-card'),
        tier: GlassTier.card,
        borderRadius: AppShape.radiusLg,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(child: Text('昨日未完结 · 一键移入今日', style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700))),
                  StatusChip(tone: unmoved.isEmpty ? StatusTone.ok : StatusTone.warn, label: '待移入 ${unmoved.length}'),
                ],
              ),
              const SizedBox(height: 8),
              if (_carryoverItems.isEmpty)
                Text('暂无昨日遗留项；也可在下方随手记一条待移入任务。', style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary))
              else
                for (final item in _carryoverItems) ...[
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '${item['title']}',
                                style: theme.textTheme.bodyMedium?.copyWith(
                                  decoration: item['moved'] == true ? TextDecoration.lineThrough : null,
                                  color: item['moved'] == true ? colors.textTertiary : null,
                                ),
                              ),
                              Text(
                                '${_asInt(item['minutes'], 45)}m · ${_lockModeLabel('${item['lockMode'] ?? 'strict'}')}',
                                style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
                              ),
                            ],
                          ),
                        ),
                        if (item['moved'] == true)
                          const StatusChip(tone: StatusTone.ok, label: '已移入')
                        else
                          FilledButton.tonal(
                            key: ValueKey('carryover-move-${item['id']}'),
                            onPressed: () => unawaited(_moveCarryoverIn(item)),
                            child: const Text('一键移入'),
                          ),
                      ],
                    ),
                  ),
                ],
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _carryInputCtrl,
                      decoration: const InputDecoration(
                        hintText: '补一条昨日未完成硬任务…',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  OutlinedButton(
                    onPressed: _addCarryoverManual,
                    child: const Text('加入待选'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 14),
      _buildCustodyPolicyCard(theme, colors),
      const SizedBox(height: 14),
      GlassSurface(
        tier: GlassTier.card,
        borderRadius: AppShape.radiusLg,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('防骗与主线体检（四部认知 Skill 安检）', style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
              const SizedBox(height: 6),
              Text(
                '付款买课遇到私聊定金、或者又想手搓新工具时，直接放进来扫一遍红旗与主线对齐度。',
                style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  CapsuleChoiceChip(
                    label: '例：私聊买课 80 元',
                    selected: false,
                    onSelected: () => _mutate(() {
                      _auditInputCtrl.text = '对方让私聊微信先付定金80元买资料包，说马上涨价且不退不换，刚注册小号';
                    }),
                  ),
                  CapsuleChoiceChip(
                    label: '例：想改写软件配置',
                    selected: false,
                    onSelected: () => _mutate(() {
                      _auditInputCtrl.text = '我想暂停刷题，花一下午重写一套新脚本和UI配置提示词';
                    }),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _auditInputCtrl,
                minLines: 2,
                maxLines: 4,
                decoration: const InputDecoration(
                  labelText: '描述这笔消费/卖家特征，或你想开的新折腾计划',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _busy ? null : () => unawaited(_runSkillAudit('redflag')),
                      child: const Text('红旗防骗扫描'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton.tonal(
                      onPressed: _busy ? null : () => unawaited(_runSkillAudit('mainline')),
                      child: const Text('反沉没主线审计'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
      const SizedBox(height: 24),
    ];
  }
}
