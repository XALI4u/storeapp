import { nextJsConfig } from "@workspace/eslint-config/next-js"

/** @type {import("eslint").Linter.Config} */
export default [
  ...nextJsConfig,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parserOptions: { babelOptions: { parserOpts: { plugins: ["jsx"] } } },
    },
    // TypeScript checks type names and unused declarations; keep React hook rules.
    rules: { "no-undef": "off", "no-unused-vars": "off" },
  },
]
