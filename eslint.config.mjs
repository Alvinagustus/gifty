import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default [
  { ignores: ["client/dist/", ".netlify/"] },
  js.configs.recommended,
  {
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["**/*.mjs"],
    ignores: ["shared/**"],
    languageOptions: { globals: globals.node },
  },
  {
    // Runs in both Node and the browser, so only globals available in both are allowed
    files: ["shared/**/*.mjs"],
    languageOptions: { globals: globals["shared-node-browser"] },
  },
  {
    files: ["client/src/**/*.{js,jsx}"],
    ...reactHooks.configs.flat.recommended,
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    // page.evaluate() callbacks run inside the browser
    files: ["tests/e2e.mjs"],
    languageOptions: { globals: globals.browser },
  },
];
