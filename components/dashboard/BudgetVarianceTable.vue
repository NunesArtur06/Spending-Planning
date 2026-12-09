<script setup lang="ts">
const fin = useFinanceStore()
const { brl, pct } = useCurrency()

const variancePct = (spent: number, limit: number) => {
  if (limit <= 0) return 0
  return ((spent - limit) / limit) * 100
}

const totalVariance = computed(() =>
  variancePct(fin.budgetTotals.spent, fin.budgetTotals.limit)
)
</script>

<template>
  <section
    v-motion
    :initial="{ opacity: 0, y: 12 }"
    :enter="{ opacity: 1, y: 0, transition: { type: 'spring', stiffness: 120, damping: 20, delay: 200 } }"
    class="card !p-0 overflow-hidden"
  >
    <div class="p-5 pb-4 flex flex-wrap items-center justify-between gap-2">
      <div>
        <div class="caption">Controle por Categoria</div>
        <h2 class="h2 mt-0.5">Orçamento vs. Realizado</h2>
      </div>
      <NuxtLink to="/settings" class="btn btn-outline btn-sm">
        Ajustar Tetos
      </NuxtLink>
    </div>

    <div class="overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead class="sticky top-0 bg-[var(--color-surface-alt)] border-y border-[var(--color-hairline)]">
          <tr class="caption">
            <th class="px-5 py-3 font-medium">Categoria</th>
            <th class="px-5 py-3 font-medium text-right">Orçado (Teto)</th>
            <th class="px-5 py-3 font-medium text-right">Realizado</th>
            <th class="px-5 py-3 font-medium text-right">Saldo Restante</th>
            <th class="px-5 py-3 font-medium text-right">Variância (%)</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--color-hairline)]">
          <tr
            v-for="cat in fin.categories"
            :key="cat.id"
            class="transition-colors hover:bg-[var(--color-surface-alt)]"
            :class="cat.spent > cat.monthlyLimit ? 'text-[var(--color-ember)]' : 'text-[var(--color-ink)]'"
          >
            <td class="px-5 py-3.5 font-medium">{{ cat.name }}</td>
            <td class="px-5 py-3.5 text-right num money">{{ brl(cat.monthlyLimit) }}</td>
            <td class="px-5 py-3.5 text-right num money font-medium">{{ brl(cat.spent) }}</td>
            <td class="px-5 py-3.5 text-right num money">
              {{ brl(cat.monthlyLimit - cat.spent) }}
            </td>
            <td class="px-5 py-3.5 text-right">
              <span
                class="badge num"
                :class="cat.spent > cat.monthlyLimit ? 'badge-danger' : 'badge-soft'"
              >
                {{ variancePct(cat.spent, cat.monthlyLimit) > 0 ? '+' : '' }}{{ pct(variancePct(cat.spent, cat.monthlyLimit)) }}
              </span>
            </td>
          </tr>
        </tbody>
        <tfoot class="bg-[var(--color-surface-alt)] border-t border-[var(--color-hairline)] font-semibold">
          <tr
            :class="
              fin.budgetTotals.spent > fin.budgetTotals.limit
                ? 'text-[var(--color-ember)]'
                : 'text-[var(--color-ink)]'
            "
          >
            <td class="px-5 py-3.5">Totais Consolidados</td>
            <td class="px-5 py-3.5 text-right num money">{{ brl(fin.budgetTotals.limit) }}</td>
            <td class="px-5 py-3.5 text-right num money">{{ brl(fin.budgetTotals.spent) }}</td>
            <td class="px-5 py-3.5 text-right num money">
              {{ brl(fin.budgetTotals.limit - fin.budgetTotals.spent) }}
            </td>
            <td class="px-5 py-3.5 text-right">
              <span
                class="badge num"
                :class="fin.budgetTotals.spent > fin.budgetTotals.limit ? 'badge-danger' : 'badge-solid'"
              >
                {{ totalVariance > 0 ? '+' : '' }}{{ pct(totalVariance) }}
              </span>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  </section>
</template>
