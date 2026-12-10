# HUMAID ALAAMRI · MPD Simulator & Control HMI

محاكي تدريبي للحفر بالضغط المُدار (MPD) يعمل بالكامل داخل المتصفح في ملف HTML واحد دون اتصال بالإنترنت.
A browser-based, offline, single-file training simulator for Managed Pressure Drilling (MPD).

> **تنبيه / Disclaimer:** أداة تدريب وتعليم فقط، وليست مخصصة لاتخاذ قرارات تشغيلية في الموقع.
> Training and education only — not for operational decisions.

## التشغيل / Run
افتح الملف `dist/mpd_simulator.html` في أي متصفح حديث. لا يحتاج إلى خادم ولا إلى إنترنت.
Open `dist/mpd_simulator.html` in any modern browser.

## البناء / Build
```bash
npm install
npm run build      # -> dist/mpd_simulator.html , dist/index.html
node test/engine.mjs && node test/engine2.mjs   # engine regression checks
node test/smoke.mjs test/shots                   # UI smoke test (Playwright)
```

## الميزات / Features
- توأم رقمي ثلاثي الأبعاد (Three.js) للحفارة: البرج، وRCD، وBOP، ومشعب الخنق، ومقياس Coriolis، وMGS، ومضخات الطين ومضخة الضغط الخلفي، والأحواض، ومسار البئر المنحرف. يدعم التلميحات عند المرور بالمؤشر، والتحريك والتكبير، والأشعة السينية للتغليف.
- عروض ثنائية الأبعاد: مقطع البئر مع الموائع، ومخطط P&ID لدورة MPD المغلقة، والمسح الاتجاهي، وتجميعة BHA المكوّنة من 22 عنصراً.
- محرك هيدروليكي: Herschel-Bulkley على طريقة API RP 13D، وحلقة قابلة للانضغاط، وقانون الخنق، وتحكم CBHP بالتغذية الأمامية وPI، ومضخة ضغط خلفي في وضع آلي.
- العمليات: الحفر والوصلات، وPOOH/RIH مع السحب والاندفاع (Burkhardt)، وإنزال التغليف، والتسميت مع MPD وبدونه، وورقة القتل (Driller's وW&W)، واختبارات FIT/LOT/DLOT، وبصمة MPD، والسيناريوهات (الركلة، والفقد، وتسرب مطاط RCD، وتعطل المضخة)، ومخطِّط المرحلة التالية.
- الوحدات: حقلية أو مترية أو مختلطة، مع ECD بوحدات ppg وpcf وSG وkg/m³ وkPa/m.
- مخططات زمنية بقراءة عند المرور بالمؤشر، ونافذة الضغط مقابل العمق، و8 سمات، ولوحات قابلة للسحب، ولقطة شاشة وتسجيل فيديو، وتصدير ملف مشغّل مستقل، وحفظ الجلسة بصيغة JSON، وتصدير CSV.

## مصدر البيانات / Data provenance
| البند | الحالة |
|---|---|
| سائل الحفر OBM بكثافة 91 pcf، وخصائصه الريولوجية، والتغليف 13-3/8" عند 5,366 ft، والثقب المفتوح حتى 6,624 ft، وأسماء مكونات BHA | من بيانات المستخدم (HUMAID 1) |
| محطات المسح الـ71 | **عينة**، والمحطات الحقيقية كانت في صور فقط. استبدلها من نافذة Well setup ← Survey ← Paste |
| أطوال مكونات BHA | **عينة**، فاستبدلها بالأطوال الحقيقية |
| جدول ضغط المسام والكسر (PPFG) | **عينة**، فاستبدله ببيانات البئر |

## حدود النموذج / Model limits
نموذج أحادي البعد ومُبسّط: الغاز يتبع قانون Boyle مع انزلاق، وتأثير الحرارة على الكثافة والريولوجيا غير مُنمذج، والتدفق الداخل والفقد يتبعان مؤشرات خطية. النتائج لأغراض التدريب ويجب معايرتها ببيانات حقلية.
1-D simplified model; no thermal/PVT compositional effects; linear influx/loss indices. Calibrate against field data before relying on any number.
