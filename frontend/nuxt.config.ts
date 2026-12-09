import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  srcDir: '.',
  devtools: { enabled: false },
  modules: ['@pinia/nuxt', '@vueuse/motion/nuxt'],
  css: ['~/assets/css/design-tokens.css'],
  vite: {
    plugins: [tailwindcss()]
  },
  build: {
    transpile: ['echarts', 'vue-echarts', 'resize-detector']
  },
  typescript: {
    strict: true
  },
  app: {
    head: {
      title: 'KronoFlow — Active Paycheck Router',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'Copiloto de Gestão Financeira Ativa e Conciliação Multi-Bancos Local-First.' }
      ],
      link: [
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap'
        }
      ]
    }
  }
})
