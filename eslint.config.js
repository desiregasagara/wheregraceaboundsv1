import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

// Lints TypeScript and JavaScript. Type errors in .astro files are caught by
// `bun run check` (astro check) instead.
export default defineConfig(
  {
    ignores: [
      "dist",
      ".astro",
      "node_modules",
      "studio/node_modules",
      "studio/dist",
      "studio/.sanity",
      "scripts/out",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,js,mjs}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  eslintPluginPrettier,
);
