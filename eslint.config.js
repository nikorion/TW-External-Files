import js from "@eslint/js";
import globals from "globals";

export default [
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "docs/**",
      "wiki/**",
    ],
  },
  {
    files: ["src/external-files/modules/**/*.js"],
    languageOptions: {
      ecmaVersion: 2021,
      sourceType: "script",
      // Modules run in the browser (startup) and on the Node.js server (routes)
      globals: {
        ...globals.browser,
        ...globals.node,
        $tw:     "readonly",
        require: "readonly",
        exports: "writable",
        module:  "readonly",
      },
    },
    rules: {
      ...js.configs.recommended.rules,
      "no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "strict":         "off",
      "no-var":         "off",
      "eqeqeq":         ["error", "always", { null: "ignore" }],
      // Server-side messages go to the console on purpose (server log)
      "no-console":     "off",
      "no-debugger":    "error",
      "no-undef":       "error",
    },
  },
];
