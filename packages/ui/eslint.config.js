import { config } from "@workspace/eslint-config/react-internal"

/** @type {import("eslint").Linter.Config} */
export default [
  ...config,
  {
    files: ["src/compositions/**/*.{ts,tsx}"],
    languageOptions: {
      parserOptions: { babelOptions: { parserOpts: { plugins: ["jsx"] } } },
    },
    rules: { "no-undef": "off", "no-unused-vars": "off" },
  },
]
