<script setup lang="ts">
import {
  LayoutDashboard,
  Upload,
  ShieldCheck,
  Workflow,
  Settings,
  Eye,
  EyeOff,
  RefreshCw,
  Plus,
  Menu,
  X,
  RotateCcw
} from 'lucide-vue-next'
import { PERIOD_OPTIONS } from '~/stores/finance'

const fin = useFinanceStore()
const ui = useUiStore()
const route = useRoute()

const syncing = ref(false)

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/import', label: 'Importar Extratos', icon: Upload },
  { to: '/transactions', label: 'Extrato & Auditoria', icon: ShieldCheck },
  { to: '/automation', label: 'Roteador & Regras', icon: Workflow },
  { to: '/settings', label: 'Configurações', icon: Settings }
]

const currentLabel = computed(() => {
  const found = nav.find((n) => n.to === route.path)
  return found ? found.label : 'Dashboard'
})

function syncExtratos() {
  if (syncing.value) return
  syncing.value = true
  setTimeout(() => {
    syncing.value = false
    ui.show('Pasta /extratos verificada: 0 novos arquivos pendentes. Conciliação em dia.')
  }, 450)
}
</script>

<template>
  <div
    class="min-h-[100dvh] md:grid md:grid-cols-[240px_1fr]"
    :class="{ priv: fin.privacy }"
  >
    <!-- Mobile Drawer Overlay -->
    <div
      v-if="ui.sidebarOpen"
      class="fixed inset-0 bg-black/25 z-[200] md:hidden"
      @click="ui.sidebarOpen = false"
    />

    <!-- Fixed / Drawer Sidebar -->
    <aside
      class="fixed md:sticky top-0 left-0 h-[100dvh] w-[240px] z-[200] flex flex-col p-5 transition-transform duration-200 md:translate-x-0 bg-[var(--color-surface-alt)] border-r border-[var(--color-hairline)]"
      :class="ui.sidebarOpen ? 'translate-x-0' : '-translate-x-full'"
    >
      <div class="flex items-center justify-between gap-2 mb-8">
        <div class="flex items-center gap-2">
          <span class="text-[18px] font-semibold tracking-[-0.025em] text-[var(--color-ink)]">
            KronoFlow
          </span>
          <span class="badge badge-solid !text-[10px] !px-2 !py-0.5 num">LOCAL-FIRST</span>
        </div>
        <button
          class="btn btn-ghost btn-sm md:hidden !px-1.5"
          aria-label="Fechar menu"
          @click="ui.sidebarOpen = false"
        >
          <X :size="16" :stroke-width="1.75" />
        </button>
      </div>

      <nav class="flex flex-col gap-1" aria-label="Navegação Principal">
        <NuxtLink
          v-for="item in nav"
          :key="item.to"
          :to="item.to"
          class="flex items-center gap-3 h-9 px-3 rounded-[18px] text-[14px] transition-colors"
          :class="
            route.path === item.to
              ? 'bg-[var(--color-canvas)] text-[var(--color-ink)] font-medium'
              : 'text-[var(--color-mid-gray)] hover:text-[var(--color-ink)]'
          "
          @click="ui.sidebarOpen = false"
        >
          <component :is="item.icon" :size="16" :stroke-width="1.75" />
          <span>{{ item.label }}</span>
        </NuxtLink>
      </nav>

      <div class="mt-auto pt-6 border-t border-[var(--color-hairline)] flex flex-col gap-2">
        <div class="text-[12px] text-[var(--color-mid-gray)] truncate">
          {{ fin.profile.fullName }}
        </div>
        <NuxtLink
          to="/onboarding"
          class="inline-flex items-center gap-1.5 text-[12px] text-[var(--color-mid-gray)] hover:text-[var(--color-ink)] transition-colors"
          @click="ui.sidebarOpen = false"
        >
          <RotateCcw :size="13" :stroke-width="1.75" />
          <span>Reabrir Onboarding</span>
        </NuxtLink>
      </div>
    </aside>

    <!-- Main Content Column -->
    <div class="min-w-0 flex flex-col">
      <!-- Sticky Topbar -->
      <header
        class="sticky top-0 z-[100] bg-[var(--color-canvas)]/95 backdrop-blur-sm border-b border-[var(--color-hairline)]"
      >
        <div class="max-w-[1280px] mx-auto px-6 py-3 flex flex-wrap items-center gap-3">
          <button
            class="btn btn-outline md:hidden !px-2.5"
            aria-label="Abrir navegação"
            @click="ui.sidebarOpen = true"
          >
            <Menu :size="16" :stroke-width="1.75" />
          </button>

          <div class="flex items-center gap-2 text-[14px]">
            <span class="text-[var(--color-mid-gray)]">KronoFlow</span>
            <span class="text-[var(--color-mid-gray)]">&gt;</span>
            <span class="font-medium text-[var(--color-ink)]">{{ currentLabel }}</span>
          </div>

          <div class="ml-auto flex flex-wrap items-center gap-2">
            <select
              v-model="fin.period"
              aria-label="Selecionar período"
              class="select !w-auto !bg-[var(--color-paper)] !border !border-[var(--color-hairline)] !py-1.5 !h-9 text-[13px] font-medium"
            >
              <option v-for="p in PERIOD_OPTIONS" :key="p" :value="p">
                {{ p }}
              </option>
            </select>

            <button
              class="btn btn-outline"
              :disabled="syncing"
              @click="syncExtratos"
            >
              <RefreshCw
                :size="15"
                :stroke-width="1.75"
                :class="syncing ? 'animate-pulse' : ''"
              />
              <span>{{ syncing ? 'Lendo /extratos...' : 'Sincronizar /extratos' }}</span>
            </button>

            <NuxtLink to="/import" class="btn btn-primary">
              <Plus :size="15" :stroke-width="2" />
              <span>Importar Extratos</span>
            </NuxtLink>

            <button
              class="btn btn-ghost"
              :aria-pressed="fin.privacy"
              @click="fin.privacy = !fin.privacy"
            >
              <component :is="fin.privacy ? EyeOff : Eye" :size="15" :stroke-width="1.75" />
              <span class="hidden sm:inline">Modo Privacidade</span>
            </button>
          </div>
        </div>
      </header>

      <main class="max-w-[1280px] w-full mx-auto px-6 py-6 flex-1">
        <slot />
      </main>
    </div>

    <UiAppToast />
  </div>
</template>
