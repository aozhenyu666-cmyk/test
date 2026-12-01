import 'dart:ui' show FontFeature, ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// MengTo × Obsidian 暗墨玻璃与工程边框设计系统（framed-tech-dark-border-gradient / dark-glass-clean-layout / beautiful-shadows）。
class EditorialTokens {
  EditorialTokens._();

  static const Color bg = Color(0xFF0B0B0D);
  static const Color surface = Color(0xFF131215);
  static const Color surfaceRaised = Color(0xFF1C1A1F);
  static const Color surfaceInset = Color(0xFF0F0F12);
  static const Color glassFill = Color(0xB8141318);
  static const Color glassFillStrong = Color(0xE0141318);

  static const Color ink = Color(0xFFF6F2EA);
  static const Color inkBody = Color(0xFFDED8CC);
  static const Color inkMuted = Color(0xFF9E978B);
  static const Color inkSubtle = Color(0xFF6C665C);

  static const Color gold = Color(0xFFE5A962);
  static const Color goldBright = Color(0xFFFFF1D4);
  static const Color emerald = Color(0xFF5CC589);
  static const Color crimson = Color(0xFFE06863);
  static const Color sky = Color(0xFF72B2E8);

  static const Color hairline = Color(0x22F6F2EA);
  static const Color hairlineStrong = Color(0x40F6F2EA);
  static const Color hairlineGold = Color(0x4DE5A962);

  static const TextStyle monoStyle = TextStyle(
    fontFamily: 'monospace',
    fontFeatures: [FontFeature.tabularFigures()],
    letterSpacing: 0.4,
  );

  /// Layered neutral shadows translated from `beautiful-shadows`.
  static const List<BoxShadow> shadowsSm = [
    BoxShadow(color: Color(0x38000000), blurRadius: 4, offset: Offset(0, 2)),
    BoxShadow(color: Color(0x24000000), blurRadius: 1, offset: Offset(0, 1)),
  ];

  static const List<BoxShadow> shadowsMd = [
    BoxShadow(color: Color(0x2E000000), blurRadius: 3, offset: Offset(0, 1)),
    BoxShadow(color: Color(0x38000000), blurRadius: 10, offset: Offset(0, 5)),
    BoxShadow(color: Color(0x44000000), blurRadius: 22, offset: Offset(0, 12)),
  ];

  static const List<BoxShadow> shadowsLg = [
    BoxShadow(color: Color(0x36000000), blurRadius: 6, offset: Offset(0, 2)),
    BoxShadow(color: Color(0x4A000000), blurRadius: 20, offset: Offset(0, 10)),
    BoxShadow(color: Color(0x66000000), blurRadius: 48, offset: Offset(0, 24)),
  ];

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
    final c = accent ?? gold;
    if (highlighted) {
      return LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [
          goldBright.withValues(alpha: 0.42),
          c.withValues(alpha: 0.56),
          ink.withValues(alpha: 0.08),
        ],
        stops: const [0.0, 0.48, 1.0],
      );
    }
    return LinearGradient(
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
      colors: [
        ink.withValues(alpha: 0.22),
        ink.withValues(alpha: 0.09),
        ink.withValues(alpha: 0.03),
      ],
      stops: const [0.0, 0.45, 1.0],
    );
  }

  static BoxDecoration cardDeco({bool highlighted = false, double radius = 16}) => BoxDecoration(
        color: surface,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: highlighted ? hairlineGold : hairline, width: highlighted ? 1.15 : 0.9),
        boxShadow: highlighted ? shadowsMd : shadowsSm,
      );

  static Widget pillBadge(String text, {Color color = gold, Color? bg}) =>
      MonoTag(text: text, color: color, bg: bg);
}

enum MengToElevation { none, sm, md, lg }

/// 1px 方向性渐变描边暗玻璃卡片 + 顶部高光脊线 + 可选 4px 角标 + 线型左侧状态条。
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
    final resolvedFill = fillColor ?? (highlighted ? EditorialTokens.surfaceRaised : EditorialTokens.surface);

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
                      EditorialTokens.ink.withValues(alpha: highlighted ? 0.045 : 0.025),
                      Colors.transparent,
                    ],
                    stops: const [0.0, 0.36],
                  ),
                  color: resolvedFill,
                ),
              ),
            ),
            // Subtle 1px specular top edge highlight
            Positioned(
              left: 0,
              right: 0,
              top: 0,
              height: 1,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [
                      Colors.transparent,
                      (highlighted ? (accent ?? EditorialTokens.goldBright) : EditorialTokens.ink)
                          .withValues(alpha: highlighted ? 0.24 : 0.12),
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
                width: 2.5,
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
      final cornerColor = highlighted ? EditorialTokens.gold : EditorialTokens.hairlineStrong;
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
        width: 4,
        height: 4,
        decoration: BoxDecoration(
          color: color,
          borderRadius: BorderRadius.circular(0.5),
        ),
      );
}

/// 真实毛玻璃浮层容器（仅用于浮动停靠舱与底部弹层，避免滚动列表帧率下降）。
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
            decoration: BoxDecoration(
              color: EditorialTokens.glassFillStrong,
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  EditorialTokens.ink.withValues(alpha: 0.06),
                  EditorialTokens.glassFill,
                ],
                stops: const [0.0, 0.35],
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

/// 工程容器垂直参考线 + 顶部温琥珀暗场光晕（参考 container-lines 与 editorial-tech）。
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
    return Stack(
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
                    EditorialTokens.gold.withValues(alpha: 0.10),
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
          child: IgnorePointer(child: ColoredBox(color: EditorialTokens.ink.withValues(alpha: 0.06))),
        ),
        Positioned(
          right: inset,
          top: 0,
          bottom: 0,
          width: 1,
          child: IgnorePointer(child: ColoredBox(color: EditorialTokens.ink.withValues(alpha: 0.06))),
        ),
      ],
    );
  }
}

/// 两位等宽章节编号 `01` + 标题 + 细分割线（遵循 number-details）。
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
              color: EditorialTokens.gold.withValues(alpha: 0.85),
              fontSize: 10.5,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(width: 6),
          Text(
            '//',
            style: EditorialTokens.monoStyle.copyWith(color: EditorialTokens.inkSubtle, fontSize: 10),
          ),
          const SizedBox(width: 6),
          Text(
            title,
            style: const TextStyle(
              color: EditorialTokens.ink,
              fontSize: 13.5,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.2,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Container(
              height: 1,
              color: EditorialTokens.hairline,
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
    this.color = EditorialTokens.gold,
    this.bg,
  });

  final String text;
  final Color color;
  final Color? bg;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2.5),
      decoration: BoxDecoration(
        color: bg ?? color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.40), width: 0.8),
      ),
      child: Text(
        text,
        style: EditorialTokens.monoStyle.copyWith(
          color: color,
          fontSize: 10.5,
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
              color: color.withValues(alpha: 0.20),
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
              color: EditorialTokens.ink.withValues(alpha: 0.22),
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
                      color: EditorialTokens.gold,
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

/// 自管理 TextEditingController 生命周期的暗墨玻璃输入弹窗（彻底杜绝退场动画期内过早 dispose 报错）。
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
      backgroundColor: EditorialTokens.surfaceRaised,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: const BorderSide(color: EditorialTokens.hairlineGold),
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
          child: const Text('取消'),
        ),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: EditorialTokens.gold, foregroundColor: EditorialTokens.bg),
          onPressed: () => Navigator.of(context).pop(_ctrl.text.trim()),
          child: Text(widget.confirmLabel),
        ),
      ],
    );
  }
}
