export type TweeqMessages = {
  eyebrow: string
  introduction: string
  explore: string
  landscape: string
  landscapeNote: string
  storyLabel: string
  storyTitle: string
  storyDescription: string
  detailLabel: string
  detailTitle: string
  detailDescription: string
  closing: string
  backToTop: string
}

// Theme-owned editorial copy. Merchant identity and readiness come from core DTOs.
const messages: Record<string, TweeqMessages> = {
  ar: {
    eyebrow: "مساحةٌ على ذوقك",
    introduction: "خذ وقتك. الأشياء الجميلة تستحقّ أن نتأمّلها.",
    explore: "اكتشف المساحة",
    landscape: "حيث يمتدّ الأفق",
    landscapeNote: "خطوطٌ من الأرض. ومساحةٌ للخيال.",
    storyLabel: "إيقاع أهدأ",
    storyTitle: "كلّما اتّسعت المساحة، اقتربت التفاصيل.",
    storyDescription:
      "بين الخطّ والظل، وبين البساطة والعمق، ثمّة مساحة لاكتشاف ما يُشبهك. تأمّلها على مهلك.",
    detailLabel: "نظرة أقرب",
    detailTitle: "الجمال في المسافة بين الأشياء.",
    detailDescription:
      "لون يترك أثراً، وخطّ يقود العين، وتفصيل صغير يمنح المشهد معناه.",
    closing: "على امتداد ذوقك.",
    backToTop: "العودة إلى البداية",
  },
  en: {
    eyebrow: "A space of your own",
    introduction: "Take your time. Beautiful things deserve a closer look.",
    explore: "Explore the space",
    landscape: "Where the horizon opens",
    landscapeNote: "Lines from the earth. Room for imagination.",
    storyLabel: "A quieter rhythm",
    storyTitle: "More space. A closer connection to the details.",
    storyDescription:
      "Between line and shadow, simplicity and depth, there is space to discover what feels like you. Stay a little longer.",
    detailLabel: "Look a little closer",
    detailTitle: "Beauty lives in the space between things.",
    detailDescription:
      "A color that stays with you. A line that guides the eye. A small detail that gives the scene its meaning.",
    closing: "Room for your point of view.",
    backToTop: "Back to the beginning",
  },
}

export function getTweeqMessages(locale: string) {
  const selected = messages[locale]
  if (!selected) throw new Error("TWEEQ_LOCALE_NOT_SUPPORTED")
  return selected
}
