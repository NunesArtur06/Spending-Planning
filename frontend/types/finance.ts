export type AccountRole = 'income_hub' | 'daily_spending' | 'credit_card' | 'savings'

export type TxType =
  | 'expense'
  | 'income'
  | 'internal_transfer'
  | 'investment'
  | 'split_reimbursement'

export type CurrencyCode = 'BRL' | 'USD' | 'EUR'

export type RuleField = 'description' | 'amount'
export type RuleOperator = 'contains' | 'starts_with' | 'equals' | 'gt'

export interface CsvPreset {
  delimiter: ';' | ','
  dateCol: string
  descriptionCol: string
  amountCol: string
  numberFormat: 'BR' | 'US'
}

export interface Account {
  id: string
  bank: string
  role: AccountRole
  balance: number
  initialBalance: number
  csvPreset?: CsvPreset
  sparkline: number[]
}

export interface CategoryDef {
  id: string
  name: string
  monthlyLimit: number
}

export interface Category extends CategoryDef {
  spent: number
}

export interface Slice {
  id: string
  label: string
  kind: 'percent' | 'fixed' | 'remainder'
  value: number
  from: string
  to: string
  unconditional: boolean
}

export interface ChecklistItem {
  id: string
  label: string
  from: string
  to: string
  amount: number
  executed: boolean
  reconciled: boolean
}

export interface Transaction {
  id: string
  date: string
  accountId: string
  description: string
  categoryId: string | null
  type: TxType
  amount: number
  sourceFile: string
  externalId: string
  appliedRule?: string
  linkedTo?: string
  period: string
}

export interface Rule {
  id: string
  name: string
  field: RuleField
  operator: RuleOperator
  value: string
  categoryId: string | null
  type: TxType
}

export interface Goal {
  id: string
  name: string
  currentAmount: number
  targetAmount: number
  accountId: string
}

export interface UserProfile {
  fullName: string
  partialCpf: string
  currency: CurrencyCode
  privacyDefault: boolean
  onboardingCompleted: boolean
}

export interface ImportCandidate {
  tempId: string
  date: string
  description: string
  amount: number
  type: TxType
  categoryId: string | null
  externalId: string
  status: 'new' | 'internal_transfer' | 'duplicate'
  appliedRule?: string
}

export interface FinanceBackup {
  version: string
  exportedAt: string
  profile: UserProfile
  income: number
  period: string
  accounts: Account[]
  catDefs: CategoryDef[]
  slices: Slice[]
  checklist: ChecklistItem[]
  rules: Rule[]
  goals: Goal[]
  transactions: Transaction[]
}
