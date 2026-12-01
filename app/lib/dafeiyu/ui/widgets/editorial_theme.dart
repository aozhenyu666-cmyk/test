import 'package:flutter/material.dart';

/// 暖深炭墨 × 羊皮纸白 × 琥珀鎏金 编辑设计语言（对齐原版《万世铭》与极简暗色高对比可读性）。
class EditorialTokens {
  EditorialTokens._();

  static const Color bg = Color(0xFF141311);
  static const Color surface = Color(0xFF1E1C19);
  static const Color surfaceRaised = Color(0xFF26231F);
  static const Color surfaceInset = Color(0xFF191714);
  static const Color ink = Color(0xFFF6F2EA);
  static const Color inkBody = Color(0xFFE4DDD1);
  static const Color inkMuted = Color(0xFFB3AA9B);
  static const Color inkSubtle = Color(0xFF7D7567);
  static const Color gold = Color(0xFFE5A962);
  static const Color goldBright = Color(0xFFFFF2D6);
  static const Color emerald = Color(0xFF69C58E);
  static const Color crimson = Color(0xFFE06C65);
  static const Color sky = Color(0xFF73B5E8);
  static const Color hairline = Color(0x2AF6F2EA);
  static const Color hairlineGold = Color(0x4DE5A962);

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

  static BoxDecoration cardDeco({bool highlighted = false, double radius = 16}) => BoxDecoration(
        color: surface,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: highlighted ? hairlineGold : hairline, width: highlighted ? 1.2 : 1),
      );

  static Widget pillBadge(String text, {Color color = gold, Color? bg}) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: bg ?? color.withValues(alpha: 0.14),
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: color.withValues(alpha: 0.45), width: 0.8),
        ),
        child: Text(
          text,
          style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 0.2),
        ),
      );
}
