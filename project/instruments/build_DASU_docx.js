const fs=require('fs');
const {Document,Packer,Paragraph,TextRun,Table,TableRow,TableCell,WidthType,AlignmentType,BorderStyle,ShadingType,LevelFormat,VerticalAlign,PageBreak}=require('docx');
const D=JSON.parse(fs.readFileSync(__dirname+'/DAS-U-v0.2-items.json','utf8'));
const AR={ascii:"Simplified Arabic",hAnsi:"Simplified Arabic",cs:"Simplified Arabic"};
const EN={ascii:"Times New Roman",hAnsi:"Times New Roman",cs:"Times New Roman"};
const fx=t=>t.replace(/(^|[^\d])\.(\d+)/g,"$1‎.$2‎");
const r=(t,o={})=>new TextRun({text:fx(t),font:AR,rightToLeft:true,size:o.size||28,bold:o.bold,boldComplexScript:o.bold,italics:o.it,color:o.color});
const e=(t,o={})=>new TextRun({text:t,font:EN,size:o.size||22,bold:o.bold,italics:o.it});
const P=(children,o={})=>new Paragraph({bidirectional:true,alignment:o.align||AlignmentType.JUSTIFIED,spacing:{after:o.after??100,line:o.line||276},children,numbering:o.num,keepNext:o.keepNext});
const PE=(children,o={})=>new Paragraph({alignment:o.align||AlignmentType.LEFT,spacing:{after:o.after??80},children});
const H=(t,s=32)=>P([r(t,{size:s,bold:true,color:"1F3864"})],{align:AlignmentType.RIGHT,after:120,keepNext:true});
const bullet=runs=>P(runs,{num:{reference:"b",level:0},after:60});
const B={style:BorderStyle.SINGLE,size:4,color:"808080"};const borders={top:B,bottom:B,left:B,right:B};
const cell=(paras,w,fill,span)=>new TableCell({width:{size:w,type:WidthType.DXA},columnSpan:span,borders,verticalAlign:VerticalAlign.CENTER,shading:fill?{fill,type:ShadingType.CLEAR,color:"auto"}:undefined,margins:{top:50,bottom:50,left:90,right:90},children:paras});
const tbl=(widths,rows)=>new Table({visuallyRightToLeft:true,width:{size:widths.reduce((a,b)=>a+b),type:WidthType.DXA},columnWidths:widths,rows});
const hc=(t,w)=>cell([P([r(t,{size:22,bold:true})],{align:AlignmentType.CENTER,after:0})],w,"D9E2F3");
const ac=(t,w,o={})=>cell([P([r(t,{size:o.size||24,bold:o.bold})],{align:o.align||AlignmentType.RIGHT,after:0})],w,o.fill,o.span);
const ec=(t,w,o={})=>cell([new Paragraph({alignment:o.center?AlignmentType.CENTER:AlignmentType.LEFT,children:[e(t,{size:o.size||20,bold:o.bold,it:o.it})]})],w,o.fill,o.span);

const kids=[];
kids.push(P([r("مقياس الوعي الرقمي المُدرَك لدى الشباب الجامعي",{size:36,bold:true,color:"1F3864"})],{align:AlignmentType.CENTER,after:60}));
kids.push(PE([e("Perceived Digital Awareness Scale for University Youth (DAS-U)",{size:24,bold:true})],{align:AlignmentType.CENTER}));
kids.push(P([r("الصورة 0.2: صورة التحكيم قبل لجنة الخبراء والمقابلات المعرفية — 12 ديسمبر 2026",{size:24,it:true,color:"595959"})],{align:AlignmentType.CENTER,after:200}));

kids.push(H("أولًا: التعريف النظري"));
kids.push(P([r(D.definition_ar)]));
kids.push(H("ثانيًا: التعريف الإجرائي"));
kids.push(P([r(D.operational_ar)]));

kids.push(H("ثالثًا: بنية المقياس"));
const SW=[4200,1400,1700,1726];
const st=[["المجال","صورة التحكيم","الصورة النهائية المستهدفة","المصدر"],
 ["1. الوعي بخوارزميات المحتوى الرقمي","13","13","AMCA (CC BY)"],
 ["2. الوعي بمصداقية المعلومات الرقمية","10","5","جديد (DigComp 2.2)"],
 ["3. الوعي بالخصوصية والأمن والبصمة الرقمية","10","5","جديد (DigComp 2.2)"],
 ["4. الوعي بالأبعاد الأخلاقية والقانونية والاجتماعية","10","5","جديد (DigComp 2.2)"],
 ["المجموع","43","28",""]];
kids.push(tbl(SW,st.map((row,j)=>new TableRow({children:row.map((t,i)=>j===0?hc(t,SW[i]):ac(t,SW[i],{align:i?AlignmentType.CENTER:AlignmentType.RIGHT,bold:j===5,size:22}))}))));

kids.push(H("رابعًا: قواعد صياغة البنود"));
["عبارة تقريرية، بلا «أعي أنّ»، وبلا فعل يقوم به الطالب، وبلا «ينبغي»، وبلا نية؛ والسلم وحده يحمل معنى الوعي.",
 "العبارة صحيحة وغير خلافية، ولا تُستعمل «قد» إلا للاحتمال الحقيقي.",
 "فكرة واحدة في كل بند، بلا نفي مزدوج.",
 "لا ذكر للذكاء الاصطناعي التوليدي ولا للتزييف العميق ولا لأسماء تطبيقات أو قوانين.",
 "تُفضَّل الحقائق الأقل شيوعًا على البديهيات، للحد من أثر السقف."].forEach(t=>kids.push(bullet([r(t,{size:26})])));

kids.push(new Paragraph({children:[new PageBreak()]}));
kids.push(H("خامسًا: التعليمة وسلم الاستجابة"));
kids.push(P([r(D.instruction_general_ar,{size:26})]));
kids.push(PE([e(D.instruction_general_en,{size:20,it:true})]));
const RW=[1805,1805,1805,1805,1806];
kids.push(tbl(RW,[new TableRow({children:["1","2","3","4","5"].map((t,i)=>hc(t,RW[i]))}),
 new TableRow({children:D.scale_ar.map((t,i)=>ac(t,RW[i],{align:AlignmentType.CENTER,size:22}))}),
 new TableRow({children:D.scale_en.map((t,i)=>ec(t,RW[i],{center:true,size:18,it:true}))})]));

kids.push(H("سادسًا: البنود"));
const W=[900,4300,3826];
D.domains.forEach(d=>{
  kids.push(P([r(d.name_ar,{size:28,bold:true,color:"1F3864"})],{align:AlignmentType.RIGHT,after:20,keepNext:true}));
  kids.push(PE([e(d.name_en,{size:20,bold:true,it:true})]));
  kids.push(P([r("المصدر: "+d.source,{size:22,color:"595959"})],{after:60}));
  if(d.instruction_ar){kids.push(P([r("تعليمة الكتلة: "+d.instruction_ar,{size:24,it:true})],{after:20}));kids.push(PE([e(d.instruction_en,{size:18,it:true})]));}
  const rows=[new TableRow({tableHeader:true,children:[hc("الرمز",W[0]),hc("البند بالعربية",W[1]),hc("English",W[2])]})];
  let last="";
  d.items.forEach(it=>{
    if(it[1]&&it[1]!==last){last=it[1];rows.push(new TableRow({children:[ac("البعد الفرعي: "+it[1],W[0]+W[1]+W[2],{bold:true,size:22,fill:d.fill,span:3})]}));}
    rows.push(new TableRow({cantSplit:true,children:[ec(it[0],W[0],{center:true,bold:true,fill:d.fill}),ac(it[2],W[1]),ec(it[3],W[2])]}));
  });
  kids.push(tbl(W,rows));
  kids.push(P([r(" ")],{after:80}));
});

kids.push(new Paragraph({children:[new PageBreak()]}));
kids.push(H("سابعًا: مسار التحقق"));
["ترجمة AMCA وفق إرشادات ITC (2018): ترجمتان مستقلتان، ثم توفيق، ثم ترجمة عكسية.",
 "لجنة خبراء: صدق المحتوى (CVI) لكل بند، وسؤال «هل العبارة صحيحة؟»، وتحقق قانوني من البنود ELS1 وELS2 وELS4، ومطابقة البنود بالبُنى (Anderson & Gerbing, 1991) مع بنود Hou والكفاءة السلوكية.",
 "مقابلات معرفية مع 10–15 طالبًا، تُوزَّع عليهم البنود نصفين، ويُسأل: «هل اخترت لأنك كنت تعرف هذا أم لأنك توافق عليه؟».",
 "عينة معايرة (≈250): تحليل عاملي استكشافي للمجالات الجديدة بمقدّر WLSMV، وتقليص كل مجال من 10 إلى 5 بنود. يُحذف البند إذا زاد متوسطه على 4.3 أو اختار 50% فأكثر الدرجة 5.",
 "عينة رئيسة (≈600): تحليل عاملي توكيدي، وثبات ω الرتبي، والتمايز بين البُنى (CICFA)، وثبات القياس حسب النوع.",
 "اختبار معرفة من 10–12 عبارة (صواب/خطأ/لا أعرف) يُطبَّق قبل المقياس، دليلًا تقاربيًا.",
 "تحليل حساسية بـ AMCA وحده، وبالمجالات الثلاثة الجديدة وحدها."].forEach(t=>kids.push(bullet([r(t,{size:26})])));

kids.push(H("ثامنًا: التراخيص والمصادر"));
["AMCA: Zarouali, B., Boerman, S. C., & de Vreese, C. H. (2021). Is this recommended by an algorithm? The development and validation of the algorithmic media content awareness scale (AMCA-scale). Telematics and Informatics, 62, 101607. https://doi.org/10.1016/j.tele.2021.101607 (CC BY 4.0)",
 "Vuorikari, R., Kluzer, S., & Punie, Y. (2022). DigComp 2.2: The Digital Competence Framework for Citizens. Publications Office of the European Union. https://doi.org/10.2760/115376",
 "International Test Commission. (2018). ITC guidelines for translating and adapting tests (2nd ed.). International Journal of Testing, 18(2), 101–134. https://doi.org/10.1080/15305058.2017.1398166",
 "Anderson, J. C., & Gerbing, D. W. (1991). Predicting the performance of measures in a confirmatory factor analysis with a pretest assessment of their substantive validities. Journal of Applied Psychology, 76(5), 732–740."].forEach(t=>kids.push(PE([e(t,{size:20})])));
kids.push(P([r("البنود الجديدة صاغها فريق البحث من أمثلة المعرفة في DigComp 2.2، ولا تحتاج إذنًا. يُستشهد بمقياس Karakuş & Kılıç (2024) في الأدبيات فقط.",{size:24})]));
kids.push(P([r("تنبيه: هذه صورة تحكيم أولية، ويعيد الباحث صياغة البنود بأسلوبه قبل عرضها على الخبراء. وتحتاج الخطة فقرة إفصاح عن استخدام الذكاء الاصطناعي التوليدي.",{size:22,it:true,color:"C00000"})]));

const doc=new Document({numbering:{config:[{reference:"b",levels:[{level:0,format:LevelFormat.BULLET,text:"•",alignment:AlignmentType.RIGHT,style:{paragraph:{indent:{right:360,hanging:260}}}}]}]},
 styles:{default:{document:{run:{font:AR,size:28}}}},
 sections:[{properties:{page:{size:{width:11906,height:16838},margin:{top:1134,bottom:1134,left:1134,right:1134}}},children:kids}]});
Packer.toBuffer(doc).then(b=>{fs.writeFileSync(__dirname+'/DAS-U-v0.2-Perceived-Digital-Awareness-Scale.docx',b);console.log('ok');});
