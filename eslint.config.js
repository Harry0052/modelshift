import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", "coverage/**", "demo/**", "reports/**", "data/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: { process: "readonly", console: "readonly", fetch: "readonly", Buffer: "readonly", URL: "readonly", setTimeout: "readonly", TextEncoder: "readonly" } },
  },
  { files: ["src/**/*.ts", "test/**/*.ts"], rules: { "@typescript-eslint/no-explicit-any": "error" } },
);
