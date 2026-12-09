<script setup lang="ts">
import { X, Table2, Check } from 'lucide-vue-next'
import type { CsvPreset } from '~/types/finance'

const props = defineProps<{
  open: boolean
  headers: string[]
  rawRows: string[][]
  accountName: string
}>()

const emit = defineEmits<{
  close: []
  confirm: [payload: { preset: CsvPreset; savePreset: boolean }]
}>()

const dateCol = ref(props.headers[0] || 'Data_Mov')
const descriptionCol = ref(props.headers[1] || 'Hist_Lancamento')
const amountCol = ref(props.headers[2] || 'Vlr_Doc')
const numberFormat = ref<'BR' | 'US'>('BR')
const savePreset = ref(true)

watch(
  () => props.headers,
  (hdrs) => {
    if (hdrs.length > 0) {
      dateCol.value = hdrs[0] || ''
      descriptionCol.value = hdrs[1] || hdrs[0] || ''
      amountCol.value = hdrs[2] || hdrs[hdrs.length - 1] || ''
    }
  },
  { immediate: true }
)

function submit() {
  emit('confirm', {
    preset: {
      delimiter: ';',
      dateCol: dateCol.value,
      descriptionCol: descriptionCol.value,
      amountCol: amountCol.value,
      numberFormat: numberFormat.value
    },
    savePreset: savePreset.value
  })
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[300] bg-black/35 flex items-center justify-center p-4"
      @click.self="emit('close')"
    >
      <div
        v-motion
        :initial="{ opacity: 0, scale: 0.97 }"
        :enter="{ opacity: 1, scale: 1, transition: { type: 'spring', stiffness: 120, damping: 20 } }"
        class="card w-full max-w-[760px] max-h-[90dvh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Mapeador de Colunas CSV"
      >
        <div class="flex items-start justify-between gap-4 mb-5">
          <div>
            <div class="caption flex items-center gap-1.5">
              <Table2 :size="13" :stroke-width="1.75" />
              <span>Schema Desconhecido Detectado · {{ accountName }}</span>
            </div>
            <h2 class="h2 mt-1">Mapeador de Colunas CSV</h2>
            <p class="text-[var(--color-mid-gray)] mt-1">
              Associe as colunas brutas do arquivo para normalização determinística antes da conciliação.
            </p>
          </div>
          <button class="btn btn-ghost btn-sm !px-2" aria-label="Fechar modal" @click="emit('close')">
            <X :size="16" :stroke-width="1.75" />
          </button>
        </div>

        <!-- Amostra das 5 primeiras linhas brutas -->
        <div class="mb-5 rounded-[18px] border border-[var(--color-hairline)] overflow-x-auto">
          <table class="w-full text-left border-collapse text-[12px]">
            <thead class="bg-[var(--color-surface-alt)] border-b border-[var(--color-hairline)]">
              <tr class="caption">
                <th v-for="h in headers" :key="h" class="px-4 py-2.5 font-medium num">
                  {{ h }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--color-hairline)]">
              <tr v-for="(row, rIdx) in rawRows.slice(0, 5)" :key="rIdx">
                <td v-for="(cell, cIdx) in row" :key="cIdx" class="px-4 py-2 num whitespace-nowrap">
                  {{ cell }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 4 Selects com labels acima -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
          <label class="block">
            <span class="caption block mb-1.5">Coluna de Data</span>
            <select v-model="dateCol" class="select">
              <option v-for="h in headers" :key="h" :value="h">{{ h }}</option>
            </select>
          </label>

          <label class="block">
            <span class="caption block mb-1.5">Coluna de Descrição</span>
            <select v-model="descriptionCol" class="select">
              <option v-for="h in headers" :key="h" :value="h">{{ h }}</option>
            </select>
          </label>

          <label class="block">
            <span class="caption block mb-1.5">Coluna de Valor</span>
            <select v-model="amountCol" class="select">
              <option v-for="h in headers" :key="h" :value="h">{{ h }}</option>
            </select>
          </label>

          <label class="block">
            <span class="caption block mb-1.5">Formato Numérico</span>
            <select v-model="numberFormat" class="select">
              <option value="BR">BR (1.000,00)</option>
              <option value="US">US (1,000.00)</option>
            </select>
          </label>
        </div>

        <label class="flex items-center gap-3 p-3.5 rounded-[18px] bg-[var(--color-canvas)] cursor-pointer mb-6">
          <input v-model="savePreset" type="checkbox" class="w-4 h-4 accent-[#0a0a0a]" />
          <span class="text-[13px] font-medium">
            Salvar preset de mapeamento para a conta {{ accountName }}
          </span>
        </label>

        <div class="flex items-center justify-end gap-2">
          <button class="btn btn-outline" @click="emit('close')">Cancelar</button>
          <button class="btn btn-primary" @click="submit">
            <Check :size="15" :stroke-width="2" />
            <span>Aplicar Mapeamento &amp; Pré-visualizar</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
