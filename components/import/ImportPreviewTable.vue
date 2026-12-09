<script setup lang="ts">
import { CheckCircle2, ShieldAlert, ArrowLeftRight } from 'lucide-vue-next'
import type { ImportCandidate, TxType } from '~/types/finance'

const props = defineProps<{
  candidates: ImportCandidate[]
  sourceFile: string
}>()

const emit = defineEmits<{
  confirm: []
  clear: []
}>()

const fin = useFinanceStore()
const { brl, dateBr } = useCurrency()

const showHidden = ref(true)

const typeLabels: Record<TxType, string> = {
  expense: 'Despesa',
  income: 'Receita',
  internal_transfer: 'Transferência Interna',
  investment: 'Investimento',
  split_reimbursement: 'Reembolso de Rateio'
}

const newCount = computed(() => props.candidates.filter((c) => c.status === 'new').length)
const internalCount = computed(() => props.candidates.filter((c) => c.status === 'internal_transfer').length)
const duplicateCount = computed(() => props.candidates.filter((c) => c.status === 'duplicate').length)

const visibleRows = computed(() => {
  if (showHidden.value) return props.candidates
  return props.candidates.filter((c) => c.status === 'new')
})

function onTypeChange(row: ImportCandidate) {
  if (row.type !== 'expense') {
    row.categoryId = null
  } else if (!row.categoryId && fin.catDefs[0]) {
    row.categoryId = fin.catDefs[0].id
  }
  if (row.status !== 'duplicate') {
    row.status = row.type === 'internal_transfer' ? 'internal_transfer' : 'new'
  }
}
</script>

<template>
  <section class="card !p-0 overflow-hidden">
    <div class="p-5 border-b border-[var(--color-hairline)] flex flex-wrap items-center justify-between gap-4">
      <div>
        <div class="caption">Preview &amp; Conciliação · {{ sourceFile }}</div>
        <div class="flex flex-wrap items-center gap-2 mt-2">
          <span class="badge badge-solid num">
            <CheckCircle2 :size="12" :stroke-width="2" />
            {{ newCount }} Novos Lançamentos
          </span>
          <span class="badge badge-soft num">
            <ArrowLeftRight :size="12" :stroke-width="1.75" />
            {{ internalCount }} Transferências Internas Isoladas
          </span>
          <span class="badge badge-outline num" :class="duplicateCount > 0 ? '!border-[var(--color-ember)] !text-[var(--color-ember)]' : ''">
            <ShieldAlert :size="12" :stroke-width="1.75" />
            {{ duplicateCount }} Duplicata{{ duplicateCount === 1 ? '' : 's' }} Bloqueada{{ duplicateCount === 1 ? '' : 's' }} (Hash SHA-256)
          </span>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <label class="flex items-center gap-2 text-[13px] cursor-pointer select-none">
          <input v-model="showHidden" type="checkbox" class="w-4 h-4 accent-[#0a0a0a]" />
          <span>Mostrar isolados/duplicatas</span>
        </label>
        <button class="btn btn-outline btn-sm" @click="emit('clear')">Descartar</button>
        <button class="btn btn-primary" :disabled="newCount + internalCount === 0" @click="emit('confirm')">
          Confirmar Importação
        </button>
      </div>
    </div>

    <div class="overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead class="bg-[var(--color-surface-alt)] border-b border-[var(--color-hairline)]">
          <tr class="caption">
            <th class="px-5 py-3 font-medium">Data</th>
            <th class="px-5 py-3 font-medium">Descrição</th>
            <th class="px-5 py-3 font-medium">Categoria</th>
            <th class="px-5 py-3 font-medium">Tipo</th>
            <th class="px-5 py-3 font-medium text-right">Valor</th>
            <th class="px-5 py-3 font-medium text-right">Status / Hash</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--color-hairline)]">
          <tr
            v-for="row in visibleRows"
            :key="row.tempId"
            :class="row.status === 'duplicate' ? 'opacity-50 bg-[var(--color-surface-alt)]' : ''"
          >
            <td class="px-5 py-3 num whitespace-nowrap text-[13px]">{{ dateBr(row.date) }}</td>
            <td class="px-5 py-3">
              <div class="font-medium text-[var(--color-ink)]">{{ row.description }}</div>
              <div v-if="row.appliedRule" class="text-[11px] text-[var(--color-mid-gray)]">
                {{ row.appliedRule }}
              </div>
            </td>
            <td class="px-5 py-3">
              <select
                v-if="row.type === 'expense' && row.status !== 'duplicate'"
                v-model="row.categoryId"
                class="select !py-1.5 !text-[13px] !w-auto min-w-[140px]"
              >
                <option v-for="c in fin.catDefs" :key="c.id" :value="c.id">
                  {{ c.name }}
                </option>
              </select>
              <span v-else class="text-[12px] text-[var(--color-mid-gray)]">—</span>
            </td>
            <td class="px-5 py-3">
              <select
                v-model="row.type"
                :disabled="row.status === 'duplicate'"
                class="select !py-1.5 !text-[13px] !w-auto min-w-[175px]"
                @change="onTypeChange(row)"
              >
                <option v-for="(label, key) in typeLabels" :key="key" :value="key">
                  {{ label }}
                </option>
              </select>
            </td>
            <td class="px-5 py-3 text-right num money font-medium whitespace-nowrap">
              {{ brl(row.amount) }}
            </td>
            <td class="px-5 py-3 text-right whitespace-nowrap">
              <span
                v-if="row.status === 'duplicate'"
                class="badge badge-danger num"
                :title="row.externalId"
              >
                Duplicata · {{ row.externalId.slice(0, 13) }}
              </span>
              <span
                v-else-if="row.status === 'internal_transfer'"
                class="badge badge-soft"
              >
                Isolada (Transf.)
              </span>
              <span v-else class="badge badge-solid">Novo</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
