<script setup lang="ts">
const fin = useFinanceStore()
const { brl, pct } = useCurrency()

const deltaLabel = computed(() => {
  const d = fin.incomeDeltaVsPrev
  if (d === null) return 'Base do histórico'
  const sign = d > 0 ? '+' : ''
  return `${sign}${pct(d)} vs. mês ant.`
})
</script>

<template>
  <div class="grid gap-4">
    <!-- Linha 1: 4 Stat Cards -->
    <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <div
        v-motion
        :initial="{ opacity: 0, y: 10 }"
        :enter="{ opacity: 1, y: 0, transition: { type: 'spring', stiffness: 120, damping: 20, delay: 0 } }"
        class="card flex flex-col justify-between"
      >
        <div class="caption">Receita Líquida (Mês)</div>
        <div class="stat mt-2">
          <UiAnimatedMoney :value="fin.income" />
        </div>
        <div class="mt-3">
          <span class="badge badge-soft num">{{ deltaLabel }}</span>
        </div>
      </div>

      <div
        v-motion
        :initial="{ opacity: 0, y: 10 }"
        :enter="{ opacity: 1, y: 0, transition: { type: 'spring', stiffness: 120, damping: 20, delay: 40 } }"
        class="card flex flex-col justify-between"
      >
        <div class="caption">Gasto Real Consolidado</div>
        <div class="stat mt-2">
          <UiAnimatedMoney :value="fin.realSpend" />
        </div>
        <div class="mt-3 text-[12px] text-[var(--color-mid-gray)]">
          Exclui <span class="num money font-medium text-[var(--color-ink-soft)]">{{ brl(fin.internalTransfers) }}</span> em transf. internas
        </div>
      </div>

      <div
        v-motion
        :initial="{ opacity: 0, y: 10 }"
        :enter="{ opacity: 1, y: 0, transition: { type: 'spring', stiffness: 120, damping: 20, delay: 80 } }"
        class="card flex flex-col justify-between"
      >
        <div class="caption">Poupado / Investido</div>
        <div class="stat mt-2">
          <UiAnimatedMoney :value="fin.saved" />
        </div>
        <div class="mt-3">
          <span class="badge badge-solid num">Taxa: {{ pct(fin.saveRate) }}</span>
        </div>
      </div>

      <div
        v-motion
        :initial="{ opacity: 0, y: 10 }"
        :enter="{ opacity: 1, y: 0, transition: { type: 'spring', stiffness: 120, damping: 20, delay: 120 } }"
        class="card flex flex-col justify-between"
      >
        <div class="caption">Ritmo Diário Disponível</div>
        <div class="stat mt-2 flex items-baseline gap-1.5">
          <UiAnimatedMoney :value="fin.dailyBurn" />
          <span class="text-[14px] font-normal tracking-normal text-[var(--color-mid-gray)]">/ dia</span>
        </div>
        <div class="mt-3 text-[12px] text-[var(--color-mid-gray)]">
          <span class="num money font-medium text-[var(--color-ink-soft)]">{{ brl(fin.dailySpendingBalance) }}</span> / sem restante em daily_spending
        </div>
      </div>
    </section>

    <!-- Linha 2: Roteador de Salário Ativo -->
    <DashboardPaycheckChecklistCard />

    <!-- Linha 3: Visualizações BI Assimétricas (7 cols + 5 cols) -->
    <section class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      <div class="lg:col-span-7 flex flex-col">
        <DashboardProfitLossWaterfall class="flex-1" />
      </div>
      <div class="lg:col-span-5 flex flex-col">
        <DashboardGoalsAndAccountsPanel class="flex-1" />
      </div>
    </section>

    <!-- Linha 4: Tabela Orçamento vs. Realizado -->
    <DashboardBudgetVarianceTable />
  </div>
</template>
