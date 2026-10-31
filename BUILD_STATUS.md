# حالة التحقق

## IPA شامل 0.2.4 — 31 أكتوبر 2026

- بُني الإصدار من commit `3e0ada1af2005b6eca864b7e90969d1bc679033d` ويشمل إصلاح امتلاء Fit 390 المدمج في `main`.
- نجح تشغيل GitHub Actions رقم 41198810830 بالكامل: TypeScript، و17/17 اختبار حالة، وتصدير iOS، وExpo prebuild، وبناء Xcode 26.2 لمنصة جهاز حقيقي، والتحقق والنشر.
- نُشر `Shamel-v0.2.4.ipa` غير الموقّع في الإصدار `v0.2.4-unsigned-build.6`، بحجم 7,093,812 بايت.
- تحقق فحص مستقل بعد تنزيل أصل الإصدار من تطابق SHA-256، ووجود `Payload/Shamel.app`، وغياب `_CodeSignature` و`embedded.mobileprovision`. سجّل فحص macOS داخل البناء: الإصدار 0.2.4، و`iphoneos`، ومعمارية ARM64، والحد الأدنى iOS 15.1.
- SHA-256: `00816ca6a14eac45dfcce001137e11485b7d08add5276575bfb7ca37b935f4ce`.

تشغيل البناء: https://github.com/megoxt/shamel-browser/actions/runs/41198810830

الإصدار: https://github.com/megoxt/shamel-browser/releases/tag/v0.2.4-unsigned-build.6

IPA: https://github.com/megoxt/shamel-browser/releases/download/v0.2.4-unsigned-build.6/Shamel-v0.2.4.ipa

## إصلاح امتلاء Fit 390 — 31 أكتوبر 2026

- سبب الفراغ الجانبي في 0.2.3 أن `WKWebView.pageZoom` كان يصغّر محتوى بعض المواقع داخل إطار WKWebView الذي بقي بعرض نصف الشاشة؛ وهو يعادل CSS zoom على محتوى الصفحة ولا ينشئ شاشة منطقية مستقلة بعرض 390 نقطة.
- أصبح WebView نفسه بعرض منطقي ثابت 390 نقطة، ثم يُصغّر إطار iOS كاملًا وبنسبة موحدة من أعلى اليسار إلى عرض الحاوية المقاس فعليًا بعد الفاصل والحدود. لا يُمرر `pageZoom` ولا يُحقن CSS أو `meta viewport`، ولا يتغير مفتاح WebView أو مصدره عند إعادة القياس.
- نجح TypeScript و17/17 اختبار حالة وتصدير iOS محليًا. يتحقق اختبار الهندسة من تطابق العرض المرئي مع 50/50 و60/40 و70/30 ومن النسبة الدنيا المتاحة.
- نجح تشغيل GitHub Actions رقم 41197944722 في Expo prebuild وبناء Release بـXcode 26.2 وتشغيل Google وحراج الحقيقيين داخل WebViewين مستقلين بنسبة 50/50 على محاكي iPhone 16 Pro.
- أظهرت اللقطة امتلاء كل نصف، وسجل الموقعان القيم نفسها: `innerWidth=390` و`clientWidth=390` و`bodyWidth=390` و`scrollWidth=390`. لم يظهر خطأ JavaScript قاتل، وحقق فحص الصورة 32.40% بكسلات غير بيضاء و14.01% محتوى مرئي.
- لم يتوفر آيفون فعلي في بيئة البناء؛ يلزم على الجهاز اختبار سحب الفاصل بالإصبع، وحقول الإدخال، والتمرير والروابط، مع أن هذه الوظائف بقيت داخل WebView نفسه ولم تُستبدل بصورة أو HTML تجريبي.

تشغيل Xcode ودليل 50/50: https://github.com/megoxt/shamel-browser/actions/runs/41197944722

Pull Request: https://github.com/megoxt/shamel-browser/pull/3

## IPA شامل 0.2.3 — 31 أكتوبر 2026

- بُني الإصدار من commit `c9ad7764154e07264cee5ec08b2e813202f1f05b` ويشمل ميزة Fit Full Mobile Page المدمجة في `main`.
- نجح تشغيل GitHub Actions رقم 41196911997 بالكامل: TypeScript، و17/17 اختبار حالة، وتصدير iOS، وExpo prebuild، وبناء Xcode 26.2 لمنصة جهاز حقيقي، والتحقق والنشر.
- نُشر `Shamel-v0.2.3.ipa` غير الموقّع في الإصدار `v0.2.3-unsigned-build.5`، بحجم 7,093,460 بايت.
- تحقق فحص مستقل بعد تنزيل أصل الإصدار من تطابق SHA-256، ووجود `Payload/Shamel.app`، وغياب `_CodeSignature` و`embedded.mobileprovision`. سجّل فحص macOS داخل البناء: الإصدار 0.2.3، و`iphoneos`، ومعمارية ARM64، والحد الأدنى iOS 15.1.
- SHA-256: `6f060488b9bb3b5dda4c84be3493d2e83b3c7bc540a033df4264aafcb0a60183`.

تشغيل البناء: https://github.com/megoxt/shamel-browser/actions/runs/41196911997

الإصدار: https://github.com/megoxt/shamel-browser/releases/tag/v0.2.3-unsigned-build.5

IPA: https://github.com/megoxt/shamel-browser/releases/download/v0.2.3-unsigned-build.5/Shamel-v0.2.3.ipa

## Fit Full Mobile Page — 31 أكتوبر 2026

- أضيف وضع مستقل لكل نافذة في التقسيم «جنبًا إلى جنب» يحافظ على عرض تخطيط جوال مستهدف قدره 390 نقطة، ثم يضبط `WKWebView.pageZoom` أصليًا وفق عرض النافذة الفعلي. يتغير المقياس مباشرة عند سحب الفاصل أو التكبير والاستعادة من دون تغيير مفتاح WebView أو مصدره، ولذلك لا يحدث تحميل متعمد للصفحة.
- أضيف جسر iOS مثبت بإصدار `react-native-webview@13.16.0` لكشف `WKWebView.pageZoom` في البنية الجديدة والقديمة، مع زر تشغيل/إيقاف لكل نافذة وحفظ الخيارين ضمن جلسة التطبيق.
- نجح TypeScript، و17/17 اختبار حالة، وتصدير iOS محليًا. تشمل الاختبارات مقاييس 50/50 و60/40 و70/30، والعودة إلى 1.0 عند التكبير بعرض كامل، وحفظ إعداد كل نافذة بصورة مستقلة.
- نجح تشغيل GitHub Actions رقم 41193028301 في تثبيت الرقعة، وExpo prebuild، وبناء Release بـXcode 26.2، وتشغيل التطبيق على محاكي iPhone 16 Pro، وفتح مواقع حقيقية في WebViewين مستقلين.
- في الدليل المرئي سجّل حراج `innerWidth=367` و`clientWidth=390` و`scrollWidth=367`، وسجّل Google `innerWidth=329` و`clientWidth=383` و`scrollWidth=373`؛ أي لم يظهر تجاوز أفقي لمحتوى الوثيقة في اللقطتين. بقي التفاف بعض عناصر الموقع كثيفًا بسبب ضيق نصف الشاشة الفعلي وسياسات تصميم الموقع.
- أعاد Noon استجابة `HTTP 403 Access Denied` من خادم الموقع لبيئة GitHub، لذا لم يُحتسب اختبارًا ناجحًا لتخطيط صفحة Noon. عرض التطبيق رسالة الخطأ وخيار الفتح الخارجي كما هو مطلوب.
- لم يُختبر السحب واللمس ولوحة المفاتيح ووضوح النصوص على آيفون فعلي، ولم يُختبر تسجيل الدخول. يلزم تحقق يدوي على الجهاز لهذه الجوانب، وقد تختلف نتائج المواقع الخارجية وسياساتها.

تشغيل Xcode واختبار المواقع الحقيقية: https://github.com/megoxt/shamel-browser/actions/runs/41193028301

Pull Request: https://github.com/megoxt/shamel-browser/pull/2

## IPA شامل 0.2.2 — 30 أكتوبر 2026

- دُمج Pull Request رقم 1 في `main` عند commit `90def3dcda5df70da08c0dc056debfa1b484f331`، ويتضمن وضع «جنبًا إلى جنب» ومسار بناء الإصدار 0.2.2.
- نجح تشغيل GitHub Actions رقم 41124192672 بالكامل: TypeScript، و15/15 اختبار حالة، وتصدير iOS، وExpo prebuild، وبناء Xcode 26.2 لمنصة جهاز حقيقي، والتحقق والنشر.
- نُشر `Shamel-v0.2.2.ipa` غير الموقّع في الإصدار `v0.2.2-unsigned-build.4`، بحجم 7,091,575 بايت.
- تحقق فحص مستقل بعد تنزيل الملف من `CFBundleShortVersionString=0.2.2` و`CFBundleVersion=4` و`DTPlatformName=iphoneos` وMach-O ARM64/منصة iOS، ووجود `ExpoFont.framework` وغياب `_CodeSignature` و`embedded.mobileprovision`.
- SHA-256: `7fe924ac7f962531f37f0fc64de7d11b903d82524acb6395728fe5dde145dcdb`.

تشغيل بناء الجهاز: https://github.com/megoxt/shamel-browser/actions/runs/41124192672

الإصدار: https://github.com/megoxt/shamel-browser/releases/tag/v0.2.2-unsigned-build.4

IPA: https://github.com/megoxt/shamel-browser/releases/download/v0.2.2-unsigned-build.4/Shamel-v0.2.2.ipa

## تطوير التقسيم جنبًا إلى جنب — 30 أكتوبر 2026

- أضيف تخطيط «جنبًا إلى جنب» للآيفون العمودي مع نافذة يمنى ويسرى، وفاصل رأسي قابل للسحب من 20% إلى 80%، وتبديل المواقع، وتكبير/استعادة دون تغيير مفاتيح WebView.
- تُحفظ جهة التقسيم ونسبته مع جلسة v0.2 الحالية؛ الجلسات القديمة التي لا تحتوي الحقل الجديد تعود آمنًا إلى «فوق وتحت» ولا تفقد التبويبات أو المفضلة.
- أضيف اختيار واضح بين التخطيطين في الرئيسية وزر تبديل مضغوط في شريط أدوات التصفح، مع تسميات RTL ودعم مظهر iOS الداكن.
- يستخدم WebView وضع المحتوى المحمول مع التكبير الطبيعي للموقع، دون حقن CSS أو مقياس ثابت؛ لا يمكن فرض ملاءمة مثالية على موقع يمنع التخطيط المتجاوب.
- نجح محليًا TypeScript و15 اختبار حالة، بما فيها هندسة 50/50 و60/40 و70/30، وحفظ الاتجاه والتكبير والاستعادة، كما نجح تصدير حزمة iOS.
- نجح تشغيل GitHub Actions رقم 41121220975 في Expo prebuild وبناء Release بـXcode 26.2 وتشغيله على محاكي iPhone. أظهر فحص اللقطة 64.73% بكسلات غير بيضاء و18.67% محتوى مرئي، وظهرت خيارات التخطيط الجديدة دون تداخل مع Dynamic Island أو مؤشر الشاشة.
- لم يُشغّل Maestro. لم تُنفّذ في هذا التشغيل نقرات آلية على حراج/نون أو سحب الفاصل أو التكبير، ولم يُختبر الإصدار على آيفون فعلي؛ هذه السلوكيات ما زالت تحتاج تحققًا تفاعليًا على الجهاز.

تشغيل Xcode وإقلاع Release: https://github.com/megoxt/shamel-browser/actions/runs/41121220975

التاريخ: 29 أكتوبر 2026 — شامل 0.2.1.

| الفحص | الحالة الحالية |
|---|---|
| TypeScript | نجح محليًا وعلى GitHub Actions |
| اختبارات حالة المتصفح | نجحت 12 من 12: الروابط، التبويبات، التقسيم، التكبير، تعيين النافذتين وتبديلهما، تعليق WebView غير النشط، ترحيل بيانات v0.1، المواقع السريعة، والاستعادة وإصلاح البيانات |
| تصدير حزمة JavaScript لـ iOS | نجح محليًا وعلى GitHub Actions؛ حزمة Hermes تستخدم خط Ionicons واحدًا |
| Expo Prebuild وPods | نجحا على macOS، وأصبح `ExpoFont` هدفًا صريحًا في Pods بعد إصلاح 0.2.1 |
| بناء Xcode لجهاز حقيقي | نجح بـXcode 26.2 لمنصة `iphoneos` ومعمارية `arm64` |
| اختبار إقلاع Release | نجح التشغيل 40863876936 دون Maestro: شُغّل التطبيق 12 ثانية، ولم يسجل خطأ JavaScript قاتلًا، وظهرت الواجهة في لقطة الشاشة بنسبة 67.26% بكسلات غير بيضاء و17.05% محتوى مرئي |
| IPA غير موقّع | نُشر `Shamel-v0.2.1.ipa` في الإصدار `v0.2.1-unsigned-build.3`، حجمه 7,089,610 بايت وSHA-256 هو `a10b41be62436a224cfb215f4469e03b81dd98c02817c5e17fc0e35b07c236fb` |
| محتوى IPA | تحقق البناء وفحص مستقل بعد التنزيل من `CFBundleShortVersionString=0.2.1` و`DTPlatformName=iphoneos` وMach-O iOS/arm64 ووجود `ExpoFont.framework` وغياب `_CodeSignature` و`embedded.mobileprovision` |
| اختبار Maestro السابق | ما زال التشغيل 40752471972 فاشلًا عند `Shamel Fixture Two`؛ لم يُحذف ولم يُعد تشغيله، ولم يكن شرطًا لبناء v0.2.1 |
| التوقيع عبر ESign والتثبيت | لم يُختبرا؛ الملف غير الموقّع ليس قابلًا للتثبيت قبل إعادة التوقيع |
| الواجهة على iPhone فعلي | أبلغ المستخدم أن 0.2.0 كانت بيضاء؛ لم يُثبت 0.2.1 على هاتف فعلي بعد، بينما نجح اختبار إقلاع Release على المحاكي وظهرت الواجهة في اللقطة |
| تسجيل دخول حراج واستمراره | لم يُختبر بحساب حقيقي، ولا يُستنتج من نجاح البناء |

سبب شاشة 0.2.0 البيضاء: استخدمت Ionicons واجهة `expo-font`، لكن npm وضع نسخة peer غير المتوافقة 58.0.11 ولم يربط هدف ExpoFont الأصلي ضمن Xcode. أُصلح ذلك بإضافة `expo-font~55.0.8` المتوافق مع Expo SDK 55 اعتمادًا مباشرًا. نُفذ فحص الإقلاع قبل إنتاج IPA البديل.

تشغيل اختبار الإقلاع: https://github.com/megoxt/shamel-browser/actions/runs/40863876936

تشغيل بناء الجهاز: https://github.com/megoxt/shamel-browser/actions/runs/40865049050

الإصدار: https://github.com/megoxt/shamel-browser/releases/tag/v0.2.1-unsigned-build.3

يحافظ الإصدار على مفتاح AsyncStorage السابق ويهاجر حالة v0.1 إلى v0.2 مع إبقاء التبويبات والروابط والتقسيم والمفضلة، ثم يضيف المواقع السريعة الجديدة مرة واحدة. Cookies وlocalStorage تبقى تحت إدارة WKWebView الدائمة وسياسات كل موقع وiOS؛ لا توجد ضمانات لبقاء جلسات المواقع الخارجية.
