import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../ui/common/list_page_row.dart';
import '../../ui/common/overview_card.dart';
import '../../ui/common/segmented_pill.dart';
import '../../ui/common/status_chip.dart';
import '../../ui/shell/page_frame.dart';
import '../../ui/theme/app_icons.dart';
import '../../ui/theme/theme.dart';
import '../bank/bank_text_extract.dart';
import '../channels/proactive_state.dart';
import 'quiz_practice_page.dart';
import 'review_page.dart';
import 'widgets/editorial_theme.dart';

const String _fallbackGeminiTemplate = '''请把我今天收集的零散资料/笔记/错题/截图内容，整理加工成一份【混合知识卡与防遗忘题库 JSON】，方便我直接导入 DSH Go 题库中心并在锁屏刷题巩固。

请严格按以下三种形态（kind）按内容特点混排：
1. "mcq"（客观选择题，答对计 1 题进度）：必须包含 2~4 个 "选项"、"答案"（大写字母如 "B"）、"解析"。
2. "card"（知识展示/规律卡，自评「我读懂了/还不熟」计 0.7 题进度）：无需选项，"题干" 写核心规律/触发场景/避坑边界，"答案" 可写记忆锚点或省略，"解析" 写补充说明。
3. "short_qa"（总结+小问题卡，先思考后看答案再自评计 0.7 题进度）：无需选项，"题干" 上半段给精华总结、下半段提 1 个核心小问题，"答案" 给参考答案，"解析" 给延伸要点。

只输出一个 ```json 代码块：
```json
{
  "名称": "今日收集 · 主题",
  "题目": [
    {
      "kind": "mcq",
      "题型": "概念辨析",
      "题干": "……",
      "选项": ["选项A", "选项B", "选项C", "选项D"],
      "答案": "B",
      "解析": "……"
    },
    {
      "kind": "card",
      "题型": "知识卡",
      "题干": "【核心结论】……\\n【触发场景】……",
      "答案": "一句话记忆锚点",
      "解析": "补充提醒"
    },
    {
      "kind": "short_qa",
      "题型": "小问题",
      "题干": "【要点总结】……\\n\\n【思考小问题】为什么……？",
      "答案": "参考答案……",
      "解析": "评分要点……"
    }
  ]
}
```''';

String _kindLabel(String? kind) => switch (kind) {
  'card' => '展示卡',
  'short_qa' => '小问题',
  'review' => '复习卡',
  _ => '选择',
};

String _formatImportedAt(Object? rawMs) {
  final ms = rawMs is num ? rawMs.toInt() : 0;
  if (ms <= 0) return '刚导入';
  final dt = DateTime.fromMillisecondsSinceEpoch(ms).toLocal();
  String two(int v) => v.toString().padLeft(2, '0');
  return '${dt.year}-${two(dt.month)}-${two(dt.day)} ${two(dt.hour)}:${two(dt.minute)}';
}

/// 备考题库与锁屏刷题解锁中心（默认：答对 10 题解锁 5 分钟）。
class BankManagerPage extends StatefulWidget {
  const BankManagerPage({super.key, this.channel});

  final ProactiveChannel? channel;

  static Future<void> open(BuildContext context, {ProactiveChannel? channel}) => Navigator.of(context).push(
    MaterialPageRoute<void>(builder: (_) => BankManagerPage(channel: channel)),
  );

  @override
  State<BankManagerPage> createState() => _BankManagerPageState();
}

class _BankManagerPageState extends State<BankManagerPage> {
  late final ProactiveChannel _channel = widget.channel ?? ProactiveChannel();
  final _nameCtrl = TextEditingController(text: '考公/备考真题库');
  final _rawCtrl = TextEditingController();

  bool _loading = true;
  bool _busy = false;
  bool _appendMode = false;
  String? _banner;
  Map<String, dynamic>? _lintReport;
  Map<String, dynamic> _bankData = const {};
  List<Map<String, dynamic>> _banksOverride = const [];
  bool _hasBanksOverride = false;
  Map<String, dynamic>? _review;

  @override
  void initState() {
    super.initState();
    unawaited(_refresh());
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _rawCtrl.dispose();
    super.dispose();
  }

  List<Map<String, dynamic>> get _banks {
    final raw = _hasBanksOverride ? _banksOverride : _bankData['banks'];
    if (raw is! List) return const [];
    return [for (final item in raw) if (item is Map) Map<String, dynamic>.from(item)];
  }

  Future<void> _refresh() async {
    final both = await Future.wait([_channel.bankOp(), _channel.reviewOp({'action': 'summary'})]);
    final res = both[0];
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (res != null) {
        _bankData = res;
        _hasBanksOverride = false;
      }
      _review = both[1];
    });
  }

  Future<void> _refreshCatalogOnly() async {
    setState(() => _busy = true);
    final res = await _channel.bankOp({'action': 'list_banks'});
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (res != null && res['ok'] == true) {
        final raw = res['banks'];
        if (raw is List) {
          _banksOverride = [for (final item in raw) if (item is Map) Map<String, dynamic>.from(item)];
          _hasBanksOverride = true;
        }
        _bankData = {
          ..._bankData,
          if (res['bankName'] != null) 'bankName': res['bankName'],
          if (res['bankTotal'] != null) 'bankTotal': res['bankTotal'],
          if (res['wrongCount'] != null) 'wrongCount': res['wrongCount'],
        };
      }
    });
  }

  Future<void> _toggleBank(String bankId, bool enabled) async {
    setState(() => _busy = true);
    final res = await _channel.bankOp({'action': 'toggle_bank', 'bankId': bankId, 'enabled': enabled});
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (res != null && res['ok'] == true && res['banks'] is List) {
        _banksOverride = [for (final item in res['banks'] as List) if (item is Map) Map<String, dynamic>.from(item)];
        _hasBanksOverride = true;
      }
      _banner = res?['ok'] == true ? (enabled ? '已启用该套题库参与抽题' : '已停用该套题库') : '切换状态失败';
    });
  }

  Future<void> _openBankDetail(Map<String, dynamic> bankSummary) async {
    final bankId = '${bankSummary['id'] ?? ''}'.trim();
    if (bankId.isEmpty) return;
    final changed = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => _BankDetailPage(
          channel: _channel,
          bankId: bankId,
          initialBank: bankSummary,
        ),
      ),
    );
    if (mounted) {
      if (changed == true) {
        setState(() => _banner = '题库目录已更新');
      }
      unawaited(_refresh());
    }
  }

  Future<void> _openPractice({
    String bankId = '',
    String bankName = '',
    String kind = '',
    String scope = 'all',
    String? title,
  }) async {
    await QuizPracticePage.open(
      context,
      channel: _channel,
      bankId: bankId,
      bankName: bankName,
      kind: kind,
      scope: scope,
      title: title,
    );
    if (mounted) unawaited(_refresh());
  }

  Future<void> _copyGeminiTemplate() async {
    setState(() => _busy = true);
    final res = await _channel.bankOp({'action': 'gemini_template'});
    final tpl = (res?['template'] is String && (res!['template'] as String).trim().isNotEmpty)
        ? res['template'] as String
        : _fallbackGeminiTemplate;
    await Clipboard.setData(ClipboardData(text: tpl));
    if (!mounted) return;
    setState(() {
      _busy = false;
      _banner = '已复制给 Gemini 的混合知识卡/题库生成模板，去 Gemini 粘贴今日收集内容即可生成可导入 JSON';
    });
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('已复制 Gemini 混合知识卡/题库生成模板')),
    );
  }

  Future<void> _updateConfig({int? requiredCount, int? unlockMinutes}) async {
    setState(() => _busy = true);
    final res = await _channel.bankOp({
      'action': 'set_config',
      'requiredCount': ?requiredCount,
      'unlockMinutes': ?unlockMinutes,
    });
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _banner = res?['ok'] == true ? '已保存锁屏刷题解锁参数' : '保存失败，请检查引擎连接';
    });
  }

  /// 选文件导入：可以一次选多个；Word / Excel 先在手机上抽成文字；每个文件先预览解析结果，确认后再入库。
  Future<void> _pickFileImport() async {
    List<PlatformFile> picked;
    try {
      picked = await FilePicker.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['json', 'txt', 'md', 'csv', 'tsv', 'docx', 'xlsx', 'doc', 'pdf'],
      );
    } on Exception catch (e) {
      if (mounted) setState(() => _banner = '打不开文件选择器：$e');
      return;
    }
    if (picked.isEmpty || !mounted) return;
    setState(() {
      _busy = true;
      _banner = '读取 ${picked.length} 个文件…';
    });
    final preErrors = <String>[];
    final validPreps = <_PreparedUpload>[];
    String firstSample = '';
    var first = true;
    for (final f in picked) {
      try {
        final bytes = BytesBuilder(copy: false);
        await for (final chunk in f.readAsByteStream()) {
          bytes.add(chunk);
          if (bytes.length > 20 * 1024 * 1024) throw const FormatException('文件超过 20MB');
        }
        final ext = extractBankText(f.name, bytes.takeBytes());
        if (ext.text.trim().isEmpty) {
          preErrors.add('「${f.name}」：${ext.problem ?? '是空的'}');
          continue;
        }
        final bankName = picked.length == 1 ? f.name.replaceAll(RegExp(r'\.[^.]+$'), '') : _nameCtrl.text.trim();
        final prep = await _previewUploadText(
          ext.text,
          name: bankName,
          append: first ? _appendMode : true,
          label: f.name,
          extractProblem: ext.problem,
        );
        final res = prep.preview;
        final count = _previewCount(res);
        if (res == null || res['ok'] != true || count == 0) {
          final err = '${res?['error'] ?? (res == null ? '引擎没应答' : '未能识别出题目格式')}';
          preErrors.add('「${f.name}」：$err');
          if (firstSample.isEmpty && '${res?['sample'] ?? ''}'.trim().isNotEmpty) {
            firstSample = '${res?['sample']}';
          }
          continue;
        }
        first = false;
        validPreps.add(prep);
      } on Exception catch (e) {
        preErrors.add('「${f.name}」读取失败：$e');
      }
    }
    if (!mounted) return;
    if (validPreps.isEmpty) {
      final errText = preErrors.isEmpty ? '未能识别出题目格式' : preErrors.join('\n');
      setState(() {
        _busy = false;
        _banner = errText;
      });
      await _showPreviewErrorDialog(title: '文件未能识别题目', error: errText, sample: firstSample);
      return;
    }
    setState(() {
      _busy = false;
      _banner = null;
    });
    final confirmed = await _showImportPreviewSheet(validPreps, preErrors: preErrors);
    if (confirmed != true || !mounted) return;
    setState(() {
      _busy = true;
      _banner = '正在入库…';
    });
    final lines = <String>[...preErrors];
    for (final prep in validPreps) {
      final res = await _commitPrepared(prep);
      lines.add(_reportLine(prep.label, res) + (prep.extractProblem != null ? '（${prep.extractProblem}）' : ''));
    }
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _banner = lines.join('\n');
    });
  }

  /// 一份文字先发给引擎做解析预览：小的一次传，大的分块传（begin → chunk… → finish previewOnly:true）。
  Future<_PreparedUpload> _previewUploadText(
    String text, {
    required String name,
    required bool append,
    String label = '',
    String? extractProblem,
  }) async {
    final bankName = name.isEmpty ? '备考真题库' : name;
    if (utf8.encode(text).length < 10 * 1024) {
      final res = await _channel.bankOp({
        'action': 'import',
        'name': bankName,
        'raw': text,
        'append': append,
        'previewOnly': true,
      });
      return _PreparedUpload(
        label: label,
        bankName: bankName,
        raw: text,
        append: append,
        chunked: false,
        uploadId: null,
        preview: res,
        extractProblem: extractProblem,
      );
    }
    final id = 'u${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}';
    final begin = await _channel.bankOp({'action': 'import-begin', 'uploadId': id});
    if (begin?['ok'] != true) {
      return _PreparedUpload(
        label: label,
        bankName: bankName,
        raw: text,
        append: append,
        chunked: true,
        uploadId: id,
        preview: const {'ok': false, 'error': '引擎没应答（开始上传失败）'},
        extractProblem: extractProblem,
      );
    }
    final parts = chunkText(text);
    for (var i = 0; i < parts.length; i++) {
      if (mounted) setState(() => _banner = '上传${label.isEmpty ? '' : '「$label」'} ${i + 1}/${parts.length}…');
      final r = await _channel.bankOp({'action': 'import-chunk', 'uploadId': id, 'index': i, 'text': parts[i]});
      if (r?['ok'] != true) {
        return _PreparedUpload(
          label: label,
          bankName: bankName,
          raw: text,
          append: append,
          chunked: true,
          uploadId: id,
          preview: {'ok': false, 'error': '第 ${i + 1} 块没传上：${r?['error'] ?? '引擎没应答'}'},
          extractProblem: extractProblem,
        );
      }
    }
    if (mounted) setState(() => _banner = '解析预览${label.isEmpty ? '' : '「$label」'}…');
    final res = await _channel.bankOp({
      'action': 'import-finish',
      'uploadId': id,
      'name': bankName,
      'append': append,
      'previewOnly': true,
    });
    final resolvedId = res?['uploadId'] is String && (res!['uploadId'] as String).isNotEmpty
        ? res['uploadId'] as String
        : id;
    return _PreparedUpload(
      label: label,
      bankName: bankName,
      raw: text,
      append: append,
      chunked: true,
      uploadId: resolvedId,
      preview: res,
      extractProblem: extractProblem,
    );
  }

  /// 确认预览后真正入库。
  Future<Map<String, dynamic>?> _commitPrepared(_PreparedUpload prep) {
    if (prep.chunked) {
      return _channel.bankOp({
        'action': 'import-finish',
        'uploadId': prep.uploadId,
        'name': prep.bankName,
        'append': prep.append,
        'previewOnly': false,
      });
    }
    return _channel.bankOp({
      'action': 'import',
      'name': prep.bankName,
      'raw': prep.raw,
      'append': prep.append,
    });
  }

  List<Map<String, dynamic>> _previewItems(Map<String, dynamic>? res) {
    final raw = res?['items'];
    if (raw is! List) return const [];
    return [for (final item in raw) if (item is Map) Map<String, dynamic>.from(item)];
  }

  int _previewCount(Map<String, dynamic>? res) {
    final items = _previewItems(res);
    return (res?['count'] as num?)?.toInt() ?? (res?['total'] as num?)?.toInt() ?? items.length;
  }

  int _previewSkippedCount(Map<String, dynamic>? res) {
    if (res?['skippedCount'] is num) return (res!['skippedCount'] as num).toInt();
    final skipped = res?['skipped'];
    if (skipped is num) return skipped.toInt();
    if (skipped is List) return skipped.length;
    return 0;
  }

  String _reportLine(String label, Map<String, dynamic>? res) {
    final who = label.isEmpty ? '' : '「$label」';
    if (res == null) return '$who导入失败：引擎没应答';
    if (res['ok'] != true) return '$who导入失败：${res['error'] ?? '格式暂未识别'}';
    final skipped = (res['skippedCount'] as num?)?.toInt() ?? 0;
    final why = res['skipped'] is List
        ? [for (final x in (res['skipped'] as List).take(3)) if (x is Map) '第 ${x['n']} 题${x['why']}'].join('、')
        : '';
    return '✓ $who进了 ${res['importedCount'] ?? 0} 道，现在共 ${res['bankTotal'] ?? 0} 题'
        '${skipped > 0 ? '；$skipped 道没进（$why${skipped > 3 ? '…' : ''}）' : ''}';
  }

  void _fillSampleTemplate() {
    _rawCtrl.text = '''1. 在宏观经济政策中，政府提高财政支出、降低税率通常属于哪种政策？
A. 紧缩性财政政策
B. 扩张性财政政策
C. 紧缩性货币政策
D. 中性产业政策
答案：B
解析：增支减税会扩大社会总需求，属于典型的扩张性财政政策。
---
【展示卡】体系化思考卡：信息只有压缩为“触发场景 → 因果链 → 下次行动”才具备复利。
【解析】阅读理解时先标出因果连词与主体动作。
---
【小问题】为什么知识卡与小问题自评只计 0.7 题解锁进度？
【答案】因为无客观选项无法由代码验真，保留 0.7 权重防止纯点跳过。
【解析】选择题答对计 1 题，知识卡/简答自评计 0.7 题。''';
    setState(() => _banner = '已填入混合示例模板（含选择题、展示卡、小问题），可直接预览入库');
  }

  Future<void> _showPreviewErrorDialog({
    required String title,
    required String error,
    required String sample,
  }) async {
    await showDialog<void>(
      context: context,
      builder: (ctx) {
        final theme = Theme.of(ctx);
        final colors = DshColors.of(ctx);
        return AlertDialog(
          key: const ValueKey('bank-import-error-dialog'),
          title: Row(
            children: [
              Icon(AppIcons.error, size: 22, color: colors.danger),
              const SizedBox(width: 8),
              Expanded(child: Text(title)),
            ],
          ),
          content: SizedBox(
            width: 400,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(error, style: theme.textTheme.bodyMedium?.copyWith(color: colors.danger)),
                  if (sample.trim().isNotEmpty) ...[
                    const SizedBox(height: 12),
                    Text('标准格式样例：', style: theme.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 6),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: colors.codeWellBg,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: colors.codeWellBorder),
                      ),
                      child: SelectableText(
                        sample,
                        style: theme.textTheme.bodySmall?.copyWith(color: colors.codeWellFg),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          actions: [
            if (sample.trim().isNotEmpty)
              TextButton(
                key: const ValueKey('bank-error-use-sample'),
                onPressed: () {
                  _rawCtrl.text = sample;
                  Navigator.of(ctx).pop();
                  setState(() => _banner = '已填入标准样例，可直接修改或点击预览入库');
                },
                child: const Text('填入该样例'),
              ),
            FilledButton(
              key: const ValueKey('bank-error-close'),
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('知道了'),
            ),
          ],
        );
      },
    );
  }

  Future<bool?> _showImportPreviewSheet(
    List<_PreparedUpload> preps, {
    List<String> preErrors = const [],
  }) {
    final totalCount = preps.fold<int>(0, (s, p) => s + _previewCount(p.preview));
    final totalSkipped = preps.fold<int>(0, (s, p) => s + _previewSkippedCount(p.preview));
    final formats = <String>{
      for (final p in preps)
        if ('${p.preview?['format'] ?? ''}'.trim().isNotEmpty) '${p.preview?['format']}'.trim(),
    };
    final rows = <({String fileLabel, Map<String, dynamic> item, List<String> issues})>[];
    final skippedNotes = <String>[];
    for (final p in preps) {
      for (final item in _previewItems(p.preview)) {
        final issues = [
          for (final x in (item['issues'] is List ? item['issues'] as List : const []))
            if ('$x'.trim().isNotEmpty) '$x'.trim(),
        ];
        rows.add((fileLabel: p.label, item: item, issues: issues));
      }
      if (p.preview?['skipped'] is List) {
        for (final x in (p.preview!['skipped'] as List).take(5)) {
          if (x is Map) {
            final prefix = p.label.isEmpty ? '' : '「${p.label}」';
            skippedNotes.add('$prefix第 ${x['n'] ?? '?'} 题：${x['why'] ?? '跳过'}');
          }
        }
      }
    }
    final suspectCount = rows.where((r) => r.issues.isNotEmpty).length;
    var onlySuspect = false;

    return showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final theme = Theme.of(ctx);
          final colors = DshColors.of(ctx);
          final shown = onlySuspect ? rows.where((r) => r.issues.isNotEmpty).toList() : rows;
          return SafeArea(
            top: false,
            child: SizedBox(
              height: MediaQuery.sizeOf(ctx).height * 0.76,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            '导入前预览',
                            style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                          ),
                        ),
                        if (formats.isNotEmpty)
                          StatusChip(tone: StatusTone.idle, label: formats.join(' / ')),
                        IconButton(
                          tooltip: '关闭',
                          onPressed: () => Navigator.of(ctx).pop(false),
                          icon: const Icon(AppIcons.close, size: 18),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Container(
                      key: const ValueKey('bank-preview-summary'),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: suspectCount > 0
                            ? colors.warningContainer.withValues(alpha: 0.55)
                            : colors.successContainer.withValues(alpha: 0.45),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: suspectCount > 0
                              ? colors.warning.withValues(alpha: 0.5)
                              : colors.success.withValues(alpha: 0.4),
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '共 $totalCount 题 · 可疑 $suspectCount 题 · 跳过 $totalSkipped 题',
                            style: theme.textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w700,
                              color: suspectCount > 0 ? colors.onWarningContainer : colors.onSuccessContainer,
                            ),
                          ),
                          if (suspectCount > 0) ...[
                            const SizedBox(height: 6),
                            Wrap(
                              spacing: 8,
                              children: [
                                ChoiceChip(
                                  key: const ValueKey('bank-preview-filter-all'),
                                  label: Text('全部 (${rows.length})'),
                                  selected: !onlySuspect,
                                  onSelected: (_) => setSheetState(() => onlySuspect = false),
                                ),
                                ChoiceChip(
                                  key: const ValueKey('bank-preview-filter-suspect'),
                                  label: Text('仅看可疑 ($suspectCount)'),
                                  selected: onlySuspect,
                                  onSelected: (_) => setSheetState(() => onlySuspect = true),
                                ),
                              ],
                            ),
                          ],
                          if (preErrors.isNotEmpty) ...[
                            const SizedBox(height: 6),
                            Text(
                              preErrors.join('；'),
                              style: theme.textTheme.bodySmall?.copyWith(color: colors.danger),
                            ),
                          ],
                          if (skippedNotes.isNotEmpty) ...[
                            const SizedBox(height: 4),
                            Text(
                              '跳过说明：${skippedNotes.join('；')}',
                              style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                    Expanded(
                      child: shown.isEmpty
                          ? Center(
                              child: Text(
                                '共识别出 $totalCount 题（后端未返回明细条目）',
                                style: theme.textTheme.bodyMedium?.copyWith(color: colors.textTertiary),
                              ),
                            )
                          : ListView.separated(
                              itemCount: shown.length,
                              separatorBuilder: (_, _) => const SizedBox(height: 8),
                              itemBuilder: (_, idx) {
                                final row = shown[idx];
                                final item = row.item;
                                final issues = row.issues;
                                final hasIssues = issues.isNotEmpty;
                                final options = item['options'] is List ? item['options'] as List : const [];
                                final images = item['images'] is List ? item['images'] as List : const [];
                                final ans = '${item['answer'] ?? ''}'.trim();
                                final analysis = '${item['analysis'] ?? ''}'.trim();
                                final qIndex = item['index'] ?? (idx + 1);
                                final qKind = '${item['kind'] ?? ''}'.trim();
                                final qType = '${item['type'] ?? _kindLabel(qKind)}'.trim();
                                return Container(
                                  key: ValueKey('bank-preview-item-$qIndex'),
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: hasIssues
                                        ? colors.dangerContainer.withValues(alpha: 0.42)
                                        : theme.colorScheme.surfaceContainerLow,
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(
                                      color: hasIssues
                                          ? colors.danger.withValues(alpha: 0.7)
                                          : theme.colorScheme.outlineVariant.withValues(alpha: 0.45),
                                    ),
                                  ),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          if (row.fileLabel.isNotEmpty) ...[
                                            Text(
                                              '「${row.fileLabel}」',
                                              style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
                                            ),
                                            const SizedBox(width: 4),
                                          ],
                                          Text(
                                            '第 $qIndex 题 · $qType',
                                            style: theme.textTheme.labelMedium?.copyWith(
                                              fontWeight: FontWeight.w700,
                                              color: hasIssues ? colors.danger : theme.colorScheme.primary,
                                            ),
                                          ),
                                          if (qKind.isNotEmpty) ...[
                                            const SizedBox(width: 6),
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                              decoration: BoxDecoration(
                                                color: theme.colorScheme.secondaryContainer,
                                                borderRadius: BorderRadius.circular(999),
                                              ),
                                              child: Text(
                                                _kindLabel(qKind),
                                                style: theme.textTheme.labelSmall?.copyWith(
                                                  color: theme.colorScheme.onSecondaryContainer,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                              ),
                                            ),
                                          ],
                                          const Spacer(),
                                          Text(
                                            '${qKind == 'card' || qKind == 'short_qa' ? '自评 0.7 题' : '选项 ${options.length} 个'}'
                                            ' · 答案 ${ans.isEmpty ? '缺失' : ans}'
                                            '${images.isNotEmpty ? ' · 图 ${images.length}' : ''}'
                                            '${analysis.isNotEmpty ? ' · 有解析' : ''}',
                                            style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        '${item['stem'] ?? ''}',
                                        maxLines: 3,
                                        overflow: TextOverflow.ellipsis,
                                        style: theme.textTheme.bodyMedium,
                                      ),
                                      if (hasIssues) ...[
                                        const SizedBox(height: 8),
                                        Wrap(
                                          spacing: 6,
                                          runSpacing: 6,
                                          children: [
                                            for (final issue in issues)
                                              Container(
                                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                                decoration: BoxDecoration(
                                                  color: colors.danger.withValues(alpha: 0.15),
                                                  borderRadius: BorderRadius.circular(999),
                                                  border: Border.all(color: colors.danger.withValues(alpha: 0.55)),
                                                ),
                                                child: Row(
                                                  mainAxisSize: MainAxisSize.min,
                                                  children: [
                                                    Icon(AppIcons.warning, size: 13, color: colors.danger),
                                                    const SizedBox(width: 4),
                                                    Text(
                                                      issue,
                                                      style: theme.textTheme.labelSmall?.copyWith(
                                                        color: colors.danger,
                                                        fontWeight: FontWeight.w700,
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                          ],
                                        ),
                                      ],
                                    ],
                                  ),
                                );
                              },
                            ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            key: const ValueKey('bank-preview-cancel'),
                            onPressed: () => Navigator.of(ctx).pop(false),
                            child: const Text('取消'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          flex: 2,
                          child: FilledButton.icon(
                            key: const ValueKey('bank-preview-confirm'),
                            onPressed: () => Navigator.of(ctx).pop(true),
                            icon: const Icon(AppIcons.success, size: 18),
                            label: Text('确认入库（$totalCount 题）'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Future<void> _submitImport() async {
    final raw = _rawCtrl.text.trim();
    if (raw.isEmpty) {
      setState(() => _banner = '请先粘贴题目文本，或选文件（txt / md / docx / xlsx / csv / json，可多选）');
      return;
    }
    setState(() {
      _busy = true;
      _banner = null;
    });
    final prep = await _previewUploadText(raw, name: _nameCtrl.text.trim(), append: _appendMode);
    if (!mounted) return;
    final res = prep.preview;
    final count = _previewCount(res);
    if (res == null || res['ok'] != true || count == 0) {
      final err = '${res?['error'] ?? (res == null ? '引擎没应答' : '未能识别出题目格式')}';
      final sample = '${res?['sample'] ?? ''}';
      setState(() {
        _busy = false;
        _banner = '导入预览失败：$err';
      });
      await _showPreviewErrorDialog(title: '未能识别题目', error: err, sample: sample);
      return;
    }
    setState(() {
      _busy = false;
      _banner = null;
    });
    final confirmed = await _showImportPreviewSheet([prep]);
    if (confirmed != true || !mounted) return;
    setState(() {
      _busy = true;
      _banner = '正在入库…';
    });
    final commitRes = await _commitPrepared(prep);
    await _refresh();
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (commitRes?['ok'] == true) {
        _rawCtrl.clear();
        _lintReport = null;
      }
      _banner = _reportLine('', commitRes);
    });
  }

  List<Map<String, String>> _extractLintCandidates(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return const [];
    final fenceMatch = RegExp(r'```(?:json)?\s*([\s\S]*?)```', caseSensitive: false).firstMatch(trimmed);
    final candidateJson = fenceMatch != null ? (fenceMatch.group(1) ?? trimmed).trim() : trimmed;
    try {
      final decoded = jsonDecode(candidateJson);
      final rawList = decoded is List
          ? decoded
          : (decoded is Map ? (decoded['题目'] ?? decoded['cards'] ?? decoded['items']) : null);
      if (rawList is List) {
        final cards = <Map<String, String>>[];
        for (final item in rawList) {
          if (item is Map) {
            final f = '${item['front'] ?? item['题干'] ?? item['question'] ?? item['prompt'] ?? ''}'.trim();
            final b = '${item['back'] ?? item['答案'] ?? item['answer'] ?? item['解析'] ?? ''}'.trim();
            if (f.isNotEmpty) cards.add({'front': f, 'back': b});
          }
        }
        if (cards.isNotEmpty) return cards;
      }
    } catch (_) {}

    final out = <Map<String, String>>[];
    final blocks = trimmed.split(RegExp(r'\n\s*\n+'));
    for (final block in blocks) {
      final lines = block.split('\n').map((l) => l.trim()).where((l) => l.isNotEmpty).toList();
      if (lines.isEmpty) continue;
      if (lines.length >= 2) {
        out.add({'front': lines.first, 'back': lines.sublist(1).join(' ')});
      } else if (lines.first.contains('：')) {
        final idx = lines.first.indexOf('：');
        out.add({'front': lines.first.substring(0, idx), 'back': lines.first.substring(idx + 1)});
      } else {
        out.add({'front': lines.first, 'back': ''});
      }
    }
    return out;
  }

  Future<void> _runCardLintPreview() async {
    final raw = _rawCtrl.text.trim();
    if (raw.isEmpty) {
      setState(() => _banner = '请先粘贴 JSON / 问答文本再运行 Nutation CardLint 质检');
      return;
    }
    final candidates = _extractLintCandidates(raw);
    if (candidates.isEmpty) {
      setState(() => _banner = '未抽取到可质检的题卡条目，请检查文本格式');
      return;
    }
    setState(() => _busy = true);
    final res = await _channel.companyOp({
      'action': 'card_lint',
      'cards': candidates.take(40).toList(),
    });
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (res != null && res['ok'] == true) {
        _lintReport = res;
        final acc = (res['accepted'] is List) ? (res['accepted'] as List).length : 0;
        final rej = (res['rejected'] is List) ? (res['rejected'] as List).length : 0;
        _banner = 'Nutation CardLint 质检完成：通过 $acc 张 · 需修 $rej 张（不阻塞导入）';
      } else {
        _banner = 'CardLint 质检服务暂不可用，可直接点「预览并入库」';
      }
    });
  }

  Widget _buildCatalogSection(ThemeData theme, DshColors colors) {
    final banks = _banks;
    return GlassSurface(
      key: const ValueKey('bank-catalog-section'),
      tier: GlassTier.card,
      borderRadius: AppShape.radiusLg,
      child: Material(
        type: MaterialType.transparency,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      '已导入题库列表（${banks.length} 套）',
                      style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                  IconButton(
                    key: const ValueKey('bank-catalog-refresh'),
                    tooltip: '刷新目录统计',
                    onPressed: _busy ? null : _refreshCatalogOnly,
                    icon: const Icon(AppIcons.refresh, size: 18),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              if (banks.isEmpty)
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.surfaceContainerLow,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    '暂无已建档套库。可在下方复制 Gemini 模板把今日收集整理成混合知识卡/题库导入。',
                    style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
                  ),
                )
              else
                Column(
                  children: [
                    for (var i = 0; i < banks.length; i++) ...[
                      if (i > 0) const SizedBox(height: 10),
                      _buildCatalogCard(theme, colors, banks[i]),
                    ],
                  ],
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildCatalogCard(ThemeData theme, DshColors colors, Map<String, dynamic> bank) {
    final bankId = '${bank['id'] ?? ''}';
    final name = '${bank['name'] ?? '未命名题库'}';
    final enabled = bank['enabled'] != false;
    final total = (bank['total'] as num?)?.toInt() ?? 0;
    final seenCount = (bank['seenCount'] as num?)?.toInt() ?? 0;
    final coveragePct = (bank['coveragePct'] as num?)?.toInt() ?? 0;
    final accuracyPct = (bank['accuracyPct'] as num?)?.toInt();
    final anomalyCount = (bank['anomalyCount'] as num?)?.toInt() ?? 0;
    final kc = bank['kindCounts'] is Map ? bank['kindCounts'] as Map : const {};
    final mcqCount = (kc['mcq'] as num?)?.toInt() ?? 0;
    final cardCount = (kc['card'] as num?)?.toInt() ?? 0;
    final qaCount = (kc['short_qa'] as num?)?.toInt() ?? 0;
    final fmt = '${bank['sourceFormat'] ?? ''}'.trim();

    return InkWell(
      key: ValueKey('bank-catalog-item-$bankId'),
      borderRadius: BorderRadius.circular(14),
      onTap: () => unawaited(_openBankDetail(bank)),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: enabled
              ? theme.colorScheme.surfaceContainerLow
              : theme.colorScheme.surfaceContainerLowest.withValues(alpha: 0.65),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: anomalyCount > 0
                ? colors.warning.withValues(alpha: 0.55)
                : theme.colorScheme.outlineVariant.withValues(alpha: 0.45),
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Flexible(
                            child: Text(
                              name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                            ),
                          ),
                          const SizedBox(width: 8),
                          StatusChip(
                            tone: enabled ? StatusTone.ok : StatusTone.idle,
                            label: enabled ? '启用中' : '已停用',
                          ),
                        ],
                      ),
                      const SizedBox(height: 3),
                      Text(
                        '${_formatImportedAt(bank['importedAt'])}${fmt.isEmpty ? '' : ' · $fmt'} · 共 $total 题',
                        style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
                      ),
                    ],
                  ),
                ),
                Switch.adaptive(
                  key: ValueKey('bank-toggle-$bankId'),
                  value: enabled,
                  onChanged: _busy ? null : (v) => unawaited(_toggleBank(bankId, v)),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                _KindBadge(label: '选择 $mcqCount'),
                _KindBadge(label: '展示卡 $cardCount'),
                _KindBadge(label: '小问题 $qaCount'),
                if (anomalyCount > 0)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: colors.warningContainer.withValues(alpha: 0.65),
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      '⚠ 格式异常 $anomalyCount 题',
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: colors.onWarningContainer,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: Text(
                    '已刷覆盖 $coveragePct% ($seenCount/$total) · 正确率 ${accuracyPct == null ? '--' : '$accuracyPct%'}',
                    style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
                  ),
                ),
                Text(
                  '点进看明细',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: theme.colorScheme.primary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(width: 2),
                Icon(AppIcons.disclosure, size: 14, color: theme.colorScheme.primary),
              ],
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.tonalIcon(
                  key: ValueKey('bank-practice-$bankId'),
                  onPressed: total == 0
                      ? null
                      : () => unawaited(
                            _openPractice(
                              bankId: bankId,
                              bankName: name,
                              scope: 'all',
                              title: name,
                            ),
                          ),
                  style: FilledButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  ),
                  icon: const Icon(AppIcons.play, size: 15),
                  label: const Text('单刷这套题'),
                ),
                if (mcqCount > 0)
                  OutlinedButton(
                    key: ValueKey('bank-practice-$bankId-mcq'),
                    onPressed: () => unawaited(
                      _openPractice(
                        bankId: bankId,
                        bankName: name,
                        kind: 'mcq',
                        scope: 'all',
                        title: '$name · 选择',
                      ),
                    ),
                    style: OutlinedButton.styleFrom(
                      visualDensity: VisualDensity.compact,
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    ),
                    child: const Text('只刷选择'),
                  ),
                if (cardCount > 0)
                  OutlinedButton(
                    key: ValueKey('bank-practice-$bankId-card'),
                    onPressed: () => unawaited(
                      _openPractice(
                        bankId: bankId,
                        bankName: name,
                        kind: 'card',
                        scope: 'all',
                        title: '$name · 展示卡',
                      ),
                    ),
                    style: OutlinedButton.styleFrom(
                      visualDensity: VisualDensity.compact,
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    ),
                    child: const Text('只刷卡片'),
                  ),
                if (qaCount > 0)
                  OutlinedButton(
                    key: ValueKey('bank-practice-$bankId-short_qa'),
                    onPressed: () => unawaited(
                      _openPractice(
                        bankId: bankId,
                        bankName: name,
                        kind: 'short_qa',
                        scope: 'all',
                        title: '$name · 小问题',
                      ),
                    ),
                    style: OutlinedButton.styleFrom(
                      visualDensity: VisualDensity.compact,
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    ),
                    child: const Text('只刷小问题'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStats7dQuickCard(ThemeData theme, DshColors colors) {
    final stats = _bankData['stats'] is Map ? _bankData['stats'] as Map : const {};
    final stats7d = _bankData['stats7d'] is Map ? _bankData['stats7d'] as Map : const {};
    final answered = (stats['answered'] as num?)?.toInt() ?? 0;
    final correct = (stats['correct'] as num?)?.toInt() ?? 0;
    final wrongFallback = (_bankData['wrongCount'] as num?)?.toInt() ?? 0;

    final todayAnswered = (stats7d['todayAnswered'] as num?)?.toInt() ?? 0;
    final total7d = (stats7d['totalAnswered7d'] as num?)?.toInt() ?? answered;
    final acc7d = (stats7d['accuracy7d'] as num?)?.toInt() ??
        (answered > 0 ? ((correct * 100) / answered).round() : null);
    final fsrsDue = (stats7d['fsrsDueCount'] as num?)?.toInt() ?? 0;
    final wrongBook = (stats7d['wrongBookCount'] as num?)?.toInt() ?? wrongFallback;
    final starredCount = (stats7d['starredCount'] as num?)?.toInt() ?? 0;

    final rawDays = stats7d['days'] is List ? stats7d['days'] as List : const [];
    final days = <Map<String, dynamic>>[
      for (final d in rawDays)
        if (d is Map) Map<String, dynamic>.from(d),
    ];
    final maxDayCount = days.fold<int>(
      1,
      (m, d) => ((d['answered'] as num?)?.toInt() ?? 0) > m ? ((d['answered'] as num?)?.toInt() ?? 0) : m,
    );

    return GlassSurface(
      key: const ValueKey('bank-7d-stats-card'),
      tier: GlassTier.card,
      borderRadius: AppShape.radiusLg,
      child: Material(
        type: MaterialType.transparency,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Icon(AppIcons.chart, size: 18, color: theme.colorScheme.primary),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      '7 日刷题统计 & 快捷入口',
                      style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                  Text(
                    acc7d == null ? '近 7 日正确率 --' : '近 7 日正确率 $acc7d%',
                    style: AppType.tabular(
                      theme.textTheme.labelMedium!.copyWith(
                        color: acc7d != null && acc7d >= 70 ? colors.success : theme.colorScheme.primary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: _QuickStatPill(
                      label: '今日已刷',
                      value: '$todayAnswered 题',
                      accent: theme.colorScheme.primary,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _QuickStatPill(
                      label: '近 7 日题量',
                      value: '$total7d 题',
                      accent: colors.info,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _QuickStatPill(
                      label: 'FSRS 到期',
                      value: '$fsrsDue 题',
                      accent: fsrsDue > 0 ? colors.warning : colors.textTertiary,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _QuickStatPill(
                      label: '错题 / 收藏',
                      value: '$wrongBook / $starredCount',
                      accent: wrongBook > 0 ? colors.danger : colors.success,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              ClipRRect(
                borderRadius: AppShape.radiusXs,
                child: LinearProgressIndicator(
                  value: acc7d == null ? 0.0 : (acc7d.clamp(0, 100) / 100.0),
                  minHeight: 6,
                  backgroundColor: theme.colorScheme.surfaceContainerHighest.withValues(alpha: 0.7),
                  color: acc7d != null && acc7d >= 75 ? colors.success : theme.colorScheme.primary,
                ),
              ),
              if (days.isNotEmpty) ...[
                const SizedBox(height: 10),
                SizedBox(
                  height: 44,
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      for (final d in days)
                        Expanded(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 2),
                            child: Column(
                              mainAxisAlignment: MainAxisAlignment.end,
                              children: [
                                Expanded(
                                  child: Align(
                                    alignment: Alignment.bottomCenter,
                                    child: FractionallySizedBox(
                                      heightFactor: (((d['answered'] as num?)?.toInt() ?? 0) / maxDayCount)
                                          .clamp(0.12, 1.0),
                                      child: Container(
                                        width: 12,
                                        decoration: BoxDecoration(
                                          color: ((d['answered'] as num?)?.toInt() ?? 0) > 0
                                              ? theme.colorScheme.primary.withValues(alpha: 0.78)
                                              : theme.colorScheme.surfaceContainerHighest,
                                          borderRadius: AppShape.radiusXs,
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  '${d['label'] ?? ''}'.split('-').last,
                                  style: AppType.tabular(
                                    theme.textTheme.labelSmall!.copyWith(
                                      fontSize: 10,
                                      color: colors.textTertiary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      key: const ValueKey('bank-quick-all'),
                      onPressed: () => unawaited(_openPractice(scope: 'all', title: '综合刷题')),
                      icon: const Icon(AppIcons.play, size: 16),
                      label: const Text('开始综合刷题'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton.tonalIcon(
                      key: const ValueKey('bank-quick-wrong'),
                      onPressed: () => unawaited(_openPractice(scope: 'wrong_book', title: '错题本攻坚')),
                      icon: const Icon(AppIcons.warning, size: 16),
                      label: Text(wrongBook > 0 ? '专攻错题本 ($wrongBook)' : '专攻错题本'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      key: const ValueKey('bank-quick-fsrs'),
                      onPressed: () => unawaited(_openPractice(scope: 'fsrs_due', title: 'FSRS 今日复习')),
                      icon: const Icon(AppIcons.recurring, size: 16),
                      label: Text(fsrsDue > 0 ? 'FSRS 今日复习 ($fsrsDue)' : 'FSRS 今日复习'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      key: const ValueKey('bank-quick-starred'),
                      onPressed: () => unawaited(_openPractice(scope: 'starred', title: '刷我的收藏')),
                      icon: const Icon(AppIcons.favoriteActive, size: 16),
                      label: Text(starredCount > 0 ? '刷我的收藏 ($starredCount)' : '刷我的收藏'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = DshColors.of(context);
    final cfg = _bankData['config'] is Map ? _bankData['config'] as Map : const {};
    final stats = _bankData['stats'] is Map ? _bankData['stats'] as Map : const {};
    final total = (_bankData['bankTotal'] as num?)?.toInt() ?? 0;
    final wrong = (_bankData['wrongCount'] as num?)?.toInt() ?? 0;
    final reqCount = (cfg['requiredCount'] as num?)?.toInt() ?? 10;
    final unlockMin = (cfg['unlockMinutes'] as num?)?.toInt() ?? 5;
    final answered = (stats['answered'] as num?)?.toInt() ?? 0;
    final correct = (stats['correct'] as num?)?.toInt() ?? 0;
    final acc = answered > 0 ? '${((correct * 100) / answered).round()}%' : '--';

    return AppPage.list(
      paperBackdrop: true,
      title: '备考题库中心',
      subtitle: const Text('支持多套题库分批管理、知识展示卡/小问题与真随机抽题（自评计 0.7 题进度）'),
      children: [
        if (_banner != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: GlassSurface(
              tier: GlassTier.card,
              borderRadius: AppShape.radiusMd,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Text(_banner!, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.primary)),
              ),
            ),
          ),
        OverviewCard(
          margin: const EdgeInsets.only(bottom: 14),
          leading: const OverviewGlyph(AppIcons.skill),
          title: Text('${_bankData['bankName'] ?? '未导入题库'}（共 $total 题）'),
          subtitle: Text('待攻克错题 $wrong 题 · 累计作答 $answered 次（正确率 $acc）'),
          trailing: StatusChip(
            tone: total >= reqCount ? StatusTone.ok : StatusTone.warn,
            label: total >= reqCount ? '已就绪' : '待充实',
          ),
          footer: OverviewFooter(
            tone: StatusTone.idle,
            text: _loading ? '读取中…' : '解锁规则：答对 $reqCount 题 → 放行 $unlockMin 分钟（知识卡/简答自评计 0.7 题进度）',
          ),
        ),
        _buildStats7dQuickCard(theme, colors),
        const SizedBox(height: 14),
        _buildCatalogSection(theme, colors),
        const SizedBox(height: 14),
        ListPageCard(
          key: const ValueKey('bank-review'),
          title: '个人复习卡（FSRS）',
          margin: const EdgeInsets.only(bottom: 14),
          children: [
            ListPageRow(
              key: const ValueKey('bank-review-row'),
              icon: AppIcons.recurring,
              title: _review == null
                  ? '复习卡：引擎没应答'
                  : '今天到期 ${_review!['dueCount'] ?? 0} 张 · 共 ${_review!['totalCards'] ?? 0} 张'
                      '${_review!['retention7d'] == null ? '' : ' · 7 天留存 ${_review!['retention7d']}%'}',
              subtitle: '锁屏刷题先出到期卡（带选项的代码判，算 1 题；自己对答案的算 0.7 题），都不进上面的题库答对数',
              subtitleMaxLines: 2,
              chevron: true,
              onTap: () async {
                await ReviewPage.open(context, channel: _channel);
                if (mounted) unawaited(_refresh());
              },
            ),
          ],
        ),
        GlassSurface(
          tier: GlassTier.card,
          borderRadius: AppShape.radiusLg,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('锁屏刷题解锁规则', style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                const SizedBox(height: 10),
                Text('每次需答对题数', style: theme.textTheme.labelMedium?.copyWith(color: colors.textTertiary)),
                const SizedBox(height: 6),
                SegmentedPill<int>(
                  segments: const [
                    PillSegment(5, '5 题'),
                    PillSegment(10, '10 题（推荐）'),
                    PillSegment(15, '15 题'),
                  ],
                  selected: [5, 10, 15].contains(reqCount) ? reqCount : 10,
                  onChanged: (v) {
                    if (!_busy) unawaited(_updateConfig(requiredCount: v));
                  },
                ),
                const SizedBox(height: 12),
                Text('达标后临时解锁时长', style: theme.textTheme.labelMedium?.copyWith(color: colors.textTertiary)),
                const SizedBox(height: 6),
                SegmentedPill<int>(
                  segments: const [
                    PillSegment(3, '3 分钟'),
                    PillSegment(5, '5 分钟（推荐）'),
                    PillSegment(10, '10 分钟'),
                  ],
                  selected: [3, 5, 10].contains(unlockMin) ? unlockMin : 5,
                  onChanged: (v) {
                    if (!_busy) unawaited(_updateConfig(unlockMinutes: v));
                  },
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        GlassSurface(
          tier: GlassTier.card,
          borderRadius: AppShape.radiusLg,
          child: Material(
            type: MaterialType.transparency,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text('导入题目 / 混合知识卡', style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                      ),
                      TextButton.icon(
                        onPressed: _busy ? null : _fillSampleTemplate,
                        icon: const Icon(AppIcons.tip, size: 16),
                        label: const Text('示例格式'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  OutlinedButton.icon(
                    key: const ValueKey('bank-copy-gemini-template'),
                    onPressed: _busy ? null : _copyGeminiTemplate,
                    icon: const Icon(AppIcons.copy, size: 16),
                    label: const Text('复制给 Gemini 的混合知识卡/题库生成模板'),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    key: const ValueKey('bank-name-input'),
                    controller: _nameCtrl,
                    decoration: const InputDecoration(
                      labelText: '题库名称',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    key: const ValueKey('bank-raw-input'),
                    controller: _rawCtrl,
                    minLines: 6,
                    maxLines: 12,
                    decoration: const InputDecoration(
                      labelText: '粘贴 JSON / Markdown / 纯文本（支持 mcq、展示卡、小问题与 ![图](路径)）',
                      alignLabelWithHint: true,
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 8),
                  SwitchListTile.adaptive(
                    contentPadding: EdgeInsets.zero,
                    value: _appendMode,
                    onChanged: (v) => setState(() => _appendMode = v),
                    title: const Text('合并进同名/最近已有题库'),
                    subtitle: Text(_appendMode ? '按题干去重并追加进同名题库' : '作为全新独立套库条目入库，按批次分开管理'),
                  ),
                  const SizedBox(height: 8),
                  if (_lintReport != null) ...[
                    Builder(
                      builder: (_) {
                        final acc = EditorialTokens.asListOfMaps(_lintReport!['accepted']).length;
                        final rej = EditorialTokens.asListOfMaps(_lintReport!['rejected']);
                        return MengToGlassCard(
                          key: const ValueKey('bank-card-lint-report'),
                          margin: const EdgeInsets.only(bottom: 8),
                          padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
                          leftAccentColor: rej.isEmpty ? EditorialTokens.emerald : EditorialTokens.goldBright,
                          elevation: MengToElevation.none,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  const Expanded(
                                    child: Text(
                                      'Nutation CardLint 干净室质检报告',
                                      style: TextStyle(color: EditorialTokens.ink, fontSize: 12.5, fontWeight: FontWeight.w800),
                                    ),
                                  ),
                                  MonoTag(text: 'PASS $acc · FIX ${rej.length}', color: rej.isEmpty ? EditorialTokens.emerald : EditorialTokens.crimson),
                                ],
                              ),
                              if (rej.isNotEmpty) ...[
                                const SizedBox(height: 6),
                                for (final item in rej.take(3))
                                  Padding(
                                    padding: const EdgeInsets.only(top: 2),
                                    child: Text(
                                      '• ${'${item['front'] ?? ''}'.replaceAll('\n', ' ')}: ${EditorialTokens.asListOfMaps(item['issues']).map((i) => i['message'] ?? i['code'] ?? '').join('；')}',
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(color: EditorialTokens.crimson, fontSize: 11),
                                    ),
                                  ),
                              ],
                            ],
                          ),
                        );
                      },
                    ),
                  ],
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      key: const ValueKey('bank-card-lint-btn'),
                      onPressed: _busy ? null : _runCardLintPreview,
                      icon: const Icon(Icons.fact_check_outlined, size: 16, color: EditorialTokens.sky),
                      label: const Text('质检预览 (Nutation CardLint)', style: TextStyle(color: EditorialTokens.sky, fontSize: 12, fontWeight: FontWeight.w700)),
                    ),
                  ),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          key: const ValueKey('bank-file-import'),
                          onPressed: _busy ? null : _pickFileImport,
                          icon: const Icon(AppIcons.files, size: 18),
                          label: const Text('选文件（可多选）'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        flex: 2,
                        child: FilledButton.icon(
                          key: const ValueKey('bank-import-submit'),
                          onPressed: _busy ? null : _submitImport,
                          icon: const Icon(AppIcons.success, size: 18),
                          label: Text(_busy ? '清洗预览中…' : '预览并入库'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _QuickStatPill extends StatelessWidget {
  const _QuickStatPill({required this.label, required this.value, required this.accent});

  final String label;
  final String value;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = DshColors.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerLow,
        borderRadius: AppShape.radiusMd,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.labelSmall?.copyWith(fontSize: 11, color: colors.textTertiary),
          ),
          const SizedBox(height: 2),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppType.tabular(
              theme.textTheme.labelLarge!.copyWith(color: accent, fontWeight: FontWeight.w700),
            ),
          ),
        ],
      ),
    );
  }
}

class _KindBadge extends StatelessWidget {
  const _KindBadge({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: theme.colorScheme.secondaryContainer.withValues(alpha: 0.7),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: theme.textTheme.labelSmall?.copyWith(
          color: theme.colorScheme.onSecondaryContainer,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

enum _DetailFilter { all, wrong, anomaly }

class _BankDetailPage extends StatefulWidget {
  const _BankDetailPage({
    required this.channel,
    required this.bankId,
    required this.initialBank,
  });

  final ProactiveChannel channel;
  final String bankId;
  final Map<String, dynamic> initialBank;

  @override
  State<_BankDetailPage> createState() => _BankDetailPageState();
}

class _BankDetailPageState extends State<_BankDetailPage> {
  bool _loading = true;
  bool _busy = false;
  bool _changed = false;
  _DetailFilter _filter = _DetailFilter.all;
  String? _error;
  late Map<String, dynamic> _bank = Map<String, dynamic>.from(widget.initialBank);
  List<Map<String, dynamic>> _questions = const [];

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await widget.channel.bankOp({'action': 'get_bank', 'bankId': widget.bankId});
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (res == null || res['ok'] != true) {
        _error = '${res?['error'] ?? '读取题库明细失败'}';
      } else {
        if (res['bank'] is Map) _bank = Map<String, dynamic>.from(res['bank'] as Map);
        final rawQs = res['questions'];
        _questions = rawQs is List
            ? [for (final q in rawQs) if (q is Map) Map<String, dynamic>.from(q)]
            : const [];
      }
    });
  }

  bool _isWrongQuestion(Map<String, dynamic> q) {
    if (q['inWrongPool'] == true) return true;
    final st = q['stats'] is Map ? q['stats'] as Map : const {};
    final w = (st['wrongCount'] as num?)?.toInt() ?? 0;
    final c = (st['correctCount'] as num?)?.toInt() ?? 0;
    return w > c;
  }

  List<String> _anomalyReasons(Map<String, dynamic> q) {
    final raw = q['anomalyReasons'];
    if (raw is! List) return const [];
    return [for (final x in raw) if ('$x'.trim().isNotEmpty) '$x'.trim()];
  }

  Future<void> _deleteBank() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('删除整套题库'),
        content: Text('确定删除「${_bank['name'] ?? widget.bankId}」？删除后将不再参与锁屏抽题。'),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
          FilledButton(
            key: const ValueKey('bank-detail-confirm-delete-bank'),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('确认删除'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    final res = await widget.channel.bankOp({'action': 'delete_bank', 'bankId': widget.bankId});
    if (!mounted) return;
    setState(() => _busy = false);
    if (res?['ok'] == true) {
      Navigator.of(context).pop(true);
    } else {
      setState(() => _error = '${res?['error'] ?? '删除失败'}');
    }
  }

  Future<void> _deleteQuestion(String questionId) async {
    setState(() => _busy = true);
    final res = await widget.channel.bankOp({
      'action': 'delete_question',
      'bankId': widget.bankId,
      'questionId': questionId,
    });
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (res?['ok'] == true) {
        _changed = true;
        _questions = _questions.where((q) => '${q['id']}' != questionId).toList();
        if (res?['bank'] is Map) _bank = Map<String, dynamic>.from(res!['bank'] as Map);
      } else {
        _error = '${res?['error'] ?? '删除单题失败'}';
      }
    });
  }

  Widget _buildImagePreviewList(ThemeData theme, DshColors colors, List<dynamic> rawImages) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final item in rawImages)
          if (item is Map || item is String) ...[
            const SizedBox(height: 6),
            Builder(
              builder: (context) {
                final path = item is String ? item : '${(item as Map)['path'] ?? ''}';
                final caption = item is Map ? '${item['caption'] ?? ''}'.trim() : '';
                final localFile = path.trim().isNotEmpty ? File(path) : null;
                final exists = localFile != null && localFile.existsSync();
                if (exists) {
                  return ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Image.file(
                          localFile,
                          height: 120,
                          fit: BoxFit.contain,
                          errorBuilder: (_, _, _) => _ImagePlaceholderBox(path: path, caption: caption),
                        ),
                        if (caption.isNotEmpty)
                          Text(caption, style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary)),
                      ],
                    ),
                  );
                }
                return _ImagePlaceholderBox(path: path, caption: caption);
              },
            ),
          ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = DshColors.of(context);
    final wrongQs = _questions.where(_isWrongQuestion).toList();
    final anomalyQs = _questions.where((q) => _anomalyReasons(q).isNotEmpty).toList();
    final shown = switch (_filter) {
      _DetailFilter.all => _questions,
      _DetailFilter.wrong => wrongQs,
      _DetailFilter.anomaly => anomalyQs,
    };

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.of(context).pop(_changed);
      },
      child: AppPage.list(
        paperBackdrop: true,
        title: '${_bank['name'] ?? '题库详情'}',
        subtitle: Text('共 ${_questions.length} 题 · ${_formatImportedAt(_bank['importedAt'])}'),
        actions: [
          IconButton(
            key: const ValueKey('bank-detail-delete-bank'),
            tooltip: '删除整套题库',
            onPressed: _busy ? null : _deleteBank,
            icon: Icon(AppIcons.delete, color: colors.danger),
          ),
        ],
        children: [
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(_error!, style: theme.textTheme.bodyMedium?.copyWith(color: colors.danger)),
            ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              ChoiceChip(
                key: const ValueKey('bank-detail-filter-all'),
                label: Text('全部 (${_questions.length})'),
                selected: _filter == _DetailFilter.all,
                onSelected: (_) => setState(() => _filter = _DetailFilter.all),
              ),
              ChoiceChip(
                key: const ValueKey('bank-detail-filter-wrong'),
                label: Text('错题 (${wrongQs.length})'),
                selected: _filter == _DetailFilter.wrong,
                onSelected: (_) => setState(() => _filter = _DetailFilter.wrong),
              ),
              ChoiceChip(
                key: const ValueKey('bank-detail-filter-anomaly'),
                label: Text('格式异常 (${anomalyQs.length})'),
                selected: _filter == _DetailFilter.anomaly,
                onSelected: (_) => setState(() => _filter = _DetailFilter.anomaly),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (_loading)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (shown.isEmpty)
            GlassSurface(
              tier: GlassTier.card,
              borderRadius: AppShape.radiusMd,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Text('当前筛选条件下暂无题目', style: theme.textTheme.bodyMedium?.copyWith(color: colors.textTertiary)),
              ),
            )
          else
            for (final q in shown) ...[
              _buildQuestionCard(theme, colors, q),
              const SizedBox(height: 10),
            ],
        ],
      ),
    );
  }

  Widget _buildQuestionCard(ThemeData theme, DshColors colors, Map<String, dynamic> q) {
    final qid = '${q['id'] ?? ''}';
    final kind = '${q['kind'] ?? 'mcq'}';
    final anomalies = _anomalyReasons(q);
    final hasAnomaly = anomalies.isNotEmpty;
    final st = q['stats'] is Map ? q['stats'] as Map : const {};
    final seenCount = (st['seenCount'] as num?)?.toInt() ?? 0;
    final correctCount = (st['correctCount'] as num?)?.toInt() ?? 0;
    final wrongCount = (st['wrongCount'] as num?)?.toInt() ?? 0;
    final options = q['options'] is List ? q['options'] as List : const [];
    final images = q['images'] is List ? q['images'] as List : const [];
    final isWrong = _isWrongQuestion(q);

    return GlassSurface(
      key: ValueKey('bank-detail-question-$qid'),
      tier: GlassTier.card,
      borderRadius: AppShape.radiusMd,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Text(
                  '#${q['index'] ?? '-'} · ${_kindLabel(kind)}',
                  style: theme.textTheme.labelMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: hasAnomaly ? colors.danger : theme.colorScheme.primary,
                  ),
                ),
                if ('${q['type'] ?? ''}'.trim().isNotEmpty) ...[
                  const SizedBox(width: 6),
                  Text('· ${q['type']}', style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary)),
                ],
                const Spacer(),
                if (isWrong)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: StatusChip(tone: StatusTone.error, label: '错题'),
                  ),
                IconButton(
                  key: ValueKey('bank-detail-delete-q-$qid'),
                  tooltip: '删除此题',
                  visualDensity: VisualDensity.compact,
                  onPressed: _busy ? null : () => unawaited(_deleteQuestion(qid)),
                  icon: Icon(AppIcons.delete, size: 18, color: colors.textTertiary),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text('${q['stem'] ?? ''}', style: theme.textTheme.bodyMedium),
            if (images.isNotEmpty) _buildImagePreviewList(theme, colors, images),
            if (options.isNotEmpty) ...[
              const SizedBox(height: 8),
              for (var i = 0; i < options.length; i++)
                Text(
                  '${String.fromCharCode(65 + i)}. ${options[i]}',
                  style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
                ),
            ],
            const SizedBox(height: 8),
            Text(
              '答案：${q['answer'] ?? ''}  ·  刷过 $seenCount 次（对 $correctCount / 错 $wrongCount）',
              style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
            ),
            if ('${q['analysis'] ?? ''}'.trim().isNotEmpty) ...[
              const SizedBox(height: 4),
              Text(
                '解析：${q['analysis']}',
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodySmall?.copyWith(color: colors.textTertiary),
              ),
            ],
            if (hasAnomaly) ...[
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final reason in anomalies)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: colors.dangerContainer.withValues(alpha: 0.65),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        reason,
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: colors.danger,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _ImagePlaceholderBox extends StatelessWidget {
  const _ImagePlaceholderBox({required this.path, required this.caption});

  final String path;
  final String caption;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = DshColors.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: theme.colorScheme.outlineVariant.withValues(alpha: 0.5)),
      ),
      child: Row(
        children: [
          Icon(AppIcons.image, size: 16, color: colors.textTertiary),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              '图片占位：${caption.isNotEmpty ? '$caption · ' : ''}$path',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
            ),
          ),
        ],
      ),
    );
  }
}

class _PreparedUpload {
  const _PreparedUpload({
    required this.label,
    required this.bankName,
    required this.raw,
    required this.append,
    required this.chunked,
    required this.uploadId,
    required this.preview,
    this.extractProblem,
  });

  final String label;
  final String bankName;
  final String raw;
  final bool append;
  final bool chunked;
  final String? uploadId;
  final Map<String, dynamic>? preview;
  final String? extractProblem;
}
