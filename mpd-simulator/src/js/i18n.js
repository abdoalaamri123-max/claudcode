// Arabic interface (right-to-left). The application is written in English;
// this layer translates the interface text in place (text nodes and the
// title / placeholder / aria-label attributes), keeps numbers, units, charts
// and inputs left-to-right, and follows every change of the screen. Drilling
// abbreviations used on rigs in the region (BHP, SBP, ECD, MPD, PWD, RCD,
// FIT, LOT...) are kept as they are.

const AR = {
  'green': 'أخضر',
  'amber': 'كهرماني',
  'red': 'أحمر',
  'active alarm': 'إنذار نشط',
  'active alarms': 'إنذارات نشطة',
  'unacknowledged': 'غير مُقرّ',
  'Control-room wall': 'جدار غرفة التحكم',
  'Role': 'الدور',
  'MPD supervisor': 'مشرف MPD',
  'Driller': 'الحفّار',
  'Trainee': 'المتدرّب',
  'Exit wall': 'الخروج من الجدار',
  'Full-screen display for the MPD control-room wall (W)': 'عرض بملء الشاشة لجدار غرفة تحكم MPD (W)',
  'Control-room wall. Press W or Esc to leave.': 'جدار غرفة التحكم. اضغط W أو Esc للخروج.',
  'Layout for the MPD supervisor: pressures and MPD console.': 'تخطيط مشرف MPD: الضغوط ولوحة MPD.',
  'Layout for the driller: rig view and drilling console.': 'تخطيط الحفّار: عرض الحفارة ولوحة الحفر.',
  'Layout for training: scored exercises and scenarios.': 'تخطيط التدريب: التمارين بالدرجات والسيناريوهات.',
  'Well': 'البئر',
  'View': 'العرض',
  'Report': 'التقارير',
  'Run': 'تشغيل',
  'Record video': 'تسجيل فيديو',
  'Stop recording': 'إيقاف التسجيل',
  'Command palette (Ctrl K)': 'لوحة الأوامر (Ctrl K)',
  'Menu': 'القائمة',
  'At hole TD': 'عند عمق البئر',
  'At casing shoe': 'عند حذاء التغليف',
  'Kick zone': 'منطقة الركلة',
  'Operating window': 'نافذة التشغيل',
  'Loss zone': 'منطقة الفقد',
  'Static mud weight': 'وزن الطين الساكن',
  'ECD now · last 90 s': 'ECD الآن · آخر 90 ثانية',
  'Bottom-hole pressure': 'ضغط القاع',
  'Over pore': 'فوق المسام',
  'Below frac': 'تحت التشقق',
  'ECD @TD': 'ECD عند القاع',
  'Well shut in on the MPD choke': 'البئر مغلق على خانق MPD',
  'Connection: MPD holding BHP': 'وصلة: MPD يثبّت ضغط القاع',
  'Kill operation in progress': 'عملية قتل البئر جارية',
  'Formation integrity test': 'اختبار سلامة التكوين',
  'Friction fingerprint running': 'بصمة الاحتكاك جارية',
  'Cementing': 'التسميت',
  'Pumps off, well static': 'المضخات متوقفة، البئر ساكن',
  'Drilling ahead': 'الحفر مستمر',
  'Circulating off bottom': 'دوران فوق القاع',
  'well inside its window': 'البئر داخل نافذته',
  'below pore pressure': 'تحت ضغط المسام',
  'above fracture limit': 'فوق حد التشقق',
  'close to a window edge': 'قريب من حافة النافذة',
  'live data stale': 'البيانات الحية متأخرة',
  'No active alarms': 'لا إنذارات نشطة',
  'Type a command: kick, report, units, live…': 'اكتب أمراً: ركلة، تقرير، وحدات، مباشر…',
  '↑ ↓ to move · Enter to run · Esc to close': '↑ ↓ للتنقل · Enter للتنفيذ · Esc للإغلاق',
  'No matching command': 'لا يوجد أمر مطابق',
  'Search commands': 'ابحث في الأوامر',
  'Alarm sound on': 'صوت الإنذار يعمل',
  'Alarm sound off': 'صوت الإنذار متوقف',
  'Alarm sound': 'صوت الإنذار',
  'Control room (ISA-101)': 'غرفة التحكم (ISA-101)',
  'Pressure window': 'نافذة الضغط',
  'Shift report': 'تقرير الوردية',
  'References': 'المراجع',
  'References & model limits': 'المراجع وحدود النموذج',
  'Print / save as PDF': 'طباعة / حفظ PDF',
  'Download HTML': 'تنزيل HTML',
  'Training exercises (scored)': 'تمارين تدريبية (بالدرجات)',
  'Start exercise': 'ابدأ التمرين',
  'Finish and score now': 'أنهِ واحسب الدرجة الآن',
  'Stop without score': 'أوقف دون درجة',
  'Export results (.csv)': 'تصدير النتائج (.csv)',
  'No exercise running.': 'لا يوجد تمرين قيد التشغيل.',
  'Kick while drilling': 'ركلة أثناء الحفر',
  'Connection under constant BHP': 'وصلة مع ثبات ضغط القاع',
  'Losses at the shoe': 'فقد عند الحذاء',
  'Choke plugging': 'انسداد الخانق',
  'Total': 'المجموع',
  'Result': 'النتيجة',
  'Points': 'النقاط',
  'Papers': 'الأوراق العلمية',
  'Standards and recommended practices': 'المعايير والممارسات الموصى بها',
  'Model limits': 'حدود النموذج',
  'Quality': 'الجودة',
  'Data-quality events': 'أحداث جودة البيانات',
  'good': 'جيدة',
  'Channel': 'القناة',
  'Value': 'القيمة',
  'Age': 'العمر',
  'Moving analog indicator: shaded band = normal range, marker = current value': 'مؤشر تناظري متحرك: الشريط المظلل = النطاق الطبيعي، والعلامة = القيمة الحالية',
  'Active': 'نشطة',
  'Alarms in last 10 min': 'إنذارات آخر 10 دقائق',
  'Chattering': 'متكررة',
  'Standing >24 h': 'قائمة أكثر من 24 ساعة',
  '· FLOOD': '· فيضان',
  'Action:': 'الإجراء:',
  'respond': 'الاستجابة',
  'If ignored:': 'إذا أُهمل:',
  'Simulator, live advisory HMI and rig data bridge for MPD operations on HUMAID 1.': 'محاكٍ وواجهة إرشادية حيّة وجسر بيانات الحفارة لعمليات MPD على HUMAID 1.',
  'Offline copy: the password is checked on this computer.': 'نسخة دون اتصال: تُتحقق كلمة المرور على هذا الجهاز.',
  'HUMAID ALAAMRI MPD · v1.3.0 · Advisory system: decisions stay with the MPD supervisor.': 'HUMAID ALAAMRI MPD · v1.3.0 · نظام إرشادي: القرار يبقى لمشرف MPD.',
  'HUMAID 1 · 12" section · pore and fracture gradients are sample values': 'HUMAID 1 · قسم 12" · تدرجات المسام والتشقق قيم نموذجية',
  'Kick risk': 'خطر ركلة',
  'Losses': 'فقد',
  'gradient': 'تدرج',
  'held by MPD at TD': 'يثبّته MPD عند القاع',
  'Equivalent mud weight (ppg)': 'الوزن المكافئ للطين (ppg)',
  'possible influx': 'تدفق دخيل محتمل',
  'Auto CBHP holds bottom-hole pressure at hole TD by adjusting the choke (model feed-forward + PI). Auto SBP holds surface backpressure. Shut-in closes the choke with pumps off.': 'يثبّت CBHP التلقائي ضغط القاع عند عمق البئر بضبط الخانق (تغذية أمامية من النموذج + PI). ويثبّت SBP التلقائي الضغط الخلفي السطحي. والإغلاق يغلق الخانق مع إيقاف المضخات.',
  // top bar and menus
  'Managed Pressure Drilling': 'الحفر بالضغط المُدار', Simulator: 'المحاكي', Live: 'مباشر', 'Data hub': 'مركز البيانات', WELL: 'البئر',
  '❚❚ Pause': '❚❚ إيقاف مؤقت', Pause: 'إيقاف مؤقت', Wells: 'الآبار', 'Well setup': 'إعداد البئر', 'Import data': 'استيراد البيانات', 'Live data': 'البيانات الحية',
  Units: 'الوحدات', Theme: 'المظهر', 'Layout ▾': 'التخطيط ▾', Snapshot: 'لقطة', '● Rec': '● تسجيل', 'Share / Export': 'مشاركة / تصدير', Help: 'مساعدة', '☰ Menu': '☰ القائمة',
  'Pause / resume (Space)': 'إيقاف / استئناف (مسافة)', 'Alarm sound on/off': 'صوت الإنذار تشغيل/إيقاف', 'Save a PNG snapshot of the dashboard': 'حفظ لقطة PNG للوحة', 'Record the dashboard to a WebM video': 'تسجيل اللوحة فيديو WebM',
  'Click to rename the well': 'انقر لإعادة تسمية البئر', Account: 'الحساب', Close: 'إغلاق', Language: 'اللغة',
  // KPIs
  'Flow in': 'التدفق الداخل', 'Flow out': 'التدفق الخارج', 'Δ Flow': 'فرق التدفق Δ', 'Pit gain': 'زيادة الحوض', Choke: 'الخانق', 'Bit MD / TVD': 'عمق اللقمة MD / TVD',
  Window: 'النافذة', Torque: 'العزم', 'Gas in hole': 'الغاز في البئر', balanced: 'متوازن', Coriolis: 'كوريوليس', CBHP: 'CBHP',
  // panels
  'Well & rig views': 'مشاهد البئر والحفارة', '3D twin': 'التوأم ثلاثي الأبعاد', '2D well': 'البئر ثنائي الأبعاد', Survey: 'المسح الاتجاهي', BHA: 'BHA',
  Camera: 'الكاميرا', Rig: 'الحفارة', 'RCD & BOP': 'RCD و BOP', 'Choke manifold': 'مشعب الخانق', 'Full well': 'البئر كاملة', 'Bit / BHA': 'اللقمة / BHA', 'Auto-orbit': 'دوران تلقائي',
  'X-ray casing': 'تغليف شفاف', Labels: 'التسميات', 'Deviation ×': 'تضخيم الانحراف ×', 'Width ×': 'تضخيم العرض ×',
  Derrick: 'البرج', 'Monkey board': 'منصة البرج', 'Top drive': 'المحرك العلوي', 'Drill floor': 'أرضية الحفر', 'Mud pumps': 'مضخات الطين', 'BOP stack': 'مانعات الانفجار',
  'MPD choke manifold': 'مشعب خانق MPD', 'BP pump': 'مضخة الضغط الخلفي', 'Mud pits': 'أحواض الطين', MGS: 'فاصل الغاز MGS',
  'Events & alarms': 'الأحداث والإنذارات', 'Alarm summary': 'ملخص الإنذارات', All: 'الكل', Critical: 'حرجة', Warnings: 'تحذيرات',
  'Track 1 · Pressures': 'المسار 1 · الضغوط', 'Track 2 · Flows': 'المسار 2 · التدفقات', 'Track 3 · Surface backpressure': 'المسار 3 · الضغط الخلفي السطحي', 'Track 4 · Choke & pit': 'المسار 4 · الخانق والحوض',
  'BHP target': 'هدف BHP', 'Pore @TD': 'المسامي عند القاع', 'Frac @TD': 'التشقق عند القاع', 'SBP set point': 'نقطة ضبط SBP', 'Choke opening (%)': 'فتحة الخانق (%)', 'Pit gain (bbl)': 'زيادة الحوض (bbl)',
  'Driller & MPD console': 'لوحة الحفّار و MPD', Minimise: 'تصغير', Maximise: 'تكبير',
  // console tabs
  MPD: 'MPD', Drilling: 'الحفر', 'Trip & casing': 'الرحلات والتغليف', Cement: 'التسميت', 'Well control': 'التحكم بالبئر', 'IME · Estimation': 'IME · التقدير',
  'FIT · LOT · Fingerprint': 'FIT · LOT · البصمة', Scenarios: 'السيناريوهات', 'Next plan': 'الخطة التالية',
  // MPD tab
  'Control mode': 'وضع التحكم', 'Auto CBHP': 'CBHP تلقائي', 'Auto SBP': 'SBP تلقائي', 'Manual choke': 'خانق يدوي', 'Shut-in': 'إغلاق البئر', 'Set points': 'نقاط الضبط',
  'SBP target': 'هدف SBP', 'Target ECD @TD': 'هدف ECD عند القاع', 'Hold current BHP': 'تثبيت BHP الحالي', Pumps: 'المضخات', 'Rig pumps': 'مضخات الحفارة', 'Pump ramp': 'معدل تغيّر المضخة',
  'Backpressure pump automatic (keeps choke flow on connections)': 'مضخة الضغط الخلفي تلقائية (تُبقي التدفق عبر الخانق أثناء التوصيلات)', 'BP pump (manual)': 'مضخة الضغط الخلفي (يدوي)',
  'Min choke flow': 'أدنى تدفق عبر الخانق', 'Pumps off': 'إيقاف المضخات', 'Pumps to 650': 'المضخات إلى 650', 'Automated connection': 'توصيلة آلية', 'Zero pit gain': 'تصفير زيادة الحوض',
  'Controller tuning': 'ضبط المتحكم', 'Gain Kp': 'الكسب Kp', 'Integral Ki': 'التكامل Ki', 'Actuator speed': 'سرعة المشغّل', 'Minimum SBP': 'أدنى SBP',
  'Automatic influx response (+50 psi steps)': 'استجابة تلقائية للتدفق الدخيل (خطوات +50 psi)', 'Key readings': 'القراءات الرئيسية',
  // drilling, trip, cement, kill, tests
  'Rotary & drilling parameters': 'الدوران ومعاملات الحفر', 'Rotary (120 rpm)': 'دوران (120 rpm)', 'Slide (0 rpm)': 'انزلاق (0 rpm)', 'Ream (150 rpm, off bottom)': 'توسيع (150 rpm، بعيداً عن القاع)',
  'Top drive RPM': 'سرعة المحرك العلوي', 'Weight on bit': 'الوزن على اللقمة', 'ROP target': 'هدف معدل الاختراق', 'On bottom': 'على القاع', 'Off bottom': 'بعيداً عن القاع', 'Stand drilled': 'تم حفر الشمعة',
  'Drilling readouts': 'قراءات الحفر', 'ROP (actual)': 'معدل الاختراق (فعلي)', 'Surface torque': 'العزم السطحي', Hookload: 'حمل الخطاف', 'Bit depth': 'عمق اللقمة', 'Hole TD': 'العمق الكلي للبئر',
  'Cuttings in annulus': 'الفتات في الحلقة', 'Transport ratio': 'نسبة النقل', 'Flow regime @BHA': 'نظام التدفق عند BHA', 'Ann. velocity': 'سرعة الحلقة', Hydraulics: 'الهيدروليكا',
  'Annular friction': 'احتكاك الحلقة', 'Annular hydrostatic': 'الضغط الهيدروستاتيكي في الحلقة', 'Bit Δp': 'هبوط ضغط اللقمة', 'Motor Δp': 'هبوط ضغط المحرك', 'U-tube (pipe − annulus)': 'أنبوب U (الأنبوب − الحلقة)',
  'Tripping (POOH / RIH)': 'الرحلات (سحب / إنزال)', '▲ POOH': '▲ سحب', '▼ RIH': '▼ إنزال', '■ Stop': '■ توقف', 'Trip speed': 'سرعة الرحلة', 'Pipe movement': 'حركة الأنبوب',
  'Closed end (float valve) – affects surge/swab and fill': 'طرف مغلق (صمام عوّام) – يؤثر على الدفع/الشفط والملء', 'Surge/swab compensation': 'تعويض الدفع/الشفط', 'Trip sheet': 'ورقة الرحلة', 'Start trip sheet here': 'بدء ورقة الرحلة هنا',
  'Managed pressure tripping schedule generator (SBP vs bit depth)': 'مولّد جدول الرحلات بالضغط المُدار (SBP مقابل عمق اللقمة)', 'Run casing': 'إنزال التغليف', 'Start casing run': 'بدء إنزال التغليف', '▼ RIH casing': '▼ إنزال التغليف',
  'Land casing here': 'تثبيت التغليف هنا', Landed: 'مُثبَّت', 'Finish phase (after cement)': 'إنهاء المرحلة (بعد التسميت)', 'Flow while tripping': 'التدفق أثناء الرحلة', 'Actual pit change': 'التغير الفعلي للحوض',
  'Calc. displacement': 'الإزاحة المحسوبة', Discrepancy: 'الفرق', 'Cement program': 'برنامج التسميت', 'Start WITH MPD': 'البدء مع MPD', 'Start conventional (no MPD)': 'البدء تقليدياً (بدون MPD)',
  'Job status': 'حالة العملية', 'Top of cement': 'قمة الإسمنت', Spacer: 'سائل فاصل', 'Lead slurry': 'الملاط الأمامي', 'Tail slurry': 'الملاط الخلفي', Displacement: 'الإزاحة', Pumped: 'المضخوخ', Pumping: 'يجري الضخ',
  'Kill sheet': 'ورقة القتل', 'Kill mud weight': 'وزن طين القتل', "Driller's method": 'طريقة الحفّار', 'Wait & Weight': 'الانتظار والتثقيل', 'Shut in': 'إغلاق البئر', 'Shut in on MPD choke': 'إغلاق على خانق MPD',
  'Reopen (Auto CBHP)': 'إعادة الفتح (CBHP تلقائي)', 'Record SCR now': 'تسجيل SCR الآن', 'Take readings': 'أخذ القراءات', 'SIDPP (live)': 'SIDPP (مباشر)', 'SICP (live)': 'SICP (مباشر)',
  'Strokes to bit': 'الضربات حتى اللقمة', 'Strokes bit → surface': 'الضربات من اللقمة إلى السطح', 'Drillpipe pressure (psi)': 'ضغط أنبوب الحفر (psi)', Strokes: 'الضربات',
  'FIT / LOT / dynamic LOT with MPD': 'FIT / LOT / LOT ديناميكي مع MPD', 'Test type': 'نوع الاختبار', 'Target EMW @shoe': 'هدف EMW عند الحذاء', 'SBP step': 'خطوة SBP', 'Hold per step': 'الثبات لكل خطوة',
  'Start automated test': 'بدء الاختبار الآلي', Abort: 'إلغاء', 'MPD friction fingerprint': 'بصمة احتكاك MPD', 'Run fingerprint': 'تشغيل البصمة', 'Export CSV': 'تصدير CSV',
  'Pumps stop, the controller steps SBP and records shoe EMW until the target (FIT) or the first losses (LOT) are reached.': 'تتوقف المضخات، ويرفع المتحكم SBP على خطوات ويسجل EMW عند الحذاء حتى الهدف (FIT) أو أول فقد (LOT).',
  'Fault injection': 'حقن الأعطال', 'Kick while drilling (+1.2 ppg)': 'ركلة أثناء الحفر (+1.2 ppg)', 'Large kick, manual response (+2.0 ppg)': 'ركلة كبيرة، استجابة يدوية (+2.0 ppg)',
  'Losses at the shoe (−1.3 ppg frac)': 'فقد عند الحذاء (−1.3 ppg تشقق)', 'Rig pump trip': 'توقف مضخات الحفارة', 'Choke plugging (60 %)': 'انسداد الخانق (60 %)', 'Choke washout (+80 %)': 'تآكل الخانق (+80 %)',
  'Choke actuator stuck': 'تعطّل مشغّل الخانق', 'RCD seal leak': 'تسرب مانع RCD', 'Coriolis meter frozen': 'تجمّد مقياس كوريوليس', 'PWD signal lost': 'فقدان إشارة PWD', 'Backpressure pump failed': 'تعطل مضخة الضغط الخلفي',
  'Connection with BP pump failed': 'توصيلة مع تعطل مضخة الضغط الخلفي', 'Take a kick now (+1.8 ppg zone)': 'خذ ركلة الآن (+1.8 ppg)', 'Reset all faults': 'إزالة كل الأعطال',
  'Next-phase drilling & casing plan': 'خطة الحفر والتغليف للمرحلة التالية', 'Load this phase': 'تحميل هذه المرحلة', 'Reload current section': 'إعادة تحميل القسم الحالي',
  // IME and estimation
  'Influx Management Envelope': 'غلاف إدارة التدفق الدخيل (IME)', 'SBP limit (RCD / equipment)': 'حد SBP (RCD / المعدات)', 'Planned max influx (MGS / procedure)': 'أقصى تدفق دخيل مخطط (MGS / الإجراء)',
  'Gas gradient': 'تدرج الغاز', 'Manage with MPD': 'يُدار بـ MPD', 'Caution: plan the response': 'تنبيه: خطط للاستجابة', 'Outside: shut in / well control': 'خارج الغلاف: أغلق البئر / التحكم بالبئر',
  'Model calibration (Kalman filter)': 'معايرة النموذج (مرشح كالمان)', 'Annular friction multiplier': 'معامل احتكاك الحلقة', 'String friction multiplier': 'معامل احتكاك السلسلة',
  'BHP with calibrated friction': 'BHP بالاحتكاك المُعاير', 'BHP uncertainty (±2σ)': 'عدم يقين BHP (±2σ)', 'needs PWD': 'يحتاج PWD', 'Early detection (CUSUM)': 'الكشف المبكر (CUSUM)',
  'Δflow baseline': 'خط أساس فرق التدفق', 'learning…': 'يتعلّم…', 'Influx statistic': 'مؤشر التدفق الدخيل', 'Loss statistic': 'مؤشر الفقد',
  'Downhole mud density (PVT)': 'كثافة الطين في قاع البئر (PVT)', 'PVT on': 'PVT مفعّل', 'Off (constant density)': 'متوقف (كثافة ثابتة)', Compressibility: 'الانضغاطية', 'Thermal expansion': 'التمدد الحراري',
  'Geothermal gradient': 'التدرج الحراري الأرضي', 'Mud inlet temperature': 'حرارة الطين الداخل', 'Temperature @TD': 'الحرارة عند القاع', 'Mud density @TD': 'كثافة الطين عند القاع',
  // live tab
  'Live advisory mode': 'وضع الإرشاد المباشر', 'Open data hub': 'فتح مركز البيانات', 'Send SBP set point': 'إرسال نقطة ضبط SBP', 'Set-point approvals (two-person rule)': 'اعتماد نقاط الضبط (قاعدة الشخصين)',
  'No requests waiting.': 'لا توجد طلبات معلّقة.', Approve: 'اعتماد', Reject: 'رفض', 'Backpressure advice': 'توصية الضغط الخلفي', 'Recommended SBP': 'SBP الموصى به', 'Actual SBP': 'SBP الفعلي', Difference: 'الفرق',
  'Flow & pit (kick / loss detection)': 'التدفق والحوض (كشف الركلة / الفقد)', 'Data quality': 'جودة البيانات', Source: 'المصدر', Missing: 'المفقود', Messages: 'الرسائل', 'Recording rows': 'صفوف التسجيل',
  'Not connected': 'غير متصل', 'Try with demo source': 'التجربة بمصدر تجريبي', Monitor: 'المراقبة', Recorder: 'المسجّل', 'Channel mapping': 'ربط القنوات',
  // alarms (ISA-18.2)
  Acknowledge: 'إقرار', 'Acknowledge all': 'إقرار الكل', Ack: 'إقرار', 'Shelve…': 'تعليق مؤقت…', Unshelve: 'إلغاء التعليق', 'Export journal (CSV)': 'تصدير سجل الإنذارات (CSV)',
  Unacknowledged: 'غير مُقرّ', Acknowledged: 'مُقرّ', 'Cleared, not acknowledged': 'زال ولم يُقرّ', Shelved: 'معلّق مؤقتاً', 'No alarms. All conditions normal.': 'لا إنذارات. كل الأحوال طبيعية.',
  'Kick risk: BHP below pore pressure': 'خطر ركلة: BHP أقل من ضغط المسام', 'Kick risk: estimated BHP below pore pressure': 'خطر ركلة: BHP المقدّر أقل من ضغط المسام',
  'Loss risk: pressure above fracture gradient': 'خطر فقد: الضغط أعلى من تدرج التشقق', 'Loss risk: estimated pressure above fracture gradient': 'خطر فقد: الضغط المقدّر أعلى من تدرج التشقق',
  'Influx detected: flow out exceeds flow in': 'تدفق دخيل: التدفق الخارج أكبر من الداخل', 'Losses detected: flow out below flow in': 'فقد: التدفق الخارج أقل من الداخل',
  'Possible influx: flow out / pit volume rising': 'تدفق دخيل محتمل: التدفق الخارج / حجم الحوض يرتفع', 'Possible losses: flow out / pit volume falling': 'فقد محتمل: التدفق الخارج / حجم الحوض ينخفض',
  'Early influx trend: flow-out minus flow-in has shifted up (CUSUM)': 'اتجاه مبكر لتدفق دخيل: فرق التدفق ارتفع (CUSUM)', 'Early loss trend: flow-out minus flow-in has shifted down (CUSUM)': 'اتجاه مبكر لفقد: فرق التدفق انخفض (CUSUM)',
  'Outside the Influx Management Envelope: follow the well-control (shut-in) procedure': 'خارج غلاف إدارة التدفق الدخيل: اتبع إجراء التحكم بالبئر (الإغلاق)',
  'Gas at surface: route returns through the MGS': 'غاز عند السطح: وجّه المرتجعات عبر MGS', 'Choke saturated: controller at its limit': 'الخانق مشبع: المتحكم عند حدّه', 'Coriolis flowmeter frozen': 'مقياس كوريوليس متجمّد',
  'Rig pumps tripped': 'توقفت مضخات الحفارة', 'RCD sealing element leaking': 'تسرب في عنصر إحكام RCD', 'SBP above 1,200 psi RCD working limit': 'SBP فوق حد تشغيل RCD البالغ 1,200 psi',
  'SBP is away from the value needed to hold the BHP target': 'SBP بعيد عن القيمة اللازمة لتثبيت هدف BHP', 'Live data stale: no update from the source': 'البيانات الحية متوقفة: لا تحديث من المصدر',
  'Model and PWD differ by more than the limit: check well data / calibrate': 'النموذج و PWD مختلفان فوق الحد: راجع بيانات البئر / عاير',
  'Stop drilling, keep circulating, increase SBP in steps until flow balances; check the IME zone; shut in if outside.': 'أوقف الحفر، واستمر في التدوير، وارفع SBP على خطوات حتى يتوازن التدفق؛ راجع منطقة IME؛ وأغلق البئر إن كنت خارجها.',
  'Raise BHP: increase SBP target, confirm with PWD. If flow or pit rises, follow the influx response / IME.': 'ارفع BHP: زد هدف SBP وتحقق بـ PWD. إن ارتفع التدفق أو الحوض فاتبع استجابة التدفق الدخيل / IME.',
  'Reduce SBP / pump rate, check the shoe EMW, verify the mud weight and PPFG.': 'خفّض SBP / معدل الضخ، وراجع EMW عند الحذاء، وتحقق من وزن الطين و PPFG.',
  'Reduce SBP / pump rate, monitor pit, prepare LCM per the losses procedure.': 'خفّض SBP / معدل الضخ، وراقب الحوض، وجهّز مواد سد الفقد وفق إجراء الفقد.',
  'Shut in the well on the BOP and follow the well-control procedure.': 'أغلق البئر على مانع الانفجار واتبع إجراء التحكم بالبئر.',
  'Route returns through the MGS, monitor gas detectors, hold BHP.': 'وجّه المرتجعات عبر MGS، وراقب كواشف الغاز، وثبّت BHP.',
  'Raise SBP to compensate (connection schedule); restart pumps.': 'ارفع SBP للتعويض (جدول التوصيلة)؛ وأعد تشغيل المضخات.',
  'Influx growing in the annulus.': 'التدفق الدخيل يتزايد في الحلقة.', 'Influx (kick) from the exposed formation.': 'تدفق دخيل (ركلة) من التكوين المكشوف.', 'Losses, possibly followed by an influx.': 'فقد قد يتبعه تدفق دخيل.',
  'Influx can no longer be handled safely with the MPD equipment.': 'لم يعد بالإمكان التعامل مع التدفق الدخيل بأمان بمعدات MPD.',
  // well setup, units, theme, share, help, data hub, account
  'Well name': 'اسم البئر', 'Casing & hole': 'التغليف والثقب', Mud: 'الطين', PPFG: 'PPFG', Limits: 'الحدود', General: 'عام', 'Apply & restart': 'تطبيق وإعادة التشغيل',
  'Directional survey': 'المسح الاتجاهي', 'Casing / liner strings': 'سلاسل التغليف / البطانة', 'Open-hole sections': 'أقسام الثقب المفتوح', 'BHA / string tally (bit first)': 'قائمة BHA / السلسلة (اللقمة أولاً)',
  'Pore pressure & fracture gradient': 'ضغط المسام وتدرج التشقق', 'Field (US)': 'حقلية (أمريكية)', 'Metric (SI)': 'مترية (SI)', 'Mixed (m, psi, pcf)': 'مختلطة (m، psi، pcf)',
  'Theme & colours': 'المظهر والألوان', 'SCADA dark': 'SCADA داكن', Daylight: 'نهاري', 'Deepwater navy': 'كحلي المياه العميقة', 'Night amber': 'كهرماني ليلي', 'High contrast': 'تباين عالٍ', Slate: 'رمادي', Emerald: 'زمردي', Cyber: 'سايبر',
  'Font colour': 'لون الخط', 'Custom font colour': 'لون خط مخصص', 'Theme default': 'افتراضي المظهر', 'Share, send & export': 'المشاركة والإرسال والتصدير',
  'About this simulator': 'عن هذا المحاكي', 'Two modes': 'وضعان', 'What the model does': 'ما يفعله النموذج', 'Your data and sample data': 'بياناتك والبيانات النموذجية', Controls: 'التحكم',
  'Suggested next modules for this simulator': 'وحدات مقترحة لاحقاً', 'Well library': 'مكتبة الآبار', Import: 'استيراد', 'Import as': 'استيراد كـ', 'Import data into': 'استيراد البيانات إلى',
  'Drop a file here or click to choose': 'أسقط ملفاً هنا أو انقر للاختيار', 'Paste table': 'لصق جدول', 'Read pasted table': 'قراءة الجدول الملصق', 'Choose, drop or paste a file first.': 'اختر ملفاً أو أسقطه أو الصقه أولاً.',
  'Sign in': 'تسجيل الدخول', Email: 'البريد الإلكتروني', Password: 'كلمة المرور', Show: 'إظهار', 'Keep me signed in on this computer': 'إبقائي مسجلاً على هذا الجهاز',
  'Use the account issued by your MPD supervisor.': 'استخدم الحساب الذي سلّمه لك مشرف MPD.', 'Hold the well inside its window.': 'حافظ على البئر داخل نافذته.',
  'Change password': 'تغيير كلمة المرور', 'Sign out': 'تسجيل الخروج', 'Current password': 'كلمة المرور الحالية',
  'Sign-in is turned off for now: the system opens without a user name or password.': 'تسجيل الدخول متوقف حالياً: يفتح النظام دون اسم مستخدم أو كلمة مرور.',
  'Update now': 'تحديث الآن', Later: 'لاحقاً', 'is ready.': 'جاهز.',
  Pressure: 'الضغط', Volume: 'الحجم', Depth: 'العمق', Weight: 'الوزن', Diameter: 'القطر', Fluid: 'السائل', Pore: 'المسامي', Fracture: 'التشقق', Practice: 'تدريب', Data: 'البيانات',
  'Operating mode': 'وضع التشغيل', 'Run control': 'التحكم بالتشغيل', 'Time window': 'النافذة الزمنية', 'Reset panel positions': 'إعادة مواضع اللوحات', 'Charts focus': 'تركيز على المخططات',
  'Console focus': 'تركيز على اللوحة', '3D twin focus': 'تركيز على التوأم الرقمي', 'Downhole operating window': 'نافذة التشغيل في قاع البئر', 'Shoe EMW': 'EMW عند الحذاء', 'Deepest shoe': 'أعمق حذاء',
};
const ATTRS = ['title', 'placeholder', 'aria-label'];
const SKIP = 'script,style,textarea,input,select,canvas,.no-i18n,code,pre';
const orig = new WeakMap();
let lang = 'en', obs = null;

const norm = (s) => s.replace(/\s+/g, ' ').trim();
function trText(n) {
  const v = n.nodeValue; if (!v || !/[A-Za-z]/.test(v)) return;
  const k = norm(v), t = AR[k];
  if (!t || t === k) return;
  if (!orig.has(n)) orig.set(n, v);
  n.nodeValue = v.match(/^\s*/)[0] + t + v.match(/\s*$/)[0];
}
function trEl(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute?.(a); if (!v) continue;
    const k0 = norm(v), t = AR[k0]; if (!t || t === k0) continue;
    const key = 'data-en-' + a; if (!el.hasAttribute(key)) el.setAttribute(key, v);
    el.setAttribute(a, t);
  }
}
function walk(root) {
  if (root.nodeType === 3) { if (!root.parentElement?.closest(SKIP)) trText(root); return; }
  if (root.nodeType !== 1 || root.closest?.(SKIP)) return;
  trEl(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  let n; while ((n = w.nextNode())) { if (n.nodeType === 3) trText(n); else trEl(n); }
}
function restore() {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n; while ((n = w.nextNode())) {
    if (n.nodeType === 3) { const o = orig.get(n); if (o !== undefined) { n.nodeValue = o; orig.delete(n); } }
    else for (const a of ATTRS) { const k = 'data-en-' + a; if (n.hasAttribute(k)) { n.setAttribute(a, n.getAttribute(k)); n.removeAttribute(k); } }
  }
}
export function getLang() { return lang; }
export function setLang(l) {
  lang = l === 'ar' ? 'ar' : 'en';
  try { localStorage.setItem('humaid.mpd.lang', lang); } catch (e) { /* storage off */ }
  const html = document.documentElement;
  html.lang = lang; html.dir = lang === 'ar' ? 'rtl' : 'ltr';
  if (lang === 'ar') {
    walk(document.body);
    if (!obs) {
      obs = new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'characterData') { if (!m.target.parentElement?.closest(SKIP)) trText(m.target); } else if (m.type === 'attributes') trEl(m.target); else m.addedNodes.forEach(walk); } });
      obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    }
  } else {
    obs?.disconnect(); obs = null; restore();
  }
  document.dispatchEvent(new CustomEvent('mpd-lang', { detail: lang }));
}
export function initLang() {
  let l = 'en'; try { l = localStorage.getItem('humaid.mpd.lang') || 'en'; } catch (e) { /* storage off */ }
  if (l === 'ar') setLang('ar');
}
export const AR_DICT = AR;
