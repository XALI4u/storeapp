# دليل مؤلف الثيم

العقد الحالي هو `@workspace/theme-contract/definition` بلا حقول إصدار جديدة. يحتاج تشغيل أدوات TypeScript الخادمية إلى Node.js 22.18 أو أحدث؛ تحقق العمل على Node.js 26.7.0 وTypeScript 5.9.3 وpnpm 11.25.0. الثيم كود موثوق يُضمّن في البناء، و`themes/` ملك صاحب الفورك.

## إنشاء البداية

من جذر المشروع:

```powershell
pnpm theme:create my-theme --starter classic --category digital --category services
pnpm theme:create --help
```

`classic` يبدأ بغلاف أفقي، و`studio` بعمود جانبي. كلاهما يعمل ببيانات المتجر ومناطق الهوية القائمة. حذف الخيارات يستخدم `classic` وتصنيف البداية. التصنيفات المقترحة: `multipurpose` و`digital` و`physical` و`services` و`subscriptions`، ويمكن تكرار `--category`. يستطيع المطور أيضاً تعريف تصنيف خاص بترجماته في `manifest.ts`. هذه أدوات اكتشاف وليست خدمات بيع أو صلاحيات؛ لا توجد حالياً مصادر منتجات أو دفع أو اشتراكات.

```text
themes/my-theme/
  manifest.ts                 تعريف الصفحات والخصائص والترجمات والتصنيفات
  theme.tsx                   ربط التنفيذ بالتعريف
  layouts/default.tsx         التخطيط الخادمي
  pages/home.tsx              بيانات store-profile العامة
  pages/identity.tsx          نماذج login/register/account التي يجهزها الكور
  components/store-heading.tsx
  styles.css                 CSS الخاص بالثيم
  README.md                  أوامر الثيم وحدوده
```

ينسخ المولّد ملفات البداية من القالب الرسمي. بعد الإنشاء تصبح النسخة ملكك؛ لا يعيد `themes:sync` كتابتها ولا يحدّثها upstream. يرفض المولّد الأسماء غير الآمنة والتعارضات، وينشر الملفات بعد اكتمالها. عند فشل نشر السجل يحذف فقط الثيم الذي أنشأته العملية. لا يغيّر ملف workspace أو الاعتماديات أو خريطة الموقع.

## إضافة صفحة ومسار وتخطيط

أنشئ خريطة الموقع مرة واحدة إن لم تكن موجودة:

```powershell
pnpm site:init
```

يرفض الأمر استبدال `themes/site.ts`. عند وجوده حرّره مباشرةً. عدم وجوده يستخدم خريطة صفحات الكور القائمة دون كتابة ملف أو قاعدة بيانات. أضف إلى `routes`:

```ts
story: {
  path: "/company/story",
  localizedPaths: { ar: "/الشركة/قصتنا" },
  indexing: "index",
},
```

المعرف `story` مستقل عن URL وعن الثيم النشط. لكل ثيم تريد تفعيله تنفيذ لهذا المعرف. يرفض التفعيل فقد صفحة منشورة. تحويل رابط قديم يُعرّف في `redirects` في الخريطة نفسها.

في `manifest.ts` أضف `story: "قصتنا"` إلى `messages.ar.strings` و`story: "Our story"` إلى `messages.en.strings`. أضف إلى `layouts`:

```ts
story: {
  bindings: {},
  slots: {},
  mainClassName: "mx-auto w-full max-w-3xl p-8",
  skipLinkClassName: "sr-only focus:not-sr-only",
  skipLinkLabelKey: "skip",
},
```

وأضف إلى `pages`:

```ts
story: {
  layoutId: "story",
  bindings: { profile: { source: "store-profile", params: {} } },
  slots: {},
  metadata: {
    title: { kind: "message", key: "story" },
    description: { kind: "message", key: "welcome" },
  },
},
```

أنشئ `themes/my-theme/pages/company/story.tsx`:

```tsx
import type { PageProps } from "@workspace/theme-contract/definition"
import { PageLink } from "@workspace/theme-contract/navigation"
import type { definition } from "../../manifest"

export function Story({
  messages,
  data,
  locale,
}: PageProps<typeof definition, "story">) {
  return (
    <article className="grid gap-6">
      <h1 className="border-s-4 border-[var(--theme-accent)] ps-4">
        {messages.story}
      </h1>
      <p>{data.profile.name}</p>
      <PageLink pageId="home" locale={locale}>
        {messages.home}
      </PageLink>
    </article>
  )
}
```

وأنشئ `themes/my-theme/layouts/story.tsx`:

```tsx
import type { LayoutProps } from "@workspace/theme-contract/definition"
import type { definition } from "../manifest"

export function StoryLayout({
  content,
}: LayoutProps<typeof definition, "story">) {
  return <section>{content}</section>
}
```

استورد `Story` و`StoryLayout` في `theme.tsx` وأضف `story: Story` إلى `pages` و`story: StoryLayout` إلى `layouts`. يحتفظ الكور بملكية `html/body/main` واللغة والاتجاه ورابط التجاوز. يضع التخطيط `content` مرة واحدة، ولا يحتاج ملفاً جديداً تحت `apps/storefront/app`.

## البيانات والخصائص والموارد

### التصنيفات وروابط المورد

خدمة التصنيفات مشتركة بين الإدارة والمتجر. لإتاحة صفحة تصنيف، يضيف المطور وصف المورد إلى مسار يملكه في `themes/site.ts`؛ الكور لا ينشئ هذا الملف أو يعدله تلقائياً. مثال إضافة داخل `routes` القائمة، مع حرية اختيار النمط واسم المعامل:

```ts
category: {
  path: "/c/:handle",
  indexing: "index",
  resource: { source: "category", param: "handle" },
}
```

يدعم `canvas` الرسمي renderer اسمه `category`. الثيم الخاص يضيف renderer للمعرف المنشور الذي اختاره مطوره؛ التفعيل يرفض الثيم الذي لا يخدم الصفحة. وجود renderer في الثيم لا ينشر مساراً من تلقاء نفسه. لا تحتاج إضافة ملف مسار في تطبيق storefront.

مصادر البيانات المعلنة في `PageDefinition.bindings`:

```ts
bindings: {
  category: { source: "category", params: {} },
  children: {
    source: "category-list",
    params: { parent: "current", pageId: "category", cursorQuery: "after" },
  },
}
```

- `category` يحل المورد من وصف الموقع، لا من اسم ثابت مثل slug أو من الثيم. النتيجة `id/name/slug/description/image/target`، دون حقول التدقيق أو مفاتيح التخزين.
- `category-list` يرجع `items` و`next`. `parent: "root"` للقائمة الرئيسية على أي صفحة؛ `current` لأبناء المورد الحالي فقط. `pageId` يحدد صفحة المورد التي تستهدفها روابط البطاقات؛ `null` يطلب عرضاً بلا روابط. يتحقق التفعيل من وجود الصفحة ووصف موردها.
- `cursorQuery` اختياري، ويحدد مفتاح query للصفحات التالية. عندما يغيب، ترجع الدفعة الأولى فقط. يطبع الكور المؤشر ويتحقق منه، ولا يمرر query عشوائياً إلى MongoDB أو مفتاح الكاش. حد الصفحة من عقد catalog، وليس مرشحاً حراً من الثيم.
- لكل بطاقة `image` محلولة أو `null` و`target` صالح لـ`PageLink` أو `null` إذا لم ينشر الموقع رابطاً صالحاً لها. استعمل `<PageLink {...item.target}>` عند وجوده؛ لا تركب URLs بنفسك.
- يوجد `PageLocaleSwitcher` في `@workspace/theme-contract/navigation` كتحكم مضيف يمكن وضعه في أي مكان. ويمكن استعمال `usePageTranslations` لبناء تحكم خاص حول معاملات الترجمات الفعلية. تبقى اللغة ذات الترجمة المفقودة غير متاحة؛ لا نسخ slug ولا تحويل إلى الرئيسية. تبديل اللغة يحفظ query المكرر وhash.

العنوان والوصف وOG للتصنيف ينتجها الكور من محتواه: حقلا SEO الاختياريان، ثم الاسم/الوصف المعلنان عند فراغهما. canonical وhreflang يستعملان وصف المورد نفسه والترجمات المرئية فعلياً، بما فيها رؤية الأسلاف. المسودات والفروع المخفية لا تدخل العرض أو sitemap. صفحات المؤشر اللاحقة `noindex` وفق سياسة هذا المصدر؛ لا تُنشأ لها canonical أو alternates تخمينية.

خريطة الصفحات الثابتة تبقى في `/sitemap.xml`. خرائط التصنيفات تحت `/sitemaps/categories/sitemap/<id>.xml`، يكتشفها `/robots.txt` وتُقسم حسب حد 50,000 URL مع احتساب اللغات والمسارات. الاستعلامات محدودة الدفعة وتقرأ حقول الروابط والتوقيت فقط. مساحة `/sitemaps` تقنية محجوزة وليست مسار صفحة ثيم.

الكور يملك كاش التصنيفات والنتائج السلبية ووسم `store:categories`؛ يستخدم profile `minutes` في Next 16.4.3 مع إبطال فوري بعد الحفظ. الإبطال مستقل عن اختيار الثيم. عند تعذر الاتصال بعد commit تظهر في الإدارة حالة محفوظة تنتظر تحديث المتجر، مع إعادة محاولة لا تكرر الكتابة. مفاتيح الاتصال القائمة `THEME_REVALIDATION_*` ما زالت عقد النشر للموصل المشترك؛ لا إعدادات أسرار جديدة لهذه المرحلة.

تفاصيل التنفيذ وحالة التحقق في [قائمة التصنيفات](category-system-tasks.md).

### بيانات العرض المشتركة

- الصفحة تحصل على DTO من `bindings`، و`store` و`locale/direction` و`settings` و`messages` و`params` و`images`. البيانات ليست استعلامات MongoDB أو جلسات خاماً.
- `slots` عناصر React يجهزها الكور داخل حدود الانتظار والطلب. ضعها كما هي؛ لا تفحص محتواها أو تنسخ خدماتها. مصادر الهوية الحالية: `customer-menu` و`customer-login` و`customer-register` و`customer-account`.
- `accent` يضبط `--theme-accent` تحت هوية الثيم. `show-menu` يتحكم في القائمة الاختيارية فقط؛ تجديد الجلسة يبقى مسؤولية الكور. قوالب `classic/studio` الأصلية تحتفظ بحقل `accent` وحده لقبول قيمها المحفوظة سابقاً؛ المولّد يضيف خيار القائمة إلى النسخة الجديدة.
- الحقول الإضافية تأتي من أنواع العقد المنفذة: لون وخط مجهز وصورة وظهور مكوّن اختياري. عند تغيير مخطط ثيم مستخدم، راجع قيمه المحفوظة صراحةً؛ لا يملأ الكور الحقول الناقصة بصمت. مثال الصور والخطوط الكامل في `packages/themes/src/canvas/`.
- استخدم `PageLink` ومعرف الصفحة ومعاملاتها؛ الكور يحل URL واللغة. استخدم كلاسات Tailwind كاملة؛ مدخل CSS يكتشف الصفحات والمكونات المتداخلة لجميع الثيمات المضمنة.
- استورد CSS الموارد المحلي من `styles.css` واحصره تحت `[data-store-theme="my-theme"]`، أو استخدم CSS Modules. لا تضف reset أو قواعد `body/:root` ولا تغيّر مكونات shadcn. موارد `assets.images` المضمنة تستخدم مسارات عامة موجودة في البناء؛ صور المكتبة تُحل عبر الكور، ولا يصل الثيم إلى R2.

## الفحص والتشغيل

```powershell
pnpm themes:sync
pnpm --filter @workspace/custom-themes typecheck
pnpm --filter @workspace/themes typecheck
pnpm themes:check my-theme
pnpm --filter storefront typecheck
pnpm test:themes:authoring
pnpm build
```

`themes:check my-theme` يفشل إن لم يتوافق التعريف والخصائص الافتراضية مع خريطة الموقع. دون معرف يعرض حالة كل ثيم؛ يمكن إبقاء قوالب غير متوافقة غير نشطة في الكتالوج. الأنواع والمحمّل يتحققان من تنفيذ renderers؛ خدمة التفعيل تتحقق أيضاً من القيم المحفوظة الفعلية. تغيير بيانات متجر التاجر لا يحدث أثناء الفحص أو البناء.

بعد تضمين الكود في البناء، افتح الثيمات في الإدارة واختر التصنيف ثم الثيم. الحفظ مستقل عن التفعيل. الخصائص المعلنة والتبديل بين ثيمات مبنية يطبّقان بإبطال الكاش دون إعادة بناء. تعديل الكود أو المسارات أو موارد البناء يحتاج بناءً ونشراً جديدين.

## تجربة قبول معزولة عبر HTTP

ينفذ الاختبار مثال الصفحة السابقة مع ثيمين ولغتين وخصائص محفوظة، ويبني الإدارة والمتجر ويختبر الروابط وmetadata وCSS والتوليد المسبق واكتشاف الثيمين في الإدارة. يستخدم MongoDB replica set محلياً وقاعدة عشوائية مستقلة، ويغلق خوادمه ويحذف قاعدته في النهاية. لا يفتح متصفحاً ولا يقرأ أسرار البيئة المحلية ولا يستخدم R2.

```powershell
pnpm test:themes:isolated
```

يشغّل الأمر تجربتي التأليف وعزل الجلسات بالتتابع، ويعيد استعمال الاعتماديات المثبتة داخل نسخ مؤقتة مستقلة، ثم يحذفها حتى عند فشل الاختبار. لا تثبّت أو تحدّث الحزم داخل هذه النسخ. دليل الأوامر في [README](../README.md#tests).

مرجع الاستيرادات: دليل Next.js **16.4.3** المثبت `apps/storefront/node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`. مرجع CSS: [اكتشاف مصادر Tailwind v4.3](https://tailwindcss.com/docs/detecting-classes-in-source-files). إعداد المصادر المشتركة يتبع [allowImportingTsExtensions](https://www.typescriptlang.org/tsconfig/allowImportingTsExtensions.html) مع `noEmit` في TypeScript **5.9.3**. نتائج القبول الفعلية في [قائمة المهام](theme-system-tasks.md).

في Next.js 16.4.3 يرمّز `get-dynamic-param.js` قيم معاملات صفحة العرض، بينما تستقبل metadata القيم الأصلية. يفك محول storefront ترميز معاملات العرض مرة واحدة قبل عقد التوجيه؛ لا تفك ترميز `params` داخل الثيم. المرجع المفحوص: `next/dist/shared/lib/router/utils/get-dynamic-param.js`.

عولج فشل المسار الديناميكي ذي معامل percent بإيقاف إعادة كتابة الرابط إلى نفسه في Proxy، مع إبقاء كوكيز وترويسات next-intl. يغطي اختبار التأليف المعاملات العادية وpercent وUnicode تلقائياً. [مصفوفة القبول والمعاينة](theme-system-acceptance.md) توثق بقية الفحوص وحدودها.

## سلة الحساب

تدعم مناطق الطلب customer-cart وcustomer-checkout بلا معاملات؛ يجهز الكور بيانات الحساب والأسعار في الطلب الخاص. يمكن استخدام المنطقة الافتراضية أو renderer من fragments يستقبل CartPresentation وCartActions المعلنين في theme-contract/definition. لا يقرأ الثيم الجلسة أو قاعدة البيانات ولا ينفذ قواعد التسعير.

لعرض الإضافة بجوار عرض ذي سعر متاح، استورد CartButton من @workspace/theme-contract/cart ومرر offerId وmarketId وcurrency. يحقن المضيف الفعل الخادمي والتحقق والرسائل؛ إعادة الطلب تحتفظ بهوية العملية حتى تأكيد النجاح. URL السلة والمراجعة يعرّفهما مؤلف الموقع في site.ts مع noindex. المثال الحالي Canvas وTweeq؛ لا يضاف مسار تلقائياً إلى مواقع المؤلف القديمة.
