import {
  Calendar03Icon,
  CreditCardIcon,
  DashboardSquare01Icon,
  Globe02Icon,
  Image01Icon,
  Key01Icon,
  PackageIcon,
  PaintBrush01Icon,
  Settings01Icon,
  ShoppingBag01Icon,
  Tag01Icon,
  UserCircleIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { routes } from "@/config/routes"

export const sidebarGroups = [
  {
    label: "operations",
    items: [
      {
        label: "overview",
        href: routes.dashboard,
        icon: DashboardSquare01Icon,
      },
      { label: "orders", href: routes.orders, icon: ShoppingBag01Icon },
      {
        label: "subscriptions",
        href: routes.subscriptions,
        icon: Calendar03Icon,
      },
    ],
  },
  {
    label: "catalog",
    items: [
      { label: "products", href: routes.products, icon: PackageIcon },
      { label: "pricing", href: routes.pricing, icon: Tag01Icon },
    ],
  },
  {
    label: "appearance",
    items: [
      { label: "themes", href: routes.themes, icon: PaintBrush01Icon },
      { label: "media", href: routes.media, icon: Image01Icon },
    ],
  },
  {
    label: "configuration",
    items: [
      { label: "settings", href: routes.settings, icon: Settings01Icon },
      { label: "markets", href: routes.markets, icon: Globe02Icon },
      { label: "payments", href: routes.payments, icon: CreditCardIcon },
    ],
  },
  {
    label: "access",
    items: [
      { label: "users", href: routes.users, icon: UserGroupIcon },
      { label: "apiKeys", href: routes.apiKeys, icon: Key01Icon },
      { label: "account", href: routes.account, icon: UserCircleIcon },
    ],
  },
] as const
