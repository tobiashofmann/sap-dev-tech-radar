import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import html from 'eslint-plugin-html';
import toml from 'eslint-plugin-toml';
import globals from 'globals';

const formattingRules = {
  'comma-spacing': 'error',
  'no-multi-spaces': 'error',
  'no-multiple-empty-lines': 'error',
  'no-trailing-spaces': 'error'
};

const scriptRules = {
  ...js.configs.recommended.rules,
  // undefined and unused names are left to the type checker
  'no-redeclare': 'off',
  'no-undef': 'off',
  'no-unused-vars': 'off',
  ...formattingRules
};

export default [
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.es2022 }
    },
    rules: scriptRules
  },
  {
    // the inline scripts of the legacy site
    files: ['**/*.html'],
    plugins: { html },
    languageOptions: {
      ecmaVersion: 2015,
      sourceType: 'module',
      globals: { ...globals.browser }
    },
    rules: scriptRules
  },
  ...toml.configs['flat/standard'],
  {
    files: ['**/*.toml'],
    rules: {
      ...formattingRules,
      // aligning the "=" of key/value pairs is allowed
      'no-multi-spaces': ['error', { exceptions: { TOMLKeyValue: true } }]
    }
  }
];
