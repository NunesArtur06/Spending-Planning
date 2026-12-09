<script setup lang="ts">
import { Upload, FileSpreadsheet, FileCode2, Sparkles } from 'lucide-vue-next'
import type { CsvPreset, ImportCandidate } from '~/types/finance'

const fin = useFinanceStore()
const ui = useUiStore()
const router = useRouter()

const selectedAccountId = ref(fin.accounts[2]?.id || fin.accounts[0]?.id || 'nu-cc')
const isDragging = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const currentFile = ref('')
const candidates = ref<ImportCandidate[]>([])

// Modal de CSV desconhecido
const mapperOpen = ref(false)
const unknownHeaders = ref<string[]>([])
const unknownRows = ref<string[][]>([])
const unknownRawFilename = ref('extrato_generico.csv')

const selectedAccount = computed(() =>
  fin.accounts.find((a) => a.id === selectedAccountId.value) ?? fin.accounts[0]
)

function simulateNubank() {
  selectedAccountId.value = 'nu-cc'
  currentFile.value = 'nubank_dez_lote2.csv'
  const existingTx = fin.transactions.find((t) => t.id === 't3')
  const raw = [
    { date: '2026-12-08', description: 'Mercado Pão de Açúcar Express', amount: 64.5, suggestedCategory: 'food' },
    { date: '2026-12-08', description: 'Uber Eats Almoço', amount: 38.9, suggestedCategory: 'food' },
    { date: '2026-12-08', description: 'Amazon Prime Video', amount: 19.9, suggestedCategory: 'subs' },
    { date: '2026-12-08', description: 'Farmácia Drogasil', amount: 42.0, suggestedCategory: 'food' },
    { date: '2026-12-09', description: '99Pop Corrida Centro', amount: 24.5, suggestedCategory: 'transport' },
    { date: '2026-12-09', description: 'Cafeteria Grão Fino', amount: 18.0, suggestedCategory: 'food' },
    { date: '2026-12-09', description: 'Steam Jogos Indie', amount: 49.9, suggestedCategory: 'leisure' },
    { date: '2026-12-09', description: 'iCloud+ 200GB', amount: 14.9, suggestedCategory: 'subs' },
    { date: '2026-12-09', description: 'Pagamento Fatura Nubank (Mesma Titularidade)', amount: 101.0, suggestedType: 'internal_transfer' as const },
    { date: '2026-12-09', description: 'Transferência Caixinha Reserva', amount: 150.0, suggestedType: 'internal_transfer' as const },
    {
      date: existingTx?.date || '2026-12-04',
      description: existingTx?.description || 'Uber Viagem',
      amount: existingTx?.amount || 58.9,
      suggestedCategory: 'transport',
      externalId: existingTx?.externalId
    }
  ]
  candidates.value = fin.buildImportCandidates(raw, selectedAccountId.value)
}

function simulateBrb() {
  selectedAccountId.value = 'brb'
  currentFile.value = 'brb_dez_movimentos.ofx'
  const existingSalary = fin.transactions.find((t) => t.id === 't10')
  const raw = [
    { date: '2026-12-08', description: 'Tarifa Pacote Zero', amount: 0.01, suggestedCategory: 'subs' },
    { date: '2026-12-08', description: 'Reembolso Vale Alimentação', amount: 185.0, suggestedType: 'income' as const },
    { date: '2026-12-09', description: 'Transf. Mesma Titularidade BB', amount: 120.0, suggestedType: 'internal_transfer' as const },
    {
      date: existingSalary?.date || '2026-12-01',
      description: existingSalary?.description || 'Salário Empresa',
      amount: existingSalary?.amount || 1521.0,
      suggestedType: 'income' as const,
      externalId: existingSalary?.externalId
    }
  ]
  candidates.value = fin.buildImportCandidates(raw, selectedAccountId.value)
}

function simulateUnknownCsv() {
  unknownRawFilename.value = 'banco_regional_export.csv'
  unknownHeaders.value = ['Data_Mov', 'Hist_Lancamento', 'Vlr_Doc']
  unknownRows.value = [
    ['08/12/2026', 'SUPERMERCADO MODELO LTDA', '-112,40'],
    ['08/12/2026', 'UBER *TRIP HELP.UBER.COM', '-29,90'],
    ['09/12/2026', 'TRANSF PIX MESMA TITULARIDADE', '-200,00'],
    ['09/12/2026', 'SPOTIFY BRASIL', '-21,90'],
    ['09/12/2026', 'PADARIA CENTRAL', '-16,50']
  ]
  mapperOpen.value = true
}

function normalizeDate(val: string): string {
  const clean = val.trim()
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(clean)) {
    const [d, m, y] = clean.split('/')
    return `${y}-${m}-${d}`
  }
  return clean || '2026-12-09'
}

function parseAmount(val: string, fmt: 'BR' | 'US'): number {
  const clean = val.trim().replace(/[^\d.,-]/g, '')
  if (fmt === 'BR') {
    return Number(clean.replace(/\./g, '').replace(',', '.')) || 0
  }
  return Number(clean.replace(/,/g, '')) || 0
}

function applyCsvMapping(payload: { preset: CsvPreset; savePreset: boolean }) {
  const { preset, savePreset } = payload
  if (savePreset && selectedAccount.value) {
    fin.setAccountCsvPreset(selectedAccount.value.id, preset)
  }
  const dIdx = unknownHeaders.value.indexOf(preset.dateCol)
  const descIdx = unknownHeaders.value.indexOf(preset.descriptionCol)
  const amtIdx = unknownHeaders.value.indexOf(preset.amountCol)

  const parsed = unknownRows.value
    .filter((r) => r.length >= 2)
    .map((r) => {
      const amt = parseAmount(r[amtIdx] || '0', preset.numberFormat)
      return {
        date: normalizeDate(r[dIdx] || ''),
        description: (r[descIdx] || 'Lançamento CSV').trim(),
        amount: amt,
        suggestedType: amt > 0 ? ('income' as const) : ('expense' as const)
      }
    })

  currentFile.value = unknownRawFilename.value
  candidates.value = fin.buildImportCandidates(parsed, selectedAccountId.value)
  mapperOpen.value = false
  ui.show(
    savePreset
      ? `Mapeamento aplicado e preset salvo para ${selectedAccount.value?.bank}.`
      : 'Mapeamento aplicado com sucesso.'
  )
}

async function handleFiles(files: FileList | null) {
  if (!files || files.length === 0) return
  const file = files[0]!
  const text = await file.text()
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  if (lines.length < 2) {
    ui.show('Arquivo vazio ou sem linhas suficientes para conciliação.', { tone: 'danger' })
    return
  }

  const sep = lines[0]!.includes(';') ? ';' : ','
  const headers = lines[0]!.split(sep).map((h) => h.replace(/^"|"$/g, '').trim())
  const rows = lines.slice(1).map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, '').trim()))

  unknownRawFilename.value = file.name
  unknownHeaders.value = headers
  unknownRows.value = rows
  mapperOpen.value = true
}

function onDrop(e: DragEvent) {
  isDragging.value = false
  handleFiles(e.dataTransfer?.files ?? null)
}

function confirmImport() {
  const inserted = fin.commitImport(candidates.value, selectedAccountId.value, currentFile.value)
  candidates.value = []
  ui.show(`${inserted} lançamentos conciliados e importados para ${selectedAccount.value?.bank}.`, {
    action: {
      label: 'Ver Dashboard',
      fn: () => router.push('/')
    }
  })
}
</script>

<template>
  <div class="grid gap-5">
    <section class="card">
      <div class="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <div class="caption">Pipeline Determinístico SHA-256</div>
          <h1 class="h2 mt-1">Importação &amp; Conciliação de Extratos</h1>
          <p class="text-[var(--color-mid-gray)] mt-1">
            Carregue extratos `.csv` ou `.ofx` para deduplicação automática, isolamento de transferências internas e autocategorização.
          </p>
        </div>

        <label class="block min-w-[240px]">
          <span class="caption block mb-1.5">Conta Destino</span>
          <select v-model="selectedAccountId" class="select">
            <option v-for="acc in fin.accounts" :key="acc.id" :value="acc.id">
              {{ acc.bank }} ({{ acc.role }})
            </option>
          </select>
        </label>
      </div>

      <!-- Dropzone -->
      <div
        class="rounded-[24px] border-2 border-dashed p-8 text-center transition-colors cursor-pointer bg-[var(--color-paper)]"
        :class="
          isDragging
            ? 'border-[var(--color-ink)] bg-[var(--color-surface-alt)]'
            : 'border-[var(--color-hairline)] hover:border-[var(--color-mid-gray)]'
        "
        @dragover.prevent="isDragging = true"
        @dragleave.prevent="isDragging = false"
        @drop.prevent="onDrop"
        @click="fileInput?.click()"
      >
        <input
          ref="fileInput"
          type="file"
          accept=".csv,.ofx,.txt"
          multiple
          class="hidden"
          @change="handleFiles(($event.target as HTMLInputElement).files)"
        />
        <div class="mx-auto w-11 h-11 rounded-[18px] bg-[var(--color-canvas)] flex items-center justify-center mb-3">
          <Upload :size="20" :stroke-width="1.75" class="text-[var(--color-ink)]" />
        </div>
        <div class="font-medium text-[var(--color-ink)]">
          Arraste arquivos .csv ou .ofx aqui, ou clique para selecionar
        </div>
        <div class="text-[12px] text-[var(--color-mid-gray)] mt-1">
          Processamento 100% local-first com hash SHA-256 anti-duplicata.
        </div>
      </div>

      <!-- 3 Botões de Simulação Rápida -->
      <div class="mt-4 pt-4 border-t border-[var(--color-hairline)] flex flex-wrap items-center gap-2">
        <span class="caption mr-2">Testar Fluxo Instantâneo:</span>
        <button class="btn btn-outline btn-sm" @click="simulateNubank">
          <Sparkles :size="13" :stroke-width="1.75" />
          <span>Simular Extrato Nubank (Reconhecido)</span>
        </button>
        <button class="btn btn-outline btn-sm" @click="simulateBrb">
          <FileCode2 :size="13" :stroke-width="1.75" />
          <span>Simular Extrato BRB (Reconhecido)</span>
        </button>
        <button class="btn btn-ghost btn-sm" @click="simulateUnknownCsv">
          <FileSpreadsheet :size="13" :stroke-width="1.75" />
          <span>Simular CSV Desconhecido (Abre Mapeador)</span>
        </button>
      </div>
    </section>

    <!-- Painel de Preview & Conciliação -->
    <ImportPreviewTable
      v-if="candidates.length > 0"
      :candidates="candidates"
      :source-file="currentFile"
      @confirm="confirmImport"
      @clear="candidates = []"
    />

    <!-- Modal Mapeador de CSV Desconhecido -->
    <ImportCsvColumnMapperModal
      :open="mapperOpen"
      :headers="unknownHeaders"
      :raw-rows="unknownRows"
      :account-name="selectedAccount?.bank || 'Conta'"
      @close="mapperOpen = false"
      @confirm="applyCsvMapping"
    />
  </div>
</template>
