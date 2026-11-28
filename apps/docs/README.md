# دليل تطوير المتجر

تطبيق Next.js مستقل يعرض توثيق المتجر بالعربية باستخدام Fumadocs. يعمل محليًا على المنفذ 3002.

```powershell
pnpm install
pnpm --filter store-docs dev
pnpm --filter store-docs typecheck
pnpm --filter store-docs build
```

افتح [دليل المتجر المحلي](http://localhost:3002) بعد تشغيل التطبيق. تُفهرس صفحات التوثيق بواسطة محرك Fumadocs المحلي من خلال `/api/search`.

## إضافة صفحة أو تحديث عقد

1. أضف صفحة MDX داخل `content/`، واكتب عنوانها ووصفها بالعربية.
2. سجّل موضعها في `meta.json` المناسب لترتيب القائمة.
3. ضع مثال العقد في `examples/`، وضمّنه داخل صفحة الميزة باستعمال `<include>`. تُفحص الأمثلة مع الصادرات الحالية من `@workspace/theme-contract`.
4. اذكر ملف المصدر داخل المستودع، ووضّح ما ينفذه المؤلف وما يتحقق منه الكور وما يتطلب إعدادًا عند التاجر.

تحتوي الصفحة على مثال مخصص للعرض. يظل عقد TypeScript وتنفيذ الميزة في الحزم والتطبيقات المالكة لها. يولّد البناء `.source/` و`.next/`.

[Fumadocs على Next.js](https://www.fumadocs.dev/docs/mdx/next) · [العرض من اليمين إلى اليسار](https://www.fumadocs.dev/docs/ui/theme#rtl-layout)
