// Test-only theme data. No fixtures are registered in the application catalog.
export function definitionFixture(id = "test-theme") {
  const strings = {
    title: "Example page",
    description: "Contract test page",
    skip: "Skip to content",
    appearance: "Appearance",
    image: "Image",
    alt: "Illustration",
    navigation: "Navigation",
    font: "Font",
    general: "General",
  }
  const slots = {
    "customer-menu": {
      source: "customer-menu",
      params: {},
      visibility: "show-menu",
      renderer: "customer-menu",
    },
  }
  const page = (source) => ({
    layoutId: "default",
    bindings: { store: { source: "store-profile", params: {} } },
    slots: source ? { form: { source, params: {}, renderer: source } } : {},
    metadata: {
      title: { kind: "data", binding: "store", field: "name" },
      description: { kind: "message", key: "description" },
    },
  })
  return {
    id,
    messages: {
      en: {
        name: "Example",
        description: "Test theme",
        strings: { ...strings },
      },
      ar: { name: "مثال", description: "ثيم اختبار", strings: { ...strings } },
    },
    categories: [{ id: "general", labelKey: "general" }],
    settings: {
      fields: {
        accent: { kind: "color", labelKey: "appearance", default: "#123456" },
        font: {
          kind: "font",
          labelKey: "font",
          options: ["body"],
          default: "body",
        },
        hero: {
          kind: "image",
          labelKey: "image",
          default: { kind: "asset", id: "hero" },
          required: false,
          alt: { kind: "message", key: "alt" },
        },
        "show-menu": {
          kind: "visibility",
          labelKey: "navigation",
          component: "customer-menu",
          default: true,
        },
      },
    },
    pages: {
      home: page(),
      about: page(),
      login: page("customer-login"),
      register: page("customer-register"),
      account: page("customer-account"),
    },
    layouts: {
      default: {
        bindings: {},
        slots,



      },
    },
    assets: {
      images: { hero: { src: "/test-hero.png", width: 800, height: 400 } },
      fonts: { body: { labelKey: "font", locales: ["ar", "en"] } },
    },
  }
}
export function implementationFixture(definition = definitionFixture()) {
  return {
    definition,
    pages: Object.fromEntries(
      Object.keys(definition.pages).map((key) => [
        key,
        ({ store }) => store.name,
      ])
    ),
    layouts: Object.fromEntries(
      Object.keys(definition.layouts).map((key) => [
        key,
        ({ content }) => content,
      ])
    ),
    fragments: Object.fromEntries(
      [...Object.values(definition.layouts), ...Object.values(definition.pages)]
        .flatMap((entry) => Object.values(entry.slots))
        .map((slot) => [slot.renderer, { source: slot.source, render: () => null }])
    ),
    fonts: {
      body: {
        ar: { className: "fixture-font" },
        en: { className: "fixture-font" },
      },
    },
  }
}
export function siteFixture() {
  return {
    pageIds: ["home", "about", "login", "register", "account"],
    locales: ["ar", "en"],
    availableSources: [
      "store-profile",
      "customer-menu",
      "customer-account",
      "customer-login",
      "customer-register",
    ],
    requiredSlots: {
      login: ["customer-login"],
      register: ["customer-register"],
      account: ["customer-account"],
    },
  }
}
