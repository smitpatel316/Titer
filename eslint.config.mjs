import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "src-tauri/**", "webr-repo/**", "plugins/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.es2023,
      },
    },
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      // Modal dialogs in Titer intentionally autofocus their primary input.
      "jsx-a11y/no-autofocus": "off",
      // Titer wraps custom form controls inside <label>.
      "jsx-a11y/label-has-associated-control": [
        "error",
        {
          controlComponents: [
            "Select",
            "Checkbox",
            "Switch",
            "Input",
            "NumberInput",
            "Slider",
            "ColorInput",
            "TextArea",
            "Textarea",
            "Segmented",
            "RadioList",
            "Stepper",
          ],
          depth: 4,
        },
      ],
      "jsx-a11y/click-events-have-key-events": "error",
      "jsx-a11y/no-static-element-interactions": "error",
      "jsx-a11y/no-noninteractive-element-interactions": "error",
      "jsx-a11y/interactive-supports-focus": "error",
    },
  },
  {
    // Wichura AS 241 (1988) PPND16 published polynomial coefficients intentionally
    // preserve exact multi-digit literals.
    files: ["src/lib/normal.ts"],
    rules: {
      "no-loss-of-precision": "off",
    },
  },
);
