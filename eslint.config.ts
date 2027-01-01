import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import { defineConfig } from "eslint/config";
import stylistic from '@stylistic/eslint-plugin';

export default defineConfig([
    {
        ignores : ["dist/**", "**/node_modules/**"],
    },
    {
        files   : ["**/*.{js,mjs,cjs,ts,mts,cts,tsx}"],
        plugins : {
            js           : js,
            "@stylistic" : stylistic,
        },
        extends : ["js/recommended"],
    },
    tseslint.configs.recommended,
    {
        files           : ["src/**/*.{ts,tsx}"],
        languageOptions : {
            globals : globals.browser,
        },
    },
    {
        files           : ["vite.config.ts", "vitest.config.ts", "eslint.config.ts", "utils/vite/**/*.ts", "tests/**/*.{js,mjs,ts,tsx}"],
        languageOptions : {
            globals : globals.node,
        },
    },
    {
        files           : ["tests/react/**/*.{ts,tsx}"],
        languageOptions : {
            globals : {
                ...globals.browser,
                ...globals.node,
            },
        },
    },
    {
        files           : ["utils/publisher/**/*.js", "utils/fileCopier/**/*.js"],
        languageOptions : {
            sourceType : "commonjs",
            globals    : globals.node,
        },
        rules : {
            "@typescript-eslint/no-require-imports" : "off",
        },
    },
    {
        rules : {
            "indent" : ["error", 4, {
                "SwitchCase" : 1,
            }],
            "no-shadow"                    : "off",
            "@typescript-eslint/no-shadow" : "error",
            "semi"                         : ["error", "always"],
            "no-extra-semi"                : "error",
            "object-curly-spacing"         : ["error", "always"],
            "object-shorthand"             : ["error", "never"],
            "brace-style"                  : ["error", "1tbs", {
                "allowSingleLine" : false,
            }],
            "@stylistic/comma-dangle" : ["error", "always-multiline"],
            "@stylistic/new-parens"   : ["error", "always"],
            "key-spacing"             : ["error", {
                "beforeColon" : true,
                "afterColon"  : true,
                "align"       : "colon",
            }],
            "object-property-newline" : [ "error", {
                "allowAllPropertiesOnSameLine" : true,
            }],
            "object-curly-newline" : [ "error", {
                "ObjectExpression" : {
                    "multiline"     : true,
                    "minProperties" : 4,
                    "consistent"    : true,
                },
            }],
            'max-statements-per-line' : ['error', {
                'max' : 1,
            }],
        },
    },
    {
        files : ["src/react/**/*.{ts,tsx}"],
        rules : {
            "indent"                  : "off",
            "key-spacing"             : "off",
            "object-shorthand"        : "off",
            "object-curly-newline"    : "off",
            "object-property-newline" : "off",
        },
    },
    {
        files : ["tests/**/*.{js,mjs,ts,tsx}"],
        rules : {
            "indent"                  : "off",
            "semi"                    : "off",
            "no-extra-semi"           : "off",
            "key-spacing"             : "off",
            "object-shorthand"        : "off",
            "brace-style"             : "off",
            "object-curly-spacing"    : "off",
            "object-curly-newline"    : "off",
            "object-property-newline" : "off",
            "max-statements-per-line" : "off",
            "@stylistic/comma-dangle" : "off",
            "@stylistic/new-parens"   : "off",
        },
    },
]);
