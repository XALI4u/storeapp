import { useRef, useState, useTransition } from "react"
import { useLocale, useTranslations } from "@workspace/i18n"
import type {
  OptionView,
  VariantView,
  OfferView,
  VariantInput,
  OfferInput,
  OfferMode,
  CatalogPage,
} from "@workspace/commerce/catalog/variants"
import { openOfferPricing } from "@/features/pricing/actions"
import { readCommerce, type CommerceResult } from "./commerce-actions"

type EditorKind = "option" | "variant" | "offer" | "sku"

type Permissions = {
  pricingRead: boolean
  write: boolean
  publish: boolean
  remove: boolean
  offersRead: boolean
  offersWrite: boolean
  offersPublish: boolean
  offersDelete: boolean
}
export function useCommerceEditor({
  itemId,
  productLabels,
  preparation = "ready",
  fixedMode,
  simpleSku: initialSimpleSku,
  contentLocales,
  permissions,
  groups: initialGroups,
  variants: initialVariants,
  offers: initialOffers,
  initialStep = "groups",
}: {
  itemId: string
  productLabels: Readonly<Record<string, string>>
  preparation?: OfferMode
  fixedMode?: OfferMode
  simpleSku: { sku: string | null; revision: number }
  contentLocales: readonly { value: string; label: string }[]
  permissions: Permissions
  groups: CatalogPage<OptionView>
  variants: CatalogPage<VariantView>
  offers: CatalogPage<OfferView> | null
  initialStep?: "groups" | "variants" | "offers"
}) {
  const t = useTranslations("Commerce"),
    locale = useLocale()
  const [step, setStep] = useState(initialStep)
  const [editor, setEditor] = useState<EditorKind | null>(null)
  const [formError, setFormError] = useState<CommerceResult["status"] | null>(
    null
  )
  const opener = useRef<HTMLElement | null>(null)
  const activeSection = useRef<HTMLButtonElement | null>(null)
  const openEditor = (kind: EditorKind, trigger: HTMLElement) => {
    opener.current = trigger
    setFormError(null)
    setEditor(kind)
  }
  const [simpleSku, setSimpleSku] = useState(initialSimpleSku)
  const [groups, setGroups] = useState(initialGroups),
    [values, setValues] = useState<CatalogPage<OptionView>>({
      items: [],
      next: null,
    }),
    [variants, setVariants] = useState(initialVariants),
    [offers, setOffers] = useState(initialOffers)
  const [group, setGroup] = useState<OptionView | null>(null),
    [option, setOption] = useState<OptionView | null>(null),
    [optionKind, setOptionKind] = useState<"group" | "value">("group"),
    [labels, setLabels] = useState<Record<string, string>>({})
  const [variant, setVariant] = useState<VariantView | null>(null),
    [variantInput, setVariantInput] = useState<VariantInput>({
      status: "draft",
      sku: null,
      selections: {},
    })
  const [pricing, setPricing] = useState<Extract<
    Awaited<ReturnType<typeof openOfferPricing>>,
    { ok: true }
  > | null>(null)
  const showPricing = async (id: string) => {
    const response = await openOfferPricing(id)
    if (response.ok) setPricing(response)
    else setResult({ status: "failed" })
  }
  const [offer, setOffer] = useState<OfferView | null>(null),
    [offerInput, setOfferInput] = useState<OfferInput>({
      variantId: null,
      status: "draft",
      mode: preparation,
      labels: productLabels,
    })
  const [result, setResult] = useState<CommerceResult | null>(null),
    [pending, start] = useTransition()
  const readPage = async (
    kind: "groups" | "values" | "variants" | "offers",
    after: string | null = null,
    groupId: string | null = group?.id ?? null
  ) => {
    const response = await readCommerce(itemId, kind, groupId, after)
    if (!response.ok) return false
    if (response.kind === "groups")
      setGroups((previous) =>
        after
          ? {
              items: [...previous.items, ...response.data.items],
              next: response.data.next,
            }
          : response.data
      )
    if (response.kind === "values") setValues(response.data)
    if (response.kind === "variants") setVariants(response.data)
    if (response.kind === "offers") setOffers(response.data)
    return true
  }
  const load = async (...args: Parameters<typeof readPage>) => {
    if (await readPage(...args)) return
    if (editor) setFormError("failed")
    else setResult({ status: "failed" })
  }
  const [refreshFailed, setRefreshFailed] = useState(false)
  const refreshLists = async () => {
    const refreshes = [readPage("groups"), readPage("variants")]
    if (group) refreshes.push(readPage("values"))
    if (permissions.offersRead) refreshes.push(readPage("offers"))
    setRefreshFailed((await Promise.all(refreshes)).some((ok) => !ok))
  }
  const perform = (action: () => Promise<CommerceResult>, save?: EditorKind) =>
    start(async () => {
      const response = await action()
      const succeeded =
        response.status === "saved" || response.status === "deleted"
      if (save && !succeeded) {
        setFormError(response.status)
        return
      }
      setResult(response)
      if (!succeeded) return
      if (save) setEditor(null)
      if (save === "sku") return
      await refreshLists()
    })
  const groupName = (value: OptionView) =>
    value.labels[locale] ?? t("untranslated")
  const selectedOfferVariant = variants.items.find(
    (row) => row.id === offerInput.variantId
  )
  const variantName = (row: VariantView, index: number) =>
    row.choiceLabels?.length
      ? row.choiceLabels
          .map(
            ({ group, value }) =>
              `${group[locale] ?? t("untranslated")}: ${value[locale] ?? t("untranslated")}`
          )
          .join(" / ")
      : (row.sku ?? t("variantNumber", { number: index + 1 }))
  return {
    t,
    locale,
    itemId,
    contentLocales,
    permissions,
    preparation,
    fixedMode,
    productLabels,
    step,
    setStep,
    editor,
    setEditor,
    openEditor,
    opener,
    activeSection,
    formError,
    simpleSku,
    setSimpleSku,
    groups,
    values,
    setValues,
    variants,
    offers,
    group,
    setGroup,
    option,
    setOption,
    optionKind,
    setOptionKind,
    labels,
    setLabels,
    variant,
    setVariant,
    variantInput,
    setVariantInput,
    pricing,
    setPricing,
    showPricing,
    offer,
    setOffer,
    offerInput,
    setOfferInput,
    result,
    refreshFailed,
    refreshLists,
    pending,
    start,
    load,
    perform,
    groupName,
    variantName,
    selectedOfferVariant,
  }
}
