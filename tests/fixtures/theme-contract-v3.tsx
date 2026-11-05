import {
  defineTheme,
  defineImplementation,
  type PageProps,
  type LayoutProps,
} from "@workspace/theme-contract/v3"

const definition = defineTheme({
  id: "typed-consumer",
  contractVersion: 3,
  messages: {
    en: {
      name: "Fixture",
      description: "Type safety",
      strings: {
        title: "Title",
        description: "Description",
        skip: "Skip",
        accent: "Accent",
      },
    },
  },
  categories: [],
  settings: {
    version: 1,
    fields: {
      accent: { kind: "color", labelKey: "accent", default: "#abcdef" },
    },
  },
  assets: { images: {}, fonts: {} },
  layouts: {
    plain: {
      bindings: {},
      slots: {},
      mainClassName: "",
      skipLinkClassName: "",
      skipLinkLabelKey: "skip",
    },
  },
  pages: {
    home: {
      layoutId: "plain",
      bindings: { profile: { source: "store-profile", params: {} } },
      slots: { menu: { source: "customer-menu", params: {} } },
      metadata: {
        title: { kind: "message", key: "title" },
        description: { kind: "message", key: "description" },
      },
    },
  },
})

function Home(props: PageProps<typeof definition, "home">) {
  const name: string = props.data.profile.name
  const accent: string = props.settings.accent
  // @ts-expect-error Personal data is not part of a public store binding.
  props.data.profile.email
  // @ts-expect-error Only this page's declared slots are available.
  props.slots.account
  // @ts-expect-error Unknown settings must not become an untyped dictionary.
  props.settings.other
  return (
    <>
      <h1 style={{ color: accent }}>{name}</h1>
      {props.slots.menu}
    </>
  )
}
function Layout({ content }: LayoutProps<typeof definition, "plain">) {
  return <div>{content}</div>
}
export const theme = defineImplementation({
  definition,
  pages: { home: Home },
  layouts: { plain: Layout },
  fragments: {},
  fonts: {},
})
