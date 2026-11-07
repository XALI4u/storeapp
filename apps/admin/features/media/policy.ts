// Development upload policy approved for phase 4ج.
export const imagePolicy = {
  contentTypes: { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" },
  maxBytes: 4 * 1024 * 1024,
  maxDimension: 4096,
} as const
