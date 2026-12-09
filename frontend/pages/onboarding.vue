<script setup lang="ts">
import { ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Check, Plus, Trash2, Shield } from 'lucide-vue-next'
import type { AccountRole, CurrencyCode, Slice } from '~/types/finance'

definePageMeta({ layout: false })

const fin = useFinanceStore()
const ui = useUiStore()
const router = useRouter()

const step = ref<1 | 2 | 3>(1)

// Passo 1
const fullName = ref(fin.profile.fullName)
const partialCpf = ref(fin.profile.partialCpf)
const currency = ref<CurrencyCode>(fin.profile.currency)
const privacyDefault = ref(fin.profile.privacyDefault)

// Passo 2
const draftAccounts = ref(
  fin.accounts.map((a) => ({
    id: a.id,
    bank: a.bank,
    role: a.role as AccountRole,
    balance: a.balance
  }))
)

const newAccBank = ref('')
const newAccRole = ref<AccountRole>('daily_spending')
const newAccBalance = ref(0)

// Passo 3
const draftSlices = ref<Slice[]>(fin.slices.map((s) => ({ ...s })))

const roleNames: Record<AccountRole, string> = {
  income_hub: 'Hub de Entrada (income_hub)',
  daily_spending: 'Giro Diário (daily_spending)',
  credit_card: 'Cartão de Crédito (credit_card)',
  savings: 'Reserva / Investimento (savings)'
}

const stepsMeta = [
  { id: 1, title: 'Identidade & Conciliação', desc: 'Titularidade para deduplicação automática' },
  { id: 2, title: 'Contas Bancárias & Papéis', desc: 'Estrutura multi-bancos e saldos iniciais' },
  { id: 3, title: 'Cascata do Roteador de Salário', desc: 'Ordem determinística de fatiamento' }
] as const

function addDraftAccount() {
  if (!newAccBank.value.trim()) return
  draftAccounts.value.push({
    id: `acc-${Date.now()}`,
    bank: newAccBank.value.trim(),
    role: newAccRole.value,
    balance: Number(newAccBalance.value) || 0
  })
  newAccBank.value = ''
  newAccBalance.value = 0
}

function removeDraftAccount(id: string) {
  if (draftAccounts.value.length <= 1) return
  draftAccounts.value = draftAccounts.value.filter((a) => a.id !== id)
}

function moveSlice(index: number, dir: -1 | 1) {
  const target = index + dir
  if (target < 0 || target >= draftSlices.value.length) return
  const arr = [...draftSlices.value]
  const [item] = arr.splice(index, 1)
  if (item) {
    arr.splice(target, 0, item)
    draftSlices.value = arr
  }
}

function addDraftSlice() {
  draftSlices.value.push({
    id: `s-${Date.now()}`,
    label: 'Nova Fatia',
    kind: 'fixed',
    value: 100,
    from: draftAccounts.value[0]?.bank || 'BRB',
    to: draftAccounts.value[1]?.bank || 'Reserva',
    unconditional: false
  })
}

function removeDraftSlice(id: string) {
  if (draftSlices.value.length <= 1) return
  draftSlices.value = draftSlices.value.filter((s) => s.id !== id)
}

const sliceValidationError = computed(() => {
  if (draftSlices.value.length === 0) return 'Cadastre ao menos uma fatia de roteamento.'
  const remainderIdx = draftSlices.value.findIndex((s) => s.kind === 'remainder')
  if (remainderIdx !== -1 && remainderIdx !== draftSlices.value.length - 1) {
    return 'A fatia "Restante (%)" deve ficar na última posição da cascata.'
  }
  return ''
})

function finishOnboarding() {
  if (sliceValidationError.value) return
  fin.updateProfile({
    fullName: fullName.value.trim() || 'Titular KronoFlow',
    partialCpf: partialCpf.value.trim() || '***.000.000-**',
    currency: currency.value,
    privacyDefault: privacyDefault.value,
    onboardingCompleted: true
  })

  // Sincroniza contas preservando sparklines existentes quando id coincidir
  fin.accounts = draftAccounts.value.map((d) => {
    const prev = fin.accounts.find((a) => a.id === d.id)
    return {
      id: d.id,
      bank: d.bank,
      role: d.role,
      balance: Number(d.balance) || 0,
      initialBalance: Number(d.balance) || 0,
      csvPreset: prev?.csvPreset,
      sparkline: prev?.sparkline ?? [0, Number(d.balance) || 0]
    }
  })

  fin.setSlices(draftSlices.value)
  ui.show('Perfil POST /api/v1/profile salvo com sucesso.')
  router.push('/')
}
</script>

<template>
  <div class="min-h-[100dvh] grid grid-cols-1 lg:grid-cols-12 bg-[var(--color-canvas)]">
    <!-- Painel Esquerdo (5 cols) -->
    <aside
      class="lg:col-span-5 bg-[var(--color-surface-alt)] border-b lg:border-b-0 lg:border-r border-[var(--color-hairline)] p-8 lg:p-10 flex flex-col justify-between gap-8"
    >
      <div>
        <div class="flex items-center justify-between gap-2 mb-8">
          <div class="flex items-center gap-2">
            <span class="text-[20px] font-semibold tracking-[-0.025em]">KronoFlow</span>
            <span class="badge badge-solid num !text-[10px]">LOCAL-FIRST</span>
          </div>
          <NuxtLink to="/" class="btn btn-outline btn-sm">
            Voltar ao Dashboard
          </NuxtLink>
        </div>

        <div class="caption">Metodologia Ativa</div>
        <h1 class="h1 mt-1">Active Paycheck Routing</h1>
        <p class="mt-3 text-[var(--color-mid-gray)] leading-relaxed">
          Em vez de apenas registrar o passado, o KronoFlow roteia cada real do seu salário no momento
          em que ele entra no banco principal, isolando transferências entre contas de mesma titularidade
          para revelar o seu gasto real.
        </p>

        <!-- Indicador visual dos 3 passos -->
        <ol class="mt-8 space-y-4">
          <li
            v-for="s in stepsMeta"
            :key="s.id"
            class="flex items-start gap-3 cursor-pointer"
            @click="step = s.id"
          >
            <span
              class="w-7 h-7 rounded-[18px] flex items-center justify-center text-[12px] num font-medium shrink-0 border transition-colors"
              :class="
                step === s.id
                  ? 'bg-[var(--color-ink)] text-[#fafafa] border-[var(--color-ink)]'
                  : step > s.id
                    ? 'bg-[var(--color-canvas)] text-[var(--color-ink)] border-[var(--color-hairline)]'
                    : 'bg-transparent text-[var(--color-mid-gray)] border-[var(--color-hairline)]'
              "
            >
              <Check v-if="step > s.id" :size="14" :stroke-width="2" />
              <span v-else>{{ s.id }}</span>
            </span>
            <div>
              <div
                class="font-medium text-[14px]"
                :class="step === s.id ? 'text-[var(--color-ink)]' : 'text-[var(--color-mid-gray)]'"
              >
                {{ s.title }}
              </div>
              <div class="text-[12px] text-[var(--color-mid-gray)]">{{ s.desc }}</div>
            </div>
          </li>
        </ol>
      </div>

      <!-- Resumo dinâmico -->
      <div class="p-4 rounded-[24px] bg-[var(--color-paper)] border border-[var(--color-hairline)] space-y-2.5">
        <div class="flex items-center gap-2 caption">
          <Shield :size="13" :stroke-width="1.75" />
          <span>Resumo da Configuração</span>
        </div>
        <div class="text-[13px] flex justify-between gap-2">
          <span class="text-[var(--color-mid-gray)]">Titular</span>
          <span class="font-medium">{{ fullName || '—' }} ({{ currency }})</span>
        </div>
        <div class="text-[13px] flex justify-between gap-2">
          <span class="text-[var(--color-mid-gray)]">CPF Deduplicação</span>
          <span class="num">{{ partialCpf || '—' }}</span>
        </div>
        <div class="text-[13px] flex justify-between gap-2">
          <span class="text-[var(--color-mid-gray)]">Contas Mapeadas</span>
          <span class="num font-medium">{{ draftAccounts.length }} contas</span>
        </div>
        <div class="text-[13px] flex justify-between gap-2">
          <span class="text-[var(--color-mid-gray)]">Fatias na Cascata</span>
          <span class="num font-medium">{{ draftSlices.length }} etapas</span>
        </div>
      </div>
    </aside>

    <!-- Painel Direito (7 cols) -->
    <main class="lg:col-span-7 p-6 lg:p-12 flex items-center justify-center">
      <div class="card w-full max-w-[680px]">
        <!-- Passo 1 -->
        <div v-if="step === 1" class="space-y-5">
          <div>
            <div class="caption">Etapa 1 de 3</div>
            <h2 class="h2 mt-1">Identidade &amp; Conciliação</h2>
            <p class="text-[var(--color-mid-gray)] mt-1">
              O CPF parcial permite detectar transferências Pix entre contas da sua própria titularidade e isolá-las do gasto real.
            </p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label class="block sm:col-span-2">
              <span class="caption block mb-1.5">Nome Completo</span>
              <input v-model="fullName" type="text" class="input" placeholder="Ex: Artur Silva" />
            </label>

            <label class="block">
              <span class="caption block mb-1.5">CPF Parcial (Deduplicação)</span>
              <input v-model="partialCpf" type="text" class="input num" placeholder="***.456.789-**" />
            </label>

            <label class="block">
              <span class="caption block mb-1.5">Moeda Base</span>
              <select v-model="currency" class="select">
                <option value="BRL">BRL — Real Brasileiro (R$)</option>
                <option value="USD">USD — Dólar Americano ($)</option>
                <option value="EUR">EUR — Euro (€)</option>
              </select>
            </label>
          </div>

          <label class="flex items-center justify-between gap-4 p-4 rounded-[18px] bg-[var(--color-canvas)] cursor-pointer">
            <div>
              <div class="font-medium text-[var(--color-ink)]">Iniciar em Modo Privacidade</div>
              <div class="text-[12px] text-[var(--color-mid-gray)]">
                Aplica desfoque automático em todos os valores monetários ao abrir o painel.
              </div>
            </div>
            <input v-model="privacyDefault" type="checkbox" class="w-4 h-4 accent-[#0a0a0a]" />
          </label>
        </div>

        <!-- Passo 2 -->
        <div v-if="step === 2" class="space-y-5">
          <div>
            <div class="caption">Etapa 2 de 3</div>
            <h2 class="h2 mt-1">Contas Bancárias &amp; Papéis</h2>
            <p class="text-[var(--color-mid-gray)] mt-1">
              Defina o papel operacional de cada instituição para o cálculo correto do Ritmo Diário e Reserva.
            </p>
          </div>

          <div class="space-y-2.5">
            <div
              v-for="acc in draftAccounts"
              :key="acc.id"
              class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end p-3 rounded-[18px] bg-[var(--color-surface-alt)] border border-[var(--color-hairline)]"
            >
              <label class="sm:col-span-4 block">
                <span class="caption block mb-1">Banco / Instituição</span>
                <input v-model="acc.bank" type="text" class="input !bg-[var(--color-paper)]" />
              </label>
              <label class="sm:col-span-4 block">
                <span class="caption block mb-1">Papel Operacional</span>
                <select v-model="acc.role" class="select !bg-[var(--color-paper)]">
                  <option v-for="(label, key) in roleNames" :key="key" :value="key">
                    {{ label }}
                  </option>
                </select>
              </label>
              <label class="sm:col-span-3 block">
                <span class="caption block mb-1">Saldo Inicial</span>
                <input v-model.number="acc.balance" type="number" step="0.01" class="input num !bg-[var(--color-paper)]" />
              </label>
              <div class="sm:col-span-1 flex justify-end">
                <button
                  class="btn btn-danger btn-sm !px-2"
                  :disabled="draftAccounts.length <= 1"
                  aria-label="Remover conta"
                  @click="removeDraftAccount(acc.id)"
                >
                  <Trash2 :size="14" :stroke-width="1.75" />
                </button>
              </div>
            </div>
          </div>

          <div class="pt-3 border-t border-[var(--color-hairline)] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <label class="sm:col-span-4 block">
              <span class="caption block mb-1">Nova Conta</span>
              <input v-model="newAccBank" type="text" class="input" placeholder="Ex: Inter, Itaú" />
            </label>
            <label class="sm:col-span-4 block">
              <span class="caption block mb-1">Papel</span>
              <select v-model="newAccRole" class="select">
                <option v-for="(label, key) in roleNames" :key="key" :value="key">
                  {{ label }}
                </option>
              </select>
            </label>
            <label class="sm:col-span-2 block">
              <span class="caption block mb-1">Saldo</span>
              <input v-model.number="newAccBalance" type="number" step="0.01" class="input num" />
            </label>
            <div class="sm:col-span-2">
              <button class="btn btn-outline w-full" @click="addDraftAccount">
                <Plus :size="14" :stroke-width="2" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Passo 3 -->
        <div v-if="step === 3" class="space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div class="caption">Etapa 3 de 3</div>
              <h2 class="h2 mt-1">Cascata do Roteador de Salário</h2>
              <p class="text-[var(--color-mid-gray)] mt-1">
                Configure a ordem exata em que seu salário é fatiado ao cair no hub de entrada.
              </p>
            </div>
            <button class="btn btn-outline btn-sm" @click="addDraftSlice">
              <Plus :size="14" :stroke-width="2" />
              <span>Adicionar Fatia</span>
            </button>
          </div>

          <div class="space-y-2.5">
            <div
              v-for="(s, idx) in draftSlices"
              :key="s.id"
              class="p-3 rounded-[18px] bg-[var(--color-surface-alt)] border border-[var(--color-hairline)] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
            >
              <div class="sm:col-span-1 flex sm:flex-col items-center gap-1">
                <button
                  class="btn btn-ghost btn-sm !h-6 !px-1.5"
                  :disabled="idx === 0"
                  aria-label="Mover para cima"
                  @click="moveSlice(idx, -1)"
                >
                  <ArrowUp :size="12" />
                </button>
                <span class="num text-[11px] text-[var(--color-mid-gray)]">{{ idx + 1 }}º</span>
                <button
                  class="btn btn-ghost btn-sm !h-6 !px-1.5"
                  :disabled="idx === draftSlices.length - 1"
                  aria-label="Mover para baixo"
                  @click="moveSlice(idx, 1)"
                >
                  <ArrowDown :size="12" />
                </button>
              </div>

              <label class="sm:col-span-4 block">
                <span class="caption block mb-1">Descrição da Fatia</span>
                <input v-model="s.label" type="text" class="input !bg-[var(--color-paper)]" />
              </label>

              <label class="sm:col-span-3 block">
                <span class="caption block mb-1">Regra</span>
                <select v-model="s.kind" class="select !bg-[var(--color-paper)]">
                  <option value="percent">Percentual (%)</option>
                  <option value="fixed">Valor Fixo (R$)</option>
                  <option value="remainder">Restante (%)</option>
                </select>
              </label>

              <label class="sm:col-span-3 block">
                <span class="caption block mb-1">Valor</span>
                <input v-model.number="s.value" type="number" step="0.01" class="input num !bg-[var(--color-paper)]" />
              </label>

              <div class="sm:col-span-1 flex justify-end">
                <button
                  class="btn btn-danger btn-sm !px-2"
                  :disabled="draftSlices.length <= 1"
                  aria-label="Remover fatia"
                  @click="removeDraftSlice(s.id)"
                >
                  <Trash2 :size="14" />
                </button>
              </div>
            </div>
          </div>

          <div
            v-if="sliceValidationError"
            class="p-3 rounded-[18px] border border-[var(--color-ember)] text-[var(--color-ember)] text-[13px]"
          >
            {{ sliceValidationError }}
          </div>
        </div>

        <!-- Rodapé de Navegação do Wizard -->
        <div class="mt-8 pt-5 border-t border-[var(--color-hairline)] flex items-center justify-between gap-3">
          <button
            v-if="step > 1"
            class="btn btn-outline"
            @click="step = (step - 1) as 1 | 2 | 3"
          >
            <ArrowLeft :size="15" :stroke-width="1.75" />
            <span>Anterior</span>
          </button>
          <div v-else />

          <button
            v-if="step < 3"
            class="btn btn-primary"
            @click="step = (step + 1) as 1 | 2 | 3"
          >
            <span>Próximo Passo</span>
            <ArrowRight :size="15" :stroke-width="1.75" />
          </button>

          <button
            v-else
            class="btn btn-primary"
            :disabled="Boolean(sliceValidationError)"
            @click="finishOnboarding"
          >
            <Check :size="15" :stroke-width="2" />
            <span>Concluir &amp; Ir para Dashboard</span>
          </button>
        </div>
      </div>
    </main>
  </div>
</template>
