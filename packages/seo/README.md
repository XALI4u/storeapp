# سياسة SEO المشتركة

`@workspace/seo` تملك بناء canonical وبدائل اللغة وsitemap وسياسة robots. الحزمة مستقلة عن React وNext.js والثيمات وقاعدة البيانات والبيئة. يكيّفها `apps/storefront/features/seo` مع خريطة الموقع وتعريف الصفحة، ويملك Next إنتاج وسوم HTML والكاش والإبطال.

## المدخلات والملكية

- `seoOrigin(value)` يتحقق من أصل HTTP/HTTPS دون اعتماد أو مسار أو query/hash. يقرأ التطبيق إعداد `STOREFRONT_URL` ويملك قرار النشر؛ الحزمة لا تقرأ `process.env`.
- `createSeoUrls({ origin, locales, href, staticPages })` يستقبل اللغات وصفحات sitemap المنشورة ودالة حل الروابط من المضيف. يتحقق من بقاء المسار ضمن الأصل الموثوق ومن خلو canonical من query/hash.
- `alternates(pageId, locale, params)` يضيف بدائل اللغة للصفحات الثابتة. موارد المجال ذات معاملات قد تختلف ترجماتها؛ لا تُختلق بدائلها قبل وجود محول يثبت الترجمات المنشورة.
- `sitemap()` يدرج الصفحات التي قدمها المضيف. اختيار الصفحات العامة الثابتة وإبعاد الخاصة والديناميكية غير المعدودة مسؤولية محول الموقع، لا مسح DB داخل الحزمة.
- `pageSeo(page, indexingEnabled, alternates)` يركب metadata العامة. يجب أن تسمح الصفحة والبيئة بالفهرسة معاً. لا يقرأ هوية العميل أو يعرض بيانات حسابه.

مصدر العنوان والوصف والصورة يملكه المجال أو تعريف الصفحة. لا عنوان افتراضي يخفي تعريفاً ناقصاً، ولا بيانات Product/Offer أو تقييمات أو أسعار قبل وجود خدماتها وعقودها. الأصول والصور تُحل وتُتحقق في المضيف قبل تمريرها إلى SEO.

## التحقق

```powershell
pnpm --filter @workspace/seo test
pnpm --filter @workspace/seo typecheck
pnpm test:storefront:architecture
pnpm test:themes:routing
```

تغطي الاختبارات رفض أصل أو مسار غير صالح، وتطابق sitemap والروابط المترجمة، وpercent encoding، وعدم تمكين فهرسة صفحة خاصة بإعداد البيئة. تؤكد اختبارات الحدود بقاء الحزمة مستقلة عن إطار العرض وعن حزم الكور الأخرى. التحقق من HTML الفعلي والإبطال يستعمل بناء Next واختبار HTTP في نسخة معزولة.

سياسة المشروع: [مهارة SEO](../../../skills/skills/seo/SKILL.md). تكامل Next فُحص على **16.4.3** من دليل الحزمة المثبت `apps/storefront/node_modules/next/dist/docs/01-app/03-api-reference/04-functions/generate-metadata.md`، والمقابل [الرسمي](https://nextjs.org/docs/app/api-reference/functions/generate-metadata). الحزمة نفسها لا تعتمد على إصدار Next.
