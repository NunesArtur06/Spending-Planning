<script setup lang="ts">
import { ArrowUp, ArrowDown, Plus, Trash2, ArrowRight } from 'lucide-vue-next'

const fin = useFinanceStore()
const ui = useUiStore()
const { brl, pct } = useCurrency()

const simAmount = ref<number>(1521.0)
const shades = ['#0a0a0a', '#404040', '#737373', '#d4d4d4']

const destinations = computed(() => [
  'Dízimo',
  ...fin.accounts.map((a) => a.bank)
])

const simulatedResults = computed(() => {
  const amt = Math.max(0, Number(simAmount.value) || 0)
  let left = amt
  return fin.slices.map((s, idx) => {
    let computedVal = 0
    if (s.kind === 'percent') {
      computedVal = (amt * s.value) / 100
      if (!s.unconditional) computedVal = Math.min(computedVal, left)
    } else if (s.kind === 'fixed') {
      computedVal = s.unconditional ? s.value : Math.min(s.value, left)
    } else {
      computedVal = (Math.max(0, left) * s.value) / 100
    }
    computedVal = Math.round(computedVal * 100) / 100
    left = Math.max(0, Math.round((left - computedVal) * 100) / 100)
    const sharePct = amt > 0 ? (computedVal / amt) * 100 : 0
    return {
      ...s,
      computedAmount: computedVal,
      sharePct,
      color: shades[idx % shades.length]!
    }
  })
})

function addNewSlice() {
  fin.addSlice({
    label: 'Nova Fatia',
    kind: 'fixed',
    value: 50,
    from: fin.accounts[0]?.bank || 'BRB',
    to: destinations.value[1] || 'Banco do Brasil',
    unconditional: false
  })
  ui.show('Nova etapa adicionada à cascata do roteador.')
}
</script>

<template>
  <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
    <!-- Simulador Interativo ao Vivo (5 cols) -->
    <section class="card lg:col-span-5 space-y-5">
      <div>
        <div class="caption">Simulador em Tempo Real</div>
        <h2 class="h2 mt-0.5">Simulação de Cascata</h2>
      </div>

      <label class="block">
        <span class="caption block mb-1.5">Simular entrada de salário: R$</span>
        <input
          v-model.number="simAmount"
          type="number"
          step="0.01"
          min="0"
          class="input num text-[18px] font-semibold"
        />
      </label>

      <!-- Barra visual proporcional -->
      <div class="flex h-4 w-full overflow-hidden rounded-[10px] bg-[var(--color-canvas)] border border-[var(--color-hairline)]">
        <div
          v-for="item in simulatedResults"
          :key="item.id"
          class="h-full transition-all duration-300"
          :style="{ width: `${item.sharePct}%`, backgroundColor: item.color }"
          :title="`${item.label}: ${brl(item.computedAmount)}`"
        />
      </div>

      <ul class="divide-y divide-[var(--color-hairline)]">
        <li
          v-for="(item, idx) in simulatedResults"
          :key="item.id"
          class="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span
                class="w-2.5 h-2.5 rounded-[4px] shrink-0 border border-[var(--color-hairline)]"
                :style="{ backgroundColor: item.color }"
              />
              <span class="font-medium truncate">{{ idx + 1 }}. {{ item.label }}</span>
            </div>
            <div class="text-[12px] text-[var(--color-mid-gray)] flex items-center gap-1 mt-0.5 pl-4">
              <span>{{ item.from }}</span>
              <ArrowRight :size="11" />
              <span>{{ item.to }}</span>
            </div>
          </div>

          <div class="text-right shrink-0">
            <div class="num money font-semibold">{{ brl(item.computedAmount) }}</div>
            <div class="num text-[11px] text-[var(--color-mid-gray)]">{{ pct(item.sharePct) }}</div>
          </div>
        </li>
      </ul>
    </section>

    <!-- Construtor Ordenado de Etapas (7 cols) -->
    <section class="card lg:col-span-7 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="caption">Regras de Fatiamento</div>
          <h2 class="h2 mt-0.5">Etapas da Cascata</h2>
        </div>
        <button class="btn btn-primary btn-sm" @click="addNewSlice">
          <Plus :size="14" :stroke-width="2" />
          <span>Adicionar Etapa</span>
        </button>
      </div>

      <div class="space-y-3">
        <div
          v-for="(slice, idx) in fin.slices"
          :key="slice.id"
          class="p-4 rounded-[18px] bg-[var(--color-surface-alt)] border border-[var(--color-hairline)] space-y-3"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="badge badge-solid num">{{ idx + 1 }}º</span>
              <button
                class="btn btn-outline btn-sm !h-7 !px-2"
                :disabled="idx === 0"
                aria-label="Mover etapa para cima"
                @click="fin.moveSlice(idx, -1)"
              >
                <ArrowUp :size="13" />
              </button>
              <button
                class="btn btn-outline btn-sm !h-7 !px-2"
                :disabled="idx === fin.slices.length - 1"
                aria-label="Mover etapa para baixo"
                @click="fin.moveSlice(idx, 1)"
              >
                <ArrowDown :size="13" />
              </button>
            </div>

            <div class="flex items-center gap-3">
              <label class="flex items-center gap-2 text-[12px] cursor-pointer select-none">
                <input
                  :checked="slice.unconditional"
                  type="checkbox"
                  class="w-3.5 h-3.5 accent-[#0a0a0a]"
                  @change="fin.updateSlice(slice.id, { unconditional: ($event.target as HTMLInputElement).checked })"
                />
                <span>Incondicional</span>
              </label>

              <button
                class="btn btn-danger btn-sm !h-7 !px-2"
                :disabled="fin.slices.length <= 1"
                aria-label="Remover etapa"
                @click="fin.removeSlice(slice.id)"
              >
                <Trash2 :size="13" />
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <label class="sm:col-span-4 block">
              <span class="caption block mb-1">Nome da Fatia</span>
              <input
                :value="slice.label"
                type="text"
                class="input !bg-[var(--color-paper)]"
                @input="fin.updateSlice(slice.id, { label: ($event.target as HTMLInputElement).value })"
              />
            </label>

            <label class="sm:col-span-3 block">
              <span class="caption block mb-1">Tipo</span>
              <select
                :value="slice.kind"
                class="select !bg-[var(--color-paper)]"
                @change="fin.updateSlice(slice.id, { kind: ($event.target as HTMLSelectElement).value as any })"
              >
                <option value="percent">Percentual %</option>
                <option value="fixed">Valor Fixo R$</option>
                <option value="remainder">Restante %</option>
              </select>
            </label>

            <label class="sm:col-span-2 block">
              <span class="caption block mb-1">Valor</span>
              <input
                :value="slice.value"
                type="number"
                step="0.01"
                class="input num !bg-[var(--color-paper)]"
                @input="fin.updateSlice(slice.id, { value: Number(($event.target as HTMLInputElement).value) || 0 })"
              />
            </label>

            <label class="sm:col-span-3 block">
              <span class="caption block mb-1">Conta Destino</span>
              <select
                :value="slice.to"
                class="select !bg-[var(--color-paper)]"
                @change="fin.updateSlice(slice.id, { to: ($event.target as HTMLSelectElement).value })"
              >
                <option v-for="dest in destinations" :key="dest" :value="dest">
                  {{ dest }}
                </option>
              </select>
            </label>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
