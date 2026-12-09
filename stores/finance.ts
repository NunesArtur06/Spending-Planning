import { defineStore } from 'pinia'
import type {
  Account,
  AccountRole,
  Category,
  CategoryDef,
  ChecklistItem,
  CsvPreset,
  FinanceBackup,
  Goal,
  ImportCandidate,
  Rule,
  RuleField,
  RuleOperator,
  Slice,
  Transaction,
  TxType,
  UserProfile
} from '~/types/finance'

const round = (n: number) => Math.round(n * 100) / 100

export const PERIOD_OPTIONS = ['Dezembro 2026', 'Novembro 2026', 'Outubro 2026'] as const

export function makeHash(seed: string): string {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const part1 = (h >>> 0).toString(16).padStart(8, '0')
  const part2 = ((h ^ 0x9e3779b1) >>> 0).toString(16).padStart(4, '0')
  return `sha256:${part1}…${part2}`
}

export const useFinanceStore = defineStore('finance', () => {
  const profile = ref<UserProfile>({
    fullName: 'Artur Silva',
    partialCpf: '***.456.789-**',
    currency: 'BRL',
    privacyDefault: false,
    onboardingCompleted: true
  })

  const privacy = ref(false)
  const period = ref<string>('Dezembro 2026')
  const incomeByPeriod = ref<Record<string, number>>({
    'Dezembro 2026': 1521.0,
    'Novembro 2026': 1460.0,
    'Outubro 2026': 1460.0
  })

  const accounts = ref<Account[]>([
    {
      id: 'brb',
      bank: 'BRB',
      role: 'income_hub',
      balance: 0,
      initialBalance: 0,
      csvPreset: {
        delimiter: ';',
        dateCol: 'Data_Mov',
        descriptionCol: 'Hist_Lancamento',
        amountCol: 'Vlr_Doc',
        numberFormat: 'BR'
      },
      sparkline: [0, 1521, 900, 320, 150, 0, 0]
    },
    {
      id: 'bb',
      bank: 'Banco do Brasil',
      role: 'daily_spending',
      balance: 128.8,
      initialBalance: 128.8,
      csvPreset: {
        delimiter: ',',
        dateCol: 'Data',
        descriptionCol: 'Historico',
        amountCol: 'Valor',
        numberFormat: 'BR'
      },
      sparkline: [470, 398, 326, 250, 210, 178, 128.8]
    },
    {
      id: 'nu-cc',
      bank: 'Nubank Cartão',
      role: 'credit_card',
      balance: -101.0,
      initialBalance: -101.0,
      csvPreset: {
        delimiter: ',',
        dateCol: 'date',
        descriptionCol: 'title',
        amountCol: 'amount',
        numberFormat: 'US'
      },
      sparkline: [-22, -58, -80, -138.9, -228.9, -275, -101]
    },
    {
      id: 'nu-rs',
      bank: 'Nubank Caixinha',
      role: 'savings',
      balance: 1187.01,
      initialBalance: 389.11,
      csvPreset: {
        delimiter: ',',
        dateCol: 'date',
        descriptionCol: 'title',
        amountCol: 'amount',
        numberFormat: 'US'
      },
      sparkline: [389.11, 520, 680, 810, 950, 1080, 1187.01]
    }
  ])

  const catDefs = ref<CategoryDef[]>([
    { id: 'food', name: 'Alimentação', monthlyLimit: 250 },
    { id: 'transport', name: 'Transporte', monthlyLimit: 100 },
    { id: 'subs', name: 'Assinaturas', monthlyLimit: 60 },
    { id: 'leisure', name: 'Lazer', monthlyLimit: 120 }
  ])

  const mk = (
    n: number,
    date: string,
    accountId: string,
    description: string,
    type: TxType,
    amount: number,
    categoryId: string | null,
    sourceFile: string,
    periodName: string,
    extra: Partial<Transaction> = {}
  ): Transaction => ({
    id: `t${n}`,
    date,
    accountId,
    description,
    type,
    amount,
    categoryId,
    sourceFile,
    period: periodName,
    externalId: makeHash(`${date}|${accountId}|${description}|${amount}|${n}`),
    ...extra
  })

  const transactions = ref<Transaction[]>([
    // Dezembro 2026
    mk(1, '2026-12-02', 'bb', 'Mercado Pão de Açúcar', 'expense', 148.0, 'food', 'bb_dez.csv', 'Dezembro 2026'),
    mk(2, '2026-12-03', 'bb', 'Padaria Bom Pão', 'expense', 72.0, 'food', 'bb_dez.csv', 'Dezembro 2026'),
    mk(3, '2026-12-04', 'nu-cc', 'Uber Viagem', 'expense', 58.9, 'transport', 'nubank_dez.csv', 'Dezembro 2026', {
      appliedRule: 'Regra: Contém "Uber"'
    }),
    mk(4, '2026-12-05', 'bb', 'Recarga Bilhete Metrô', 'expense', 40.0, 'transport', 'bb_dez.csv', 'Dezembro 2026'),
    mk(5, '2026-12-01', 'nu-cc', 'Spotify', 'expense', 21.9, 'subs', 'nubank_dez.csv', 'Dezembro 2026', {
      appliedRule: 'Regra: Contém "Spotify"'
    }),
    mk(6, '2026-12-01', 'nu-cc', 'Netflix', 'expense', 58.0, 'subs', 'nubank_dez.csv', 'Dezembro 2026'),
    mk(7, '2026-12-06', 'nu-cc', 'Jantar Restaurante Sabor', 'expense', 180.0, 'leisure', 'nubank_dez.csv', 'Dezembro 2026'),
    mk(8, '2026-12-07', 'nu-cc', 'Cinema Kinoplex', 'expense', 46.1, 'leisure', 'nubank_dez.csv', 'Dezembro 2026'),
    mk(9, '2026-12-06', 'bb', 'Pix Recebido João', 'split_reimbursement', 90.0, null, 'bb_dez.csv', 'Dezembro 2026', {
      linkedTo: 't7'
    }),
    mk(10, '2026-12-01', 'brb', 'Salário Empresa', 'income', 1521.0, null, 'brb_dez.ofx', 'Dezembro 2026'),
    mk(11, '2026-12-01', 'brb', 'Dízimo Igreja', 'internal_transfer', 152.1, null, 'brb_dez.ofx', 'Dezembro 2026'),
    mk(12, '2026-12-01', 'brb', 'Transf. Conta Giro BB', 'internal_transfer', 470.0, null, 'brb_dez.ofx', 'Dezembro 2026'),
    mk(13, '2026-12-01', 'brb', 'Transf. Fatura Nubank', 'internal_transfer', 101.0, null, 'brb_dez.ofx', 'Dezembro 2026'),
    mk(14, '2026-12-02', 'nu-rs', 'Aporte Reserva', 'investment', 797.9, null, 'nubank_dez.csv', 'Dezembro 2026'),

    // Novembro 2026
    mk(15, '2026-11-01', 'brb', 'Salário Empresa', 'income', 1460.0, null, 'brb_nov.ofx', 'Novembro 2026'),
    mk(16, '2026-11-04', 'bb', 'Supermercado Extra', 'expense', 215.0, 'food', 'bb_nov.csv', 'Novembro 2026'),
    mk(17, '2026-11-09', 'nu-cc', 'Uber Viagem', 'expense', 74.5, 'transport', 'nubank_nov.csv', 'Novembro 2026', {
      appliedRule: 'Regra: Contém "Uber"'
    }),
    mk(18, '2026-11-01', 'nu-cc', 'Spotify', 'expense', 21.9, 'subs', 'nubank_nov.csv', 'Novembro 2026', {
      appliedRule: 'Regra: Contém "Spotify"'
    }),
    mk(19, '2026-11-15', 'nu-cc', 'Livraria Cultura', 'expense', 95.0, 'leisure', 'nubank_nov.csv', 'Novembro 2026'),
    mk(20, '2026-11-02', 'nu-rs', 'Aporte Reserva Nov', 'investment', 743.0, null, 'nubank_nov.csv', 'Novembro 2026'),

    // Outubro 2026
    mk(21, '2026-10-01', 'brb', 'Salário Empresa', 'income', 1460.0, null, 'brb_out.ofx', 'Outubro 2026'),
    mk(22, '2026-10-06', 'bb', 'Mercado Pão de Açúcar', 'expense', 198.4, 'food', 'bb_out.csv', 'Outubro 2026'),
    mk(23, '2026-10-12', 'bb', 'Recarga Bilhete Metrô', 'expense', 65.0, 'transport', 'bb_out.csv', 'Outubro 2026'),
    mk(24, '2026-10-01', 'nu-cc', 'Spotify', 'expense', 21.9, 'subs', 'nubank_out.csv', 'Outubro 2026', {
      appliedRule: 'Regra: Contém "Spotify"'
    }),
    mk(25, '2026-10-20', 'nu-cc', 'Show Acústico', 'expense', 110.0, 'leisure', 'nubank_out.csv', 'Outubro 2026'),
    mk(26, '2026-10-02', 'nu-rs', 'Aporte Reserva Out', 'investment', 710.0, null, 'nubank_out.csv', 'Outubro 2026')
  ])

  const rules = ref<Rule[]>([
    {
      id: 'r1',
      name: 'Mobilidade Uber',
      field: 'description',
      operator: 'contains',
      value: 'Uber',
      categoryId: 'transport',
      type: 'expense'
    },
    {
      id: 'r2',
      name: 'Streaming Spotify',
      field: 'description',
      operator: 'contains',
      value: 'Spotify',
      categoryId: 'subs',
      type: 'expense'
    }
  ])

  const slices = ref<Slice[]>([
    { id: 's1', label: 'Dízimo (10%)', kind: 'percent', value: 10, from: 'BRB', to: 'Dízimo', unconditional: true },
    { id: 's2', label: 'Conta Giro BB', kind: 'fixed', value: 470, from: 'BRB', to: 'Banco do Brasil', unconditional: false },
    { id: 's3', label: 'Fatura Nubank', kind: 'fixed', value: 101, from: 'BRB', to: 'Nubank Cartão', unconditional: false },
    { id: 's4', label: 'Aporte Reserva', kind: 'remainder', value: 100, from: 'BRB', to: 'Nubank Caixinha', unconditional: false }
  ])

  const goals = ref<Goal[]>([
    {
      id: 'g1',
      name: 'Reserva de Emergência',
      currentAmount: 1187.01,
      targetAmount: 3500.0,
      accountId: 'nu-rs'
    }
  ])

  const income = computed({
    get: () => incomeByPeriod.value[period.value] ?? 1521.0,
    set: (val: number) => {
      incomeByPeriod.value[period.value] = round(val)
    }
  })

  function route(amount: number) {
    let left = round(amount)
    return slices.value.map((s) => {
      let v = 0
      if (s.kind === 'percent') {
        v = round((amount * s.value) / 100)
        if (!s.unconditional) {
          v = Math.min(v, left)
        }
      } else if (s.kind === 'fixed') {
        v = s.unconditional ? round(s.value) : Math.min(round(s.value), left)
      } else {
        v = round((Math.max(left, 0) * s.value) / 100)
      }
      left = round(Math.max(0, left - v))
      return {
        ...s,
        amount: round(v)
      }
    })
  }

  const checklistByPeriod = ref<Record<string, ChecklistItem[]>>({
    'Dezembro 2026': route(1521.0).map((r, idx) => ({
      id: r.id,
      label: r.label,
      from: r.from,
      to: r.to,
      amount: r.amount,
      executed: idx < 3,
      reconciled: idx < 3
    })),
    'Novembro 2026': route(1460.0).map((r) => ({
      id: r.id,
      label: r.label,
      from: r.from,
      to: r.to,
      amount: r.amount,
      executed: true,
      reconciled: true
    })),
    'Outubro 2026': route(1460.0).map((r) => ({
      id: r.id,
      label: r.label,
      from: r.from,
      to: r.to,
      amount: r.amount,
      executed: true,
      reconciled: true
    }))
  })

  const checklist = computed<ChecklistItem[]>({
    get: () => checklistByPeriod.value[period.value] ?? [],
    set: (items) => {
      checklistByPeriod.value[period.value] = items
    }
  })

  const periodTransactions = computed(() =>
    transactions.value.filter((t) => t.period === period.value)
  )

  const reimbursed = (id: string) =>
    round(
      transactions.value
        .filter((t) => t.type === 'split_reimbursement' && t.linkedTo === id)
        .reduce((sum, t) => sum + t.amount, 0)
    )

  const netAmount = (t: Transaction) =>
    t.type === 'expense' ? round(Math.max(0, t.amount - reimbursed(t.id))) : t.amount

  const categories = computed<Category[]>(() =>
    catDefs.value.map((c) => ({
      ...c,
      spent: round(
        periodTransactions.value
          .filter((t) => t.type === 'expense' && t.categoryId === c.id)
          .reduce((sum, t) => sum + netAmount(t), 0)
      )
    }))
  )

  const realSpend = computed(() =>
    round(categories.value.reduce((sum, c) => sum + c.spent, 0))
  )

  const internalTransfers = computed(() =>
    round(
      checklist.value
        .filter((i) => i.to !== 'Dízimo' && i.to !== 'Nubank Caixinha')
        .reduce((sum, i) => sum + i.amount, 0)
    )
  )

  const saved = computed(() => {
    const savingsSlice = checklist.value.find((i) => i.to === 'Nubank Caixinha' || i.id === 's4')
    if (savingsSlice) return savingsSlice.amount
    return round(
      periodTransactions.value
        .filter((t) => t.type === 'investment')
        .reduce((sum, t) => sum + t.amount, 0)
    )
  })

  const saveRate = computed(() =>
    income.value > 0 ? (saved.value / income.value) * 100 : 0
  )

  const incomeDeltaVsPrev = computed(() => {
    const idx = PERIOD_OPTIONS.indexOf(period.value as typeof PERIOD_OPTIONS[number])
    if (idx === -1 || idx === PERIOD_OPTIONS.length - 1) return null
    const prevPeriod = PERIOD_OPTIONS[idx + 1]
    const prevIncome = prevPeriod ? (incomeByPeriod.value[prevPeriod] ?? 0) : 0
    if (prevIncome <= 0) return null
    return ((income.value - prevIncome) / prevIncome) * 100
  })

  const dailySpendingBalance = computed(() =>
    round(
      accounts.value
        .filter((a) => a.role === 'daily_spending')
        .reduce((sum, a) => sum + a.balance, 0)
    )
  )

  const dailyBurn = computed(() => round(dailySpendingBalance.value / 7))

  const budgetTotals = computed(() => ({
    limit: round(categories.value.reduce((sum, c) => sum + c.monthlyLimit, 0)),
    spent: realSpend.value
  }))

  const titheAmount = computed(() => {
    const tithe = checklist.value.find((c) => c.to === 'Dízimo' || c.label.toLowerCase().includes('dízimo'))
    return tithe ? tithe.amount : 0
  })

  const surplusAmount = computed(() =>
    round(income.value - titheAmount.value - realSpend.value)
  )

  // Actions
  function updateProfile(payload: Partial<UserProfile>) {
    profile.value = { ...profile.value, ...payload }
    if (typeof payload.privacyDefault === 'boolean') {
      privacy.value = payload.privacyDefault
    }
  }

  function registerSalary(amount: number) {
    const safeAmount = round(Math.max(0, amount))
    income.value = safeAmount
    checklistByPeriod.value[period.value] = route(safeAmount).map((r) => ({
      id: r.id,
      label: r.label,
      from: r.from,
      to: r.to,
      amount: r.amount,
      executed: false,
      reconciled: false
    }))
    const brb = accounts.value.find((a) => a.id === 'brb')
    if (brb) {
      brb.balance = round(brb.balance + safeAmount)
    }
    transactions.value.unshift({
      id: `sal-${Date.now()}`,
      date: '2026-12-09',
      accountId: 'brb',
      description: 'Salário Registrado Manualmente',
      categoryId: null,
      type: 'income',
      amount: safeAmount,
      sourceFile: 'manual_router.json',
      externalId: makeHash(`sal|${Date.now()}|${safeAmount}`),
      period: period.value
    })
  }

  function toggleItem(id: string) {
    const item = checklist.value.find((i) => i.id === id)
    if (!item) return
    item.executed = !item.executed
    if (!item.executed) item.reconciled = false
  }

  function setCategory(txId: string, categoryId: string | null) {
    const t = transactions.value.find((item) => item.id === txId)
    if (t) {
      t.categoryId = categoryId
      t.appliedRule = 'Alteração manual'
    }
  }

  function setTxType(txId: string, type: TxType) {
    const t = transactions.value.find((item) => item.id === txId)
    if (t) {
      t.type = type
      if (type !== 'expense') t.categoryId = null
    }
  }

  function matchesRule(
    field: RuleField,
    operator: RuleOperator,
    value: string,
    tx: Pick<Transaction, 'description' | 'amount'>
  ): boolean {
    if (!value.trim()) return false
    if (field === 'description') {
      const desc = tx.description.toLowerCase()
      const needle = value.trim().toLowerCase()
      if (operator === 'contains') return desc.includes(needle)
      if (operator === 'starts_with') return desc.startsWith(needle)
      if (operator === 'equals') return desc === needle
      return false
    }
    const targetNum = Number(value.replace(',', '.'))
    if (!Number.isFinite(targetNum)) return false
    if (operator === 'gt') return tx.amount > targetNum
    if (operator === 'equals') return Math.abs(tx.amount - targetNum) < 0.01
    return false
  }

  function testRule(field: RuleField, operator: RuleOperator, value: string): Transaction[] {
    return transactions.value.filter((t) => matchesRule(field, operator, value, t))
  }

  function createAndApplyRule(payload: {
    name: string
    field: RuleField
    operator: RuleOperator
    value: string
    categoryId: string | null
    type: TxType
  }): number {
    const rule: Rule = {
      id: `r-${Date.now()}`,
      ...payload
    }
    rules.value.push(rule)
    const affected = testRule(payload.field, payload.operator, payload.value)
    affected.forEach((t) => {
      t.type = payload.type
      t.categoryId = payload.type === 'expense' ? payload.categoryId : null
      t.appliedRule = `Regra: ${payload.name}`
    })
    return affected.length
  }

  function deleteRule(id: string) {
    rules.value = rules.value.filter((r) => r.id !== id)
  }

  function linkSplit(pixId: string, expenseId: string) {
    const t = transactions.value.find((item) => item.id === pixId)
    if (t) {
      t.type = 'split_reimbursement'
      t.categoryId = null
      t.linkedTo = expenseId || undefined
    }
  }

  function setLimit(catId: string, limit: number) {
    const c = catDefs.value.find((item) => item.id === catId)
    if (c) c.monthlyLimit = round(Math.max(0, limit))
  }

  function addCategory(name: string, monthlyLimit: number) {
    const clean = name.trim()
    if (!clean) return
    catDefs.value.push({
      id: `cat-${Date.now()}`,
      name: clean,
      monthlyLimit: round(Math.max(0, monthlyLimit))
    })
  }

  function deleteCategory(id: string) {
    catDefs.value = catDefs.value.filter((c) => c.id !== id)
    transactions.value.forEach((t) => {
      if (t.categoryId === id) t.categoryId = null
    })
  }

  // Slices management
  function syncChecklistAmountsFromSlices() {
    const routed = route(income.value)
    const current = checklistByPeriod.value[period.value] ?? []
    checklistByPeriod.value[period.value] = routed.map((r) => {
      const prev = current.find((c) => c.id === r.id)
      return {
        id: r.id,
        label: r.label,
        from: r.from,
        to: r.to,
        amount: r.amount,
        executed: prev?.executed ?? false,
        reconciled: prev?.reconciled ?? false
      }
    })
  }

  function moveSlice(index: number, direction: -1 | 1) {
    const target = index + direction
    if (target < 0 || target >= slices.value.length) return
    const copy = [...slices.value]
    const [removed] = copy.splice(index, 1)
    if (removed) {
      copy.splice(target, 0, removed)
      slices.value = copy
      syncChecklistAmountsFromSlices()
    }
  }

  function addSlice(slice: Omit<Slice, 'id'>) {
    slices.value.push({ id: `s-${Date.now()}`, ...slice })
    syncChecklistAmountsFromSlices()
  }

  function updateSlice(id: string, patch: Partial<Slice>) {
    const idx = slices.value.findIndex((s) => s.id === id)
    if (idx !== -1) {
      slices.value[idx] = { ...slices.value[idx]!, ...patch }
      syncChecklistAmountsFromSlices()
    }
  }

  function removeSlice(id: string) {
    slices.value = slices.value.filter((s) => s.id !== id)
    syncChecklistAmountsFromSlices()
  }

  function setSlices(nextSlices: Slice[]) {
    slices.value = nextSlices
    syncChecklistAmountsFromSlices()
  }

  // Accounts CRUD
  function addAccount(payload: {
    bank: string
    role: AccountRole
    balance: number
    csvPreset?: CsvPreset
  }) {
    const id = `acc-${Date.now()}`
    accounts.value.push({
      id,
      bank: payload.bank.trim(),
      role: payload.role,
      balance: round(payload.balance),
      initialBalance: round(payload.balance),
      csvPreset: payload.csvPreset,
      sparkline: [
        round(payload.balance * 0.92),
        round(payload.balance * 0.95),
        round(payload.balance * 0.97),
        round(payload.balance * 0.99),
        round(payload.balance)
      ]
    })
  }

  function updateAccount(id: string, patch: Partial<Account>) {
    const idx = accounts.value.findIndex((a) => a.id === id)
    if (idx !== -1) {
      accounts.value[idx] = { ...accounts.value[idx]!, ...patch }
    }
  }

  function deleteAccount(id: string) {
    accounts.value = accounts.value.filter((a) => a.id !== id)
  }

  function setAccountCsvPreset(accountId: string, preset: CsvPreset) {
    const acc = accounts.value.find((a) => a.id === accountId)
    if (acc) acc.csvPreset = preset
  }

  // Import & reconciliation engine
  function buildImportCandidates(
    rawRows: { date: string; description: string; amount: number; suggestedCategory?: string | null; suggestedType?: TxType; externalId?: string }[],
    accountId: string
  ): ImportCandidate[] {
    const existingHashes = new Set(transactions.value.map((t) => t.externalId))
    const internalKeywords = ['transf.', 'transferência', 'dízimo', 'fatura', 'caixinha', 'mesma titularidade', 'aplicação']

    return rawRows.map((row, idx) => {
      const absAmt = round(Math.abs(row.amount))
      const hash = row.externalId || makeHash(`${row.date}|${accountId}|${row.description}|${absAmt}`)
      const isDuplicate = existingHashes.has(hash)

      const lower = row.description.toLowerCase()
      const looksInternal =
        row.suggestedType === 'internal_transfer' ||
        internalKeywords.some((kw) => lower.includes(kw))

      let matchedType: TxType = row.suggestedType ?? (row.amount > 0 && !looksInternal ? 'income' : 'expense')
      let matchedCategory: string | null = row.suggestedCategory ?? (matchedType === 'expense' ? 'food' : null)
      let appliedRule: string | undefined

      if (looksInternal) {
        matchedType = 'internal_transfer'
        matchedCategory = null
      } else {
        for (const r of rules.value) {
          if (matchesRule(r.field, r.operator, r.value, { description: row.description, amount: absAmt })) {
            matchedType = r.type
            matchedCategory = r.type === 'expense' ? r.categoryId : null
            appliedRule = `Regra: ${r.name}`
            break
          }
        }
      }

      const status: ImportCandidate['status'] = isDuplicate
        ? 'duplicate'
        : matchedType === 'internal_transfer'
          ? 'internal_transfer'
          : 'new'

      return {
        tempId: `cand-${Date.now()}-${idx}`,
        date: row.date,
        description: row.description,
        amount: absAmt,
        type: matchedType,
        categoryId: matchedCategory,
        externalId: hash,
        status,
        appliedRule
      }
    })
  }

  function commitImport(candidates: ImportCandidate[], accountId: string, sourceFile: string): number {
    const importable = candidates.filter((c) => c.status !== 'duplicate')
    importable.forEach((c, i) => {
      transactions.value.unshift({
        id: `imp-${Date.now()}-${i}`,
        date: c.date,
        accountId,
        description: c.description,
        categoryId: c.type === 'expense' ? c.categoryId : null,
        type: c.type,
        amount: round(c.amount),
        sourceFile,
        externalId: c.externalId,
        appliedRule: c.appliedRule,
        period: period.value
      })

      if (c.type === 'internal_transfer' || c.type === 'investment') {
        const matchChecklist = checklist.value.find(
          (item) => Math.abs(item.amount - c.amount) < 0.05
        )
        if (matchChecklist) {
          matchChecklist.executed = true
          matchChecklist.reconciled = true
        }
      }
    })

    const acc = accounts.value.find((a) => a.id === accountId)
    if (acc && importable.length > 0) {
      const delta = importable.reduce((s, c) => {
        if (c.type === 'income' || c.type === 'split_reimbursement') return s + c.amount
        if (c.type === 'expense') return s - c.amount
        return s
      }, 0)
      acc.balance = round(acc.balance + delta)
      if (acc.id === 'nu-rs') {
        const g = goals.value.find((goal) => goal.accountId === 'nu-rs')
        if (g) g.currentAmount = acc.balance
      }
    }

    return importable.length
  }

  // Backup & Portability
  function exportBackup(): FinanceBackup {
    return {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      profile: profile.value,
      income: income.value,
      period: period.value,
      accounts: accounts.value,
      catDefs: catDefs.value,
      slices: slices.value,
      checklist: checklist.value,
      rules: rules.value,
      goals: goals.value,
      transactions: transactions.value
    }
  }

  function importBackup(data: FinanceBackup) {
    if (data.profile) profile.value = data.profile
    if (data.period) period.value = data.period
    if (typeof data.income === 'number') income.value = data.income
    if (Array.isArray(data.accounts)) accounts.value = data.accounts
    if (Array.isArray(data.catDefs)) catDefs.value = data.catDefs
    if (Array.isArray(data.slices)) slices.value = data.slices
    if (Array.isArray(data.checklist)) checklistByPeriod.value[period.value] = data.checklist
    if (Array.isArray(data.rules)) rules.value = data.rules
    if (Array.isArray(data.goals)) goals.value = data.goals
    if (Array.isArray(data.transactions)) transactions.value = data.transactions
  }

  return {
    profile,
    privacy,
    period,
    income,
    accounts,
    catDefs,
    categories,
    transactions,
    periodTransactions,
    rules,
    slices,
    checklist,
    goals,
    realSpend,
    internalTransfers,
    saved,
    saveRate,
    incomeDeltaVsPrev,
    dailySpendingBalance,
    dailyBurn,
    budgetTotals,
    titheAmount,
    surplusAmount,
    reimbursed,
    netAmount,
    route,
    updateProfile,
    registerSalary,
    toggleItem,
    setCategory,
    setTxType,
    matchesRule,
    testRule,
    createAndApplyRule,
    deleteRule,
    linkSplit,
    setLimit,
    addCategory,
    deleteCategory,
    moveSlice,
    addSlice,
    updateSlice,
    removeSlice,
    setSlices,
    addAccount,
    updateAccount,
    deleteAccount,
    setAccountCsvPreset,
    buildImportCandidates,
    commitImport,
    exportBackup,
    importBackup
  }
})
