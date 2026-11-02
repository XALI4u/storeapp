# مساحة ثيمات المطور

من جذر المشروع: `pnpm theme:create my-theme` ثم `pnpm dev`.
يولّد الأمر الملفات ويسجلها قبل dev/build/typecheck. لا تعدّل ملفات السجل المولّدة.
كل مجلد مباشر هنا ثيم يملك manifest.ts وtheme.tsx وstyles.css؛ التفاصيل في README الناتج.
الكود في هذه المساحة ملك المطور، ومفصول عن القالبين الأصليين في packages/themes.
