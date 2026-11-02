import {
  ChartLineData01Icon,
  ShoppingBag01Icon,
  PackageIcon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons"

// These IDs describe the current overview cards and their sidebar anchors.
export const dashboardMetrics = [
  { key: "sales", icon: ChartLineData01Icon },
  { key: "orders", icon: ShoppingBag01Icon },
  { key: "products", icon: PackageIcon },
  { key: "customers", icon: UserGroupIcon },
] as const
