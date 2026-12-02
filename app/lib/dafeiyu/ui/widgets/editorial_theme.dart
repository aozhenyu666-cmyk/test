import 'dart:async';
import 'dart:ui' show FontFeature, ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../channels/proactive_state.dart';

/// MengTo × White-Paper Technical Design System
/// (`light-mode-paper-technical` / `clean-minimal-beige-light-mode` / `orange-clean-paper-saas` / `framed-grid-layout` / `beautiful-shadows`).
class EditorialTokens {
  EditorialTokens._();

  static const Color bg = Color(0xFFF7F6F2);
  static const Color bgElevated = Color(0xFFEFECE6);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color surfaceRaised = Color(0xFFFAFAF8);
  static const Color surfaceInset = Color(0xFFF1EFE8);
  static const Color glassFill = Color(0xECFFFFFF);
  static const Color glassFillStrong = Color(0xF8FFFFFF);

  static const Color ink = Color(0xFF18181B);
  static const Color inkBody = Color(0xFF27272A);
  static const Color inkMuted = Color(0xFF52525B);
  static const Color inkSubtle = Color(0xFF71717A);

  static const Color gold = Color(0xFFD97706);
  static const Color goldBright = Color(0xFFEA580C);
  static const Color primaryCta = Color(0xFF18181B);
  static const Color emerald = Color(0xFF059669);
  static const Color crimson = Color(0xFFDC2626);
  static const Color sky = Color(0xFF2563EB);

  static const Color hairline = Color(0xFFE5E2DA);
  static const Color hairlineStrong = Color(0xFFCFCBC0);
  static const Color hairlineGold = Color(0x5CD97706);

  static const TextStyle monoStyle = TextStyle(
    fontFamily: 'monospace',
    fontFeatures: [FontFeature.tabularFigures()],
    letterSpacing: 0.4,
  );

  /// Layered neutral shadows for warm white paper cards (`beautiful-shadows`).
  static const List<BoxShadow> shadowsSm = [
    BoxShadow(color: Color(0x0A18181B), blurRadius: 4, offset: Offset(0, 2)),
    BoxShadow(color: Color(0x0618181B), blurRadius: 1, offset: Offset(0, 1)),
  ];

  static const List<BoxShadow> shadowsMd = [
    BoxShadow(color: Color(0x0818181B), blurRadius: 3, offset: Offset(0, 1)),
    BoxShadow(color: Color(0x0C18181B), blurRadius: 12, offset: Offset(0, 5)),
    BoxShadow(color: Color(0x08181B18), blurRadius: 24, offset: Offset(0, 10)),
  ];

  static const List<BoxShadow> shadowsLg = [
    BoxShadow(color: Color(0x0C18181B), blurRadius: 6, offset: Offset(0, 2)),
    BoxShadow(color: Color(0x1418181B), blurRadius: 20, offset: Offset(0, 10)),
    BoxShadow(color: Color(0x1018181B), blurRadius: 40, offset: Offset(0, 18)),
  ];

  static ThemeData lightTheme() => ThemeData.light(useMaterial3: true).copyWith(
        scaffoldBackgroundColor: bg,
        canvasColor: bg,
        textTheme: const TextTheme(
          headlineMedium: TextStyle(color: ink, fontSize: 23, fontWeight: FontWeight.w800, height: 1.25),
          titleLarge: TextStyle(color: ink, fontSize: 20, fontWeight: FontWeight.w800, height: 1.3),
          titleMedium: TextStyle(color: ink, fontSize: 17.5, fontWeight: FontWeight.w700, height: 1.35),
          titleSmall: TextStyle(color: ink, fontSize: 15.5, fontWeight: FontWeight.w700, height: 1.35),
          bodyLarge: TextStyle(color: inkBody, fontSize: 16, height: 1.5),
          bodyMedium: TextStyle(color: inkBody, fontSize: 15, height: 1.5),
          bodySmall: TextStyle(color: inkMuted, fontSize: 13.5, height: 1.45),
          labelLarge: TextStyle(color: ink, fontSize: 14.5, fontWeight: FontWeight.w700),
          labelMedium: TextStyle(color: inkMuted, fontSize: 13, fontWeight: FontWeight.w600),
          labelSmall: TextStyle(color: inkSubtle, fontSize: 12, fontWeight: FontWeight.w600),
        ),
        colorScheme: const ColorScheme.light(
          primary: goldBright,
          onPrimary: Colors.white,
          secondary: emerald,
          onSecondary: Colors.white,
          error: crimson,
          onError: Colors.white,
          surface: surface,
          onSurface: ink,
          outline: hairlineStrong,
          outlineVariant: hairline,
        ),
        appBarTheme: const AppBarTheme(
          backgroundColor: bg,
          foregroundColor: ink,
          elevation: 0,
          scrolledUnderElevation: 0,
          systemOverlayStyle: SystemUiOverlayStyle.dark,
        ),
        dividerColor: hairline,
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: surfaceRaised,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: const BorderSide(color: hairlineStrong),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: const BorderSide(color: hairline),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: const BorderSide(color: goldBright, width: 1.4),
          ),
        ),
        chipTheme: const ChipThemeData(
          backgroundColor: surface,
          selectedColor: Color(0x22EA580C),
          side: BorderSide(color: hairline),
          labelStyle: TextStyle(color: inkBody, fontSize: 13, fontWeight: FontWeight.w600),
        ),
        segmentedButtonTheme: SegmentedButtonThemeData(
          style: ButtonStyle(
            backgroundColor: WidgetStateProperty.resolveWith((states) {
              if (states.contains(WidgetState.selected)) return primaryCta;
              return surface;
            }),
            foregroundColor: WidgetStateProperty.resolveWith((states) {
              if (states.contains(WidgetState.selected)) return Colors.white;
              return inkBody;
            }),
            side: const WidgetStatePropertyAll(BorderSide(color: hairlineStrong)),
          ),
        ),
      );

  static Map<String, dynamic> asMap(Object? raw) {
    if (raw is Map<String, dynamic>) return raw;
    if (raw is Map) {
      return {
        for (final e in raw.entries)
          if (e.key is String) e.key as String: e.value,
      };
    }
    return const {};
  }

  static List<Map<String, dynamic>> asListOfMaps(Object? raw) {
    if (raw is! List) return const [];
    return [
      for (final x in raw)
        if (x is Map) asMap(x),
    ];
  }

  static int asInt(Object? raw, [int fallback = 0]) => raw is num ? raw.round() : fallback;

  static double asDouble(Object? raw, [double fallback = 0]) => raw is num ? raw.toDouble() : fallback;

  static LinearGradient borderGradient({bool highlighted = false, Color? accent}) {
    final c = accent ?? goldBright;
    if (highlighted) {
      return LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [
          c.withValues(alpha: 0.58),
          gold.withValues(alpha: 0.36),
          hairlineStrong,
        ],
        stops: const [0.0, 0.45, 1.0],
      );
    }
    return const LinearGradient(
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
      colors: [
        hairlineStrong,
        hairline,
        Color(0xFFDCD8CE),
      ],
      stops: [0.0, 0.5, 1.0],
    );
  }

  static BoxDecoration cardDeco({bool highlighted = false, double radius = 16}) => BoxDecoration(
        color: surface,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: highlighted ? hairlineGold : hairline, width: highlighted ? 1.15 : 0.9),
        boxShadow: highlighted ? shadowsMd : shadowsSm,
      );

  static Widget pillBadge(String text, {Color color = goldBright, Color? bg}) =>
      MonoTag(text: text, color: color, bg: bg);
}

enum MengToElevation { none, sm, md, lg }

/// 1px 方向性边框白纸卡片 + 顶部高光脊线 + 可选 4px 角标 + 线型左侧状态条。
class MengToGlassCard extends StatelessWidget {
  const MengToGlassCard({
    super.key,
    required this.child,
    this.highlighted = false,
    this.accent,
    this.leftAccentColor,
    this.showCorners = false,
    this.radius = 16,
    this.borderWidth = 1.0,
    this.padding = const EdgeInsets.all(14),
    this.margin,
    this.fillColor,
    this.elevation = MengToElevation.sm,
    this.onTap,
  });

  final Widget child;
  final bool highlighted;
  final Color? accent;
  final Color? leftAccentColor;
  final bool showCorners;
  final double radius;
  final double borderWidth;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry? margin;
  final Color? fillColor;
  final MengToElevation elevation;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final shadows = switch (elevation) {
      MengToElevation.none => const <BoxShadow>[],
      MengToElevation.sm => EditorialTokens.shadowsSm,
      MengToElevation.md => EditorialTokens.shadowsMd,
      MengToElevation.lg => EditorialTokens.shadowsLg,
    };

    final innerRadius = (radius - borderWidth).clamp(2.0, 999.0);
    final resolvedFill = fillColor ?? (highlighted ? EditorialTokens.surface : EditorialTokens.surface);

    Widget body = Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        gradient: EditorialTokens.borderGradient(highlighted: highlighted, accent: accent),
        boxShadow: shadows,
      ),
      padding: EdgeInsets.all(borderWidth),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(innerRadius),
        child: Stack(
          children: [
            Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      Colors.white,
                      resolvedFill,
                    ],
                    stops: const [0.0, 0.45],
                  ),
                ),
              ),
            ),
            if (highlighted)
              Positioned(
                left: 0,
                right: 0,
                top: 0,
                height: 1.5,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: [
                        Colors.transparent,
                        (accent ?? EditorialTokens.goldBright).withValues(alpha: 0.42),
                        Colors.transparent,
                      ],
                    ),
                  ),
                ),
              ),
            if (leftAccentColor != null)
              Positioned(
                left: 0,
                top: 10,
                bottom: 10,
                width: 3,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: leftAccentColor,
                    borderRadius: const BorderRadius.horizontal(right: Radius.circular(2)),
                  ),
                ),
              ),
            Padding(
              padding: padding,
              child: child,
            ),
          ],
        ),
      ),
    );

    if (showCorners) {
      final cornerColor = highlighted ? (accent ?? EditorialTokens.goldBright) : EditorialTokens.hairlineStrong;
      body = Stack(
        clipBehavior: Clip.none,
        children: [
          body,
          Positioned(left: -1, top: -1, child: _CornerSquare(color: cornerColor)),
          Positioned(right: -1, top: -1, child: _CornerSquare(color: cornerColor)),
          Positioned(left: -1, bottom: -1, child: _CornerSquare(color: cornerColor)),
          Positioned(right: -1, bottom: -1, child: _CornerSquare(color: cornerColor)),
        ],
      );
    }

    if (onTap != null) {
      body = Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(radius),
          onTap: onTap,
          child: body,
        ),
      );
    }

    if (margin != null) {
      body = Padding(padding: margin!, child: body);
    }
    return body;
  }
}

class _CornerSquare extends StatelessWidget {
  const _CornerSquare({required this.color});
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
        width: 4.5,
        height: 4.5,
        decoration: BoxDecoration(
          color: color,
          borderRadius: BorderRadius.circular(0.8),
        ),
      );
}

/// 真实白玻毛玻璃浮层容器（仅用于浮动停靠舱与底部弹层）。
class MengToFrostedShell extends StatelessWidget {
  const MengToFrostedShell({
    super.key,
    required this.child,
    this.radius = 20,
    this.highlighted = false,
    this.accent,
    this.padding = const EdgeInsets.all(14),
    this.margin,
    this.blurSigma = 18,
  });

  final Widget child;
  final double radius;
  final bool highlighted;
  final Color? accent;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry? margin;
  final double blurSigma;

  @override
  Widget build(BuildContext context) {
    Widget shell = Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        boxShadow: EditorialTokens.shadowsLg,
        gradient: EditorialTokens.borderGradient(highlighted: highlighted, accent: accent),
      ),
      padding: const EdgeInsets.all(1),
      child: ClipRRect(
        borderRadius: BorderRadius.circular((radius - 1).clamp(2.0, 999.0)),
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: blurSigma, sigmaY: blurSigma),
          child: DecoratedBox(
            decoration: const BoxDecoration(
              color: EditorialTokens.glassFillStrong,
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  Color(0xFCFFFFFF),
                  EditorialTokens.glassFill,
                ],
                stops: [0.0, 0.4],
              ),
            ),
            child: Padding(padding: padding, child: child),
          ),
        ),
      ),
    );
    if (margin != null) {
      shell = Padding(padding: margin!, child: shell);
    }
    return shell;
  }
}

/// 工程容器垂直参考线 + 顶部暖纸径向柔光（遵循 `container-lines` 与 `light-mode-paper-technical`）。
class ContainerGuideFrame extends StatelessWidget {
  const ContainerGuideFrame({
    super.key,
    required this.child,
    this.inset = 10,
  });

  final Widget child;
  final double inset;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: EditorialTokens.bg,
      child: Stack(
        children: [
          Positioned(
            left: 0,
            right: 0,
            top: 0,
            height: 220,
            child: IgnorePointer(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: RadialGradient(
                    center: const Alignment(0, -1.1),
                    radius: 1.15,
                    colors: [
                      const Color(0xFFFED7AA).withValues(alpha: 0.28),
                      Colors.transparent,
                    ],
                  ),
                ),
              ),
            ),
          ),
          child,
          Positioned(
            left: inset,
            top: 0,
            bottom: 0,
            width: 1,
            child: const IgnorePointer(child: ColoredBox(color: EditorialTokens.hairline)),
          ),
          Positioned(
            right: inset,
            top: 0,
            bottom: 0,
            width: 1,
            child: const IgnorePointer(child: ColoredBox(color: EditorialTokens.hairline)),
          ),
        ],
      ),
    );
  }
}

/// 两位等宽章节编号 `01` + 标题 + 细分割线（遵循 `number-details`）。
class SectionHeaderRule extends StatelessWidget {
  const SectionHeaderRule({
    super.key,
    required this.index,
    required this.title,
    this.trailing,
  });

  final String index;
  final String title;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          Text(
            index,
            style: EditorialTokens.monoStyle.copyWith(
              color: EditorialTokens.goldBright,
              fontSize: 12,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(width: 6),
          Text(
            '//',
            style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkSubtle, fontSize: 11.5),
          ),
          const SizedBox(width: 6),
          Expanded(
            child: Row(
              children: [
                Flexible(
                  child: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: EditorialTokens.ink,
                      fontSize: 15.5,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0.2,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Container(
                    height: 1,
                    color: EditorialTokens.hairline,
                  ),
                ),
              ],
            ),
          ),
          if (trailing != null) ...[
            const SizedBox(width: 8),
            trailing!,
          ],
        ],
      ),
    );
  }
}

/// 等宽状态微章（tabular figures）。
class MonoTag extends StatelessWidget {
  const MonoTag({
    super.key,
    required this.text,
    this.color = EditorialTokens.goldBright,
    this.bg,
  });

  final String text;
  final Color color;
  final Color? bg;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
      decoration: BoxDecoration(
        color: bg ?? color.withValues(alpha: 0.09),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.34), width: 0.8),
      ),
      child: Text(
        text,
        style: EditorialTokens.monoStyle.copyWith(
          color: color,
          fontSize: 11.5,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

/// 6px 状态点（活跃态外围带一层柔光环）。
class StatusPulseDot extends StatelessWidget {
  const StatusPulseDot({
    super.key,
    required this.color,
    this.active = false,
  });

  final Color color;
  final bool active;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 12,
      height: 12,
      alignment: Alignment.center,
      decoration: active
          ? BoxDecoration(
              color: color.withValues(alpha: 0.18),
              shape: BoxShape.circle,
            )
          : null,
      child: Container(
        width: 6,
        height: 6,
        decoration: BoxDecoration(
          color: color,
          shape: BoxShape.circle,
        ),
      ),
    );
  }
}

/// 底部抽屉顶部把柄 + 等宽眉标 + 主标题。
class SheetDragHandle extends StatelessWidget {
  const SheetDragHandle({
    super.key,
    required this.eyebrow,
    required this.title,
    this.trailing,
  });

  final String eyebrow;
  final String title;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Center(
          child: Container(
            width: 36,
            height: 4,
            margin: const EdgeInsets.only(bottom: 14),
            decoration: BoxDecoration(
              color: EditorialTokens.ink.withValues(alpha: 0.16),
              borderRadius: BorderRadius.circular(999),
            ),
          ),
        ),
        Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    eyebrow,
                    style: EditorialTokens.monoStyle.copyWith(
                      color: EditorialTokens.goldBright,
                      fontSize: 10,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.9,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    title,
                    style: const TextStyle(
                      color: EditorialTokens.ink,
                      fontSize: 17.5,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ],
              ),
            ),
            ?trailing,
          ],
        ),
      ],
    );
  }
}

/// 自管理 TextEditingController 生命周期的白纸输入弹窗。
class MengToPromptDialog extends StatefulWidget {
  const MengToPromptDialog({
    super.key,
    required this.title,
    this.subtitle = '',
    this.initialText = '',
    this.labelText,
    this.hintText,
    this.maxLines = 4,
    this.autofocus = false,
    this.confirmLabel = '确定',
    this.showPasteButton = false,
  });

  final String title;
  final String subtitle;
  final String initialText;
  final String? labelText;
  final String? hintText;
  final int maxLines;
  final bool autofocus;
  final String confirmLabel;
  final bool showPasteButton;

  static Future<String?> show(
    BuildContext context, {
    required String title,
    String subtitle = '',
    String initialText = '',
    String? labelText,
    String? hintText,
    int maxLines = 4,
    bool autofocus = false,
    String confirmLabel = '确定',
    bool showPasteButton = false,
  }) =>
      showDialog<String>(
        context: context,
        builder: (_) => MengToPromptDialog(
          title: title,
          subtitle: subtitle,
          initialText: initialText,
          labelText: labelText,
          hintText: hintText,
          maxLines: maxLines,
          autofocus: autofocus,
          confirmLabel: confirmLabel,
          showPasteButton: showPasteButton,
        ),
      );

  @override
  State<MengToPromptDialog> createState() => _MengToPromptDialogState();
}

class _MengToPromptDialogState extends State<MengToPromptDialog> {
  late final TextEditingController _ctrl = TextEditingController(text: widget.initialText);

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: EditorialTokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: EditorialTokens.hairlineStrong),
      ),
      title: Text(
        widget.title,
        style: const TextStyle(color: EditorialTokens.ink, fontSize: 15.5, fontWeight: FontWeight.w800),
      ),
      content: SingleChildScrollView(
        child: SizedBox(
          width: double.maxFinite,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (widget.subtitle.isNotEmpty) ...[
                Text(
                  widget.subtitle,
                  style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkMuted, fontSize: 11),
                ),
                const SizedBox(height: 10),
              ],
              if (widget.showPasteButton) ...[
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: () async {
                      final data = await Clipboard.getData('text/plain');
                      if (mounted && data?.text != null) {
                        _ctrl.text = data!.text!;
                      }
                    },
                    icon: const Icon(Icons.content_paste, size: 15),
                    label: const Text('粘贴剪贴板'),
                  ),
                ),
              ],
              TextField(
                controller: _ctrl,
                autofocus: widget.autofocus,
                maxLines: widget.maxLines,
                style: const TextStyle(color: EditorialTokens.ink, fontSize: 13),
                decoration: InputDecoration(
                  labelText: widget.labelText,
                  labelStyle: const TextStyle(color: EditorialTokens.inkMuted, fontSize: 12),
                  hintText: widget.hintText,
                  hintStyle: const TextStyle(color: EditorialTokens.inkSubtle, fontSize: 11.5),
                ),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(null),
          child: const Text('取消', style: TextStyle(color: EditorialTokens.inkMuted)),
        ),
        FilledButton(
          style: FilledButton.styleFrom(
            backgroundColor: EditorialTokens.primaryCta,
            foregroundColor: Colors.white,
          ),
          onPressed: () => Navigator.of(context).pop(_ctrl.text.trim()),
          child: Text(widget.confirmLabel),
        ),
      ],
    );
  }
}

/// Mindful Invincible Mode + OpenLock DeviceAdmin + Blocker-App 延迟解锁三位一体防绕过护盾卡。
class InvincibleShieldCard extends StatefulWidget {
  const InvincibleShieldCard({
    super.key,
    required this.channel,
    required this.status,
    required this.onChanged,
    this.onMessage,
  });

  final ProactiveChannel channel;
  final Map<String, dynamic> status;
  final VoidCallback onChanged;
  final ValueChanged<String>? onMessage;

  @override
  State<InvincibleShieldCard> createState() => _InvincibleShieldCardState();
}

class _InvincibleShieldCardState extends State<InvincibleShieldCard> {
  int _selectedDelayMin = 15;
  bool _busy = false;

  void _emit(String msg) {
    if (widget.onMessage != null) {
      widget.onMessage!(msg);
    } else if (mounted) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(msg)));
    }
  }

  Future<void> _armInvincible() async {
    if (_busy) return;
    setState(() => _busy = true);
    final res = await widget.channel.setInvincibleArmed(delayMinutes: _selectedDelayMin);
    if (!mounted) return;
    setState(() => _busy = false);
    widget.onChanged();
    _emit(
      res?['ok'] == true
          ? '已启动 Mindful Invincible 硬锁（延迟解锁冷却 ${_selectedDelayMin}m，影子模式已关闭）'
          : '启动硬锁失败',
    );
  }

  Future<void> _openDelayedUnlockDialog(String challengePhrase) async {
    final res = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _DelayedUnlockRequestDialog(
        channel: widget.channel,
        challengePhrase: challengePhrase,
      ),
    );
    if (!mounted || res == null) return;
    widget.onChanged();
    _emit('${res['message'] ?? '已提交延迟解锁申请'}');
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.status;
    final armed = s['invincibleEnabled'] == true;
    final adminActive = s['deviceAdminActive'] == true;
    final delayMin = EditorialTokens.asInt(s['delayUnlockMinutes'], _selectedDelayMin);
    final challenge = '${s['challengePhrase'] ?? '我确认放弃当前护盾并承担后果'}';
    final pendingId = '${s['pendingUnlockId'] ?? ''}';
    final pendingTarget = '${s['pendingUnlockTarget'] ?? ''}';
    final pendingReason = '${s['pendingUnlockReason'] ?? ''}';
    final pendingReady = s['pendingReady'] == true;
    final remSec = EditorialTokens.asInt(s['pendingRemainingSec']);
    final skewCount = EditorialTokens.asInt(s['clockSkewPenalties']);
    final strictSchedEn = s['strictScheduleEnabled'] == true;
    final strictSchedActive = s['strictScheduleActiveNow'] == true;
    final strictStartMin = EditorialTokens.asInt(s['strictScheduleStartMin'], 8 * 60 + 30);
    final strictEndMin = EditorialTokens.asInt(s['strictScheduleEndMin'], 12 * 60);
    final tamperStreak = EditorialTokens.asInt(s['tamperStreak']);
    final svgMap = EditorialTokens.asMap(s['shortVideoGuard']);
    final svgEnabled = svgMap['enabled'] == true;
    final svgCount = EditorialTokens.asInt(svgMap['blockedTodayCount']);

    String fmtHm(int mins) => '${(mins ~/ 60).toString().padLeft(2, '0')}:${(mins % 60).toString().padLeft(2, '0')}';

    String formatRem(int sec) {
      if (sec <= 0) return '0s';
      final m = sec ~/ 60;
      final r = sec % 60;
      return m > 0 ? '${m}m ${r.toString().padLeft(2, '0')}s' : '${r}s';
    }

    return MengToGlassCard(
      key: const ValueKey('invincible-shield-card'),
      highlighted: armed,
      showCorners: true,
      accent: armed ? EditorialTokens.crimson : EditorialTokens.goldBright,
      leftAccentColor: armed ? EditorialTokens.crimson : null,
      elevation: armed ? MengToElevation.md : MengToElevation.sm,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                armed ? Icons.gpp_good_rounded : Icons.shield_outlined,
                color: armed ? EditorialTokens.crimson : EditorialTokens.goldBright,
                size: 18,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      armed
                          ? 'MINDFUL INVINCIBLE // 硬锁守护中'
                          : 'ANTI-BYPASS TRIAD // 防绕过护盾',
                      style: EditorialTokens.monoStyle.copyWith(
                        color: armed ? EditorialTokens.crimson : EditorialTokens.goldBright,
                        fontSize: 9.5,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      armed
                          ? '不可绕过默认锁已激活（通知栏秒解已封堵 · 改设置需冷静冷却）'
                          : 'Mindful 硬锁 + OpenLock 防卸载 + Blocker-App 延迟解锁',
                      style: const TextStyle(
                        color: EditorialTokens.ink,
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              MonoTag(
                text: armed ? 'INVINCIBLE ON' : 'INVINCIBLE OFF',
                color: armed ? EditorialTokens.crimson : EditorialTokens.inkMuted,
              ),
              MonoTag(
                text: adminActive ? 'OPENLOCK ADMIN ON' : 'ADMIN OFF',
                color: adminActive ? EditorialTokens.emerald : EditorialTokens.gold,
              ),
              MonoTag(
                text: 'COOLDOWN ${delayMin}m',
                color: EditorialTokens.sky,
              ),
              if (skewCount > 0)
                MonoTag(
                  text: 'TIME-TAMPER x$skewCount',
                  color: EditorialTokens.crimson,
                ),
              if (strictSchedEn)
                MonoTag(
                  text: strictSchedActive
                      ? 'STRICT WIN ${fmtHm(strictStartMin)}-${fmtHm(strictEndMin)}'
                      : 'WIN ${fmtHm(strictStartMin)}-${fmtHm(strictEndMin)}',
                  color: strictSchedActive ? EditorialTokens.crimson : EditorialTokens.goldBright,
                ),
              if (svgEnabled)
                MonoTag(
                  text: 'SHORT-VID OFF · $svgCount',
                  color: EditorialTokens.emerald,
                ),
              if (tamperStreak > 0)
                MonoTag(
                  text: 'TAMPER $tamperStreak/2->LOCK',
                  color: EditorialTokens.crimson,
                ),
            ],
          ),
          const SizedBox(height: 10),
          if (!armed) ...[
            Wrap(
              spacing: 6,
              runSpacing: 6,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  '冷静延迟：',
                  style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkMuted, fontSize: 11),
                ),
                for (final m in const [10, 15, 30, 60])
                  ChoiceChip(
                    label: Text('${m}m', style: EditorialTokens.monoStyle.copyWith(fontSize: 11)),
                    selected: _selectedDelayMin == m,
                    onSelected: _busy ? null : (_) => setState(() => _selectedDelayMin = m),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.icon(
                  key: const ValueKey('invincible-arm-btn'),
                  style: FilledButton.styleFrom(
                    backgroundColor: EditorialTokens.primaryCta,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: _busy ? null : () => unawaited(_armInvincible()),
                  icon: const Icon(Icons.lock_rounded, size: 15),
                  label: Text('开启硬锁 (${_selectedDelayMin}m 冷却)', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                ),
                if (!adminActive)
                  OutlinedButton.icon(
                    key: const ValueKey('invincible-device-admin-btn'),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: EditorialTokens.ink,
                      side: const BorderSide(color: EditorialTokens.hairlineStrong),
                      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                    onPressed: _busy
                        ? null
                        : () async {
                            await widget.channel.requestDeviceAdmin();
                            widget.onChanged();
                          },
                    icon: const Icon(Icons.admin_panel_settings_outlined, size: 15),
                    label: const Text('激活设备管理器防卸载', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                  ),
              ],
            ),
          ] else if (pendingId.isNotEmpty) ...[
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: (pendingReady ? EditorialTokens.emerald : EditorialTokens.goldBright).withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: (pendingReady ? EditorialTokens.emerald : EditorialTokens.goldBright).withValues(alpha: 0.35),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    pendingReady
                        ? '冷却期已满 · 解锁窗口已开启（10 分钟内有效）'
                        : 'Blocker-App 冷静倒计时中 · 剩余 ${formatRem(remSec)}',
                    style: TextStyle(
                      color: pendingReady ? EditorialTokens.emerald : EditorialTokens.goldBright,
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    '目标：$pendingTarget · 理由：$pendingReason',
                    style: const TextStyle(color: EditorialTokens.inkBody, fontSize: 11.5),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      if (pendingReady)
                        FilledButton(
                          key: const ValueKey('invincible-consume-unlock-btn'),
                          style: FilledButton.styleFrom(
                            backgroundColor: EditorialTokens.emerald,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                          ),
                          onPressed: _busy
                              ? null
                              : () async {
                                  setState(() => _busy = true);
                                  final res = await widget.channel.consumeDelayedUnlock(target: pendingTarget);
                                  if (!mounted) return;
                                  setState(() => _busy = false);
                                  widget.onChanged();
                                  _emit('${res?['message'] ?? '已确认解锁'}');
                                },
                          child: const Text('立即确认解锁', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                        ),
                      OutlinedButton(
                        key: const ValueKey('invincible-cancel-unlock-btn'),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: EditorialTokens.ink,
                          side: const BorderSide(color: EditorialTokens.hairlineStrong),
                          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
                        ),
                        onPressed: _busy
                            ? null
                            : () async {
                                setState(() => _busy = true);
                                final res = await widget.channel.cancelDelayedUnlock();
                                if (!mounted) return;
                                setState(() => _busy = false);
                                widget.onChanged();
                                _emit('${res?['message'] ?? '已撤销申请'}');
                              },
                        child: const Text('撤销并维持硬锁', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ] else ...[
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                OutlinedButton.icon(
                  key: const ValueKey('invincible-request-unlock-btn'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: EditorialTokens.crimson,
                    side: BorderSide(color: EditorialTokens.crimson.withValues(alpha: 0.4)),
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: _busy ? null : () => unawaited(_openDelayedUnlockDialog(challenge)),
                  icon: const Icon(Icons.timer_outlined, size: 15),
                  label: Text('申请延迟解锁 (${delayMin}m 冷却 + 口令)', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                ),
                if (!adminActive)
                  OutlinedButton.icon(
                    key: const ValueKey('invincible-device-admin-btn'),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: EditorialTokens.ink,
                      side: const BorderSide(color: EditorialTokens.hairlineStrong),
                      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    ),
                    onPressed: _busy
                        ? null
                        : () async {
                            await widget.channel.requestDeviceAdmin();
                            widget.onChanged();
                          },
                    icon: const Icon(Icons.admin_panel_settings_outlined, size: 15),
                    label: const Text('激活设备管理器防卸载', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                  ),
              ],
            ),
          ],
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 10),
            child: Divider(color: EditorialTokens.hairline, height: 1),
          ),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'OpenLock 定时不可取消硬锁窗（${fmtHm(strictStartMin)}–${fmtHm(strictEndMin)}）',
                      style: const TextStyle(color: EditorialTokens.ink, fontSize: 11.5, fontWeight: FontWeight.w700),
                    ),
                    const Text(
                      '窗内禁发延迟解锁；连续翻设置 >=2 次直呼 lockNow() 息屏',
                      style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 10.5),
                    ),
                  ],
                ),
              ),
              Switch.adaptive(
                key: const ValueKey('invincible-strict-schedule-switch'),
                value: strictSchedEn,
                activeTrackColor: EditorialTokens.crimson,
                onChanged: _busy
                    ? null
                    : (v) async {
                        setState(() => _busy = true);
                        final res = await widget.channel.setStrictSchedule(
                          enabled: v,
                          startMin: strictStartMin,
                          endMin: strictEndMin,
                        );
                        if (!mounted) return;
                        setState(() => _busy = false);
                        widget.onChanged();
                        _emit('${res?['message'] ?? (v ? '已开启定时不可取消窗' : '已关闭定时硬锁窗')}');
                      },
              ),
            ],
          ),
          if (strictSchedEn) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: [
                for (final slot in const [
                  ('早盘 08:30-12:00', 510, 720),
                  ('午战 14:00-17:30', 840, 1050),
                  ('守夜 23:00-07:00', 1380, 420),
                ])
                  ChoiceChip(
                    label: Text(slot.$1, style: const TextStyle(fontSize: 10.5)),
                    selected: strictStartMin == slot.$2 && strictEndMin == slot.$3,
                    onSelected: _busy
                        ? null
                        : (_) async {
                            setState(() => _busy = true);
                            final res = await widget.channel.setStrictSchedule(
                              enabled: true,
                              startMin: slot.$2,
                              endMin: slot.$3,
                            );
                            if (!mounted) return;
                            setState(() => _busy = false);
                            widget.onChanged();
                            _emit('${res?['message'] ?? '已切换硬锁时间窗'}');
                          },
                  ),
              ],
            ),
          ],
          const SizedBox(height: 6),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Mindful 应用内短视频拦截${svgCount > 0 ? ' · 今日拦 $svgCount 次' : ''}',
                      style: const TextStyle(color: EditorialTokens.ink, fontSize: 11.5, fontWeight: FontWeight.w700),
                    ),
                    const Text(
                      '精准击落视频号/B站竖屏/抖快/小红书视频流，保留微信聊天与横屏网课',
                      style: TextStyle(color: EditorialTokens.inkMuted, fontSize: 10.5),
                    ),
                  ],
                ),
              ),
              Switch.adaptive(
                key: const ValueKey('invincible-short-video-switch'),
                value: svgEnabled,
                activeTrackColor: EditorialTokens.emerald,
                onChanged: _busy
                    ? null
                    : (v) async {
                        setState(() => _busy = true);
                        await widget.channel.setShortVideoGuard(enabled: v);
                        if (!mounted) return;
                        setState(() => _busy = false);
                        widget.onChanged();
                        _emit(v ? '已开启应用内短视频精准拦截（聊天与网课不受影响）' : '已暂停短视频拦截');
                      },
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _DelayedUnlockRequestDialog extends StatefulWidget {
  const _DelayedUnlockRequestDialog({
    required this.channel,
    required this.challengePhrase,
  });

  final ProactiveChannel channel;
  final String challengePhrase;

  @override
  State<_DelayedUnlockRequestDialog> createState() => _DelayedUnlockRequestDialogState();
}

class _DelayedUnlockRequestDialogState extends State<_DelayedUnlockRequestDialog> {
  final _reasonCtrl = TextEditingController();
  final _phraseCtrl = TextEditingController();
  String _target = 'invincible_off';
  String? _error;
  bool _submitting = false;

  @override
  void dispose() {
    _reasonCtrl.dispose();
    _phraseCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_submitting) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    final res = await widget.channel.requestDelayedUnlock(
      target: _target,
      reason: _reasonCtrl.text.trim(),
      phrase: _phraseCtrl.text.trim(),
    );
    if (!mounted) return;
    if (res?['ok'] == true) {
      Navigator.of(context).pop(res);
    } else {
      setState(() {
        _submitting = false;
        _error = '${res?['message'] ?? res?['error'] ?? '校验失败，请检查理由与承诺口令'}';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: EditorialTokens.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: EditorialTokens.hairlineStrong),
      ),
      title: const Text(
        'Blocker-App 延迟解锁申请',
        style: TextStyle(color: EditorialTokens.ink, fontSize: 15.5, fontWeight: FontWeight.w800),
      ),
      content: SingleChildScrollView(
        child: SizedBox(
          width: double.maxFinite,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  ChoiceChip(
                    label: const Text('关闭 Invincible 硬锁', style: TextStyle(fontSize: 11)),
                    selected: _target == 'invincible_off',
                    onSelected: (_) => setState(() => _target = 'invincible_off'),
                  ),
                  ChoiceChip(
                    label: const Text('允许切入测试模式', style: TextStyle(fontSize: 11)),
                    selected: _target == 'shadow_on',
                    onSelected: (_) => setState(() => _target = 'shadow_on'),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(
                key: const ValueKey('delayed-unlock-reason-field'),
                controller: _reasonCtrl,
                maxLines: 2,
                style: const TextStyle(color: EditorialTokens.ink, fontSize: 13),
                decoration: const InputDecoration(
                  labelText: '客观解锁理由（至少 6 字）*',
                  hintText: '如：需要外出办理身份证补办与线下社保核验',
                ),
              ),
              const SizedBox(height: 10),
              SelectableText(
                '请完整抄写承诺口令：${widget.challengePhrase}',
                style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.goldBright, fontSize: 11),
              ),
              const SizedBox(height: 6),
              TextField(
                key: const ValueKey('delayed-unlock-phrase-field'),
                controller: _phraseCtrl,
                style: const TextStyle(color: EditorialTokens.ink, fontSize: 13),
                decoration: const InputDecoration(
                  labelText: '输入上方承诺口令 *',
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Text(_error!, style: const TextStyle(color: EditorialTokens.crimson, fontSize: 11.5)),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(null),
          child: const Text('取消', style: TextStyle(color: EditorialTokens.inkMuted)),
        ),
        FilledButton(
          key: const ValueKey('delayed-unlock-submit-btn'),
          style: FilledButton.styleFrom(
            backgroundColor: EditorialTokens.crimson,
            foregroundColor: Colors.white,
          ),
          onPressed: _submitting ? null : () => unawaited(_submit()),
          child: const Text('提交进入冷却倒计时'),
        ),
      ],
    );
  }
}
