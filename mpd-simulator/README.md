# HUMAID ALAAMRI · MPD

نظام متكامل للحفر بالضغط المُدار (MPD)، يجمع ثلاث وظائف في تطبيق واحد:

1. **محاكي تدريبي** لكل عمليات MPD.
2. **واجهة مراقبة وإرشاد حية (Live advisory HMI)** تعمل على بيانات الحفارة الفعلية.
3. **جسر بيانات (Bridge)** يقرأ WITS0 وModbus وملفات CSV المتنامية، ويرسل البيانات إلى الواجهة.

An integrated Managed Pressure Drilling application: training simulator, live advisory HMI on real rig data, and a rig data bridge, delivered as a desktop app, an installable web app and a single offline HTML file.

> **مسؤولية القرار:** وضع Live إرشادي، والقرار يبقى لمشرف MPD. إرسال نقاط الضبط إلى نظام التحكم معطّل افتراضياً، ويحتاج تفعيلاً صريحاً في الواجهة وفي الجسر، وكل طلب يُسجَّل في سجل تدقيق.
> Live mode is advisory. Writing set points is off by default, needs explicit enabling in both the HMI and the bridge, and every request is audit-logged.

## الحسابات وتسجيل الدخول / Accounts & sign-in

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
| **تطبيق سطح المكتب** (Windows `.exe`، macOS `.dmg`، Linux `.AppImage`) | يشغّل الجسر داخلياً ويفتح الواجهة، وهو الخيار المناسب لحاسوب الحفارة. يُبنى تلقائياً عبر GitHub Actions. |
| **الجسر + المتصفح** | `cd bridge && npm install && npm start`، ثم افتح `http://localhost:8090`. يمكن لأي جهاز على الشبكة فتح الواجهة. |
| **تطبيق ويب قابل للتثبيت (PWA)** | محتوى `dist/web/`، ويُنشر على GitHub Pages عبر workflow جاهز. |

## الربط بالحفارة / Rig connection

```
WITS0 (TCP client/server, UDP, serial) ┐
Modbus TCP (PLC MPD: choke, PWD, BP)   ├─► bridge ──WebSocket /live──► HMI (Live mode)
CSV historian export (tail)            ┘        └─ HTTP /api/latest, /api/health
                                    HMI ──setpoint (allowWrite only)──► bridge ──► Modbus write + audit log
```

- **ملف الإعداد:** `bridge/bridge.config.json`، وانطلق من `bridge.config.example.json`. في تطبيق سطح المكتب تفتحه من File ← Edit bridge configuration.
- **ربط القنوات (Channel mapping):** الافتراضي هو رموز WITS0 الشائعة في السجل 01. تحقّق منها مقابل إعدادات WITS في حفارتك، وعدّل الرمز والوحدة والمعامل والإزاحة لكل قناة. الربط يُصدَّر ويُستورد بصيغة JSON.
- **القنوات المطلوبة للحساب:** عمق اللقمة، وعمق البئر، والتدفق الداخل والخارج، وSBP. **قنوات اختيارية:** PWD، وكثافة الطين، وحجم الحوض، وموضع الخانق، ومضخة الضغط الخلفي، ونقطة ضبط نظام MPD، وRPM وWOB وROP والعزم.

## ما يحسبه وضع Live / Live calculations

- ضغط القاع وECD عند TD وعند الحذاء، من نموذج Herschel-Bulkley على التدفق وSBP والعمق المقاسة، مع تتبّع كثافة الطين الداخل.
- معايرة بطيئة على PWD، وتنبيه عند ابتعاد النموذج عن القراءة.
- قيمة SBP المطلوبة لتثبيت هدف ضغط القاع، والفرق بينها وبين SBP الفعلي.
- كشف الركلة والفقد من Δflow المرشّح ومن اتجاه حجم الحوض، وتنبيهات نافذة الضغط، وجودة البيانات (قنوات متأخرة أو مفقودة).
- مسجّل لكل ثانية يُصدَّر بصيغة CSV.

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
node test/live.mjs test/shots         # live mode, demo, replay, xlsx/csv/las import, library
(cd bridge && npm install) && node test/bridge.mjs   # WITS0 + Modbus + CSV → bridge → HMI → PLC write
cd desktop && npm install && npm run dist            # desktop installer for this OS
```

## GitHub Actions

- `MPD · tests`: يعمل عند كل push، ويشغّل كل الاختبارات أعلاه.
- `MPD · desktop installers`: يُشغَّل يدوياً من تبويب Actions، أو بدفع tag مثل `mpd-v1.0.0`، فيبني مثبّتات Windows وmacOS وLinux وينشئ Release.
- `MPD · web app on GitHub Pages`: يُشغَّل يدوياً بعد تفعيل Pages (Settings ← Pages ← Source: GitHub Actions).

## حدود النموذج / Model limits

نموذج هيدروليكي أحادي البعد. لا يحسب تأثير الحرارة والضغط على الكثافة والريولوجيا، والغاز يتبع قانون Boyle مع انزلاق مبسّط. عاير النموذج على PWD أو بصمة MPD للبئر قبل الاعتماد على أرقامه.
1-D hydraulics; no thermal/PVT effects; simplified gas. Calibrate with PWD or an MPD fingerprint.
