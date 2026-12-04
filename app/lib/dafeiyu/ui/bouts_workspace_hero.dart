part of 'bouts_workspace_page.dart';

extension _BoutsWorkspaceHero on _BoutsWorkspacePageState {
  Widget _buildFocusHeroCard(DshColors colors) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final cur = _runningBout;

    if (cur != null) {
      final title = '${cur['title'] ?? cur['task'] ?? cur['protocol'] ?? '专注进行中'}';
      final strict = cur['strict'] == true || cur['mode'] == 'strict';
      final endsAt = cur['until'] as num? ?? cur['endsAt'] as num?;
      final appsRaw = cur['allow'] ?? (cur['apps'] is Map ? (cur['apps'] as Map)['allow'] : null);
      final allow = appsRaw is List ? [for (final a in appsRaw) '$a'] : const <String>[];
      final scopeLabel = '${cur['scopeLabel'] ?? ''}'.trim();
      final sealTitle = _resolveBoutSealTitle(cur);
      final ringColor = strict ? colors.danger : scheme.primary;
      final progress = _runningProgress(cur);

      return GlassSurface(
        key: const ValueKey('today-running-hero'),
        tier: GlassTier.card,
        borderRadius: AppShape.radiusLg,
        onTap: _openBoutDetail,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.center,
                children: [
                  ProgressHalo(
                    value: progress,
                    size: 46,
                    strokeWidth: 3.5,
                    color: ringColor,
                    child: Icon(AppIcons.running, size: 18, color: ringColor),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                '此刻焦距 · 进行中',
                                style: theme.textTheme.labelMedium?.copyWith(color: colors.textTertiary),
                              ),
                            ),
                            StatusChip(
                              tone: strict ? StatusTone.error : StatusTone.ok,
                              label: strict ? '严格锁' : '温和局',
                            ),
                          ],
                        ),
                        const SizedBox(height: 3),
                        Text(title, style: theme.textTheme.titleMedium, maxLines: 2, overflow: TextOverflow.ellipsis),
                        const SizedBox(height: 2),
                        Text(
                          '${_formatCountdown(endsAt)}到点 · ${allow.isEmpty ? '只放行紧急工具' : '放行 ${allow.map(_labelOf).join('、')}'}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 4),
                  Icon(AppIcons.forward, size: 18, color: colors.textTertiary),
                ],
              ),
              if (scopeLabel.isNotEmpty || sealTitle.isNotEmpty) ...[
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    if (scopeLabel.isNotEmpty)
                      StatusChip(
                        key: const ValueKey('running-bout-scope-chip'),
                        tone: StatusTone.ok,
                        label: '自动范围：$scopeLabel（免手选）',
                      ),
                    if (sealTitle.isNotEmpty)
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(AppIcons.verified, size: 14, color: colors.info),
                          const SizedBox(width: 4),
                          Flexible(
                            child: Text(
                              '本局关联验收点：$sealTitle',
                              key: const ValueKey('running-bout-seal-label'),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.bodySmall?.copyWith(color: colors.info),
                            ),
                          ),
                        ],
                      ),
                  ],
                ),
              ],
              const SizedBox(height: 12),
              Divider(height: 0.5, thickness: 0.5, color: scheme.outlineVariant.withValues(alpha: 0.45)),
              const SizedBox(height: 10),
              Text(
                '放行的 App · 点一下直接打开（点卡片看局详情）',
                style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
              ),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  for (final pkg in allow)
                    CapsuleChoiceChip(
                      icon: AppIcons.play,
                      label: _labelOf(pkg),
                      selected: true,
                      onSelected: () => unawaited(_channel.launchApp(pkg)),
                    ),
                  CapsuleChoiceChip(
                    icon: AppIcons.add,
                    label: '调整白名单',
                    selected: false,
                    onSelected: _busy ? () {} : () => unawaited(_pickRunningAllowApps(allow)),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(shape: AppShape.card),
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(builder: (_) => const BoutVoicePage()),
                    ),
                    icon: const Icon(AppIcons.voice, size: 18),
                    label: const Text('语音'),
                  ),
                  const SizedBox(width: 8),
                  OutlinedButton(
                    key: const ValueKey('today-bout-strict-toggle'),
                    style: OutlinedButton.styleFrom(shape: AppShape.card),
                    onPressed: (_busy || strict)
                        ? null
                        : () => unawaited(_upgradeToStrictWithDuration()),
                    child: Text(strict ? '严格锁中（不可降档）' : '切严格'),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton.icon(
                      style: FilledButton.styleFrom(shape: AppShape.card),
                      onPressed: _busy ? null : () => unawaited(_sendBoutCommand({'action': 'close'}, toast: '已发起收工验收')),
                      icon: const Icon(AppIcons.done, size: 18),
                      label: const Text('收工验收'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      );
    }
    return const SizedBox.shrink();
  }

  /// 板块 1：顶部双鱼 + 引擎状态 + 思考汇报台 + 定向限时通行证状态条
  Widget _buildDualFishControlBar(DshColors colors) {
    final tp = EditorialTokens.asMap(_today['targetedPass']);
    final tpActive = tp['active'] == true;
    final remMin = tpActive
        ? (((EditorialTokens.asInt(tp['untilAt'], 0) - DateTime.now().millisecondsSinceEpoch) + 59999) ~/ 60000).clamp(1, 30)
        : 0;
    final fishSessions = _fishSessions;
    final compBound = fishSessions?.sessionId != null;
    final stratBound = fishSessions?.strategistSessionId != null;
    final armed = _invincible['invincibleEnabled'] == true;

    return MengToGlassCard(
      key: const ValueKey('today-dual-fish-bar'),
      highlighted: tpActive || armed,
      accent: tpActive ? EditorialTokens.emerald : (armed ? EditorialTokens.crimson : EditorialTokens.goldBright),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              StatusPulseDot(
                color: (compBound || stratBound) ? EditorialTokens.emerald : EditorialTokens.goldBright,
                active: compBound || stratBound,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  tpActive
                      ? '🎫 定向通行证：${tp['label'] ?? tp['pkg']}（剩 ${remMin}m · 自动回锁）'
                      : '🐋 大鱼 × 🐠 小鱼双通道已隔离',
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: EditorialTokens.ink),
                ),
              ),
              MonoTag(
                text: armed ? 'INVINCIBLE ON' : (stratBound ? 'DUAL READY' : 'SETUP FISH'),
                color: armed ? EditorialTokens.crimson : EditorialTokens.goldBright,
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            '小鱼：${compBound ? '已绑独立会话' : '待点右侧新建专属对话'} · 大鱼：${stratBound ? '已绑独立会话' : '待新建专属对话'}',
            style: const TextStyle(fontSize: 13.5, color: EditorialTokens.inkMuted),
          ),
          Builder(builder: (_) {
            final vh = _vaultHealth.isNotEmpty ? _vaultHealth : EditorialTokens.asMap(_today['vaultHealth']);
            if (vh.isEmpty) return const SizedBox.shrink();
            final mountedOk = vh['mounted'] == true;
            final pendingOutbox = EditorialTokens.asInt(vh['pendingOutbox'], 0);
            return Padding(
              padding: const EdgeInsets.only(top: 6),
              child: InkWell(
                borderRadius: BorderRadius.circular(8),
                onTap: () => unawaited(JournalCapturePage.open(context, channel: _channel).then((_) => _refresh(silent: true))),
                child: Row(
                  children: [
                    MonoTag(
                      text: mountedOk ? 'OBSIDIAN L1 READY' : 'OBSIDIAN 未挂载',
                      color: mountedOk ? EditorialTokens.emerald : EditorialTokens.crimson,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        mountedOk
                            ? '主库直连 · 待同步 Outbox $pendingOutbox'
                            : '点击检查 /sdcard/Documents/obsidian/test/大肥鱼/',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12.5,
                          color: mountedOk ? EditorialTokens.inkMuted : EditorialTokens.crimson,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),
          const SizedBox(height: 10),
          Wrap(
            key: const ValueKey('today-energy-selector'),
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              const Text('此刻精力档', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: EditorialTokens.inkMuted)),
              CapsuleChoiceChip(
                key: const ValueKey('today-energy-high'),
                label: '🔥 高能',
                selected: _energyLevel == 'high',
                onSelected: _busy ? () {} : () => unawaited(_setEnergyLevel('high')),
              ),
              CapsuleChoiceChip(
                key: const ValueKey('today-energy-normal'),
                label: '⚡ 常规',
                selected: _energyLevel == 'normal',
                onSelected: _busy ? () {} : () => unawaited(_setEnergyLevel('normal')),
              ),
              CapsuleChoiceChip(
                key: const ValueKey('today-energy-low'),
                label: '🪫 残血',
                selected: _energyLevel == 'low',
                onSelected: _busy ? () {} : () => unawaited(_setEnergyLevel('low')),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            '触发节律：解锁 20m · 亮屏随机 25–40m · 娱乐 5m · 早 07:30 / 晚 21:30 总览',
            style: const TextStyle(fontSize: 12, color: EditorialTokens.inkMuted),
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              FilledButton.icon(
                key: const ValueKey('today-open-white-dialogue-btn'),
                onPressed: () => unawaited(_channel.triggerProactiveDialogue(trigger: 'manual', manual: true)),
                icon: const Icon(Icons.auto_awesome, size: 17),
                label: const Text('白纸主动页', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
              ),
              FilledButton.tonalIcon(
                key: const ValueKey('today-open-thinking-btn'),
                onPressed: () => unawaited(ThinkingBriefingPage.open(context, channel: _channel).then((_) => _refresh(silent: true))),
                icon: const Icon(Icons.forum_outlined, size: 17),
                label: const Text('思考汇报台', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
              ),
              OutlinedButton.icon(
                key: const ValueKey('today-open-fish-setup-btn'),
                onPressed: () => unawaited(
                  Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ProactivePage(channel: _channel))).then((_) => _refresh(silent: true)),
                ),
                icon: const Icon(AppIcons.chat, size: 17),
                label: Text(compBound && stratBound ? '双鱼对话' : '一键建双鱼对话', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            key: const ValueKey('today-v5-spine-actions'),
            spacing: 8,
            runSpacing: 6,
            children: [
              CapsuleChoiceChip(
                key: const ValueKey('today-v5-silence-3m'),
                label: '🔒 3m清脑黑屏',
                selected: false,
                onSelected: _busy ? () {} : () => unawaited(_startPreSilenceBlackout3m()),
              ),
              CapsuleChoiceChip(
                key: const ValueKey('today-v5-export-brief'),
                label: '📦 打包喂Gemini',
                selected: false,
                onSelected: _busy ? () {} : () => unawaited(_exportDfyBriefAndLaunchGemini()),
              ),
              CapsuleChoiceChip(
                key: const ValueKey('today-v5-import-plan'),
                label: '📥 吸入DFY_PLAN',
                selected: false,
                onSelected: _busy ? () {} : () => unawaited(_importDfyPlanFromClipboardButton()),
              ),
              CapsuleChoiceChip(
                key: const ValueKey('today-v5-hard-issue'),
                label: '🧨 投现实棘手池',
                selected: false,
                onSelected: _busy ? () {} : () => unawaited(_quickAddHardIssue()),
              ),
            ],
          ),
        ],
      ),
    );
  }

  /// 板块 2：唯一当下行动卡（不再填旧表单，只给最大字号的下一步动作与 2 分钟破冰）
  Widget _buildNowActionCard(DshColors colors) {
    final tasks = EditorialTokens.asListOfMaps(_dagBoard['tasks']);
    final runState = EditorialTokens.asMap(_dagBoard['runState']);
    final activeId = '${runState['activeTaskId'] ?? ''}';
    Map<String, dynamic>? topTask;
    var isDag = true;
    if (activeId.isNotEmpty) {
      for (final t in tasks) {
        if ('${t['id'] ?? ''}' == activeId) {
          topTask = t;
          break;
        }
      }
    }
    topTask ??= tasks.where((t) => '${t['status'] ?? ''}' == 'ready').firstOrNull;
    if (topTask == null && _todayTasks.isNotEmpty) {
      topTask = _todayTasks.first;
      isDag = false;
    }

    return MengToGlassCard(
      key: const ValueKey('today-now-action-card'),
      highlighted: true,
      leftAccentColor: EditorialTokens.goldBright,
      elevation: MengToElevation.md,
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SectionHeaderRule(
            index: 'NOW',
            title: topTask == null ? '今日推进队列待装填' : (activeId.isNotEmpty ? '正在推进唯一一步' : '当下唯一必推一步'),
            trailing: topTask != null
                ? MonoTag(text: '${topTask['leaseMinutes'] ?? topTask['budget'] ?? topTask['minutes'] ?? 20}m')
                : null,
          ),
          if (topTask == null) ...[
            const Text(
              '你不用自己从头想计划，点一下让大鱼结合风险与死线自动排出今天前 2 步。',
              style: TextStyle(fontSize: 15.5, height: 1.5, color: EditorialTokens.inkBody),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: FilledButton.icon(
                    key: const ValueKey('today-morning-boot-btn'),
                    onPressed: _busy ? null : () => unawaited(_generateMorningSchedule()),
                    icon: const Icon(Icons.auto_fix_high, size: 18),
                    label: const Text('一键排好今日前 2 步', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                  ),
                ),
                const SizedBox(width: 8),
                OutlinedButton(
                  onPressed: _busy ? null : () => unawaited(_addQuickTask()),
                  child: const Text('手加 1 项', style: TextStyle(fontSize: 14)),
                ),
              ],
            ),
          ] else ...[
            Text(
              '${topTask['title'] ?? '专注推进'}',
              style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: EditorialTokens.ink),
            ),
            const SizedBox(height: 6),
            Text(
              isDag
                  ? '${topTask['description'] ?? topTask['thinkPrompt'] ?? '先打开白名单应用推进这段，过关即可累计奖励。'}'
                  : '今日主线队列第 1 项 · 点「开始推进」立即锁定专心做完',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 14.5, height: 1.45, color: EditorialTokens.inkMuted),
            ),
            const SizedBox(height: 14),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.icon(
                  key: const ValueKey('today-now-start-btn'),
                  onPressed: _busy ? null : () => unawaited(_startNowActionTask(topTask!, isDag: isDag)),
                  icon: const Icon(AppIcons.play, size: 18),
                  label: Text(activeId.isNotEmpty ? '继续当前一棒' : '开始推进', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                ),
                FilledButton.tonalIcon(
                  key: const ValueKey('today-now-break-btn'),
                  onPressed: _busy ? null : () => unawaited(_microBreakTask('${topTask!['id'] ?? ''}', '${topTask['title'] ?? ''}')),
                  icon: const Icon(Icons.bolt, size: 18),
                  label: const Text('2 分钟破冰', style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
                ),
                OutlinedButton.icon(
                  onPressed: () => unawaited(CompanyWarRoomPage.open(context, channel: _channel).then((_) => _refresh(silent: true))),
                  icon: const Icon(AppIcons.verified, size: 17),
                  label: const Text('去验收', style: TextStyle(fontSize: 14.5)),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  /// 板块 3：主动汇报条 + 第 9 部门风险条 + 调度核与语锚 Live + 时间轴简行
  Widget _buildProactiveHubStrip(DshColors colors, Widget? riskStrip) {
    final queue = EditorialTokens.asListOfMaps(_toolkit['proactiveQueue']);
    final latestBrief = queue.isNotEmpty ? queue.last : null;

    return Column(
      key: const ValueKey('today-proactive-hub-strip'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (latestBrief != null) ...[
          MengToGlassCard(
            highlighted: true,
            accent: EditorialTokens.goldBright,
            onTap: () => unawaited(
              ThinkingBriefingPage.open(context, channel: _channel, initialBrief: latestBrief).then((_) => _refresh(silent: true)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    MonoTag(text: '${latestBrief['speaker'] ?? '🐋 大鱼主动汇报'}'),
                    const Spacer(),
                    const Text('点此进思考台回应 →', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: EditorialTokens.goldBright)),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  '${latestBrief['headline'] ?? ''}',
                  style: const TextStyle(fontSize: 16.5, fontWeight: FontWeight.w800, color: EditorialTokens.ink),
                ),
                const SizedBox(height: 4),
                Text(
                  '${latestBrief['body'] ?? ''}',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 14.5, color: EditorialTokens.inkBody),
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
        ],
        if (riskStrip != null) ...[
          riskStrip,
          const SizedBox(height: 10),
        ],
        _buildSchedulerCockpitCard(colors),
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  key: const ValueKey('today-yuma-live-btn'),
                  onPressed: _busy
                      ? null
                      : () => unawaited(
                            _channel.triggerGeminiAutoLive(
                              topic: '今日主线推进陪跑',
                              brief: '接入语锚 Gemini Live 进行实时监督与破冰',
                              voiceLine: '正在为你拉起语锚 Live 实时陪伴',
                            ),
                          ),
                  icon: const Icon(Icons.mic, size: 18),
                  label: const Text('🎙️ 一键接通语锚 Live', style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
                ),
              ),
              const SizedBox(width: 8),
              OutlinedButton.icon(
                onPressed: _busy ? null : () => unawaited(_throwInspirationFromHome('')),
                icon: const Icon(Icons.lightbulb_outline, size: 18),
                label: const Text('记个杂念', style: TextStyle(fontSize: 14)),
              ),
            ],
          ),
        ),
        _timelineRow(colors),
      ],
    );
  }

  /// 板块 4：精简 4 宫格大字入口（含 12 项内阁工具箱总抽屉）
  Widget _buildCompactGrid(DshColors colors) {
    final dagTasks = EditorialTokens.asListOfMaps(_dagBoard['tasks']);
    final readyCount = dagTasks.where((t) => '${t['status'] ?? ''}' == 'ready').length;
    final risks = EditorialTokens.asListOfMaps(EditorialTokens.asMap(_selfOs['lifeRiskDesk'])['risks']);
    final unresolvedRisks = risks.where((r) => '${r['linkedFolderId'] ?? ''}'.trim().isEmpty).toList();

    Widget gridTile({
      required Key key,
      required String tag,
      required String title,
      required String subtitle,
      required Color accent,
      required VoidCallback onTap,
    }) =>
        MengToGlassCard(
          key: key,
          leftAccentColor: accent,
          radius: 14,
          padding: const EdgeInsets.fromLTRB(12, 12, 10, 12),
          elevation: MengToElevation.sm,
          onTap: onTap,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(tag, style: EditorialTokens.monoStyle.copyWith(color: accent, fontSize: 11, fontWeight: FontWeight.w800)),
              const SizedBox(height: 4),
              Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: EditorialTokens.ink, fontSize: 15.5, fontWeight: FontWeight.w800)),
              const SizedBox(height: 3),
              Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 12.5)),
            ],
          ),
        );

    return MengToGlassCard(
      key: const ValueKey('today-new-os-entry-card'),
      highlighted: true,
      showCorners: true,
      accent: EditorialTokens.goldBright,
      padding: const EdgeInsets.all(14),
      child: Column(
        key: const ValueKey('today-compact-grid'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SectionHeaderRule(
            index: 'OS',
            title: '8 大独立全屏专页（分层防挤）',
            trailing: TextButton(
              onPressed: () => unawaited(LocksBalancePage.open(context, channel: _channel)),
              child: const Text('锁与防绕过', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700)),
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: SegmentedPill<String>(
              key: const ValueKey('today-density-selector'),
              segments: const [
                PillSegment('minimal', '极简'),
                PillSegment('standard', '标准'),
                PillSegment('full', '全能'),
              ],
              selected: _homeDensity,
              onChanged: (v) => unawaited(_setHomeDensity(v)),
            ),
          ),
          Row(
            children: [
              Expanded(
                child: gridTile(
                  key: const ValueKey('today-entry-company-war-room'),
                  tag: readyCount > 0 ? '01 // READY $readyCount' : '01 // TRACK',
                  title: '推进轨道与公司',
                  subtitle: readyCount > 0 ? '待推 $readyCount 步 · 验收领奖' : 'DAG 单轨 · P&L · 护盾',
                  accent: EditorialTokens.goldBright,
                  onTap: () => unawaited(CompanyWarRoomPage.open(context, channel: _channel).then((_) => _refresh(silent: true))),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: gridTile(
                  key: const ValueKey('today-entry-horizons'),
                  tag: '02 // HORIZONS',
                  title: '长期计划与三层战役',
                  subtitle: '长期北极星 · 中期战役 · 断点',
                  accent: EditorialTokens.sky,
                  onTap: () => unawaited(StrategyHorizonsPage.open(context, channel: _channel).then((_) => _refresh(silent: true))),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: gridTile(
                  key: const ValueKey('today-tile-plan'),
                  tag: '03 // PLAN MODAL',
                  title: '今日计划模态契约',
                  subtitle: '精力分档 · 网课提炼 · 严锁',
                  accent: EditorialTokens.emerald,
                  onTap: () => unawaited(PlanModalityPage.open(context, channel: _channel, loopChannel: _loop).then((_) => _refresh(silent: true))),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: gridTile(
                  key: const ValueKey('today-entry-analytics'),
                  tag: '04 // 365D ANALYTICS',
                  title: '365 天统计与晚报',
                  subtitle: '5 桶用时 · 90 天热力 · 21:30 报告',
                  accent: EditorialTokens.goldBright,
                  onTap: () => unawaited(UsageAnalyticsPage.open(context, channel: _channel).then((_) => _refresh(silent: true))),
                ),
              ),
            ],
          ),
          if (_homeDensity != 'minimal') ...[
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: gridTile(
                    key: const ValueKey('today-entry-journal-capture'),
                    tag: _ebbinghausDue > 0 ? '05 // DUE $_ebbinghausDue' : '05 // JOURNAL',
                    title: '日记 · 信息收集与复习',
                    subtitle: _ebbinghausDue > 0 ? '到期复习 $_ebbinghausDue 项 · Obsidian' : 'Mnemo 曲线 · 3 秒体征 · 补工时',
                    accent: EditorialTokens.emerald,
                    onTap: () => unawaited(JournalCapturePage.open(context, channel: _channel).then((_) => _refresh(silent: true))),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: gridTile(
                    key: const ValueKey('today-entry-self-os-cabinet'),
                    tag: unresolvedRisks.isNotEmpty ? '06 // RISK ${unresolvedRisks.length}' : '06 // CABINET',
                    title: '高危风控与个人内阁',
                    subtitle: unresolvedRisks.isNotEmpty ? '高危风控 ${unresolvedRisks.length} 项未拆' : '社会风控 · 微习惯 · 能力树',
                    accent: unresolvedRisks.isNotEmpty ? EditorialTokens.crimson : EditorialTokens.sky,
                    onTap: () => unawaited(SelfOsCabinetPage.open(context, channel: _channel).then((_) => _refresh(silent: true))),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: gridTile(
                    key: const ValueKey('today-entry-locks-bank'),
                    tag: '07 // LOCKS & BANK',
                    title: '锁机防线与考公题库',
                    subtitle: '6 只手 · 通行证 · 18 题保底',
                    accent: EditorialTokens.crimson,
                    onTap: () => unawaited(LocksBalancePage.open(context, channel: _channel).then((_) => _refresh(silent: true))),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: gridTile(
                    key: const ValueKey('today-entry-bridge-health'),
                    tag: '08 // BRIDGE & PC',
                    title: '跨端协同与系统健康',
                    subtitle: 'Gemini MCP · PC 同锁 · 语锚互保',
                    accent: EditorialTokens.ink,
                    onTap: () => unawaited(
                      Navigator.of(context)
                          .push(MaterialPageRoute<void>(builder: (_) => GeminiBridgePage(channel: _channel)))
                          .then((_) => _refresh(silent: true)),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            gridTile(
              key: const ValueKey('today-tile-toolkit'),
              tag: 'TOOLKIT // 12 SKILLS',
              title: '12 项内阁工具箱',
              subtitle: '双鱼可直调 · 晨间排程 / 红旗快检 / 清单核查 / 晚间复盘',
              accent: EditorialTokens.ink,
              onTap: () => unawaited(_openToolkitSheet()),
            ),
          ],
          if (_homeDensity == 'full') ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                CapsuleChoiceChip(
                  key: const ValueKey('today-entry-bank-direct'),
                  icon: AppIcons.verified,
                  label: '题库导入与自检',
                  selected: false,
                  onSelected: () => unawaited(BankManagerPage.open(context, channel: _channel).then((_) => _refresh(silent: true))),
                ),
                CapsuleChoiceChip(
                  key: const ValueKey('today-entry-health-direct'),
                  icon: AppIcons.lock,
                  label: 'Obsidian 挂载与 Outbox 健康',
                  selected: false,
                  onSelected: () => unawaited(HealthPage.open(context, channel: _channel).then((_) => _refresh(silent: true))),
                ),
                CapsuleChoiceChip(
                  key: const ValueKey('today-entry-fish-dialogue'),
                  icon: AppIcons.chat,
                  label: '双鱼长对话与指令剧本',
                  selected: false,
                  onSelected: () => unawaited(
                    Navigator.of(context)
                        .push(MaterialPageRoute<void>(builder: (_) => ProactivePage(channel: _channel)))
                        .then((_) => _refresh(silent: true)),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  /// 局详情：从「此刻焦距」点进来的完整页。和局页共用同一份状态（[_tick] 每次刷新都会重建它），
  /// 所以这里的按钮和局页上的是同一套动作，不会两边不一致。
  void _openBoutDetail() {
    unawaited(Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ValueListenableBuilder<int>(
          valueListenable: _tick,
          builder: (ctx, _, _) => AppPage.list(
            key: const ValueKey('bout-detail-page'),
            title: '局详情',
            subtitle: const Text('这一局的时间、放行、交付和操作'),
            actions: [
              GlassIconButton(
                tooltip: '刷新状态',
                icon: AppIcons.refresh,
                onPressed: () => unawaited(_refresh(silent: true)),
              ),
            ],
            children: _buildBoutDetailChildren(ctx),
          ),
        ),
      ),
    ));
  }

  /// 节点上下文：这一局从哪个节点派出来、要交什么、上次断在哪。点进去是战役档案。
  Widget _nodeContextCard(BuildContext ctx, Map<String, dynamic> nc, Object? link) {
    final colors = DshColors.of(ctx);
    final horizonId = link is Map ? '${link['horizonId'] ?? ''}' : '';
    final bp = '${nc['lastBreakpoint'] ?? ''}'.trim();
    final deliverable = '${nc['deliverable'] ?? ''}'.trim();
    return ListPageCard(
      key: const ValueKey('bout-detail-node'),
      title: '节点上下文',
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      children: [
        ListPageRow(
          icon: AppIcons.planMode,
          iconColor: Theme.of(ctx).colorScheme.primary,
          title: '${nc['nodeTitle'] ?? ''}',
          subtitle: [
            '${nc['horizonTitle'] ?? ''}',
            if ('${nc['targetDate'] ?? ''}'.isNotEmpty) '预留到 ${nc['targetDate']}',
          ].where((x) => x.isNotEmpty).join(' · '),
          chevron: horizonId.isNotEmpty,
          onTap: horizonId.isEmpty ? null : () => unawaited(HorizonDossierPage.open(ctx, horizonId: horizonId, channel: _channel)),
        ),
        if (bp.isNotEmpty)
          ListPageRow(icon: AppIcons.history, iconColor: colors.info, title: '上次断在', subtitle: bp, subtitleMaxLines: 3),
        if (deliverable.isNotEmpty)
          ListPageRow(icon: AppIcons.done, iconColor: colors.success, title: '节点交付', subtitle: deliverable, subtitleMaxLines: 3),
      ],
    );
  }

  /// 局详情「叫 Gemini 来判」：插件拼好这一局的背景（think 口吻），手机拉起 Gemini。
  Future<void> _askGeminiForBout() async {
    _mutate(() => _busy = true);
    final r = await _channel.boutsCommand({'action': 'ask-gemini'});
    var ok = false;
    if (r?['ok'] == true) {
      ok = await _channel.launchGeminiProactive(
        topic: '${r!['topic'] ?? '判一下这一局'}',
        brief: '${r['brief'] ?? ''}',
        mode: 'countdown_3s',
        preferVoice: true,
      );
    }
    if (!mounted) return;
    _mutate(() => _busy = false);
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
      content: Text(ok ? '已拉起 Gemini（背景已带上）' : '${r?['toast'] ?? '没拉起 Gemini：检查悬浮窗与无障碍权限'}'),
    ));
  }

  String _clockOf(num? ms) {
    if (ms == null || ms <= 0) return '--';
    final t = DateTime.fromMillisecondsSinceEpoch(ms.toInt());
    return '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
  }

  List<Widget> _buildBoutDetailChildren(BuildContext ctx) {
    final theme = Theme.of(ctx);
    final colors = DshColors.of(ctx);
    final cur = _runningBout;
    if (cur == null) {
      return [
        const OverviewCard(
          leading: OverviewGlyph(AppIcons.done, tint: 1),
          title: Text('这一局已经结束'),
          subtitle: Text('回到「局」页可以开下一局；验收结果在「今日使用情况」里。'),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: FilledButton(
            style: FilledButton.styleFrom(shape: AppShape.card, minimumSize: const Size.fromHeight(44)),
            onPressed: () => Navigator.of(ctx).maybePop(),
            child: const Text('返回局页'),
          ),
        ),
      ];
    }
    final title = '${cur['title'] ?? cur['task'] ?? cur['protocol'] ?? '专注进行中'}';
    final strict = cur['strict'] == true || cur['mode'] == 'strict';
    final endsAt = cur['until'] as num? ?? cur['endsAt'] as num?;
    final startedAt = cur['startedAt'] as num? ?? cur['at'] as num?;
    final protocol = '${cur['protocolId'] ?? cur['protocol'] ?? ''}'.trim();
    final deliverable = '${cur['deliverable'] ?? cur['goal'] ?? cur['accept'] ?? ''}'.trim();
    final scopeLabel = '${cur['scopeLabel'] ?? ''}'.trim();
    final sealTitle = _resolveBoutSealTitle(cur);
    final appsRaw = cur['allow'] ?? (cur['apps'] is Map ? (cur['apps'] as Map)['allow'] : null);
    final allow = appsRaw is List ? [for (final a in appsRaw) '$a'] : const <String>[];
    final ringColor = strict ? colors.danger : theme.colorScheme.primary;
    final leftMin = endsAt == null
        ? null
        : ((endsAt.toInt() - DateTime.now().millisecondsSinceEpoch) / 60000).ceil().clamp(0, 24 * 60);
    final bigText = leftMin == null ? '--' : (leftMin < 60 ? '$leftMin' : '${leftMin ~/ 60}:${(leftMin % 60).toString().padLeft(2, '0')}');
    final bigUnit = leftMin == null ? '没有设到点时间' : (leftMin == 0 ? '到点了' : (leftMin < 60 ? '分钟后到点' : '小时后到点'));

    return [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        child: GlassSurface(
          key: const ValueKey('bout-detail-hero'),
          tier: GlassTier.card,
          borderRadius: AppShape.radiusLg,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 20, 16, 18),
            child: Column(
              children: [
                ProgressHalo(
                  value: _runningProgress(cur),
                  size: 148,
                  strokeWidth: 8,
                  color: ringColor,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        bigText,
                        style: AppType.tabular(theme.textTheme.displaySmall!.copyWith(fontWeight: FontWeight.w700, color: ringColor)),
                      ),
                      Text(bigUnit, style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary)),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                Text(title, textAlign: TextAlign.center, style: theme.textTheme.titleLarge, maxLines: 2, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 8),
                Wrap(
                  alignment: WrapAlignment.center,
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    StatusChip(tone: strict ? StatusTone.error : StatusTone.ok, label: strict ? '严格锁' : '温和局'),
                    StatusChip(
                      tone: StatusTone.idle,
                      label: startedAt != null && startedAt > 0 ? '${_clockOf(startedAt)} → ${_clockOf(endsAt)}' : '到 ${_clockOf(endsAt)}',
                    ),
                    if (protocol.isNotEmpty) StatusChip(tone: StatusTone.idle, label: protocol),
                    if (scopeLabel.isNotEmpty)
                      StatusChip(
                        key: const ValueKey('bout-detail-scope-chip'),
                        tone: StatusTone.ok,
                        label: '自动范围：$scopeLabel（免手选）',
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
      if (cur['nodeContext'] is Map) _nodeContextCard(ctx, Map<String, dynamic>.from(cur['nodeContext'] as Map), cur['nodeLink']),
      ListPageCard(
        title: '这一局',
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        children: [
          if (sealTitle.isNotEmpty)
            ListPageRow(
              key: const ValueKey('bout-detail-seal-row'),
              icon: AppIcons.verified,
              iconColor: colors.info,
              title: '本局关联验收点：$sealTitle',
              subtitle: '开局已自动关联，无需手动再挑',
              subtitleMaxLines: 2,
            ),
          ListPageRow(
            icon: AppIcons.done,
            title: '要交付什么',
            subtitle: deliverable.isNotEmpty ? deliverable : title,
            subtitleMaxLines: 3,
          ),
          ListPageRow(
            icon: strict ? AppIcons.lock : AppIcons.unlock,
            iconColor: strict ? colors.danger : colors.success,
            title: strict ? '严格锁' : '温和局',
            subtitle: strict ? '不在放行名单里的 App 一打开就拦' : '只提醒，不拦',
          ),
          if (startedAt != null && startedAt > 0) ListPageRow(icon: AppIcons.time, title: '开始', value: _clockOf(startedAt)),
          ListPageRow(icon: AppIcons.time, title: '到点', value: _clockOf(endsAt), subtitle: _formatCountdown(endsAt)),
        ],
      ),
      ListPageCard(
        title: '放行的 App（点一下直接打开）',
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        children: [
          if (allow.isEmpty)
            const ListPageRow(icon: AppIcons.lock, title: '只放行紧急工具')
          else
            for (final pkg in allow)
              ListPageRow(
                icon: AppIcons.play,
                iconColor: theme.colorScheme.primary,
                title: _labelOf(pkg),
                chevron: true,
                onTap: () => unawaited(_channel.launchApp(pkg)),
              ),
          ListPageRow(
            key: const ValueKey('bout-detail-allow'),
            icon: AppIcons.add,
            iconColor: colors.info,
            title: '调整白名单',
            onTap: _busy ? null : () => unawaited(_pickRunningAllowApps(allow)),
          ),
        ],
      ),
      ListPageCard(
        title: '操作',
        margin: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        children: [
          ListPageRow(
            key: const ValueKey('bout-detail-ask-gemini'),
            icon: AppIcons.askAi,
            iconColor: Theme.of(ctx).colorScheme.primary,
            title: '叫 Gemini 来判',
            subtitle: '卡住了，或想让它判一下这局做得对不对（带上目标、交付、断点）',
            subtitleMaxLines: 2,
            onTap: _busy ? null : () => unawaited(_askGeminiForBout()),
          ),
          ListPageRow(
            icon: AppIcons.voice,
            title: '语音 / Gemini',
            subtitle: '连麦推进这一局',
            chevron: true,
            onTap: () => Navigator.of(ctx).push(MaterialPageRoute<void>(builder: (_) => const BoutVoicePage())),
          ),
          ListPageRow(
            icon: strict ? AppIcons.unlock : AppIcons.lock,
            title: strict ? '切成温和局' : '升级为严格锁',
            onTap: _busy
                ? null
                : () {
                    if (strict) {
                      unawaited(_sendBoutCommand({'action': 'relax'}, toast: '已切为温和守护'));
                    } else {
                      unawaited(_upgradeToStrictWithDuration());
                    }
                  },
          ),
          ListPageRow(
            icon: AppIcons.warning,
            iconColor: colors.warning,
            title: '紧急暂停 10 分钟',
            subtitle: '挂起严格锁，记一次紧急解除',
            onTap: _busy
                ? null
                : () async {
                    final ok = await _channel.emergencySuspendStrict(minutes: 10);
                    if (ok) {
                      unawaited(_channel.tickNow().catchError((_) => false));
                    }
                    await _refresh(silent: true);
                    if (mounted) _mutate(() => _banner = '已紧急挂起严格锁 10 分钟，可安心调整设置或切换应用');
                  },
          ),
          ListPageRow(
            icon: AppIcons.allFeatures,
            title: '时钟与队列',
            chevron: true,
            onTap: () => unawaited(_openSystemDetails()),
          ),
        ],
      ),
      ?_buildActiveContractCard(colors),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
        child: FilledButton.icon(
          key: const ValueKey('bout-detail-close'),
          style: FilledButton.styleFrom(shape: AppShape.card, minimumSize: const Size.fromHeight(48)),
          onPressed: _busy ? null : () => unawaited(_sendBoutCommand({'action': 'close'}, toast: '已发起收工验收')),
          icon: const Icon(AppIcons.done, size: 18),
          label: const Text('收工验收'),
        ),
      ),
    ];
  }

  Widget? _buildActiveContractCard(DshColors colors) {
    final contract = _today['contract'] is Map ? Map<String, dynamic>.from(_today['contract'] as Map) : null;
    if (contract == null) return null;
    final cps = contract['checkpoints'] is List
        ? [for (final x in contract['checkpoints'] as List) if (x is Map) Map<String, dynamic>.from(x)]
        : const <Map<String, dynamic>>[];
    final pending = cps.where((c) => c['status'] != 'passed').toList();
    if (pending.isEmpty) return null;
    final first = pending.first;
    final grace = _today['graceWarning'] is Map ? _today['graceWarning'] as Map : null;
    final escalated = contract['strictEscalated'] == true;
    final theme = Theme.of(context);
    final statusTone = escalated
        ? StatusTone.error
        : (grace != null ? StatusTone.warn : StatusTone.ok);
    final statusLabel = escalated
        ? '逾期严格锁中'
        : (grace != null ? '缓冲剩 ${grace['remainSec']}s' : '契约护航中');

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      child: GlassSurface(
        tier: GlassTier.card,
        borderRadius: AppShape.radiusLg,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: [
              Icon(
                escalated ? AppIcons.lock : (grace != null ? AppIcons.warning : AppIcons.planMode),
                size: 20,
                color: escalated ? colors.danger : (grace != null ? colors.warning : theme.colorScheme.primary),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            '契约：${contract['title']}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                          ),
                        ),
                        const SizedBox(width: 6),
                        StatusChip(tone: statusTone, label: statusLabel),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '下一验收点：${first['title']} · 到点 ${first['dueAt'] is num && (first['dueAt'] as num) > 0 ? _formatCountdown(first['dueAt'] as num) : ''}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              FilledButton.tonal(
                onPressed: () => unawaited(PlanModalityPage.open(context, channel: _channel, loopChannel: _loop)),
                child: const Text('去验收'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
