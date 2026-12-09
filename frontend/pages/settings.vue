<script setup lang="ts">
import { Plus, Trash2, Download, Upload, FileSpreadsheet, Save } from 'lucide-vue-next'
import type { Account, AccountRole, CsvPreset, FinanceBackup } from '~/types/finance'
import { downloadJson, downloadXlsx } from '~/utils/exportFiles'

const fin = useFinanceStore()
const ui = useUiStore()
const { brl, pct } = useCurrency()

const roleOptions: { value: AccountRole; label: string }[] = [
  { value: 'income_hub', label: 'income_hub (Entrada)' },
  { value: 'daily_spending', label: 'daily_spending (Giro)' },
  { value: 'credit_card', label: 'credit_card (Fatura)' },
  { value: 'savings', label: 'savings (Reserva)' }
]

// Nova conta
const newBank = ref('')
const newRole = ref<AccountRole>('daily_spending')
const newBalance = ref(0)

// Edição de preset CSV
const editingPresetFor = ref<string | null>(null)
const draftPreset = ref<CsvPreset>({
  delimiter: ';',
  dateCol: 'Data',
  descriptionCol: 'Descricao',
  amountCol: 'Valor',
  numberFormat: 'BR'
})

// Nova categoria
const newCatName = ref('')
const newCatLimit = ref(150)

// Input backup JSON
const backupInput = ref<HTMLInputElement | null>(null)

function handleAddAccount() {
  if (!newBank.value.trim()) {
    ui.show('Informe o nome do banco.', { tone: 'danger' })
    return
  }
  fin.addAccount({
    bank: newBank.value,
    role: newRole.value,
    balance: Number(newBalance.value) || 0
  })
  newBank.value = ''
  newBalance.value = 0
  ui.show('Conta bancária adicionada com sucesso.')
}

function openPresetEditor(acc: Account) {
  if (editingPresetFor.value === acc.id) {
    editingPresetFor.value = null
    return
  }
  editingPresetFor.value = acc.id
  draftPreset.value = {
    delimiter: acc.csvPreset?.delimiter ?? ';',
    dateCol: acc.csvPreset?.dateCol ?? 'Data_Mov',
    descriptionCol: acc.csvPreset?.descriptionCol ?? 'Hist_Lancamento',
    amountCol: acc.csvPreset?.amountCol ?? 'Vlr_Doc',
    numberFormat: acc.csvPreset?.numberFormat ?? 'BR'
  }
}

function savePreset(accId: string) {
  fin.setAccountCsvPreset(accId, { ...draftPreset.value })
  editingPresetFor.value = null
  ui.show('Preset de parser CSV atualizado.')
}

function handleAddCategory() {
  if (!newCatName.value.trim()) return
  fin.addCategory(newCatName.value, Number(newCatLimit.value) || 0)
  newCatName.value = ''
  newCatLimit.value = 150
  ui.show('Categoria adicionada.')
}

function handleExportJson() {
  const payload = fin.exportBackup()
  downloadJson(`kronoflow-backup-${new Date().toISOString().slice(0, 10)}.json`, payload)
  ui.show('Backup completo (.json) exportado.')
}

async function handleImportJson(files: FileList | null) {
  if (!files || files.length === 0) return
  try {
    const text = await files[0]!.text()
    const parsed = JSON.parse(text) as FinanceBackup
    fin.importBackup(parsed)
    ui.show('Estado restaurado a partir do backup JSON.')
  } catch {
    ui.show('Arquivo JSON inválido ou corrompido.', { tone: 'danger' })
  }
}

function handleExportMonthlyReport() {
  const summaryRows: (string | number)[][] = [
    ['Relatório Mensal KronoFlow', fin.period, '', '', ''],
    ['Receita Líquida', fin.income, '', '', ''],
    ['Gasto Real Consolidado', fin.realSpend, '', '', ''],
    ['Poupado / Investido', fin.saved, `Taxa: ${pct(fin.saveRate)}`, '', ''],
    ['', '', '', '', ''],
    ['Categoria', 'Teto Mensal', 'Realizado', 'Saldo Restante', 'Variância %'],
    ...fin.categories.map((c) => [
      c.name,
      c.monthlyLimit,
      c.spent,
      c.monthlyLimit - c.spent,
      c.monthlyLimit > 0 ? Number((((c.spent - c.monthlyLimit) / c.monthlyLimit) * 100).toFixed(1)) : 0
    ])
  ]
  downloadXlsx(
    `kronoflow-relatorio-${fin.period.toLowerCase().replace(/\s+/g, '-')}.xlsx`,
    'Resumo Mensal',
    summaryRows
  )
  ui.show('Relatório mensal (.xlsx) exportado.')
}
</script>

<template>
  <div class="grid gap-5">
    <!-- Seção 1: Contas Bancárias -->
    <section class="card space-y-5">
      <div>
        <div class="caption">Infraestrutura Multi-Bancos</div>
        <h1 class="h2 mt-0.5">Contas Bancárias &amp; Presets CSV</h1>
      </div>

      <div class="space-y-3">
        <div
          v-for="acc in fin.accounts"
          :key="acc.id"
          class="p-4 rounded-[18px] bg-[var(--color-surface-alt)] border border-[var(--color-hairline)] space-y-3"
        >
          <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <label class="sm:col-span-3 block">
              <span class="caption block mb-1">Banco</span>
              <input
                :value="acc.bank"
                type="text"
                class="input !bg-[var(--color-paper)]"
                @input="fin.updateAccount(acc.id, { bank: ($event.target as HTMLInputElement).value })"
              />
            </label>

            <label class="sm:col-span-4 block">
              <span class="caption block mb-1">Papel Operacional</span>
              <select
                :value="acc.role"
                class="select !bg-[var(--color-paper)]"
                @change="fin.updateAccount(acc.id, { role: ($event.target as HTMLSelectElement).value as AccountRole })"
              >
                <option v-for="r in roleOptions" :key="r.value" :value="r.value">
                  {{ r.label }}
                </option>
              </select>
            </label>

            <label class="sm:col-span-2 block">
              <span class="caption block mb-1">Saldo Inicial</span>
              <input
                :value="acc.initialBalance"
                type="number"
                step="0.01"
                class="input num !bg-[var(--color-paper)]"
                @input="fin.updateAccount(acc.id, { initialBalance: Number(($event.target as HTMLInputElement).value) || 0 })"
              />
            </label>

            <div class="sm:col-span-3 flex items-center justify-end gap-2">
              <button class="btn btn-outline btn-sm" @click="openPresetEditor(acc)">
                {{ editingPresetFor === acc.id ? 'Fechar Preset' : 'Preset CSV' }}
              </button>
              <button
                class="btn btn-danger btn-sm !px-2.5"
                :disabled="fin.accounts.length <= 1"
                aria-label="Excluir conta"
                @click="fin.deleteAccount(acc.id)"
              >
                <Trash2 :size="14" />
              </button>
            </div>
          </div>

          <!-- Editor inline de Preset CSV -->
          <div
            v-if="editingPresetFor === acc.id"
            class="pt-3 border-t border-[var(--color-hairline)] grid grid-cols-2 sm:grid-cols-6 gap-2.5 items-end"
          >
            <label class="block">
              <span class="caption block mb-1">Delimitador</span>
              <select v-model="draftPreset.delimiter" class="select !bg-[var(--color-paper)]">
                <option value=";">Ponto e vírgula (;)</option>
                <option value=",">Vírgula (,)</option>
              </select>
            </label>
            <label class="block">
              <span class="caption block mb-1">Coluna Data</span>
              <input v-model="draftPreset.dateCol" type="text" class="input num !bg-[var(--color-paper)]" />
            </label>
            <label class="block">
              <span class="caption block mb-1">Coluna Descrição</span>
              <input v-model="draftPreset.descriptionCol" type="text" class="input num !bg-[var(--color-paper)]" />
            </label>
            <label class="block">
              <span class="caption block mb-1">Coluna Valor</span>
              <input v-model="draftPreset.amountCol" type="text" class="input num !bg-[var(--color-paper)]" />
            </label>
            <label class="block">
              <span class="caption block mb-1">Formato</span>
              <select v-model="draftPreset.numberFormat" class="select !bg-[var(--color-paper)]">
                <option value="BR">BR (1.000,00)</option>
                <option value="US">US (1,000.00)</option>
              </select>
            </label>
            <button class="btn btn-primary btn-sm h-[38px]" @click="savePreset(acc.id)">
              <Save :size="13" />
              <span>Salvar</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Adicionar nova conta -->
      <div class="pt-4 border-t border-[var(--color-hairline)] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        <label class="sm:col-span-4 block">
          <span class="caption block mb-1.5">Nova Instituição</span>
          <input v-model="newBank" type="text" class="input" placeholder="Ex: Mercado Pago, XP" />
        </label>
        <label class="sm:col-span-4 block">
          <span class="caption block mb-1.5">Papel Operacional</span>
          <select v-model="newRole" class="select">
            <option v-for="r in roleOptions" :key="r.value" :value="r.value">
              {{ r.label }}
            </option>
          </select>
        </label>
        <label class="sm:col-span-2 block">
          <span class="caption block mb-1.5">Saldo Inicial</span>
          <input v-model.number="newBalance" type="number" step="0.01" class="input num" />
        </label>
        <div class="sm:col-span-2">
          <button class="btn btn-primary w-full" @click="handleAddAccount">
            <Plus :size="15" />
            <span>Adicionar</span>
          </button>
        </div>
      </div>
    </section>

    <!-- Seção 2: Categorias & Tetos Mensais -->
    <section class="card space-y-5">
      <div>
        <div class="caption">Orçamento Paramétrico</div>
        <h2 class="h2 mt-0.5">Categorias &amp; Tetos Mensais</h2>
        <p class="text-[var(--color-mid-gray)] mt-1">
          Alterações nos limites mensais atualizam instantaneamente os alertas da tabela de variância no Dashboard.
        </p>
      </div>

      <div class="divide-y divide-[var(--color-hairline)]">
        <div
          v-for="cat in fin.categories"
          :key="cat.id"
          class="py-3 flex flex-wrap items-center justify-between gap-4"
        >
          <div>
            <div class="font-medium text-[var(--color-ink)]">{{ cat.name }}</div>
            <div class="text-[12px] text-[var(--color-mid-gray)] num money">
              Realizado no período: {{ brl(cat.spent) }}
            </div>
          </div>

          <div class="flex items-center gap-3">
            <label class="flex items-center gap-2">
              <span class="caption">Teto (R$)</span>
              <input
                :value="cat.monthlyLimit"
                type="number"
                step="1"
                min="0"
                class="input num !w-32"
                @input="fin.setLimit(cat.id, Number(($event.target as HTMLInputElement).value) || 0)"
              />
            </label>
            <button
              class="btn btn-danger btn-sm !px-2.5"
              :disabled="fin.categories.length <= 1"
              aria-label="Excluir categoria"
              @click="fin.deleteCategory(cat.id)"
            >
              <Trash2 :size="14" />
            </button>
          </div>
        </div>
      </div>

      <div class="pt-4 border-t border-[var(--color-hairline)] flex flex-wrap items-end gap-3">
        <label class="flex-1 min-w-[200px] block">
          <span class="caption block mb-1.5">Nova Categoria</span>
          <input v-model="newCatName" type="text" class="input" placeholder="Ex: Saúde, Educação" />
        </label>
        <label class="w-36 block">
          <span class="caption block mb-1.5">Teto Mensal (R$)</span>
          <input v-model.number="newCatLimit" type="number" step="1" class="input num" />
        </label>
        <button class="btn btn-outline" @click="handleAddCategory">
          <Plus :size="15" />
          <span>Criar Categoria</span>
        </button>
      </div>
    </section>

    <!-- Seção 3: Portabilidade & Backup Local-First -->
    <section class="card space-y-4">
      <div>
        <div class="caption">Soberania de Dados</div>
        <h2 class="h2 mt-0.5">Portabilidade &amp; Backup Local-First</h2>
        <p class="text-[var(--color-mid-gray)] mt-1">
          Exporte todo o estado da sua carteira em JSON auditável, restaure backups ou gere relatórios consolidados em Excel.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-3 pt-1">
        <button class="btn btn-primary" @click="handleExportJson">
          <Download :size="15" :stroke-width="1.75" />
          <span>Exportar Backup Completo (.json)</span>
        </button>

        <button class="btn btn-outline" @click="backupInput?.click()">
          <Upload :size="15" :stroke-width="1.75" />
          <span>Importar Backup (.json)</span>
        </button>
        <input
          ref="backupInput"
          type="file"
          accept=".json"
          class="hidden"
          @change="handleImportJson(($event.target as HTMLInputElement).files)"
        />

        <button class="btn btn-ghost" @click="handleExportMonthlyReport">
          <FileSpreadsheet :size="15" :stroke-width="1.75" />
          <span>Exportar Relatório Mensal (.xlsx)</span>
        </button>
      </div>
    </section>
  </div>
</template>
