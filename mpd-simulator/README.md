# HUMAID ALAAMRI · MPD

نظام متكامل للحفر بالضغط المُدار (MPD)، يجمع ثلاث وظائف في تطبيق واحد:

1. **محاكي تدريبي** لكل عمليات MPD.
2. **واجهة مراقبة وإرشاد حية (Live advisory HMI)** تعمل على بيانات الحفارة الفعلية.
3. **جسر بيانات (Bridge)** يقرأ WITS0 وModbus وملفات CSV المتنامية، ويرسل البيانات إلى الواجهة.

An integrated Managed Pressure Drilling application: training simulator, live advisory HMI on real rig data, and a rig data bridge, delivered as a desktop app, an installable web app and a single offline HTML file.

> **مسؤولية القرار:** وضع Live إرشادي، والقرار يبقى لمشرف MPD. إرسال نقاط الضبط إلى نظام التحكم معطّل افتراضياً، ويحتاج تفعيلاً صريحاً في الواجهة وفي الجسر، وكل طلب يُسجَّل في سجل تدقيق.
> Live mode is advisory. Writing set points is off by default, needs explicit enabling in both the HMI and the bridge, and every request is audit-logged.

## الحسابات وتسجيل الدخول / Accounts & sign-in

> **تسجيل الدخول متوقف حالياً.** يفتح النظام مباشرة بلا اسم مستخدم ولا كلمة مرور، في Windows وAndroid وiPad والنسخة دون اتصال. لإعادة تفعيله: في الجسر أو تطبيق Windows اجعل `"auth": true` في ملف الإعداد (File ← Edit bridge configuration، ثم Restart bridge)؛ وفي النسخة دون اتصال نفّذ في وحدة تحكم المتصفح `localStorage.setItem('humaid.mpd.auth.require','1')`. / Sign-in is off for now; set `"auth": true` in the bridge config to turn it back on.

- الحساب الافتراضي: `admin@humaid-mpd.local`، بدور admin. يُسلَّم كلمة المرور لصاحب النظام خارج المستودع، ولا تُحفظ في الكود إلا مُجزّأة (PBKDF2-SHA256، 210,000 تكرار). **غيّرها عند أول دخول** من زر الحساب ← Change password.
- **عند التشغيل عبر الجسر أو تطبيق سطح المكتب:** الجسر هو الذي يتحقق من كلمة المرور، ويصدر رمز جلسة صالحاً 12 ساعة، ويرفض البيانات الحية دون جلسة صحيحة.
  - تُقيَّد المحاولات الفاشلة بخمس محاولات في الدقيقة.
  - يُسجَّل كل دخول في سجل التدقيق.
  - لا يرسل نقاط الضبط إلا دور admin أو supervisor.
- **إضافة مستخدم أو تغيير كلمة مروره:** `node bridge/server.mjs --user <email> <password> [admin|supervisor|operator|viewer] [name] [users.json]`
- **في الملف المستقل غير المتصل:** التحقق يتم داخل المتصفح. هذا قفل للشاشة فقط، ولا يحمي ملفاً وصل إلى شخص آخر. بيانات الحفارة ونقاط الضبط تمر دائماً عبر الجسر المحمي.
- **ملفات المشغّل** المُرسلة للتدريب (Share ← operator file) تُفتح دون تسجيل دخول.

## طرق التشغيل / Ways to run

| الطريقة | الاستخدام |
|---|---|
| `dist/mpd_simulator.html` | ملف واحد يعمل دون إنترنت ودون تثبيت، ويضم المحاكاة والاستيراد ووضع Live مع المصدر التجريبي وإعادة التشغيل. |
| **تطبيق سطح المكتب** (Windows `.exe`، Linux `.AppImage`؛ وmacOS `.dmg` يُبنى محلياً) | يشغّل الجسر داخلياً ويفتح الواجهة، وهو الخيار المناسب لحاسوب الحفارة. يُبنى تلقائياً عبر GitHub Actions. |
| **الجسر + المتصفح** | `cd bridge && npm install && npm start`، ثم افتح `http://localhost:8090`. يمكن لأي جهاز على الشبكة فتح الواجهة. |
| **تطبيق ويب قابل للتثبيت (PWA)** | محتوى `dist/web/`، ويُنشر على GitHub Pages عبر workflow جاهز. |

## الأجهزة / Devices: Windows · iPad · Android

| الجهاز | التثبيت |
|---|---|
| **Windows** | من صفحة Releases حمّل `HUMAID-MPD-<version>-win-x64.exe` (مثبّت) أو النسخة المحمولة. يضم الجسر، فيتصل مباشرة بالحفارة. |
| **Android** (جوال ولوحي) | من Releases حمّل `HUMAID-MPD-<version>-android.apk`، واسمح بالتثبيت من هذا المصدر. النسخة الحالية موقّعة بمفتاح تطوير، فاحذف النسخة القديمة قبل تثبيت تحديث. |
| **iPad** | افتح التطبيق في Safari، ثم Share ← Add to Home Screen، فيعمل بملء الشاشة وبأيقونته. لاستقبال البيانات الحية افتحه من عنوان الجسر على الشبكة: `http://<IP-حاسوب-الجسر>:8090`. |

- **اللوحي والجوال على بيانات الحفارة:** شغّل الجسر على حاسوب الحفارة، أو شغّل تطبيق Windows. صل الجهاز بنفس شبكة Wi-Fi، ثم افتح Live data. أدخل عنوان الجسر (`ws://<IP>:8090/live`)، ثم سجّل الدخول بحساب الجسر واضغط Connect.
- **تطبيق iOS أصلي (App Store أو TestFlight):** يحتاج حساب Apple Developer وتوقيعاً على Mac، وهو غير مُعدّ بعد. البديل الحالي على iPad هو التثبيت من Safari كما في الجدول.

## التحديث التلقائي / Live updates

من الإصدار 1.3.0 تُحدّث كل النسخ المثبّتة نفسها: تطبيق Windows، وتطبيق Android، وملف HTML دون اتصال، ونسخة iPad.
- عند فتح البرنامج، ثم كل 20 دقيقة، يسأل البرنامج قناة التحديث عن رقم آخر إصدار. القناة هي الملف `dist/mpd_simulator.html` وملف `dist/version.json` في فرع المستودع العام، والرابط مكتوب في `updateChannel` داخل `package.json`.
- إذا وجد إصداراً أحدث نزّله وحفظه على الجهاز، وأظهر شريط **New version … is ready · Update now**. والإصدار الجديد يعمل تلقائياً في المرة التالية التي يُفتح فيها البرنامج، حتى دون إنترنت.
- إذا لم يبدأ إصدار منزَّل مرتين، يُهمَل ويعمل الإصدار المضمَّن في التثبيت.
- **لنشر تحديث:** ارفع رقم `version` في `package.json`، ثم `npm run build`، ثم ادفع إلى الفرع. يصل التحديث إلى المستخدمين خلال دقائق (ذاكرة GitHub المؤقتة نحو 5 دقائق).
- تُحدَّث واجهة البرنامج وحساباته بهذه الطريقة. أما تغيير برنامج الجسر نفسه أو غلاف Windows/Android فيحتاج تثبيت إصدار جديد من صفحة Releases.
- لإيقاف التحديث على جهاز معيّن: `localStorage.setItem('humaid.mpd.update.off','1')`.

## الحماية / Security

صُممت الحماية على ممارسات أمن أنظمة التحكم الصناعية (IEC 62443 وNIST SP 800-82) لخدمة تقع على حدود شبكة الحفارة:

| الطبقة | ما يفعله النظام |
|---|---|
| **التحديثات** | كل تحديث موقّع بمفتاح ECDSA P-256 خاص لا يدخل المستودع. البرنامج يتحقق من التوقيع عند التنزيل، ثم قبل كل تشغيل. يرفض الكود غير الموقّع أو المعدَّل، ولا يقبل الرجوع إلى إصدار أقدم. المفتاح العام في `updateKey` داخل `package.json`. البناء الموقّع: `MPD_SIGN_KEY_FILE=key.pem npm run build`. |
| **نقاط الضبط** | لا تُرسل إلا عند `allowWrite: true`، وضمن الحدود في `limits` (الافتراضي SBP بين 0 و1500 psi)، وبدور admin أو supervisor، وبفاصل زمني أدنى بين أمرين (`minWriteIntervalMs`). مع `twoPerson: true` يعتمد كل أمر مشرف ثانٍ مختلف من شاشة **Set-point approvals**، ولا يقبل النظام أن يعتمد الشخص طلبه بنفسه. |
| **سجل التدقيق** | كل سطر يحمل SHA-256 للسطر السابق. أي تعديل أو حذف أو إعادة ترتيب يُكتشف بـ `node server.mjs --verify-audit <file>`، أو من قائمة File ← Verify audit log في تطبيق Windows. |
| **الشبكة** | لا يقبل الجسر طلبات المتصفح ولا اتصالات WebSocket إلا من أصول التطبيق نفسه (المضيف نفسه، وlocalhost، والملف المحلي، وتطبيق Android) أو من القائمة في `allowOrigins`. هذا يمنع أي موقع خارجي مفتوح على حاسوب الحفارة من قراءة البيانات أو إرسال أوامر. الحد الأقصى لحجم الرسالة 64 KB. |
| **التشفير** | HTTPS وWSS بإضافة `"tls": {"cert": "cert.pem", "key": "key.pem"}` في الإعداد، ومعه HSTS. |
| **الترويسات** | ‏Content-Security-Policy، وX-Frame-Options DENY، وnosniff، وReferrer-Policy، وPermissions-Policy، وCOOP وCORP. |
| **تطبيق Windows** | ‏sandbox وcontextIsolation، والنافذة لا تنتقل إلى أي عنوان خارج التطبيق، والروابط الخارجية (https فقط) تُفتح في المتصفح، ولا تُمنح أي صلاحية جهاز، ويعمل البرنامج بنسخة واحدة فقط. |
| **الحسابات** | ‏PBKDF2-SHA256 بـ 210,000 تكرار، وجلسات مدتها 12 ساعة، و5 محاولات دخول خاطئة في الدقيقة كحد أقصى. |

تنبيه: عندما يكون تسجيل الدخول متوقفاً والجسر يستمع على الشبكة، يكتب الجسر تحذيراً في سجله. لتشغيل قاعدة الشخصين يجب تفعيل تسجيل الدخول.

## الربط بالحفارة / Rig connection

```
WITS0 (TCP client/server, UDP, serial) ┐
Modbus TCP (PLC MPD: choke, PWD, BP)   │
OPC UA (subscription, signed+encrypted)├─► bridge ──WebSocket /live──► HMI (Live mode)
WITSML 1.4.1.1 store (latest log values)│        └─ HTTP /api/latest, /api/health
CSV historian export (tail)            ┘
                                    HMI ──setpoint (allowWrite only)──► bridge ──► Modbus / OPC UA write + audit log
```

- **ملف الإعداد:** `bridge/bridge.config.json`، وانطلق من `bridge.config.example.json`. في تطبيق سطح المكتب تفتحه من File ← Edit bridge configuration.
- **ربط القنوات (Channel mapping):** الافتراضي هو رموز WITS0 الشائعة في السجل 01. تحقّق منها مقابل إعدادات WITS في حفارتك، وعدّل الرمز والوحدة والمعامل والإزاحة لكل قناة. الربط يُصدَّر ويُستورد بصيغة JSON.
- **WITSML 1.4.1.1** (`"type": "witsml141"`): يستعلم الجسر من خادم WITSML بـ `WMLS_GetFromStore` عن آخر قيم سجلّ واحد (`requestLatestValues=1`) كل `pollMs`، بمصادقة Basic. لم يُختبر بعد مع خوادم الشركات المزوّدة، بل مع خادم اختباري محلي فقط، فجرّبه على خادمك قبل الاعتماد عليه. واجهة ETP 2.0 الخاصة بـ WITSML 2.0 غير مدعومة في هذا الإصدار.
- **OPC UA** (`"type": "opcua"`): اشتراك في العقد المحددة مع إشعار عند التغيّر، وكتابة نقطة الضبط إلى عقدة محددة. لا تُمرَّر إلا القيم ذات الجودة Good. الإعداد الافتراضي `SignAndEncrypt` / `Basic256Sha256`، ويكتب الجسر تحذيراً إذا اخترت `None`. يحتاج الحزمة الاختيارية: `cd bridge && npm install node-opcua`.
- **جودة البيانات:** تفحص الواجهة كل قيمة حيّة قبل أن يستخدمها النموذج: المدى المعقول، والحسّاس المتجمّد (القيمة نفسها 30 ثانية والمضخات تعمل)، والقفزات (اختبار الوسيط/MAD؛ تُستبدل القفزة المفردة بالوسيط، وتُقبل الخطوة التي تستمر 3 عينات)، والتأخر، وزمن الوصول من الجسر. القناة التي تفشل في فحص المدى أو التجمّد لا يستخدمها النموذج، وتظهر في Data hub ← Monitor مع نسبة الجودة وسجلّ الأحداث.
- **القنوات المطلوبة للحساب:** عمق اللقمة، وعمق البئر، والتدفق الداخل والخارج، وSBP. **قنوات اختيارية:** PWD، وكثافة الطين، وحجم الحوض، وموضع الخانق، ومضخة الضغط الخلفي، ونقطة ضبط نظام MPD، وRPM وWOB وROP والعزم.

## ما يحسبه وضع Live / Live calculations

- ضغط القاع وECD عند TD وعند الحذاء، من نموذج Herschel-Bulkley على التدفق وSBP والعمق المقاسة، مع تتبّع كثافة الطين الداخل.
- معايرة بطيئة على PWD، وتنبيه عند ابتعاد النموذج عن القراءة.
- قيمة SBP المطلوبة لتثبيت هدف ضغط القاع، والفرق بينها وبين SBP الفعلي.
- كشف الركلة والفقد من Δflow المرشّح ومن اتجاه حجم الحوض، وتنبيهات نافذة الضغط، وجودة البيانات (قنوات متأخرة أو مفقودة).
- مسجّل لكل ثانية يُصدَّر بصيغة CSV.

## الواجهة / Interface (2.0)

- **نافذة الضغط أولاً:** أعلى الشاشة مساران حيّان، عند عمق البئر وعند حذاء التغليف. يبيّن كل منهما منطقة الركلة ونافذة التشغيل ومنطقة الفقد بالوزن المكافئ، ومؤشر ECD مع أثر آخر 90 ثانية، ووزن الطين الساكن وهدف ضغط القاع. وبجانبهما حالة البئر بجملة وضغط القاع والهوامش.
- **سمة غرفة التحكم (ISA-101):** رماديات في الوضع الطبيعي، واللون فقط لما هو غير طبيعي. السمات الأخرى في View ← Theme.
- **لوحة الأوامر:** Ctrl+K أو ⌘K، ثم اكتب اسم أي أمر.
- **جدار غرفة التحكم:** View ← Control-room wall أو المفتاح W. شاشة كاملة بخط كبير للنافذة والقراءات ومساري الضغط والتدفق والإنذارات.
- **الأدوار:** View ← Role: مشرف MPD، أو الحفّار، أو المتدرّب. يرتّب كل دور اللوحات ويفتح لوحة التحكم المناسبة.

## التدريب والتقارير / Training & reports

- **تمارين تدريبية بالدرجات** (Console ← Scenarios): ركلة أثناء الحفر، ووصلة مع ثبات ضغط القاع، وفقد عند الحذاء، وانسداد الخانق. يقيس كل تمرين زمن الاستجابة بعد بدء الحدث (حركات المشغّل فقط، لا حركات المتحكم الآلي)، وحجم التدفق الدخيل أو الطين المفقود، والزمن خارج نافذة الضغط، ثم يعطي درجة من 100 وتقديراً (A إلى F). الدرجات أداة تعلّم بعتبات معلنة، وليست تقييم كفاءة وفق أي معيار. النتائج تُحفظ وتُصدَّر CSV.
- **تقرير الوردية** (Shift report): حالة البئر والضغوط، وغلاف إدارة التدفق الدخيل، وجودة البيانات الحية، ومؤشرات الإنذارات وسجلها، والأحداث، ونتائج التدريب، وخانات التسليم والتوقيع. يُطبع أو يُحفظ PDF أو يُنزَّل HTML.
- **المراجع وحدود النموذج** (References): 14 ورقة علمية تحقّقت من كل DOI فيها عبر Crossref، إضافة إلى API RP 92M وAPI RP 13D وANSI/ISA-18.2-2016، وقائمة صريحة بحدود النموذج.

## البيانات / Data import

الملفات المدعومة: Excel `.xlsx`، وCSV/TSV/TXT، وLAS 2.0، وJSON (جلسة أو بئر أو مشروع)، أو جدول يُلصق من Excel. تتعرّف الواجهة على الأعمدة والوحدات من العناوين، وتعرض معاينة قبل الاعتماد.

يمكن استيراد: المسح الاتجاهي، وجدول PPFG، وتجميعة BHA، والتغليف، والثقب المفتوح، وسجل زمني لإعادة التشغيل. توجد كذلك مكتبة آبار متعددة، وتصدير المشروع واستيراده.

## مصدر البيانات الافتراضية / Default data provenance

| البند | الحالة |
|---|---|
| سائل الحفر OBM بكثافة 91 pcf، وخصائصه الريولوجية، والتغليف 13-3/8" عند 5,366 ft، والثقب حتى 6,624 ft، وأسماء مكونات BHA | من بيانات HUMAID 1 |
| محطات المسح الـ71، وأطوال BHA، وجدول PPFG | **عينات**: استبدلها بالبيانات الحقيقية عبر Import data |

## البناء والاختبار / Build & test

```bash
npm install && npm run build          # dist/mpd_simulator.html, dist/web/
node test/engine.mjs && node test/engine2.mjs
node test/smoke.mjs test/shots        # UI (Playwright)
node test/auth.mjs test/shots         # sign-in, password change, sign out
node test/tablet.mjs test/shots       # iPad / Android layouts with touch
node test/live.mjs test/shots         # live mode, demo, replay, xlsx/csv/las import, library
(cd bridge && npm install) && node test/bridge.mjs   # WITS0 + Modbus + CSV → bridge → HMI → PLC write
node test/dq.mjs && node test/integration.mjs           # data quality; WITSML + OPC UA (OPC UA needs node-opcua)
node test/training.mjs && node test/report.mjs          # scored exercises; shift report and references page
node test/design.mjs                                    # pressure-window hero, command palette, wall, roles, Arabic, phone
node test/reference.mjs                                 # engine vs closed-form cases (Hagen-Poiseuille, slot flow, Blasius, bit nozzles, Harmathy, static well)
cd desktop && npm install && npm run dist            # desktop installer for this OS
```

## GitHub Actions

- `MPD · tests`: يعمل عند كل push، ويشغّل كل الاختبارات أعلاه.
- `MPD · installers`: يبني مثبّتات Windows وAndroid وLinux، وينشر Release باسم `mpd-v<version>`. يُشغَّل يدوياً من تبويب Actions، أو بدفع tag `mpd-v*`، أو بأي commit تحتوي رسالته على `[release]`.
- `MPD · web app on GitHub Pages`: يُشغَّل يدوياً بعد تفعيل Pages (Settings ← Pages ← Source: GitHub Actions).

## حدود النموذج / Model limits

نموذج هيدروليكي أحادي البعد. لا يحسب تأثير الحرارة والضغط على الكثافة والريولوجيا، والغاز يتبع قانون Boyle مع انزلاق مبسّط. عاير النموذج على PWD أو بصمة MPD للبئر قبل الاعتماد على أرقامه.
1-D hydraulics; no thermal/PVT effects; simplified gas. Calibrate with PWD or an MPD fingerprint.
