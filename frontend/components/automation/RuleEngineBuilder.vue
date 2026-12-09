<script setup lang="ts">
import { FlaskConical, Plus, Trash2 } from 'lucide-vue-next'
import type { RuleField, RuleOperator, TxType } from '~/types/finance'

const fin = useFinanceStore()
const ui = useUiStore()
const { brl, dateBr } = useCurrency()

const ruleName = ref('Assinatura Streaming')
const field = ref<RuleField>('description')
const operator = ref<RuleOperator>('contains')
const value = ref('Netflix')
const categoryId = ref<string>(fin.catDefs[2]?.id || 'subs')
const txType = ref<TxType>('expense')
const testExecuted = ref(false)

const operatorOptions = computed(() => {
  if (field.value === 'description') {
    return [
      { value: 'contains', label: 'Contém' },
      { value: 'starts_with', label: 'Começa com' },
      { value: 'equals', label: 'Igual a' }
    ]
  }
  return [
    { value: 'gt', label: 'Maior que' },
    { value: 'equals', label: 'Igual a' }
  ]
})

watch(field, (nextField) => {
  operator.value = nextField === 'description' ? 'contains' : 'gt'
})

const matchedHistory = computed(() =>
  fin.testRule(field.value, operator.value, value.value)
)

function runTest() {
  testExecuted.value = true
  ui.show(`${matchedHistory.value.length} lançamento(s) correspondem à condição informada.`)
}

function saveRule() {
  if (!value.value.trim()) {
    ui.show('Informe um valor de condição para a regra.', { tone: 'danger' })
    return
  }
  const affected = fin.createAndApplyRule({
    name: ruleName.value.trim() || `Regra ${value.value}`,
    field: field.value,
    operator: operator.value,
    value: value.value.trim(),
    categoryId: txType.value === 'expense' ? categoryId.value : null,
    type: txType.value
  })
  testExecuted.value = false
  ui.show(`Regra salva e aplicada retroativamente em ${affected} lançamento(s).`)
}

const catLabel = (id: string | null) => fin.catDefs.find((c) => c.id === id)?.name ?? '—'
</script>

<template>
  <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
    <!-- Formulário Visual SE -> ENTÃO (7 cols) -->
    <section class="card lg:col-span-7 space-y-5">
      <div>
        <div class="caption">Autocategorização Determinística</div>
        <h2 class="h2 mt-0.5">Motor de Regras SE -&gt; ENTÃO</h2>
      </div>

      <label class="block">
        <span class="caption block mb-1.5">Nome da Regra</span>
        <input v-model="ruleName" type="text" class="input" placeholder="Ex: Streaming Mensal" />
      </label>

      <div class="p-4 rounded-[18px] bg-[var(--color-surface-alt)] border border-[var(--color-hairline)] space-y-4">
        <div class="caption">Condição (SE)</div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label class="block">
            <span class="caption block mb-1">Campo</span>
            <select v-model="field" class="select !bg-[var(--color-paper)]">
              <option value="description">Descrição</option>
              <option value="amount">Valor (R$)</option>
            </select>
          </label>

          <label class="block">
            <span class="caption block mb-1">Operador</span>
            <select v-model="operator" class="select !bg-[var(--color-paper)]">
              <option v-for="op in operatorOptions" :key="op.value" :value="op.value">
                {{ op.label }}
              </option>
            </select>
          </label>

          <label class="block">
            <span class="caption block mb-1">Valor</span>
            <input
              v-model="value"
              :type="field === 'amount' ? 'number' : 'text'"
              class="input !bg-[var(--color-paper)]"
              :class="field === 'amount' ? 'num' : ''"
              placeholder="Ex: Netflix"
            />
          </label>
        </div>
      </div>

      <div class="p-4 rounded-[18px] bg-[var(--color-surface-alt)] border border-[var(--color-hairline)] space-y-4">
        <div class="caption">Ação (ENTÃO)</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label class="block">
            <span class="caption block mb-1">Tipo de Lançamento</span>
            <select v-model="txType" class="select !bg-[var(--color-paper)]">
              <option value="expense">Despesa</option>
              <option value="income">Receita</option>
              <option value="internal_transfer">Transferência Interna</option>
              <option value="investment">Investimento</option>
              <option value="split_reimbursement">Reembolso de Rateio</option>
            </select>
          </label>

          <label class="block">
            <span class="caption block mb-1">Categoria</span>
            <select
              v-model="categoryId"
              :disabled="txType !== 'expense'"
              class="select !bg-[var(--color-paper)] disabled:opacity-50"
            >
              <option v-for="c in fin.catDefs" :key="c.id" :value="c.id">
                {{ c.name }}
              </option>
            </select>
          </label>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <button class="btn btn-outline" @click="runTest">
          <FlaskConical :size="15" :stroke-width="1.75" />
          <span>Testar Regra no Histórico</span>
        </button>

        <button class="btn btn-primary" @click="saveRule">
          <Plus :size="15" :stroke-width="2" />
          <span>Salvar &amp; Aplicar Regra</span>
        </button>
      </div>

      <!-- Resultado do Teste no Histórico -->
      <div
        v-if="testExecuted || value.trim()"
        class="pt-4 border-t border-[var(--color-hairline)] space-y-2.5"
      >
        <div class="flex items-center justify-between">
          <span class="caption">Prévia de Impacto no Histórico</span>
          <span class="badge badge-solid num">{{ matchedHistory.length }} correspondência(s)</span>
        </div>
        <ul v-if="matchedHistory.length > 0" class="divide-y divide-[var(--color-hairline)] rounded-[18px] border border-[var(--color-hairline)] px-4">
          <li
            v-for="tx in matchedHistory"
            :key="tx.id"
            class="py-2.5 flex items-center justify-between gap-2 text-[13px]"
          >
            <div>
              <span class="font-medium">{{ tx.description }}</span>
              <span class="text-[var(--color-mid-gray)] ml-2 num">{{ dateBr(tx.date) }}</span>
            </div>
            <span class="num money font-medium">{{ brl(tx.amount) }}</span>
          </li>
        </ul>
        <div v-else class="text-[13px] text-[var(--color-mid-gray)]">
          Nenhuma transação existente corresponde a esta condição.
        </div>
      </div>
    </section>

    <!-- Lista de Regras Ativas (5 cols) -->
    <section class="card lg:col-span-5 space-y-4">
      <div>
        <div class="caption">Regras Persistidas ({{ fin.rules.length }})</div>
        <h2 class="h2 mt-0.5">Regras Ativas</h2>
      </div>

      <ul class="divide-y divide-[var(--color-hairline)]">
        <li
          v-for="r in fin.rules"
          :key="r.id"
          class="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
        >
          <div class="space-y-1">
            <div class="font-medium text-[var(--color-ink)]">{{ r.name }}</div>
            <div class="text-[12px] text-[var(--color-mid-gray)]">
              SE <span class="num font-medium text-[var(--color-ink-soft)]">{{ r.field }}</span>
              {{ r.operator }}
              "<span class="num font-medium text-[var(--color-ink-soft)]">{{ r.value }}</span>"
              ENTÃO
              <span class="badge badge-soft !text-[11px] ml-1">
                {{ r.type === 'expense' ? catLabel(r.categoryId) : r.type }}
              </span>
            </div>
          </div>
          <button
            class="btn btn-danger btn-sm !px-2 shrink-0"
            aria-label="Excluir regra"
            @click="fin.deleteRule(r.id)"
          >
            <Trash2 :size="13" />
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>
