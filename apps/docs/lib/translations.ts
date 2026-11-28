import { defineTranslations } from "fumadocs-core/i18n"
import { uiTranslations } from "fumadocs-ui/i18n"

export const translations = defineTranslations().extend(uiTranslations()).add({
  "Search(search trigger)": "ابحث في الدليل",
  "Open Search(search trigger)(aria-label)": "فتح البحث",
  "Search(search dialog)": "ابحث في الصفحات",
  "No results found(search dialog)": "لا توجد نتائج",
  "Search failed(search dialog)": "تعذّر البحث",
  "Search failed, showing results for {query}(search dialog)":
    "تعذّر البحث. تُعرض نتائج {query}",
  "Close Search(search dialog)(aria-label)": "إغلاق البحث",
  "Open Sidebar(sidebar)(aria-label)": "فتح القائمة الجانبية",
  "Close Sidebar(sidebar)(aria-label)": "إغلاق القائمة الجانبية",
  "Close Sidebar(aria-label)": "إغلاق القائمة الجانبية",
  "Collapse Sidebar(sidebar)(aria-label)": "طي القائمة الجانبية",
  "Show Sidebar(sidebar)": "إظهار القائمة الجانبية",
  "Hide Sidebar(sidebar)": "إخفاء القائمة الجانبية",
  "Skip to Content(skip link)": "انتقل إلى المحتوى",
  "On this page(table of contents)": "في هذه الصفحة",
  "Table of Contents(inline table of contents)": "محتويات الصفحة",
  "No Headings(table of contents)": "لا توجد عناوين",
  "Previous Page(pagination)": "الصفحة السابقة",
  "Next Page(pagination)": "الصفحة التالية",
  "Copy Text(code block)(aria-label)": "نسخ الكود",
  "Copied Text(code block)(aria-label)": "تم نسخ الكود",
  "Copy Anchor Link(heading anchor)(aria-label)": "نسخ رابط القسم",
  "Copied Anchor Link(heading anchor)(aria-label)": "تم نسخ رابط القسم",
  "Light(theme switcher)(aria-label)": "المظهر الفاتح",
  "Dark(theme switcher)(aria-label)": "المظهر الداكن",
  "System(theme switcher)(aria-label)": "حسب إعداد الجهاز",
  "Toggle Theme(theme switcher)(aria-label)": "تبديل المظهر",
})
