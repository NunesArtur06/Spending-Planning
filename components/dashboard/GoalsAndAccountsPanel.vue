<script setup lang="ts">
import VChart from 'vue-echarts'
import { ensureECharts } from '~/utils/echartsSetup'
import type { AccountRole } from '~/types/finance'

ensureECharts()

const fin = useFinanceStore()
const { brl, pct } = useCurrency()

const roleLabels: Record<AccountRole, string> = {
  income_hub: 'income_hub',
  daily_spending: 'daily_spending',
  credit_card: 'credit_card',
  savings: 'savings'
}

function sparkOption(points: number[]) {
  return {
    animation: false,
    grid: { left: 2, right: 2, top: 4, bottom: 4 },
    xAxis: { type: 'category', show: false, data: points.map((_, i) => i) },
    yAxis: { type: 'value', show: false, min: (v: { min: number }) => v.min - 10, max: (v: { max: number }) => v.max + 10 },
    tooltip: { show: false },
    series: [
      {
        type: 'line',
        data: points,
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: '#0a0a0a', width: 1.5 }
      }
    ]
  }
}

const goalProgress = computed(() => {
  return fin.goals.map((g) => {
    const ratio = g.targetAmount > 0 ? Math.min(100, (g.currentAmount / g.targetAmount) * 100) : 0
    return { ...g, ratio }
  })
})
</script>

<template>
  <section
    v-motion
    :initial="{ opacity: 0, y: 12 }"
    :enter="{ opacity: 1, y: 0, transition: { type: 'spring', stiffness: 120, damping: 20, delay: 160 } }"
    class="card flex flex-col justify-between gap-5"
  >
    <div>
      <div class="caption">Saldos &amp; Tendência 30d</div>
      <h2 class="h2 mt-0.5 mb-4">Contas Bancárias</h2>

      <ul class="divide-y divide-[var(--color-hairline)]">
        <li
          v-for="acc in fin.accounts"
          :key="acc.id"
          class="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
        >
          <div class="min-w-0 flex-1">
            <div class="font-medium text-[var(--color-ink)] truncate">{{ acc.bank }}</div>
            <span class="badge badge-soft !text-[10px] !px-2 !py-0.5 mt-1 num">
              {{ roleLabels[acc.role] }}
            </span>
          </div>

          <div class="w-20 h-8 shrink-0">
            <ClientOnly>
              <VChart :option="sparkOption(acc.sparkline)" autoresize class="h-full w-full" />
              <template #fallback>
                <div class="skeleton h-full w-full" />
              </template>
            </ClientOnly>
          </div>

          <div
            class="num money font-medium text-right shrink-0"
            :class="acc.balance < 0 ? 'text-[var(--color-ember)]' : 'text-[var(--color-ink)]'"
          >
            {{ brl(acc.balance) }}
          </div>
        </li>
      </ul>
    </div>

    <!-- Progresso de Metas -->
    <div class="pt-4 border-t border-[var(--color-hairline)]">
      <div class="caption mb-3">Progresso de Metas</div>
      <div v-for="goal in goalProgress" :key="goal.id" class="space-y-2">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <span class="font-medium text-[var(--color-ink)]">{{ goal.name }}</span>
          <span class="text-[12px] text-[var(--color-mid-gray)] num money">
            {{ brl(goal.currentAmount) }} / {{ brl(goal.targetAmount) }} ·
            <strong class="text-[var(--color-ink)]">{{ pct(goal.ratio) }}</strong>
          </span>
        </div>
        <div class="h-2.5 w-full rounded-[10px] bg-[var(--color-canvas)] overflow-hidden">
          <div
            class="h-full rounded-[10px] bg-[var(--color-ink)] transition-all duration-300"
            :style="{ width: `${goal.ratio}%` }"
          />
        </div>
      </div>
    </div>
  </section>
</template>
