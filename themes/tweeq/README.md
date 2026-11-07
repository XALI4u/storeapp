# tweeq

هوية تحريرية مستوحاة من تضاريس طويق. الاسم المعروض وحالة المتجر يأتيان من الكور؛
النصوص التحريرية الافتراضية يملكها messages.ts، واللوحة البصرية داخل styles.css،
واللون البارز قابل للتغيير من إعداد الثيم في الإدارة.

التقسيم: layout.ts لتخطيط مناطق الكور، pages/home.tsx لتركيب الأقسام، وcomponents/
للرسم الجبلي والخطوط الطبوغرافية والعنوان. الرسوم SVG أصلية وزخرفية، بلا طلبات
صور خارجية أو JavaScript عميل إضافي. الحركة CSS فقط وتحترم تفضيل تقليل الحركة.
التصميم يدعم RTL/LTR والوضع الداكن، وتبقى قواعده محصورة في هوية tweeq.

العقد الحالي يوفر هوية المتجر والمحتوى العام؛ المنتجات والسلة والشراء لا تملك
عقوداً منفذة بعد. لهذا لا يحتوي الثيم منتجات أو أسعاراً أو أزرار شراء وهمية.

العقد الحالي `@workspace/theme-contract/definition`. يعلن manifest.ts الصفحات ومصادر البيانات والإعدادات؛ يركب theme.tsx التخطيط والصفحات. بقي إعداد accent نفسه لقبول اللون المحفوظ.

تعرض الرئيسية التصنيفات الرئيسية المنشورة، وصفحة category تعرض الوصف والصورة والأبناء. يملك themes/site.ts المسار `/c/:handle` في اللغتين: `/ar/c/:handle` و`/en/c/:handle`، مع تحويل دائم للمسارات السابقة. تستعمل الروابط PageLink والترجمات الفعلية؛ البيانات وSEO والكاش والجلسات ملك الكور. لا تعرض الترجمة المفقودة أو فرعاً أخفي أحد أسلافه.

layout.ts يملك كلاسات الغلاف والترويسة؛ خصائص main ورابط التجاوز في تعريف التخطيط في manifest.ts. يحتفظ الكور بعنصر main واللغة وحدود الطلب، ويستهلك الثيم عناصر الجلسة الجاهزة.
styles.css is imported automatically. Scope custom CSS under [data-store-theme="tweeq"] or use CSS Modules. Use complete Tailwind classes.
Do not import storefront internals, DB, auth, next/headers or runtime APIs. Core owns data fetching and cache. Interactive client components belong under components/, not page entries. Build/dev checks these boundaries. Consume public page DTOs only.
Run pnpm themes:sync, pnpm --filter @workspace/themes typecheck, pnpm --filter storefront typecheck.
New code needs a build/deployment; activation and saved settings do not.
صفحات الثيم: home وcategory وlogin وregister وaccount. يرفض فحص التوافق غياب أي صفحة منشورة في خريطة الموقع.
