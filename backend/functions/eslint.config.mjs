import tseslint from "typescript-eslint";

export default [
  { ignores: ["lib/**"] },
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts"],
    rules: {
      quotes: ["error", "double"],
      indent: ["error", 2],
    },
  },
];
