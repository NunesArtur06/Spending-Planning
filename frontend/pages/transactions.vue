<script setup lang="ts">
import { Search, Download, ShieldCheck, Link2, X } from 'lucide-vue-next'
import type { Transaction, TxType } from '~/types/finance'
import { downloadXlsx } from '~/utils/exportFiles'

const fin = useFinanceStore()
const ui = useUiStore()
const { brl, dateBr } = useCurrency()

const searchQuery = ref('')
const searchInputRef = ref<HTMLInputElement | null>(null)
const selectedAccount = ref('all')
const selectedCategory = ref('all')
const typeFilter = ref<'all' | 'expense' | 'income' | 'investment' | 'internal_transfer'>('all')

const openAuditId = ref<string | null>(null)
const splitModalTx = ref<Transaction | null>(null)
const selectedExpenseForSplit = ref('')

// Atalho Cmd+K / Ctrl+K
function handleKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    searchInputRef.value?.focus()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})

const typePills = [
  { id: 'all', label: 'Todos' },
  { id: 'expense', label: 'Gastos Reais' },
  { id: 'income', label: 'Receitas' },
  { id: 'investment', label: 'Investimentos' },
  { id: 'internal_transfer', label: 'Transferências Internas' }
] as const

const typeBadges: Record<TxType, { label: string; cls: string }> = {
  expense: { label: 'Despesa', cls: 'badge-soft' },
  income: { label: 'Receita', cls: 'badge-solid' },
  internal_transfer: { label: 'Transf. Interna', cls: 'badge-outline' },
  investment: { label: 'Investimento', cls: 'badge-solid' },
  split_reimbursement: { label: 'Rateio Pix', cls: 'badge-outline' }
}

const accountName = (id: string) => fin.accounts.find((a) => a.id === id)?.bank ?? id
const categoryName = (id: string | null) => fin.catDefs.find((c) => c.id === id)?.name ?? '—'

const filteredTransactions = computed(() => {
  return fin.periodTransactions.filter((t) => {
    if (selectedAccount.value !== 'all' && t.accountId !== selectedAccount.value) return false
    if (selectedCategory.value !== 'all' && t.categoryId !== selectedCategory.value) return false
    if (typeFilter.value !== 'all') {
      if (typeFilter.value === 'expense') {
        if (t.type !== 'expense' && t.type !== 'split_reimbursement') return false
      } else if (t.type !== typeFilter.value) {
        return false
      }
    }
    if (searchQuery.value.trim()) {
      const q = searchQuery.value.trim().toLowerCase()
      const hitDesc = t.description.toLowerCase().includes(q)
      const hitFile = t.sourceFile.toLowerCase().includes(q)
      if (!hitDesc && !hitFile) return false
    }
    return true
  })
})

const expenseOptions = computed(() =>
  fin.periodTransactions.filter((t) => t.type === 'expense')
)

function extractKeyword(description: string): string {
  const words = description
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 2)
  return words.slice(0, 2).join(' ') || description
}

function onInlineCategoryChange(tx: Transaction, nextCatId: string) {
  fin.setCategory(tx.id, nextCatId)
  const term = extractKeyword(tx.description)
  const catLabel = categoryName(nextCatId)
  ui.show(`Sempre classificar "${term}" como "${catLabel}"?`, {
    duration: 9000,
    action: {
      label: 'Aplicar Regra Agora',
      fn: () => {
        const count = fin.createAndApplyRule({
          name: `${term} -> ${catLabel}`,
          field: 'description',
          operator: 'contains',
          value: term,
          categoryId: nextCatId,
          type: 'expense'
        })
        ui.show(`Regra criada e aplicada em ${count} lançamento(s) do histórico.`)
      }
    }
  })
}

function openSplitLinker(tx: Transaction) {
  splitModalTx.value = tx
  selectedExpenseForSplit.value = tx.linkedTo || expenseOptions.value[0]?.id || ''
}

function saveSplitLink() {
  if (!splitModalTx.value) return
  fin.linkSplit(splitModalTx.value.id, selectedExpenseForSplit.value)
  const linkedExp = fin.transactions.find((t) => t.id === selectedExpenseForSplit.value)
  splitModalTx.value = null
  ui.show(
    linkedExp
      ? `Rateio vinculado a "${linkedExp.description}". Gasto líquido recalculado para ${brl(fin.netAmount(linkedExp))}.`
      : 'Vínculo de rateio removido.'
  )
}

function exportExcel() {
  const header = ['Data', 'Conta', 'Descrição', 'Categoria', 'Tipo', 'Valor Bruto', 'Valor Líquido', 'Arquivo Fonte', 'Hash SHA-256']
  const rows = filteredTransactions.value.map((t) => [
    dateBr(t.date),
    accountName(t.accountId),
    t.description,
    categoryName(t.categoryId),
    typeBadges[t.type].label,
    t.amount,
    fin.netAmount(t),
    t.sourceFile,
    t.externalId
  ])
  downloadXlsx(`kronoflow-extrato-${fin.period.toLowerCase().replace(/\s+/g, '-')}.xlsx`, 'Extrato', [header, ...rows])
  ui.show('Arquivo .xlsx exportado com os filtros ativos.')
}

function linkedTitle(linkedId?: string) {
  if (!linkedId) return ''
  return fin.transactions.find((t) => t.id === linkedId)?.description ?? ''
}
</script>

<template>
  <div class="grid gap-4">
    <!-- Barra de Filtros -->
    <section class="card space-y-4">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div class="caption">Trilha Determinística · {{ filteredTransactions.length }} Lançamentos</div>
          <h1 class="h2 mt-0.5">Extrato Consolidado &amp; Audit Trail</h1>
        </div>
        <button class="btn btn-outline" @click="exportExcel">
          <Download :size="15" :stroke-width="1.75" />
          <span>Exportar Excel (.xlsx)</span>
        </button>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <label class="md:col-span-6 block">
          <span class="caption block mb-1.5">Buscar Lançamento</span>
          <div class="relative flex items-center">
            <Search :size="15" :stroke-width="1.75" class="absolute left-3.5 text-[var(--color-mid-gray)] pointer-events-none" />
            <input
              ref="searchInputRef"
              v-model="searchQuery"
              type="text"
              placeholder="Descrição, estabelecimento ou arquivo..."
              class="input !pl-9 !pr-14"
            />
            <span class="absolute right-3 badge badge-outline !text-[10px] !py-0.5 !px-2 num pointer-events-none">
              ⌘K
            </span>
          </div>
        </label>

        <label class="md:col-span-3 block">
          <span class="caption block mb-1.5">Conta</span>
          <select v-model="selectedAccount" class="select">
            <option value="all">Todas as contas</option>
            <option v-for="acc in fin.accounts" :key="acc.id" :value="acc.id">
              {{ acc.bank }}
            </option>
          </select>
        </label>

        <label class="md:col-span-3 block">
          <span class="caption block mb-1.5">Categoria</span>
          <select v-model="selectedCategory" class="select">
            <option value="all">Todas as categorias</option>
            <option v-for="c in fin.catDefs" :key="c.id" :value="c.id">
              {{ c.name }}
            </option>
          </select>
        </label>
      </div>

      <!-- Pills de filtro rápido -->
      <div class="flex flex-wrap items-center gap-2 pt-1">
        <button
          v-for="pill in typePills"
          :key="pill.id"
          class="btn btn-sm"
          :class="typeFilter === pill.id ? 'btn-primary' : 'btn-ghost'"
          @click="typeFilter = pill.id"
        >
          {{ pill.label }}
        </button>
      </div>
    </section>

    <!-- Tabela Densa de Transações -->
    <section class="card !p-0 overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead class="bg-[var(--color-surface-alt)] border-b border-[var(--color-hairline)]">
            <tr class="caption">
              <th class="px-5 py-3 font-medium">Data</th>
              <th class="px-5 py-3 font-medium">Conta</th>
              <th class="px-5 py-3 font-medium">Descrição Limpa</th>
              <th class="px-5 py-3 font-medium">Categoria</th>
              <th class="px-5 py-3 font-medium">Tipo</th>
              <th class="px-5 py-3 font-medium text-right">Valor</th>
              <th class="px-5 py-3 font-medium text-right">Auditoria</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--color-hairline)]">
            <tr
              v-for="tx in filteredTransactions"
              :key="tx.id"
              class="hover:bg-[var(--color-surface-alt)] transition-colors"
            >
              <td class="px-5 py-3.5 num text-[13px] whitespace-nowrap text-[var(--color-mid-gray)]">
                {{ dateBr(tx.date) }}
              </td>
              <td class="px-5 py-3.5 text-[13px] whitespace-nowrap font-medium">
                {{ accountName(tx.accountId) }}
              </td>
              <td class="px-5 py-3.5">
                <div class="font-medium text-[var(--color-ink)]">{{ tx.description }}</div>
                <div
                  v-if="tx.type === 'expense' && fin.reimbursed(tx.id) > 0"
                  class="text-[11px] text-[var(--color-mid-gray)] mt-0.5 num money"
                >
                  Rateio recebido: −{{ brl(fin.reimbursed(tx.id)) }} · Líquido: <strong class="text-[var(--color-ink)]">{{ brl(fin.netAmount(tx)) }}</strong>
                </div>
                <div
                  v-if="tx.type === 'split_reimbursement' && tx.linkedTo"
                  class="text-[11px] text-[var(--color-mid-gray)] mt-0.5"
                >
                  Vinculado a: {{ linkedTitle(tx.linkedTo) }}
                </div>
              </td>
              <td class="px-5 py-3.5">
                <select
                  v-if="tx.type === 'expense'"
                  :value="tx.categoryId || ''"
                  class="select !py-1.5 !text-[13px] !w-auto min-w-[140px]"
                  @change="onInlineCategoryChange(tx, ($event.target as HTMLSelectElement).value)"
                >
                  <option value="" disabled>Selecionar...</option>
                  <option v-for="c in fin.catDefs" :key="c.id" :value="c.id">
                    {{ c.name }}
                  </option>
                </select>
                <span v-else class="text-[12px] text-[var(--color-mid-gray)]">—</span>
              </td>
              <td class="px-5 py-3.5 whitespace-nowrap">
                <span class="badge" :class="typeBadges[tx.type].cls">
                  {{ typeBadges[tx.type].label }}
                </span>
              </td>
              <td class="px-5 py-3.5 text-right whitespace-nowrap">
                <div
                  class="num money font-medium"
                  :class="tx.type === 'income' || tx.type === 'split_reimbursement' ? 'text-[var(--color-ink)]' : 'text-[var(--color-ink-soft)]'"
                >
                  {{ tx.type === 'income' || tx.type === 'split_reimbursement' ? '+' : '' }}{{ brl(tx.amount) }}
                </div>
              </td>
              <td class="px-5 py-3.5 text-right whitespace-nowrap">
                <div class="inline-flex items-center justify-end gap-1.5 relative">
                  <button
                    v-if="tx.type === 'split_reimbursement' || (tx.type === 'income' && tx.description.toLowerCase().includes('pix'))"
                    class="btn btn-outline btn-sm"
                    title="Vincular Rateio a Despesa"
                    @click="openSplitLinker(tx)"
                  >
                    <Link2 :size="13" :stroke-width="1.75" />
                    <span>Rateio</span>
                  </button>

                  <button
                    class="btn btn-ghost btn-sm !px-2"
                    aria-label="Inspecionar trilha de auditoria"
                    @click="openAuditId = openAuditId === tx.id ? null : tx.id"
                  >
                    <ShieldCheck :size="15" :stroke-width="1.75" />
                  </button>

                  <!-- Popover de Auditoria -->
                  <div
                    v-if="openAuditId === tx.id"
                    class="absolute right-0 top-9 z-[150] w-72 text-left p-4 rounded-[18px] bg-[var(--color-paper)] border border-[var(--color-hairline)]"
                    style="box-shadow: var(--shadow-subtle)"
                  >
                    <div class="flex items-center justify-between mb-2">
                      <span class="caption">Trilha de Auditoria</span>
                      <button class="text-[var(--color-mid-gray)] hover:text-[var(--color-ink)]" @click="openAuditId = null">
                        <X :size="13" />
                      </button>
                    </div>
                    <dl class="space-y-1.5 text-[12px]">
                      <div class="flex justify-between gap-2">
                        <dt class="text-[var(--color-mid-gray)]">source_file</dt>
                        <dd class="num font-medium truncate">{{ tx.sourceFile }}</dd>
                      </div>
                      <div class="flex justify-between gap-2">
                        <dt class="text-[var(--color-mid-gray)]">external_id</dt>
                        <dd class="num font-medium">{{ tx.externalId }}</dd>
                      </div>
                      <div class="flex justify-between gap-2">
                        <dt class="text-[var(--color-mid-gray)]">applied_rule</dt>
                        <dd class="font-medium text-right">{{ tx.appliedRule || 'Classificação padrão' }}</dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </td>
            </tr>
            <tr v-if="filteredTransactions.length === 0">
              <td colspan="7" class="px-5 py-10 text-center text-[var(--color-mid-gray)]">
                Nenhum lançamento encontrado para os filtros selecionados.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Modal Vincular Rateio -->
    <Teleport to="body">
      <div
        v-if="splitModalTx"
        class="fixed inset-0 z-[300] bg-black/35 flex items-center justify-center p-4"
        @click.self="splitModalTx = null"
      >
        <div class="card w-full max-w-[480px] space-y-4" role="dialog" aria-modal="true">
          <div class="flex items-start justify-between">
            <div>
              <div class="caption">Reembolso de Rateio (split_reimbursement)</div>
              <h2 class="h2 mt-1">Vincular Entrada Pix</h2>
            </div>
            <button class="btn btn-ghost btn-sm !px-2" @click="splitModalTx = null">
              <X :size="16" />
            </button>
          </div>

          <div class="p-3.5 rounded-[18px] bg-[var(--color-canvas)] flex items-center justify-between">
            <span class="font-medium">{{ splitModalTx.description }}</span>
            <span class="num money font-semibold">{{ brl(splitModalTx.amount) }}</span>
          </div>

          <label class="block">
            <span class="caption block mb-1.5">Despesa Original para Abatimento</span>
            <select v-model="selectedExpenseForSplit" class="select">
              <option value="">Sem vínculo</option>
              <option v-for="exp in expenseOptions" :key="exp.id" :value="exp.id">
                {{ dateBr(exp.date) }} · {{ exp.description }} ({{ brl(exp.amount) }})
              </option>
            </select>
          </label>

          <div class="flex justify-end gap-2 pt-2">
            <button class="btn btn-outline" @click="splitModalTx = null">Cancelar</button>
            <button class="btn btn-primary" @click="saveSplitLink">Vincular &amp; Recalcular</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
