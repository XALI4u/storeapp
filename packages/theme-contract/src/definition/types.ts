import type { ReactNode } from "react"
import type { PageTarget } from "../routing/types.ts"

export type ImageRef =
  | Readonly<{ kind: "asset"; id: string }>
  | Readonly<{ kind: "media"; id: string }>
export type ImageAlt =
  Readonly<{ kind: "decorative" }> | Readonly<{ kind: "message"; key: string }>
export type ImageView = Readonly<{
  src: string
  width: number
  height: number
  alt: string
}>
export type ImageAsset = Readonly<{
  src: string
  width: number
  height: number
}>
export type FontAsset = Readonly<{
  labelKey: string
  locales: readonly string[]
}>
type FieldLabel = Readonly<{ labelKey: string; descriptionKey?: string }>
export type SettingField = FieldLabel &
  (
    | Readonly<{ kind: "color"; default: string }>
    | Readonly<{ kind: "font"; default: string; options: readonly string[] }>
    | Readonly<{
        kind: "image"
        default: ImageRef | null
        required: boolean
        alt: ImageAlt
        minWidth?: number
        minHeight?: number
        aspectRatio?: number
      }>
    | Readonly<{ kind: "visibility"; default: boolean; component: string }>
  )
export type ThemeSettingsSchema = Readonly<{
  fields: Readonly<Record<string, SettingField>>
}>
export type SettingValue = string | boolean | ImageRef | null
export type SettingsValues<
  S extends ThemeSettingsSchema = ThemeSettingsSchema,
> = {
  readonly [K in keyof S["fields"]]: S["fields"][K] extends {
    kind: "visibility"
  }
    ? boolean
    : S["fields"][K] extends { kind: "font"; options: readonly (infer O)[] }
      ? O
      : S["fields"][K] extends { kind: "color" }
        ? string
        : S["fields"][K] extends { kind: "image"; required: infer R }
          ? ImageRef | (R extends true ? never : null)
          : SettingValue
}

// The first source takes no parameters. Add a source-specific parameter contract
// when its core service exists; no arbitrary data-query language is exposed.
export type PublicBinding =
  | Readonly<{
      source: "store-profile"
      params: Readonly<Record<string, never>>
    }>
  | Readonly<{
      source: "item-commerce"
      params: Readonly<{
        variantQuery: string
        marketQuery?: string
        currencyQuery?: string
        marketsCursorQuery?: string
        variantsCursorQuery: string
        offersCursorQuery: string
      }>
    }>
  | Readonly<{ source: "item"; params: Readonly<Record<string, never>> }>
  | Readonly<{
      source: "item-list"
      params: Readonly<{
        category: "all" | "current"
        pageId: string | null
        cursorQuery?: string
      }>
    }>
  | Readonly<{ source: "category"; params: Readonly<Record<string, never>> }>
  | Readonly<{
      source: "category-list"
      params: Readonly<{
        parent: "root" | "current"
        pageId: string | null
        cursorQuery?: string
      }>
    }>
export type CategoryCard = Readonly<{
  id: string
  name: string
  slug: string
  image: ImageView | null
  target: PageTarget | null
}>
export type PublicData = {
  "store-profile": Readonly<{ name: string }>
  "item-commerce": Readonly<{
    pricing?: Readonly<{
      markets: Readonly<{ items: readonly MarketChoice[]; next: string | null }>
      selectedMarket: MarketChoice | null
      currency: string | null
      unavailable: boolean
      quotes: readonly {
        offerId: string
        approximate?: string | null
        formatted: string
        currency: string
        taxPolicy: "inclusive" | "exclusive"
      }[]
    }>

    variants: readonly {
      id: string
      choices: readonly {
        groupId: string
        valueId: string
        group: string
        value: string
      }[]
    }[]
    selected: {
      id: string
      choices: readonly {
        groupId: string
        valueId: string
        group: string
        value: string
      }[]
    } | null
    offers: readonly {
      id: string
      variantId: string | null
      name: string
      mode: "ready" | "made-to-order"
    }[]
    variantsNext: string | null
    offersNext: string | null
    queries: Readonly<{
      variantQuery: string
      marketQuery?: string
      currencyQuery?: string
      marketsCursorQuery?: string
      variantsCursorQuery: string
      offersCursorQuery: string
    }>
  }>
  item: CategoryCard & Readonly<{ description: string }>
  "item-list": Readonly<{ items: readonly CategoryCard[]; next: string | null }>
  category: CategoryCard & Readonly<{ description: string }>
  "category-list": Readonly<{
    items: readonly CategoryCard[]
    next: string | null
  }>
}
export type PublicBindingValues = Readonly<
  Record<string, PublicData[PublicBinding["source"]]>
>
export type RequestSource =
  | "customer-menu"
  | "customer-account"
  | "customer-login"
  | "customer-register"
  | "customer-cart"
  | "customer-checkout"
  | "market-selector"
export type RequestSlot = Readonly<{
  source: RequestSource
  params: Readonly<Record<string, never>>
  renderer?: string
  /** References a visibility field; only optional core sources may be hidden. */
  visibility?: string
}>
export type TextSource =
  | Readonly<{ kind: "message"; key: string }>
  | Readonly<{ kind: "data"; binding: string; field: "name" }>
export type PageMetadata = Readonly<{
  title: TextSource
  description: TextSource
  image?: ImageRef
}>
export type LayoutDefinition = Readonly<{
  bindings: Readonly<Record<string, PublicBinding>>
  slots: Readonly<Record<string, RequestSlot>>
  mainClassName: string
  skipLinkClassName: string
  skipLinkLabelKey: string
}>
export type PageDefinition = Readonly<{
  layoutId: string
  bindings: Readonly<Record<string, PublicBinding>>
  slots: Readonly<Record<string, RequestSlot>>
  metadata: PageMetadata
}>
export type ThemeMessages = Readonly<{
  name: string
  description: string
  strings: Readonly<Record<string, string>>
}>
export type ThemeDefinition = Readonly<{
  id: string
  messages: Readonly<Record<string, ThemeMessages>>
  categories: readonly Readonly<{ id: string; labelKey: string }>[]
  settings: ThemeSettingsSchema
  pages: Readonly<Record<string, PageDefinition>>
  layouts: Readonly<Record<string, LayoutDefinition>>
  assets: Readonly<{
    images: Readonly<Record<string, ImageAsset>>
    fonts: Readonly<Record<string, FontAsset>>
  }>
}>

export type ViewContext<D extends ThemeDefinition = ThemeDefinition> =
  Readonly<{
    store: Readonly<{ name: string }>
    locale: string
    direction: "rtl" | "ltr"
    settings: SettingsValues<D["settings"]>
    images: Readonly<Record<string, ImageView | null>>
    messages: Readonly<Record<string, string>>
    params: Readonly<Record<string, string>>
  }>
type BindingData<B extends Readonly<Record<string, PublicBinding>>> = {
  readonly [K in keyof B]: PublicData[B[K]["source"]]
}
type SlotElements<S extends Readonly<Record<string, RequestSlot>>> = {
  readonly [K in keyof S]: ReactNode
}
export type PageProps<
  D extends ThemeDefinition,
  K extends keyof D["pages"],
> = ViewContext<D> &
  Readonly<{
    data: BindingData<D["pages"][K]["bindings"]>
    slots: SlotElements<D["pages"][K]["slots"]>
  }>
export type LayoutProps<
  D extends ThemeDefinition,
  K extends keyof D["layouts"],
> = ViewContext<D> &
  Readonly<{
    content: ReactNode
    data: BindingData<D["layouts"][K]["bindings"]>
    slots: SlotElements<D["layouts"][K]["slots"]>
  }>

export type IdentityResult = Readonly<{
  error?: "invalid" | "rateLimited" | "unavailable"
  success?: boolean
}>
export type IdentityAction = (
  state: IdentityResult,
  form: FormData
) => Promise<IdentityResult>
export type MarketSelection = Readonly<{
  market: MarketChoice | null
  currency: string | null
  choices: readonly MarketChoice[]
  next: string | null
}>
export type MarketSelectionActions = Readonly<{
  save: (country: string, currency: string) => Promise<boolean>
  browse: (
    after: string
  ) => Promise<{ items: readonly MarketChoice[]; next: string | null } | null>
}>
export type RequestData = {
  "market-selector": MarketSelection
  "customer-cart": CartPresentation
  "customer-checkout": CartPresentation
  "customer-menu":
    | Readonly<{ status: "guest" }>
    | Readonly<{ status: "authenticated"; name: string }>
  "customer-account": Readonly<{
    name: string
    email: string
    username: string | null
  }>
  "customer-login": Readonly<{ mode: "login" }>
  "customer-register": Readonly<{ mode: "register" }>
}
export type RequestActions = {
  "market-selector": MarketSelectionActions
  "customer-cart": CartActions
  "customer-checkout": CartActions
  "customer-menu": Readonly<Record<string, never>>
  "customer-account": Readonly<{
    saveProfile: IdentityAction
    signOut: IdentityAction
  }>
  "customer-login": Readonly<{ authenticate: IdentityAction }>
  "customer-register": Readonly<{ authenticate: IdentityAction }>
}
type Renderer<P> = (props: P) => ReactNode | Promise<ReactNode>
export type FragmentProps<
  S extends RequestSource,
  D extends ThemeDefinition = ThemeDefinition,
> = Pick<ViewContext<D>, "settings" | "messages" | "locale" | "direction"> &
  Readonly<{ data: RequestData[S]; actions: RequestActions[S] }>
export type FragmentDefinition<D extends ThemeDefinition = ThemeDefinition> = {
  [S in RequestSource]: Readonly<{
    source: S
    render: Renderer<FragmentProps<S, D>>
  }>
}[RequestSource]
export type ThemeImplementation<D extends ThemeDefinition = ThemeDefinition> =
  Readonly<{
    definition: D
    pages: { readonly [K in keyof D["pages"]]: Renderer<PageProps<D, K>> }
    layouts: { readonly [K in keyof D["layouts"]]: Renderer<LayoutProps<D, K>> }
    fragments: Readonly<Record<string, FragmentDefinition<D>>>
    fonts: {
      readonly [K in keyof D["assets"]["fonts"]]: Readonly<
        Record<string, { className: string }>
      >
    }
  }>

export type ValidationIssue = Readonly<{ code: string; path: string }>
export type ValidationResult<T> =
  | Readonly<{ ok: true; value: T }>
  | Readonly<{ ok: false; issues: readonly ValidationIssue[] }>

/** Core supplies the capabilities it has actually implemented, never categories. */
export type SiteRequirements = Readonly<{
  pageIds: readonly string[]
  locales: readonly string[]
  availableSources: readonly (PublicBinding["source"] | RequestSource)[]
  requiredSlots: Readonly<Record<string, readonly RequestSource[]>>
  resources?: Readonly<Record<string, "category" | "item">>
}>

export type MarketChoice = Readonly<{
  id: string
  name: string
  country: string
  currency: string
  displayCurrencies: readonly string[]
  taxPolicy: "inclusive" | "exclusive"
}>

export type CartMutation =
  | Readonly<{
      kind: "add"
      offerId: string
      marketId: string
      currency: string
      quantity: number
      operationId: string
    }>
  | Readonly<{
      kind: "quantity"
      offerId: string
      revision: number
      quantity: number
    }>
  | Readonly<{ kind: "remove"; offerId: string; revision: number }>
  | Readonly<{
      kind: "market"
      marketId: string
      currency: string
      revision: number
    }>
export type CartResult = Readonly<{
  status:
    | "saved"
    | "unauthenticated"
    | "invalid"
    | "conflict"
    | "unavailable"
    | "marketConflict"
    | "notInitialized"
    | "failed"
}>
export type CartPresentation =
  | Readonly<{ status: "guest" }>
  | Readonly<{
      status: "authenticated"
      revision: number
      market: MarketChoice | null
      currency: string | null
      lines: readonly Readonly<{
        offerId: string
        quantity: number
        name: string | null
        productName: string | null
        choices: readonly Readonly<{
          groupId: string
          valueId: string
          group: string
          value: string
        }>[]
        approximate?: string | null
        unit: string | null
        line: string | null
        available: boolean
      }>[]
      next: string | null
      markets: Readonly<{ items: readonly MarketChoice[]; next: string | null }>
      review: Readonly<{
        approximate?: string | null
        subtotal: string | null
        lineCount: number
        unavailableCount: number
        purchaseAvailable: false
      }>
    }>
export type CartActions = Readonly<{
  mutate: (input: CartMutation) => Promise<CartResult>
  read: (
    after: string | null,
    marketsAfter: string | null
  ) => Promise<CartPresentation>
}>
