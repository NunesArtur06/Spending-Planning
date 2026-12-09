export const useCurrency = () => {
  const fin = useFinanceStore()

  const localeMap: Record<string, string> = {
    BRL: 'pt-BR',
    USD: 'en-US',
    EUR: 'de-DE'
  }

  const fmt = computed(() => {
    const currency = fin.profile?.currency || 'BRL'
    return new Intl.NumberFormat(localeMap[currency] || 'pt-BR', {
      style: 'currency',
      currency
    })
  })

  const brl = (v: number) => fmt.value.format(Number.isFinite(v) ? v : 0)

  const pct = (v: number, d = 1) => {
    const safe = Number.isFinite(v) ? v : 0
    return `${safe.toFixed(d).replace('.', ',')}%`
  }

  const dateBr = (iso: string) => {
    if (!iso || !iso.includes('-')) return iso
    const [y, m, d] = iso.split('-')
    return `${d}/${m}/${y}`
  }

  return { brl, pct, dateBr }
}
