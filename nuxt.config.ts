export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  ssr: false,
  modules: ['@nuxt/ui', '@nuxt/eslint', '@pinia/nuxt'],
  css: ['~/assets/main.css'],
  typescript: { strict: true },
  app: { head: { title: 'ALMS | Accounts & Ledger Management' } },
})
