export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  ssr: false,
  modules: ['@nuxt/ui', '@nuxt/eslint', '@pinia/nuxt'],
  css: [
    '@fontsource/noto-sans-arabic/arabic-400.css',
    '@fontsource/noto-sans-arabic/arabic-500.css',
    '@fontsource/noto-sans-arabic/arabic-600.css',
    '@fontsource/noto-sans-arabic/arabic-700.css',
    '~/assets/main.css',
  ],
  typescript: { strict: true },
  app: { head: { title: 'ALMS | Accounts & Ledger Management' } },
})
