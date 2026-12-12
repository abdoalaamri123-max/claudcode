const fs=require('fs');
const {Document,Packer,Paragraph,TextRun,Table,TableRow,TableCell,WidthType,AlignmentType,BorderStyle,ShadingType,ExternalHyperlink,LevelFormat,VerticalAlign}=require('docx');
const AR={ascii:"Simplified Arabic",hAnsi:"Simplified Arabic",cs:"Simplified Arabic"};
const EN={ascii:"Times New Roman",hAnsi:"Times New Roman",cs:"Times New Roman"};
const fx=t=>t.replace(/\u200E/g,"").replace(/(^|[^\d])\.(\d+)/g,"$1\u200E.$2\u200E");
const r=(t,o={})=>new TextRun({text:fx(t),font:AR,rightToLeft:true,size:o.size||28,bold:o.bold,boldComplexScript:o.bold,italics:o.it,color:o.color});
const e=(t,o={})=>new TextRun({text:fx(t),font:EN,size:o.size||22,bold:o.bold,italics:o.it});
const P=(children,o={})=>new Paragraph({bidirectional:true,alignment:o.align||AlignmentType.JUSTIFIED,spacing:{after:o.after??100,line:o.line||276},children,numbering:o.num,keepNext:o.keepNext});
const PE=(children,o={})=>new Paragraph({alignment:AlignmentType.LEFT,spacing:{after:40},children});
const H1=t=>P([r(t,{size:32,bold:true,color:"1F3864"})],{align:AlignmentType.RIGHT,after:120,keepNext:true});
const link=(u)=>new ExternalHyperlink({link:u,children:[new TextRun({text:u,style:"Hyperlink",font:EN,size:22})]});
const bullet=(runs)=>P(runs,{num:{reference:"b",level:0},after:60});
const B={style:BorderStyle.SINGLE,size:4,color:"808080"};const borders={top:B,bottom:B,left:B,right:B};
const cell=(paras,w,fill)=>new TableCell({width:{size:w,type:WidthType.DXA},borders,verticalAlign:VerticalAlign.CENTER,shading:fill?{fill,type:ShadingType.CLEAR,color:"auto"}:undefined,margins:{top:60,bottom:60,left:100,right:100},children:paras});
const tbl=(widths,rows)=>new Table({visuallyRightToLeft:true,width:{size:widths.reduce((a,b)=>a+b),type:WidthType.DXA},columnWidths:widths,rows});
const hdrCell=(t,w)=>cell([P([r(t,{size:24,bold:true})],{align:AlignmentType.CENTER,after:0})],w,"D9E2F3");
const ac=(t,w,o={})=>cell([P([r(t,{size:o.size||24,bold:o.bold})],{align:o.align||AlignmentType.RIGHT,after:0})],w,o.fill);
const ec=(t,w,o={})=>cell([new Paragraph({alignment:o.center?AlignmentType.CENTER:AlignmentType.LEFT,children:[e(t,{size:o.size||21,bold:o.bold})]})],w,o.fill);

const dims=[
 ["الاستخدام التأملي","Reflective Use","F2F7EE",[
  ["R9","I designed my own prompts for Generative AI so it could give me the output I needed","صغتُ بنفسي أوامري (مطالباتي) للذكاء الاصطناعي التوليدي ليقدّم لي المخرجات التي أحتاجها"],
  ["R10","I read Generative AI's output critically when the output was generated","قرأتُ مخرجات الذكاء الاصطناعي التوليدي قراءةً ناقدة عند ظهورها"],
  ["R15","I revised my prompting questions so Generative AI can give more appropriate outputs","عدّلتُ صياغة أسئلتي (مطالباتي) ليقدّم الذكاء الاصطناعي التوليدي مخرجات أكثر ملاءمة"],
  ["R7*","I asked Generative AI to improve my initial draft/solutions for the problem-solving activities","طلبتُ من الذكاء الاصطناعي التوليدي أن يحسّن مسودتي أو حلولي الأولية في أنشطة حل المشكلات"]]],
 ["الاستخدام الحذر","Cautious Use","FFF8E5",[
  ["R12","I spotted errors in the Generative AI's output","اكتشفتُ أخطاءً في مخرجات الذكاء الاصطناعي التوليدي"],
  ["R13","I found Generative AI's output is not perfect","وجدتُ أنّ مخرجات الذكاء الاصطناعي التوليدي ليست كاملة"],
  ["R14","I discarded Generative AI's output","استبعدتُ مخرجات الذكاء الاصطناعي التوليدي"],
  ["R16","I finished a subtask in problem-solving activities with no or limited help from Generative AI","أنجزتُ مهمة فرعية من أنشطة حل المشكلات دون مساعدة من الذكاء الاصطناعي التوليدي أو بمساعدة محدودة منه"]]],
 ["الاستخدام غير المتأمل","Thoughtless Use","FBEDED",[
  ["R1","I copied the task descriptions or problem statements to Generative AI for help","نسختُ وصف المهمة أو نص المشكلة إلى الذكاء الاصطناعي التوليدي طلبًا للمساعدة"],
  ["R2","I copied the Generative AI's output as part of our solution","نسختُ مخرجات الذكاء الاصطناعي التوليدي وأدرجتُها جزءًا من حلّنا"],
  ["R3","For each activity I did in this class, I spent most of the time interacting with Generative AI","قضيتُ معظم الوقت في التفاعل مع الذكاء الاصطناعي التوليدي في كل نشاط أدّيته في هذا المقرر"],
  ["R4","I adopted Generative AI's output without major changes","اعتمدتُ مخرجات الذكاء الاصطناعي التوليدي دون تغييرات جوهرية"]]],
 ["الاستخدام التعاوني","Collaborative Use","EEF3FA",[
  ["R18","My peer(s) helped me spot error in the Generative AI's output","ساعدني زميلي (زملائي) على اكتشاف الأخطاء في مخرجات الذكاء الاصطناعي التوليدي"],
  ["R19","My peer(s) helped me modify Generative AI's output","ساعدني زميلي (زملائي) على تعديل مخرجات الذكاء الاصطناعي التوليدي"],
  ["R21","I asked my peer(s) questions during the problem-solving activities","طرحتُ أسئلة على زميلي (زملائي) في أثناء أنشطة حل المشكلات"],
  ["R22","My peers answered my questions and supported my understanding","أجاب زملائي عن أسئلتي وساعدوني على الفهم"]]]];

// main items table
const W=[1500,650,3350,3526];
const mainRows=[new TableRow({tableHeader:true,children:[hdrCell("البعد",W[0]),hdrCell("الرقم",W[1]),hdrCell("النص الأصلي (English)",W[2]),hdrCell("الترجمة العربية (نسخة عمل)",W[3])]})];
dims.forEach(([ar,en,fill,items])=>items.forEach((it,i)=>{
  const c=[];
  if(i===0) c.push(new TableCell({rowSpan:4,width:{size:W[0],type:WidthType.DXA},borders,verticalAlign:VerticalAlign.CENTER,shading:{fill,type:ShadingType.CLEAR,color:"auto"},margins:{left:80,right:80},children:[P([r(ar,{size:24,bold:true})],{align:AlignmentType.CENTER,after:0}),new Paragraph({alignment:AlignmentType.CENTER,children:[e(en,{size:20,it:true})]})]}));
  c.push(ec(it[0],W[1],{center:true,bold:true,fill}),ec(it[1],W[2]),ac(it[2],W[3]));
  mainRows.push(new TableRow({cantSplit:true,children:c}));
}));

// card table
const CW=[2300,6726];
const card=[["المقياس","مقياس سلوكيات الاعتماد على الذكاء الاصطناعي التوليدي في حل المشكلات (16 فقرة، 4 أبعاد)"],
 ["الاسم الأصلي",null,"Generative AI reliance behaviors scale (undergraduate problem-solving)"],
 ["المؤلفون",null,"Hou, C., Zhu, G., Sudarshan, V. K., Lim, F. S., & Ong, Y.-S."],
 ["سنة النشر والمجلة",null,"2025 — Computers & Education (Elsevier)"],
 ["رابط الدراسة (DOI)","LINK","https://doi.org/10.1016/j.compedu.2025.105329"],
 ["النسخة المفتوحة (arXiv)","LINK","https://arxiv.org/abs/2610.30195"],
 ["ملف PDF مفتوح","LINK","https://arxiv.org/pdf/2610.30195"],
 ["الترخيص","CC BY-NC-ND 4.0: يُسمح بالاستخدام البحثي غير التجاري مع النسبة، أما الترجمة والتكييف فعمل مشتق يحتاج إذنًا خطيًا من المؤلفين."],
 ["الفئة المستهدفة","طلاب المرحلة الجامعية الأولى الذين يستخدمون الذكاء الاصطناعي التوليدي في أنشطة حل المشكلات."]];
const cardRows=card.map(([k,v,x])=>new TableRow({children:[ac(k,CW[0],{bold:true,fill:"D9E2F3"}),
  v==="LINK"?cell([new Paragraph({alignment:AlignmentType.LEFT,children:[link(x)]})],CW[1]):v===null?ec(x,CW[1],{size:22}):ac(v,CW[1])]}));

// psychometrics table
const SW=[2400,1300,1300,1600,2426];
const ps=[["الاستخدام التأملي","4","‎.74","4.01 (0.58)","R9، R10، R15، R7"],["الاستخدام الحذر","4","‎.65","3.45 (0.69)","R12، R13، R14، R16"],["الاستخدام غير المتأمل","4","‎.72","3.63 (0.68)","R1، R2، R3، R4"],["الاستخدام التعاوني","4","‎.76","3.93 (0.61)","R18، R19، R21، R22"],["المقياس كاملًا","16","‎.84","—","—"]];
const psRows=[new TableRow({tableHeader:true,children:["البعد","عدد الفقرات","ألفا كرونباخ","المتوسط (الانحراف)","الفقرات"].map((t,i)=>hdrCell(t,SW[i]))}),
 ...ps.map((row,j)=>new TableRow({children:row.map((t,i)=>ac(t,SW[i],{align:i?AlignmentType.CENTER:AlignmentType.RIGHT,bold:j===4}))}))];

// fit table
const FW=[2600,1600,1600,1076,1076,1074];
const fit=[["التحليل العاملي التوكيدي (العينة 1)","730","χ²(98) = 450.59",".89",".06",".06"],["التحليل العاملي التوكيدي (العينة 2)","1,173","χ²(98) = 604.23",".91",".06",".06"]];
const fitRows=[new TableRow({children:["التحليل","حجم العينة","χ²(df)","CFI","RMSEA","SRMR"].map((t,i)=>hdrCell(t,FW[i]))}),
 ...fit.map(row=>new TableRow({children:row.map((t,i)=>i===0?ac(t,FW[i]):ec(t,FW[i],{center:true}))}))];

// response scale
const RW=[1805,1805,1805,1805,1806];
const resp=[["1","2","3","4","5"],["نادرًا جدًا","نادرًا","أحيانًا","غالبًا","دائمًا تقريبًا"],["Almost never","","","","Almost always"]];
const respRows=resp.map((row,j)=>new TableRow({children:row.map((t,i)=>j===2?ec(t||"—",RW[i],{center:true,size:20}):ac(t,RW[i],{align:AlignmentType.CENTER,bold:j===0,fill:j===0?"D9E2F3":undefined}))}));

// correlations
const corr=[["التأملي – الحذر",".40"],["التأملي – غير المتأمل",".28"],["الحذر – غير المتأمل",".16"],["التعاوني – التأملي",".53"],["التعاوني – الحذر",".37"],["التعاوني – غير المتأمل",".31"]];
const KW=[4000,1500];
const corrRows=[new TableRow({children:[hdrCell("زوج الأبعاد",KW[0]),hdrCell("ρ (سبيرمان)",KW[1])]}),...corr.map(([a,b])=>new TableRow({children:[ac(a,KW[0]),ec(b,KW[1],{center:true})]}))];

const cap=t=>P([r(t,{size:24,bold:true})],{align:AlignmentType.RIGHT,after:60,keepNext:true});
const sp=()=>P([r("")],{after:60});

const ch=[
 P([r("مقياس سلوكيات الاعتماد على الذكاء الاصطناعي التوليدي",{size:36,bold:true,color:"1F3864"})],{align:AlignmentType.CENTER,after:40}),
 P([r("وصف المقياس وفقراته وترجمتها العربية (نسخة عمل)",{size:28,color:"404040"})],{align:AlignmentType.CENTER,after:40}),
 P([r("مشروع: نموذج تنبؤي للكفاءة السلوكية في استخدام الذكاء الاصطناعي لدى الشباب الجامعي — أداة أنماط الاستخدام",{size:22,it:true,color:"595959"})],{align:AlignmentType.CENTER,after:200}),

 H1("أولًا: بطاقة المقياس"), tbl(CW,cardRows), sp(),

 H1("ثانيًا: وصف المقياس"),
 P([r("يقيس المقياس الطريقة التي يعتمد بها طلاب الجامعة على أدوات الذكاء الاصطناعي التوليدي في أثناء حل المشكلات، فلا يكتفي بتكرار الاستخدام، بل يميّز بين أربعة أنماط سلوكية: استخدام تأملي يصوغ فيه الطالب أوامره ويراجع المخرجات بعين ناقدة، واستخدام حذر يكتشف فيه الأخطاء ويستبعد ما لا يصلح ويُنجز بعض المهام بنفسه، واستخدام غير متأمل ينقل فيه المهمة إلى الأداة ويأخذ مخرجاتها كما هي، واستخدام تعاوني يستعين فيه بزملائه في تدقيق المخرجات وتعديلها.")]),
 P([r("بدأ المؤلفون بـ 23 فقرة، ثم أجروا تحليلًا عامليًا استكشافيًا على 800 استجابة باستخدام ارتباطات متعددة الخانات (polychoric)، فاستقرت البنية على أربعة عوامل و16 فقرة بعد حذف سبع فقرات (R5، R6، R8، R11، R17، R20، R23). وتحققوا من البنية بتحليلين عامليين توكيديين على عينتين مستقلتين، وقارنوا النتائج نوعيًا بسجلات محادثات الطلاب مع أدوات الذكاء الاصطناعي.")]),
 P([r("العينة: طلاب السنتين الأولى والثانية في مقرر للثقافة الرقمية في جامعة نانيانغ التكنولوجية (سنغافورة)، وبلغ مجموع الاستجابات 1,818 في الجولة الأولى و1,406 في الثانية.")]),
 P([r("التطبيق والتصحيح: يُطبَّق المقياس بعد نشاط لحل المشكلات استُخدم فيه الذكاء الاصطناعي التوليدي، ويستجيب الطالب على سلم تكرار خماسي. تُحسب درجة كل بعد بمتوسط فقراته الأربع. ونقترح (اقتراحنا، لا اقتراح المؤلفين) ألا تُجمع الأبعاد في درجة كلية واحدة، لأن بعد الاستخدام غير المتأمل يسير في اتجاه مختلف عن الأبعاد الثلاثة الأخرى من حيث جودة الاستخدام.")]),

 cap("جدول 1: سلم الاستجابة"), tbl(RW,respRows),
 P([r("ملاحظة: الأصل يسمّي الطرفين فقط؛ والتسميات الوسطى مقترحة للنسخة العربية وتُختبر في المقابلات المعرفية.",{size:22,it:true})]),

 H1("ثالثًا: الخصائص السيكومترية في الدراسة الأصلية"),
 cap("جدول 2: الثبات والإحصاءات الوصفية لكل بعد"), tbl(SW,psRows), sp(),
 cap("جدول 3: مؤشرات المطابقة في التحليل العاملي التوكيدي"), tbl(FW,fitRows), sp(),
 cap("جدول 4: الارتباطات بين الأبعاد"), tbl(KW,corrRows), sp(),

 H1("رابعًا: فقرات المقياس وترجمتها العربية حسب الأبعاد"),
 cap("جدول 5: الفقرات الست عشرة بالإنجليزية ومقابلها العربي"), tbl(W,mainRows),
 P([r("* الفقرة R7: ورد في متن الدراسة أنها حُذفت لتشبعها على أكثر من عامل، لكنها تظهر في الجدول النهائي للمقياس. يُستوضح ذلك من المؤلفين قبل الاعتماد.",{size:22,it:true})]),
 P([r("الترجمة نسخة عمل أولية، روجعت بقواعد الكتابة العربية الأصيلة (نبذ التراكيب المنقولة حرفيًا، وضبط الهمزات وحروف الجر)، ولا تُعدّ ترجمة معتمدة قبل استكمال خطوات التكييف أدناه.",{size:22,it:true})]),

 H1("خامسًا: قرارات الترجمة"),
 bullet([r("prompts ← «الأوامر (المطالبات)»: المصطلح المعياري «المطالبات» غير مألوف لكل الطلاب، فأُبقي معه لفظ «الأوامر» ويُختبر الأوضح.")]),
 bullet([r("output ← «المخرجات»، وهو الأقرب إلى الاستعمال الأكاديمي.")]),
 bullet([r("not perfect ← «ليست كاملة»، وهي أوضح في العربية من «ليست مثالية».")]),
 bullet([r("discarded ← «استبعدتُ»، لأن «تجاهلتُ» توحي بعدم القراءة أصلًا.")]),
 bullet([r("our solution ← «حلّنا»، حفاظًا على الطابع الجماعي في الأصل، ويُعدَّل إلى «حلّي» إن طُبّق المقياس على الاستخدام الفردي.")]),
 bullet([r("in this class ← «في هذا المقرر»، ويُعدَّل وفق سياق التطبيق.")]),
 bullet([r("peer(s) ← «زميلي (زملائي)» لحفظ المفرد والجمع كما في الأصل.")]),

 H1("سادسًا: ملاحظات نقدية قبل الاستخدام في الدراسة"),
 bullet([r("ثبات بعد الاستخدام الحذر منخفض نسبيًا (معامل ألفا .65)، ومؤشر المطابقة المقارن CFI في العينة الأولى حدّي (.89).")]),
 bullet([r("بعض الفقرات مرتبطة بنشاط صفي جماعي (R2، R3، R7، R16، R21)، وبعد الاستخدام التعاوني قائم على العمل مع الزملاء، وقد لا يناسب الاستخدام الفردي اليومي للشباب دون إعادة صياغة مبرّرة.")]),
 bullet([r("فقرات البعدين التأملي والحذر قريبة من مفهوم الكفاءة السلوكية، فيلزم إثبات الصدق التمييزي بين المقياسين (مثل HTMT أقل من .85).")]),
 bullet([r("طُوّر المقياس في سياق غير عربي، فيلزم تكييف ثقافي وفق إرشادات الهيئة الدولية للاختبارات (ITC): ترجمة أمامية مستقلة، وترجمة عكسية، وتحكيم خبراء، ومقابلات معرفية، ودراسة استطلاعية، ثم تحليل عاملي توكيدي واختبار ثبات القياس عبر النوع.")]),
 bullet([r("الترخيص يمنع نشر ترجمة معدّلة دون إذن، فيُراسَل المؤلف المراسل قبل التطبيق، ويُسأل في الرسالة نفسها عن وضع الفقرة R7.")]),

 H1("المرجع"),
 new Paragraph({alignment:AlignmentType.LEFT,indent:{left:720,hanging:720},children:[e("Hou, C., Zhu, G., Sudarshan, V. K., Lim, F. S., & Ong, Y.-S. (2025). Measuring undergraduate students' reliance on Generative AI during problem-solving: Scale development and validation. ",{size:22}),e("Computers & Education",{size:22,it:true}),e(". ",{size:22}),link("https://doi.org/10.1016/j.compedu.2025.105329")]}),
];

const doc=new Document({
 styles:{default:{document:{run:{font:AR,size:28}}}},
 numbering:{config:[{reference:"b",levels:[{level:0,format:LevelFormat.BULLET,text:"•",alignment:AlignmentType.RIGHT,style:{paragraph:{indent:{right:500,hanging:300}}}}]}]},
 sections:[{properties:{page:{margin:{top:1200,bottom:1200,left:1440,right:1440}}},children:ch}]});
Packer.toBuffer(doc).then(b=>fs.writeFileSync(process.argv[2],b));
