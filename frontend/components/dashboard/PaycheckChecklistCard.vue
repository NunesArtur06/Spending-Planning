<script setup lang="ts">
import { Check, Clock, ArrowRight, Plus, X } from 'lucide-vue-next'

const fin = useFinanceStore()
const ui = useUiStore()
const { brl, pct } = useCurrency()

const shades = ['#0a0a0a', '#404040', '#737373', '#d4d4d4']

const showSalaryForm = ref(false)
const salaryInput = ref(fin.income)

watch(
  () => fin.income,
  (val) => {
    salaryInput.value = val
  }
)

const slices = computed(() =>
  fin.checklist.map((c, i) => ({
    ...c,
    w: fin.income > 0 ? (c.amount / fin.income) * 100 : 0,
    color: shades[i % shades.length]!
  }))
)

const executedCount = computed(() => fin.checklist.filter((c) => c.executed).length)

function submitSalary() {
  const numeric = Number(salaryInput.value)
  if (!Number.isFinite(numeric) || numeric <= 0) {
    ui.show('Informe um valor de salário válido acima de R$ 0,00.', { tone: 'danger' })
    return
  }
  fin.registerSalary(numeric)
  showSalaryForm.value = false
  ui.show(`Entrada de ${brl(numeric)} roteada em ${fin.checklist.length} fatias.`)
}
</script>

<template>
  <section
    v-motion
    :initial="{ opacity: 0, y: 12 }"
    :enter="{ opacity: 1, y: 0, transition: { type: 'spring', stiffness: 120, damping: 20, delay: 80 } }"
    class="card"
  >
    <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div>
        <div class="caption">Execução Mensal · {{ executedCount }}/{{ fin.checklist.length }} Concluídas</div>
        <h2 class="h2 mt-0.5">Roteador de Salário Ativo</h2>
      </div>
      <button class="btn btn-outline" @click="showSalaryForm = !showSalaryForm">
        <component :is="showSalaryForm ? X : Plus" :size="15" :stroke-width="1.75" />
        <span>{{ showSalaryForm ? 'Cancelar' : 'Registrar Entrada de Salário' }}</span>
      </button>
    </div>

    <!-- Mini-modal inline para nova entrada de salário -->
    <div
      v-if="showSalaryForm"
      class="mb-5 p-4 rounded-[18px] bg-[var(--color-surface-alt)] border border-[var(--color-hairline)] flex flex-wrap items-end gap-3"
    >
      <label class="flex-1 min-w-[200px] max-w-xs block">
        <span class="caption block mb-1.5">Valor Líquido Recebido (R$)</span>
        <input
          v-model="salaryInput"
          type="number"
          step="0.01"
          min="1"
          class="input num !bg-[var(--color-paper)] !border !border-[var(--color-hairline)]"
        />
      </label>
      <button class="btn btn-primary" @click="submitSalary">
        Recalcular Cascata
      </button>
      <span class="text-[12px] text-[var(--color-mid-gray)]">
        Atualiza as fatias e reinicia o checklist para conferência.
      </span>
    </div>

    <!-- Barra Horizontal Segmentada -->
    <div
      class="flex h-4 w-full overflow-hidden rounded-[10px] bg-[var(--color-canvas)] border border-[var(--color-hairline)]"
      role="img"
      aria-label="Distribuição proporcional do salário"
    >
      <div
        v-for="s in slices"
        :key="s.id"
        class="h-full transition-all duration-300"
        :style="{ width: `${s.w}%`, backgroundColor: s.color }"
        :title="`${s.label}: ${brl(s.amount)} (${pct(s.w)})`"
      />
    </div>

    <!-- Legenda Limpa -->
    <div class="flex flex-wrap gap-x-5 gap-y-2 mt-3 text-[12px] text-[var(--color-mid-gray)]">
      <div v-for="s in slices" :key="s.id" class="flex items-center gap-2">
        <span
          class="inline-block w-2.5 h-2.5 rounded-[6px] border border-[var(--color-hairline)]"
          :style="{ backgroundColor: s.color }"
        />
        <span class="text-[var(--color-ink-soft)] font-medium">{{ s.label }}</span>
        <span class="num">{{ pct(s.w) }}</span>
      </div>
    </div>

    <!-- Checklist Interativo de Execução -->
    <ul class="mt-5 divide-y divide-[var(--color-hairline)]">
      <li
        v-for="(item, idx) in fin.checklist"
        :key="item.id"
        class="flex flex-wrap items-center gap-3 py-3.5 first:pt-2 last:pb-1"
      >
        <span class="num text-[12px] text-[var(--color-mid-gray)] w-6">{{ idx + 1 }}.</span>

        <div class="flex-1 min-w-[200px]">
          <div class="font-medium text-[var(--color-ink)]">{{ item.label }}</div>
          <div class="text-[12px] text-[var(--color-mid-gray)] flex items-center gap-1.5 mt-0.5">
            <span>{{ item.from }}</span>
            <ArrowRight :size="12" :stroke-width="1.75" />
            <span>{{ item.to }}</span>
          </div>
        </div>

        <span class="num money font-medium text-[15px] text-[var(--color-ink)] mr-2">
          {{ brl(item.amount) }}
        </span>

        <span class="badge" :class="item.executed ? 'badge-solid' : 'badge-soft'">
          <component :is="item.executed ? Check : Clock" :size="12" :stroke-width="2" />
          <span>
            {{ item.executed ? (item.reconciled ? 'Conciliado via Extrato' : 'Executado') : 'Pendente' }}
          </span>
        </span>

        <button
          class="btn btn-outline btn-sm"
          @click="fin.toggleItem(item.id)"
        >
          {{ item.executed ? 'Desmarcar' : 'Marcar como Executado' }}
        </button>
      </li>
    </ul>
  </section>
</template>
