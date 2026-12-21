import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  ignores: ['.output/**', '.nuxt/**'],
  rules: { 'vue/html-self-closing': ['error', { html: { void: 'any' } }] },
})
