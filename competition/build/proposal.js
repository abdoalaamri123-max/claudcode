// Builds the Arabic (RTL) competition proposal for Murshid as a .docx file.
// Usage: node proposal.js  (writes ../Murshid-Proposal-AR.docx)
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun,
  AlignmentType, HeadingLevel, LevelFormat, WidthType, ShadingType, BorderStyle,
  Footer, Header, PageNumber, PageBreak, VerticalAlign, ExternalHyperlink,
} = require("docx");

const ROOT = path.resolve(__dirname, "..");
const TEAL = "0B4F57", ACC = "C2352D", AQUA = "E3F3F1", LINE = "B9D3D0", MUTE = "4A6166";
const FONT = { ascii: "Arial", hAnsi: "Arial", cs: "Arial", eastAsia: "Arial" };
const W = 9638; // content width in DXA (A4, 2 cm margins)
const PROTO = "https://claude.ai/artifact/S7bR3NtUyNEeq2yhZiMEY4";

// ---------- run and paragraph helpers ----------
// Word treats neutral characters (spaces, brackets, dots) inside a w:rtl run as right-to-left,
// which reverses multi-word English phrases. So every Latin chunk gets its own LTR run.
const LRM = "\u200E";
const isLat = c => /[A-Za-z\u00C0-\u024F]/.test(c);
const isInner = c => /[A-Za-z\u00C0-\u024F0-9 .,:;'\u2019"&\/+=_@#%\u2013\u2014\u2212\-()\[\]]/.test(c);
const isEnd = c => /[A-Za-z\u00C0-\u024F0-9%\]]/.test(c);
function segment(s) {
  const out = []; let buf = "", i = 0;
  while (i < s.length) {
    if (!isLat(s[i])) { buf += s[i++]; continue; }
    const lead = buf.endsWith("(");
    let j = i, depth = 0, end = i, closedLead = false;
    while (j < s.length && isInner(s[j])) {
      const c = s[j];
      if (c === "(") depth++;
      else if (c === ")") {
        if (depth === 0) { if (lead) { closedLead = true; end = j + 1; } break; }
        depth--;
      }
      j++;
      if (depth === 0 && (isEnd(c) || c === ")")) end = j;
    }
    let text = s.slice(i, end);
    // Marks on both sides keep brackets at the same direction level as the English inside them,
    // so neither Word nor LibreOffice flips a bracket or breaks the line next to it.
    if (closedLead) {
      buf = buf.slice(0, -1);
      const M = process.env.CIT_MODE || "lrm";
      if (M === "iso") text = "\u2066(" + text + "\u2069";
      else if (M === "plain") text = "(" + text;
      else if (M === "wj") text = "(\u2060" + text.slice(0, -1) + "\u2060)";
      else text = LRM + "(" + text + LRM;
    }
    else if (text.endsWith(")")) text += LRM; // "Author et al. (2025)" inside Arabic text
    if (buf) out.push({ t: buf, ltr: false });
    buf = "";
    out.push({ t: text, ltr: true });
    i = end;
  }
  if (buf) out.push({ t: buf, ltr: false });
  return out;
}
function TR(text, ltr, o) {
  const size = o.size || 23;
  return new TextRun({
    text, font: FONT, size,
    bold: !!o.bold, boldComplexScript: !!o.bold,
    italics: !!o.italic, italicsComplexScript: !!o.italic,
    color: o.color, rightToLeft: !ltr,
    language: ltr ? { value: "en-US" } : { value: "en-US", bidirectional: "ar-OM" },
  });
}
function R(text, o = {}) {
  if (o.ltr) return [TR(text, true, o)];
  return segment(text).map(g => TR(g.t, g.ltr, o));
}
function runs(content, o = {}) {
  if (typeof content === "string") return R(content, o);
  return content.flatMap(c => (typeof c === "string" ? R(c, o) : R(c[0], { ...o, ...c[1] })));
}
function Link(url, o = {}) {
  return new ExternalHyperlink({ link: url, children: [new TextRun({ text: url, font: FONT, size: o.size || 21,
    color: "0563C1", underline: { type: "single", color: "0563C1" }, language: { value: "en-US" } })] });
}
// Explicit line rule: without one, LibreOffice treats w:line as an exact height while Word treats it as proportional.
const RULE = process.env.RULE || "atLeast";
function sp(before, after, line, size) {
  const s = { before, after };
  if (size && size >= 28) return s; // large titles keep single spacing
  if (RULE === "auto") { s.line = Math.round(line * 264 / 312); s.lineRule = "auto"; }
  else { s.line = line; s.lineRule = "atLeast"; }
  return s;
}
function P(content, o = {}) {
  return new Paragraph({
    bidirectional: !o.ltr,
    alignment: o.align || AlignmentType.BOTH,
    spacing: sp(o.before ?? 0, o.after ?? 140, o.line || 312, o.size),
    keepNext: !!o.keepNext,
    children: runs(content, o),
  });
}
function H1(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1, bidirectional: true, keepNext: true, keepLines: true,
    spacing: { before: 320, after: 140 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 4 } },
    children: R(text, { bold: true, size: 32, color: TEAL }),
  });
}
function H2(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2, bidirectional: true, keepNext: true, keepLines: true,
    spacing: { before: 220, after: 100 },
    children: R(text, { bold: true, size: 26, color: TEAL }),
  });
}
function B(content, o = {}) {
  return new Paragraph({
    bidirectional: true, alignment: AlignmentType.BOTH,
    numbering: { reference: o.num ? "num" : "bul", level: 0, instance: o.instance },
    spacing: sp(0, 80, 300),
    children: runs(content, o),
  });
}
function Box(content) {
  return new Paragraph({
    bidirectional: true, alignment: AlignmentType.BOTH,
    spacing: sp(120, 200, 312),
    shading: { type: ShadingType.CLEAR, fill: AQUA, color: "auto" },
    border: {
      top: { style: BorderStyle.SINGLE, size: 4, color: AQUA, space: 6 },
      left: { style: BorderStyle.SINGLE, size: 4, color: AQUA, space: 6 },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: AQUA, space: 6 },
      right: { style: BorderStyle.SINGLE, size: 24, color: TEAL, space: 8 },
    },
    indent: { left: 120, right: 120 },
    children: runs(content),
  });
}
function cell(content, width, o = {}) {
  const paras = (Array.isArray(content) && content.length && content[0] instanceof Paragraph)
    ? content
    : [new Paragraph({
        bidirectional: !o.ltr, alignment: o.align || (o.ltr ? AlignmentType.LEFT : undefined),
        spacing: sp(0, 0, 276),
        children: runs(content, { size: o.size || 20, bold: o.bold, color: o.color, ltr: o.ltr, cell: true }),
      })];
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    shading: o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: "auto" } : undefined,
    margins: { top: 70, bottom: 70, left: 110, right: 110 },
    verticalAlign: VerticalAlign.CENTER,
    children: paras,
  });
}
const tb = { style: BorderStyle.SINGLE, size: 4, color: LINE };
function T(widths, header, rows, o = {}) {
  const total = widths.reduce((a, b) => a + b, 0);
  const trs = [];
  if (header) trs.push(new TableRow({ tableHeader: true, cantSplit: true,
    children: header.map((h, i) => cell(h, widths[i], { fill: TEAL, color: "FFFFFF", bold: true, size: 20 })) }));
  rows.forEach((r, ri) => trs.push(new TableRow({ cantSplit: true,
    children: r.map((c, i) => cell(c, widths[i], { fill: (o.firstColFill && i === 0) ? AQUA : (ri % 2 ? "F5FAF9" : undefined), bold: o.boldFirst && i === 0, size: o.size })) })));
  return new Table({
    visuallyRightToLeft: true,
    width: { size: total, type: WidthType.DXA },
    columnWidths: widths,
    borders: { top: tb, bottom: tb, left: tb, right: tb, insideHorizontal: tb, insideVertical: tb },
    rows: trs,
  });
}
function Fig(file, w, h, caption) {
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 160, after: 60 },
      children: [new ImageRun({ type: "png", data: fs.readFileSync(path.join(ROOT, "assets", file)), transformation: { width: w, height: h },
        altText: { title: caption, description: caption, name: file } })] }),
    new Paragraph({ bidirectional: true, alignment: AlignmentType.CENTER, spacing: { after: 220 },
      children: R(caption, { size: 19, color: MUTE, italic: true }) }),
  ];
}
const gap = (n = 120) => new Paragraph({ spacing: { after: n }, children: [] });
function Ref(text) {
  return new Paragraph({ alignment: AlignmentType.LEFT, spacing: sp(0, 100, 276),
    indent: { left: 567, hanging: 567 }, children: R(text, { ltr: true, size: 19 }) });
}

// ---------- content ----------
const cover = [
  gap(900),
  P("مقترح مشاركة في مسابقة «التقنيات الناشئة في التعليم»", { size: 24, color: MUTE, align: AlignmentType.CENTER }),
  P("مُرشد", { size: 72, bold: true, color: TEAL, align: AlignmentType.CENTER, after: 120 }),
  P("مساعد تعلّم سقراطي ثنائي اللغة بالذكاء الاصطناعي التوليدي، يقود الطالب إلى الحل ولا يعطيه الإجابة", { size: 30, bold: true, align: AlignmentType.CENTER, after: 160 }),
  P("Murshid: a bilingual Socratic AI learning companion that guides students to the solution instead of giving them the answer", { ltr: true, size: 22, italic: true, color: MUTE, align: AlignmentType.CENTER, after: 480 }),
  Box([["الفكرة في سطرين: ", { bold: true }], "الأداة التي تعطي الطالب الإجابة تعلّمه الاعتماد عليها، والأداة التي توجّهه تعلّمه التفكير. مُرشد من النوع الثاني: يحاور الطالب بلغته داخل مقرره، ويعطي المحاضر صورة مبكرة عن مواضع التعثر."]),
  gap(240),
  T([3400, 6238], null, [
    ["المسابقة", "التقنيات الناشئة في التعليم، جامعة صحار (مركز نقل المعرفة والحاضنات)"],
    ["اسم المشارك أو الفريق", "………………………………………………"],
    ["الصفة (طالب، عضو هيئة تدريس، غير ذلك)", "………………………………………………"],
    ["البريد الإلكتروني والهاتف", "………………………………………………"],
    ["رابط النموذج الأولي التفاعلي", [[PROTO, { ltr: true }]]],
    ["رابط فيديو العرض (دقيقتان)", "………………………………………………"],
    ["تاريخ التقديم", "……… ديسمبر 2026"],
  ], { firstColFill: true, boldFirst: true, size: 21 }),
  new Paragraph({ children: [new PageBreak()] }),
];

const body = [
  H1("1. الملخص التنفيذي"),
  P("يستخدم كثير من طلبة الجامعات أدوات الذكاء الاصطناعي التوليدي للحصول على إجابات جاهزة، فيتحسن أداؤهم في الواجبات ويضعف تعلّمهم الفعلي. ففي تجربة ميدانية شملت نحو ألف طالب في المرحلة الثانوية، انخفضت درجات من تدرّبوا بواجهة شبيهة بـ ChatGPT بنسبة 17% عن المجموعة الضابطة بعد سحب الأداة، في حين خفّف معلّم آلي مزوّد بضوابط تعليمية هذا الأثر إلى حد كبير (Bastani et al., 2025). وتضيف البيئة العُمانية تحدياً ثانياً، إذ تُدرَّس مقررات كثيرة بالإنجليزية لطلبة لغتهم الأولى العربية."),
  P("نقترح «مُرشد»، مساعد تعلّم بالذكاء الاصطناعي التوليدي يعمل داخل المقرر الجامعي. لا يعطي مُرشد الحل، بل يتدرّج مع الطالب في سلّم من أربعة مستويات من التلميح. يستند إلى شرائح المحاضر ومفتاح إجابته فقط ويذكر الشريحة التي اعتمد عليها، ويشرح بالعربية أو بالإنجليزية أو بالعربية مع إبقاء المصطلح الإنجليزي. وفي الواجبات المقيّمة لا يؤكد صحة الإجابة النهائية. ويحصل المحاضر على لوحة تبيّن الأخطاء المفاهيمية الأكثر تكراراً دون أن يطّلع على نص المحادثات، مع اقتراح لما يعالجه في المحاضرة التالية."),
  P("أنجزنا نموذجاً أولياً يعمل الآن على محتوى توضيحي من مقرر «مقدمة في الإحصاء». ونقترح تجربة عشوائية استطلاعية مدتها أربعة أسابيع على نحو 150 طالباً، تقيس مكسب التعلّم، والقدرة على حل مسائل جديدة دون أي مساعدة، والتفاعل، وسهولة الاستخدام. وتُقدَّر تكلفة النموذج اللغوي بأقل من نصف ريال عُماني للطالب في الفصل الدراسي."),
  new Paragraph({ alignment: AlignmentType.LEFT, spacing: { before: 120, after: 60 }, children: R("Executive summary", { ltr: true, bold: true, size: 22, color: TEAL }) }),
  P("University students increasingly use general-purpose generative AI to obtain ready-made answers, which raises assignment scores but can weaken learning. In a field experiment with nearly 1,000 high-school students, those who had practised with a ChatGPT-like interface scored 17% lower than controls once access was removed, while a tutor with learning safeguards largely mitigated this harm (Bastani et al., 2025). Omani higher education adds a second challenge: many courses are taught in English to students whose first language is Arabic. Murshid is a bilingual Socratic AI companion embedded in a course. It never hands over the solution; it climbs a four-level hint ladder, answers only from the instructor's slides and answer key, cites the slide it used, and explains in Arabic, English, or Arabic with English terminology. In graded work it does not confirm final answers. Instructors see a privacy-preserving dashboard of the most frequent misconceptions and a suggested plan for the next lecture. A working prototype is online, and we propose a four-week randomized pilot with about 150 students. The language-model cost is estimated at under half an Omani rial per student per semester.", { ltr: true, align: AlignmentType.BOTH, size: 20 }),

  H1("2. كيف يستجيب مُرشد لمحاور المسابقة"),
  T([3000, 6638], ["محور المسابقة كما ورد في الإعلان", "استجابة مُرشد"], [
    ["تطوير حلول تعليمية مبتكرة توظّف التقنيات الناشئة", "يجمع النماذج اللغوية الكبيرة والتوليد المعزّز بالاسترجاع (RAG) وتحليلات التعلّم في أداة واحدة مدمجة في المقرر."],
    ["تعزيز عمليات التعليم والتعلّم", "تغذية راجعة فورية لكل طالب في أي وقت، وخريطة أخطاء توجّه وقت المحاضرة إلى ما يحتاجه الطلاب فعلاً."],
    ["زيادة التفاعل", "كل رد ينتهي بسؤال، فيبقى الطالب شريكاً في بناء الحل لا متلقياً له."],
    ["تحسين المخرجات التعليمية", "يحمي مهارة الحل المستقل التي تقيسها الاختبارات، ويقيس أثره باختبار قبلي وبعدي واختبار دون مساعدة."],
    ["تحديد التحدي التعليمي الذي يعالجه الحل", "الاعتماد على الإجابات الجاهزة، وفجوة اللغة في المقررات التي تُدرَّس بالإنجليزية، وغياب رؤية المحاضر لمواضع التعثر قبل الاختبار."],
  ], { boldFirst: true }),

  H1("3. التحدي التعليمي"),
  H2("3.1 الإجابة الجاهزة تُضعف التعلّم"),
  P("انتشرت أدوات الذكاء الاصطناعي التوليدي بين طلبة الجامعات العُمانية بسرعة. ففي استبانة شملت 555 طالباً و168 أكاديمياً في جامعة السلطان قابوس، أفاد الطلاب باستخدام هذه الأدوات في الدعم الأكاديمي وإنجاز الواجبات، وأبدى الطرفان قلقاً من الاعتماد المفرط عليها، ومن ضعف التفكير الناقد والإبداع، ومن مخاطر النزاهة الأكاديمية (Alshamy et al., 2025)."),
  P("ولهذا القلق ما يسنده تجريبياً. ففي التجربة الميدانية المذكورة، وهي على طلاب المرحلة الثانوية في مادة الرياضيات، رفعت الواجهة الشبيهة بـ ChatGPT أداء الطلاب أثناء التدريب بنسبة 48%، ثم انخفضت درجاتهم 17% عن المجموعة الضابطة حين أُزيلت. أما النسخة المزوّدة بضوابط تعليمية فرفعت الأداء أثناء التدريب 127% وخفّفت الأثر السلبي إلى حد كبير (Bastani et al., 2025). المشكلة إذن ليست في التقنية، بل في تصميمها."),
  H2("3.2 فجوة اللغة في المقررات التي تُدرَّس بالإنجليزية"),
  P("تعتمد مؤسسات التعليم العالي في سلطنة عُمان التدريس بالإنجليزية في كثير من البرامج. وتشير الدراسات إلى أن هذا الخيار يفرض على الطلاب تحديات لغوية يواجهونها باستراتيجيات تكيّف مختلفة (Al-Bakri, 2013)، وأن محاضري هذه المقررات يواجهون بدورهم تحديات لغوية وتربوية (Alhassan, 2021). فحين يتعثر الطالب في مصطلح مثل sample variance أو p-value، قد يكون العائق لغوياً لا مفاهيمياً. وخلصت دراسة شملت 135 طالباً في برامج تقنية المعلومات وإدارة الأعمال في عُمان إلى الحاجة إلى مرافقي تعلّم بالذكاء الاصطناعي يتكيّفون مع الطالب، ويراعون لغته، ويختصّون بالمادة، ويلتزمون بالمسؤولية الأخلاقية (Abdul Samad et al., 2026)."),
  H2("3.3 المحاضر لا يرى مواضع التعثر في وقتها"),
  P("التدريس الفردي من أكثر أشكال التعليم فاعلية، فقد تفوّق الطلاب الذين تلقّوه على أقرانهم في الصفوف التقليدية بنحو انحرافين معياريين في دراسات بلوم (Bloom, 1984). لكن محاضر شعبة من أربعين طالباً لا يستطيع أن يكون مرشداً فردياً لكل منهم، وغالباً لا يعرف أين تعثّر طلابه إلا بعد تصحيح الاختبار."),
  P("وفي تجربة عشوائية مضبوطة حديثة، تعلّم طلاب جامعيون أكثر وفي وقت أقل حين قُدّم لهم المحتوى عبر معلّم آلي صُمّم وفق أفضل الممارسات التربوية، مقارنة بحصة تعلّم نشط داخل الصف، وأفادوا بتفاعل ودافعية أعلى (Kestin et al., 2025). فالمعلّم الآلي المصمّم تربوياً قادر على نقل جزء من فوائد التدريس الفردي إلى عدد كبير من الطلاب في وقت واحد."),
  Box([["بيان المشكلة: ", { bold: true }], "كيف نجعل الذكاء الاصطناعي التوليدي يعمّق تعلّم الطالب الجامعي بدل أن يختصره، في مقررات تُدرَّس بلغة غير لغته الأولى، مع إعطاء المحاضر رؤية مبكرة لمواضع التعثر؟"]),

  H1("4. الحل المقترح: مُرشد"),
  P("مُرشد مساعد تعلّم يعمل داخل المقرر. يدخل إليه الطالب من نظام إدارة التعلّم، ويختار التمرين أو يكتب سؤاله، فيحاوره مُرشد بأسئلة قصيرة تقرّبه من الحل خطوة بعد خطوة. ويتكوّن من خمسة عناصر:"),
  T([2050, 4688, 2900], ["المكوّن", "ماذا يفعل", "الأساس العلمي"], [
    ["سلّم التلميحات السقراطي", "أربعة مستويات: سؤال يوجّه التفكير، ثم تذكير بالمفهوم والشريحة، ثم مثال مشابه بأرقام أخرى، ثم تحديد الخطوة الخاطئة. لا يصعد درجة إلا بعد محاولة حقيقية أو طلب صريح، ولا يذكر الإجابة النهائية.", "ضوابط التعلّم في تجربة Bastani et al. (2025)، وأنظمة التدريس الذكية القائمة على الخطوات (VanLehn, 2011)."],
    ["الإجابة من محتوى المقرر فقط", "يسترجع الشرائح المتصلة بالسؤال ومفتاح الإجابة الذي يعدّه المحاضر، ويذكر رقم الشريحة في رده، ويقارن إجابة الطالب بالمفتاح بدل أن يحسب من الصفر.", "التوليد المعزّز بالاسترجاع يربط الرد بمصدر محدد (Lewis et al., 2020)."],
    ["جسر اللغة", "ثلاثة أوضاع: العربية مع المصطلح الإنجليزي بين قوسين، أو العربية مع إبقاء المصطلحات بالإنجليزية، أو الإنجليزية المبسّطة. ويبقى المحتوى بالإنجليزية كما يُدرَّس ويُختبر.", "تحديات التدريس بالإنجليزية في عُمان (Al-Bakri, 2013; Alhassan, 2021)."],
    ["وضع الواجب المُقيَّم", "يحدّد المحاضر هل النشاط تدريب أم واجب مُقيَّم. في الواجب لا يؤكد مُرشد صحة الإجابة النهائية ولا ينفيها، ويطلب تبرير كل خطوة، ويحوّل طلب الإجابة الجاهزة إلى تلميح.", "مخاوف النزاهة الأكاديمية لدى الطلبة والأكاديميين العُمانيين (Alshamy et al., 2025)."],
    ["لوحة المحاضر", "خريطة للأخطاء المفاهيمية الأكثر تكراراً مربوطة بالشرائح التي تعالجها، وتوزيع مستويات التلميح في كل درس، ولغة الحوار، واقتراح لأول ربع ساعة في المحاضرة التالية. لا تعرض نص المحادثات ولا أسماء الطلاب.", "توجيه التدريس بأدلة التعلّم مع حماية الخصوصية (Miao & Holmes, 2023)."],
  ], { boldFirst: true, firstColFill: true }),
  H2("4.1 مثال من النموذج الأولي"),
  P("طُلب من طالب حساب الانحراف المعياري للعينة: 2، 4، 4، 4، 5، 5، 7، 9. فأجاب بأن الناتج 2، وهو ما ينتج عن القسمة على n بدل n − 1. لم يقل له مُرشد إن إجابته خاطئة، ولم يعطه الناتج الصحيح، بل سأله: على أي عدد قسمت؟ ولماذا؟ ولما أجاب بأنه قسم على 8 لأن عدد القيم 8، ذكّره بالفرق بين المجتمع والعينة وأحاله إلى الشريحة L2-S3 ليكتشف المقام الصحيح بنفسه. وفي اللحظة نفسها سُجّل في لوحة المحاضر خطأ «القسمة على n بدل n − 1»، دون نص المحادثة."),
  ...Fig("fig1-student.png", 600, 422, "الشكل 1: واجهة الطالب في النموذج الأولي: المحادثة، وسلّم التلميحات، وآخر خطأ مفاهيمي رُصد، والشرائح التي استند إليها الرد."),

  H1("5. التقنيات الناشئة والبنية التقنية"),
  P("يجمع مُرشد ثلاث تقنيات ناشئة: النماذج اللغوية الكبيرة لصياغة الحوار بلغة الطالب، والتوليد المعزّز بالاسترجاع لربط كل رد بمحتوى المقرر، وتحليلات التعلّم لتحويل آلاف التبادلات إلى صورة يقرؤها المحاضر في دقيقة. ويمر كل سؤال بست محطات:"),
  ...Fig("fig3-architecture.png", 620, 112, "الشكل 2: مسار السؤال من شرائح المحاضر إلى لوحته."),
  B([["طبقة الضوابط التعليمية: ", { bold: true }], "قلب الفكرة. تحدد مستوى التلميح المسموح، وتمنع ذكر الإجابة النهائية في الواجبات المقيّمة، وتُحفظ مفاتيح الإجابة في النسخة الفعلية على الخادم فلا تصل إلى جهاز الطالب."]),
  B([["الاسترجاع: ", { bold: true }], "يجلب الشرائح الأقرب إلى سؤال الطالب، فيبقى الرد داخل حدود المقرر، ويُذكر رقم الشريحة ليعود إليها الطالب."]),
  B([["إشارات التعلّم: ", { bold: true }], "يُستخرج من كل تبادل خمسة حقول فقط: الدرس، ومستوى التلميح، ونوع الخطأ من قائمة يعدّها المحاضر، ولغة الحوار، ووضع الاستخدام."]),
  B([["التكامل: ", { bold: true }], "تتصل النسخة الفعلية بأنظمة إدارة التعلّم مثل Moodle عبر معيار LTI 1.3، فيدخل الطالب بحسابه الجامعي دون تسجيل جديد."]),
  B([["الاستقلال عن المزوّد: ", { bold: true }], "صُمّمت طبقة الضوابط لتعمل مع نموذج لغوي تجاري أو مع نموذج مفتوح المصدر يُستضاف داخل المؤسسة."]),

  H1("6. الابتكار: ما الذي يميّز مُرشد؟"),
  T([2600, 3519, 3519], ["المعيار", "مساعد ذكاء اصطناعي عام", "مُرشد"], [
    ["الإجابة النهائية", "يقدّمها عند الطلب", "لا يقدّمها، ويوجّه بتلميح متدرّج"],
    ["مصدر المعرفة", "معرفة عامة غير مرتبطة بالمقرر", "شرائح المحاضر ومفتاح إجابته، مع ذكر الشريحة"],
    ["اللغة", "يرد بلغة السؤال", "يجسر بين العربية والإنجليزية ويحفظ المصطلح الذي يُختبر به الطالب"],
    ["الواجبات المقيّمة", "لا يميّز بين التدريب والتقييم", "وضع خاص لا يؤكد الإجابة النهائية"],
    ["ما يعرفه المحاضر", "لا شيء", "خريطة أخطاء مجمّعة واقتراح للمحاضرة التالية"],
    ["البيانات", "تخضع لشروط المزوّد", "الحد الأدنى من البيانات بمعرّف مستعار، مع إمكانية الاستضافة داخل المؤسسة"],
  ], { boldFirst: true, firstColFill: true }),
  gap(80),
  P("توجد عالمياً معلّمات آلية تعتمد الحوار السقراطي، ولا ندّعي أن فكرة التلميح جديدة بذاتها. الجديد في مُرشد هو الجمع بين أربعة عناصر صُمّمت لبيئة التعليم العالي العُماني: التوجيه بدل الإجابة، والارتباط بمحتوى المقرر نفسه، وجسر اللغة في المقررات التي تُدرَّس بالإنجليزية، وتحويل الحوار إلى معلومة يستفيد منها المحاضر دون المساس بخصوصية الطالب."),

  H1("7. النموذج الأولي"),
  P("النموذج الأولي متاح الآن على الرابط التالي:", { keepNext: true, after: 60 }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 140 }, children: [Link(PROTO)] }),
  P("ويتضمن:", { keepNext: true, after: 60 }),
  B("محادثة حيّة مع نموذج لغوي على ثلاثة تمارين في مقرر «مقدمة في الإحصاء» (الوسيط، والانحراف المعياري، وقيمة p)، إضافة إلى سؤال حر."),
  B("سلّم التلميحات، ووضعي التدريب والواجب المُقيَّم، وثلاثة أوضاع للغة الشرح."),
  B("رصد الأخطاء المفاهيمية من قائمة يعدّها المحاضر (11 خطأً شائعاً في الدروس الثلاثة)، وظهورها في لوحة المحاضر لحظياً."),
  B("اقتراح آلي لخطة أول ربع ساعة في المحاضرة التالية، مبني على الإشارات المجمّعة فقط."),
  ...Fig("fig2-dashboard.png", 600, 380, "الشكل 3: لوحة المحاضر في النموذج الأولي. البيانات المعروضة مولّدة للعرض، وليست نتائج تجربة."),
  P([["حدود النموذج الحالي: ", { bold: true }], "المحتوى توضيحي لمقرر واحد، وبيانات اللوحة الأولية مولّدة للعرض، ومفاتيح الإجابة محفوظة في الصفحة لأغراض العرض فقط وستنتقل إلى الخادم في النسخة الفعلية. وتُرسل شرائح الدرس كاملة مع كل سؤال لقلّتها، ويحل محلها الاسترجاع الانتقائي في النسخة الفعلية. ويعمل النموذج على منصة Claude، فتحتاج المحادثة الحيّة إلى تسجيل دخول الزائر، ويعرض لمن لا يسجّل الدخول مثالاً مسجّلاً. أما دقة ردود النموذج اللغوي فجزء مما تقيسه التجربة الاستطلاعية."]),

  H1("8. خطة التجربة وقياس الأثر"),
  H2("8.1 التصميم"),
  P("تجربة عشوائية مضبوطة على مستوى الطالب، مدتها أربعة أسابيع، في مقرر تمهيدي يُدرَّس بالإنجليزية مثل مقدمة الإحصاء. يُوزَّع الطلاب عشوائياً بنسبة 1:1 داخل كل شعبة. تحل المجموعة التجريبية تمارين التدريب الأسبوعية مع مُرشد، وتحل المجموعة الضابطة التمارين نفسها بالموارد المعتادة: الكتاب، والساعات المكتبية، ونماذج الحلول بعد الموعد. ويدخل الطالب إلى مُرشد بحسابه الجامعي فقط، فلا تنتقل الأداة إلى المجموعة الضابطة. ويُتاح مُرشد لطلاب المجموعة الضابطة بعد انتهاء التجربة، ولا تؤثر المشاركة في درجات المقرر."),
  H2("8.2 المؤشرات"),
  T([2000, 3300, 1300, 3038], ["المؤشر", "الأداة", "التوقيت", "المستهدف"], [
    ["مكسب التعلّم (المؤشر الرئيس)", "اختبار قبلي وبعدي متكافئ من 20 سؤالاً يعدّه المحاضر", "الأسبوع 0 و4", "تفوّق المجموعة التجريبية في الاختبار البعدي بعد ضبط القبلي"],
    ["النقل إلى مسائل جديدة", "قسم من الاختبار البعدي بمسائل لم يُتدرَّب عليها، يُحل دون أي أداة مساعدة", "الأسبوع 4", "ألا يقل أداء المجموعة التجريبية عن الضابطة"],
    ["التفاعل", "سجلات الاستخدام: الجلسات لكل طالب، ونسبة الحلول التي وصل إليها الطالب بنفسه", "أسبوعياً", "جلستان أسبوعياً على الأقل لدى 60% من الطلاب"],
    ["النزاهة", "200 محاولة متعمّدة لانتزاع الإجابة في وضع الواجب، يجريها الفريق وطلاب متطوعون", "قبل التجربة وفي الأسبوع 4", "أن تُكشف الإجابة النهائية في أقل من 2% من المحاولات"],
    ["دقة الردود", "تقييم محاضرَين مستقلين لـ 200 رد من محادثات اختبار، ومن محادثات طلاب وافقوا صراحة على مشاركتها", "الأسبوع 4", "95% من الردود صحيحة علمياً ومتسقة مع سلّم التلميحات"],
    ["سهولة الاستخدام", "مقياس سهولة الاستخدام SUS (Brooke, 1996)", "الأسبوع 4", "متوسط 70 أو أعلى"],
    ["فائدة اللوحة", "مقابلات شبه منظمة مع المحاضرين", "الأسبوع 4", "توثيق قرارات تدريسية اتُّخذت بناءً على اللوحة"],
  ], { boldFirst: true, size: 19 }),
  H2("8.3 حجم العينة"),
  P("أُجري تحليل قوة إحصائية مسبق (statsmodels 0.15.0) بمستوى دلالة 0.05 لاختبار ثنائي الطرف وقوة 0.80. يكفي 64 طالباً تُحلَّل بياناتهم في كل مجموعة لكشف حجم أثر d = 0.50 باختبار t لعينتين مستقلتين. ومع ضبط درجات الاختبار القبلي بتحليل التغاير، وبافتراض ارتباط 0.5 بين الاختبارين، ينخفض أصغر أثر يمكن كشفه بهذا العدد إلى نحو d = 0.43. ولتعويض انسحاب متوقع بنسبة 15% نستهدف تسجيل 76 طالباً في كل مجموعة، أي 152 طالباً."),
  P("اخترنا d = 0.50 لأنه تقدير متحفظ: فالتحليلات البعدية لأنظمة التدريس الذكية تشير إلى آثار أكبر منه، منها وسيط قدره 0.66 في 50 تقييماً مضبوطاً (Kulik & Fletcher, 2016)، وأثر 0.76 للأنظمة القائمة على الخطوات (VanLehn, 2011). أما كشف أثر أصغر مثل d = 0.30 فيحتاج إلى نحو 132 طالباً في كل مجموعة مع الضبط نفسه، وهو هدف دراسة موسّعة لاحقة. لذلك نعامل هذه التجربة دراسةَ جدوى تقدّر حجم الأثر وفترة الثقة حوله، لا حكماً نهائياً على الفاعلية."),
  H2("8.4 التحليل والموافقات"),
  P("يُحلَّل المؤشر الرئيس بتحليل التغاير: درجة الاختبار البعدي بحسب المجموعة مع ضبط الاختبار القبلي والشعبة، ويُعرض حجم الأثر مع فترة ثقة 95%. وتُعالَج المؤشرات الثانوية بتصحيح Holm للمقارنات المتعددة. وتسبق التجربةَ موافقةُ لجنة أخلاقيات البحث في الجامعة، وموافقةٌ مستنيرة من الطلاب، مع حق الانسحاب في أي وقت."),

  H1("9. الأثر المتوقع والتوافق مع رؤية عُمان 2040"),
  B([["للطالب: ", { bold: true }], "مرشد متاح في أي وقت، يبني مهارة الحل المستقل بدل أن يحل محلها، ويشرح بلغة يفهم بها أسرع دون أن يفقد المصطلح الذي يُختبر به."]),
  B([["للمحاضر: ", { bold: true }], "معرفة مبكرة بمواضع التعثر قبل الاختبار، ووقت محاضرة يُصرف على ما يحتاجه الطلاب فعلاً."]),
  B([["للمؤسسة: ", { bold: true }], "نموذج مسؤول لاستخدام الذكاء الاصطناعي يحمي النزاهة الأكاديمية، ويتفق مع إرشادات اليونسكو لاستخدام الذكاء الاصطناعي التوليدي في التعليم (Miao & Holmes, 2023)، وينتج بحثاً قابلاً للنشر في مجلات محكّمة."]),
  B([["للوطن: ", { bold: true }], "تضع رؤية عُمان 2040 التعليم والتعلّم والبحث العلمي والقدرات الوطنية ضمن أولوياتها، وتتجه إلى تعليم شامل وتعلّم مستدام يقودان إلى مجتمع معرفي (Sultanate of Oman, 2019). ومُرشد تطبيق عملي لهذا التوجه في التعليم الجامعي، ويخدم كذلك الهدف الرابع من أهداف التنمية المستدامة (التعليم الجيد)."]),

  H1("10. الاستدامة والتوسع"),
  P([["تكلفة التشغيل: ", { bold: true }], "نفترض 30 تبادلاً للطالب أسبوعياً على مدى 14 أسبوعاً، ونحو 2,000 رمز إدخال و150 رمز إخراج لكل تبادل، وسعراً قدره دولار واحد لكل مليون رمز إدخال وخمسة دولارات لكل مليون رمز إخراج، وهو نطاق أسعار النماذج اللغوية الصغيرة المتاحة تجارياً. بهذه الافتراضات تبلغ تكلفة النموذج اللغوي نحو 1.16 دولار للطالب في الفصل، أي قرابة 0.44 ريال عُماني، دون احتساب الاستضافة. وتنخفض التكلفة أكثر مع التخزين المؤقت للسياق، وتتغير بتغير أسعار المزوّدين."]),
  P([["التوسع: ", { bold: true }], "يحتاج المقرر الجديد إلى ثلاثة مدخلات يعدّها المحاضر: الشرائح، ومفاتيح الإجابة، وقائمة الأخطاء الشائعة. ونخطط للتوسع من مقرر واحد إلى ثلاثة مقررات تشمل البرمجة والرياضيات، ثم إلى مقررات تُدرَّس بالعربية، ثم إلى مؤسسات تعليمية أخرى."]),
  P([["نموذج الاستمرار: ", { bold: true }], "أن تتبنى الجامعة مُرشد ضمن خدماتها الرقمية، أو أن يتحول المشروع إلى شركة ناشئة عبر حاضنة الجامعة تقدّم الخدمة لمؤسسات التعليم العالي في السلطنة والمنطقة."]),

  H1("11. الميزانية التقديرية للتجربة الاستطلاعية"),
  T([6638, 3000], ["البند", "التكلفة (ريال عُماني)"], [
    ["تطوير النسخة الفعلية والتكامل مع نظام إدارة التعلّم (مطوّر بدوام جزئي، ثلاثة أشهر)", "900"],
    ["إعداد محتوى المقرر ومراجعة مفاتيح الإجابة وقائمة الأخطاء", "300"],
    ["تقييم الأثر: إعداد الاختبارات، والمقابلات، وتحليل البيانات", "250"],
    ["استضافة سحابية وقاعدة بيانات (ستة أشهر)", "150"],
    ["ورشة تعريفية للمحاضرين والطلاب", "100"],
    ["استخدام النموذج اللغوي أثناء التجربة والاختبارات الداخلية", "50"],
    ["احتياطي (10%)", "175"],
    [[["الإجمالي التقديري", { bold: true }]], [["1,925", { bold: true }]]],
  ]),
  P("الأرقام تقديرات أولية قابلة للتعديل وفق متطلبات الجامعة وأسعار المزوّدين.", { size: 19, color: MUTE, before: 80 }),

  H1("12. الجدول الزمني"),
  T([2400, 7238], ["الفترة", "المرحلة والمخرجات"], [
    ["يناير 2027", "تطوير النسخة الفعلية، ونقل مفاتيح الإجابة إلى الخادم، والتكامل مع نظام إدارة التعلّم."],
    ["فبراير 2027", "إعداد محتوى المقرر مع المحاضر، والحصول على موافقة لجنة الأخلاقيات، واختبار داخلي لمحاولات انتزاع الإجابة."],
    ["مارس وأبريل 2027", "تنفيذ التجربة الاستطلاعية (أربعة أسابيع) وجمع البيانات."],
    ["مايو 2027", "التحليل، وتقرير الأثر للجامعة، وإعداد ورقة علمية للنشر في مجلة محكّمة."],
    ["سبتمبر 2027", "التوسع إلى ثلاثة مقررات، منها مقرر يُدرَّس بالعربية."],
  ], { boldFirst: true, firstColFill: true }),

  H1("13. المخاطر وخطط المعالجة"),
  T([2600, 7038], ["الخطر", "المعالجة"], [
    ["ردود غير دقيقة من النموذج اللغوي", "الاستناد إلى الشرائح ومفتاح الإجابة، وتدقيق دوري لعيّنات من الردود، وزر «أبلغ عن خطأ» يصل إلى المحاضر."],
    ["محاولات انتزاع الإجابة", "مفاتيح الإجابة على الخادم، وطبقة ضوابط تفحص الرد قبل عرضه، واختبار اختراق داخلي قبل التجربة."],
    ["خصوصية البيانات", "الحد الأدنى من البيانات، ومعرّف مستعار، وعدم عرض نص المحادثات في لوحة المحاضر، والالتزام بقانون حماية البيانات الشخصية الصادر بالمرسوم السلطاني رقم 6/2022، وإمكانية الاستضافة داخل المؤسسة."],
    ["الاعتماد المفرط على الأداة", "سلّم التلميحات، واختبار مستقل دون مساعدة ضمن التقييم، ومؤشر في اللوحة للطلاب الذين يصلون كثيراً إلى المستوى الرابع."],
    ["انتقال الأداة إلى المجموعة الضابطة", "الدخول بالحساب الجامعي فقط، والتوزيع العشوائي داخل كل شعبة، وسؤال الطلاب في نهاية التجربة عن أي أدوات استخدموها."],
    ["ضعف الإقبال", "إعداد المحتوى مع المحاضر، وربط الأداة بتمارين المقرر الفعلية، وورشة تعريفية قصيرة."],
    ["ارتفاع التكلفة", "نماذج لغوية صغيرة، وتخزين مؤقت للسياق، وحد أقصى للاستخدام اليومي لكل طالب."],
    ["تفاوت إمكانية الوصول", "واجهة تعمل على الهاتف وباتصال إنترنت محدود."],
  ], { boldFirst: true, firstColFill: true }),

  H1("14. الأخلاقيات وحماية البيانات"),
  P("يُبنى مُرشد على مبدأ أن الذكاء الاصطناعي يساعد الإنسان ولا يحل محله، كما توصي إرشادات اليونسكو (Miao & Holmes, 2023). فالطالب يعرف أنه يحاور أداة آلية، والمحاضر يبقى صاحب القرار التدريسي، ومُرشد لا يمنح درجات ولا يحكم على الطالب. ولا يُجمع إلا ما يلزم لتحسين التعليم، بمعرّف مستعار، ويُحذف بانتهاء الفصل الدراسي ما لم يوافق الطالب على غير ذلك. ويلتزم المشروع بقانون حماية البيانات الشخصية في سلطنة عُمان (Sultanate of Oman, 2022)، وبموافقة لجنة أخلاقيات البحث قبل أي تجربة."),

  H1("15. الفريق"),
  T([2500, 2900, 4238], ["الدور", "الاسم", "المسؤوليات"], [
    ["قائد المشروع", "………………………", "إدارة المشروع، والتواصل مع المحاضرين وإدارة الجامعة."],
    ["مختص المحتوى والتربية", "………………………", "بناء سلّم التلميحات، ومفاتيح الإجابة، وقائمة الأخطاء الشائعة."],
    ["مطوّر", "………………………", "البنية التقنية، والتكامل مع نظام إدارة التعلّم، والأمان."],
    ["مختص التقييم", "………………………", "تصميم التجربة، وجمع البيانات، والتحليل الإحصائي."],
  ], { boldFirst: true, firstColFill: true }),
  P("يمكن أن يجمع شخص واحد أكثر من دور، ويُعدَّل الجدول وفق تشكيل الفريق.", { size: 19, color: MUTE, before: 80 }),

  H1("16. المراجع"),
  Ref("Abdul Samad, S. R., Ganesan, P., Pria, S., Radhakrishnan, M., & Al Isaei, K. A. (2026). Student perspectives on designing generative AI-based learning companions for higher education in Oman. International Journal of Evaluation and Research in Education, 15(3), 2366–2378. https://doi.org/10.11591/ijere.v15i3.38991"),
  Ref("Al-Bakri, S. (2013). Problematizing English medium instruction in Oman. International Journal of Bilingual & Multilingual Teachers of English, 1(2), 55–69. https://doi.org/10.12785/ijbmte/010203"),
  Ref("Alhassan, A. (2021). Challenges and professional development needs of EMI lecturers in Omani higher education. SAGE Open, 11(4). https://doi.org/10.1177/21582440211061527"),
  Ref("Alshamy, A. S., Al-Harthi, A. S. A., & Abdulla, S. (2025). Perceptions of generative AI tools in higher education: Insights from students and academics at Sultan Qaboos University. Education Sciences, 15(4), 501. https://doi.org/10.3390/educsci15040501"),
  Ref("Bastani, H., Bastani, O., Sungu, A., Ge, H., Kabakcı, Ö., & Mariman, R. (2025). Generative AI without guardrails can harm learning: Evidence from high school mathematics. Proceedings of the National Academy of Sciences, 122(26), e2422633122. https://doi.org/10.1073/pnas.2422633122"),
  Ref("Bloom, B. S. (1984). The 2 sigma problem: The search for methods of group instruction as effective as one-to-one tutoring. Educational Researcher, 13(6), 4–16. https://doi.org/10.3102/0013189X013006004"),
  Ref("Brooke, J. (1996). SUS: A \"quick and dirty\" usability scale. In P. W. Jordan, B. Thomas, B. A. Weerdmeester, & I. L. McClelland (Eds.), Usability evaluation in industry (pp. 207–212). CRC Press. https://doi.org/10.1201/9781498710411-35"),
  Ref("Kestin, G., Miller, K., Klales, A., Milbourne, T., & Ponti, G. (2025). AI tutoring outperforms in-class active learning: An RCT introducing a novel research-based design in an authentic educational setting. Scientific Reports, 15, 17458. https://doi.org/10.1038/s41598-025-97652-6"),
  Ref("Kulik, J. A., & Fletcher, J. D. (2016). Effectiveness of intelligent tutoring systems: A meta-analytic review. Review of Educational Research, 86(1), 42–78. https://doi.org/10.3102/0034654315581420"),
  Ref("Lewis, P., Perez, E., Piktus, A., Petroni, F., Karpukhin, V., Goyal, N., Küttler, H., Lewis, M., Yih, W., Rocktäschel, T., Riedel, S., & Kiela, D. (2020). Retrieval-augmented generation for knowledge-intensive NLP tasks. Advances in Neural Information Processing Systems, 33, 9459–9474."),
  Ref("Miao, F., & Holmes, W. (2023). Guidance for generative AI in education and research. UNESCO. https://doi.org/10.54675/EWZM9535"),
  Ref("Sultanate of Oman. (2019). Oman Vision 2040. UN-ESCWA Arab Development Portal. https://andp.unescwa.org/plans/1200"),
  Ref("Sultanate of Oman. (2022). Royal Decree No. 6/2022 promulgating the Personal Data Protection Law. Official Gazette of the Sultanate of Oman."),
  Ref("VanLehn, K. (2011). The relative effectiveness of human tutoring, intelligent tutoring systems, and other tutoring systems. Educational Psychologist, 46(4), 197–221. https://doi.org/10.1080/00461520.2011.611369"),
];


const doc = new Document({
  creator: "Murshid team",
  title: "مُرشد: مقترح مشاركة",
  description: "Proposal for the Emerging Technologies in Education competition",
  styles: {
    default: {
      document: { run: { font: "Arial", size: 23 } },
      heading1: { run: { font: "Arial", size: 32, bold: true, color: TEAL }, paragraph: { spacing: { before: 320, after: 140 }, keepNext: true } },
      heading2: { run: { font: "Arial", size: 26, bold: true, color: TEAL }, paragraph: { spacing: { before: 220, after: 100 }, keepNext: true } },
    },
  },
  numbering: { config: [
    { reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 500, hanging: 280 } }, run: { color: TEAL } } }] },
    { reference: "num", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 500, hanging: 320 } } } }] },
  ] },
  sections: [{
    properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134, header: 567, footer: 567 } }, titlePage: true },
    headers: { default: new Header({ children: [new Paragraph({ bidirectional: true,
      children: R("مُرشد · مقترح مشاركة في مسابقة التقنيات الناشئة في التعليم", { size: 17, color: MUTE }) })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
      children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 18, color: MUTE })] })] }) },
    children: [...cover, ...body],
  }],
});

Packer.toBuffer(doc).then(buf => {
  const out = process.env.OUT || path.join(ROOT, "Murshid-Proposal-AR.docx");
  fs.writeFileSync(out, buf);
  console.log("wrote", out, buf.length, "bytes");
});
