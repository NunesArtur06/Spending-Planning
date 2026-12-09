<script setup lang="ts">
import VChart from 'vue-echarts'
import { ensureECharts } from '~/utils/echartsSetup'

ensureECharts()

const fin = useFinanceStore()
const { brl } = useCurrency()

const waterfallData = computed(() => {
  const inc = fin.income
  const tithe = fin.titheAmount
  const cats = fin.categories

  const labels: string[] = ['Renda Líquida', 'Dízimo']
  const baselines: number[] = [0]
  const values: { value: number; itemStyle: { color: string; borderRadius: number[] }; overBudget?: boolean }[] = [
    { value: inc, itemStyle: { color: '#0a0a0a', borderRadius: [6, 6, 0, 0] } }
  ]

  let running = Math.max(0, inc - tithe)
  baselines.push(running)
  values.push({
    value: tithe,
    itemStyle: { color: '#737373', borderRadius: [6, 6, 0, 0] }
  })

  for (const cat of cats) {
    labels.push(cat.name)
    running = Math.max(0, Math.round((running - cat.spent) * 100) / 100)
    baselines.push(running)
    const isOver = cat.spent > cat.monthlyLimit
    values.push({
      value: cat.spent,
      overBudget: isOver,
      itemStyle: {
        color: isOver ? '#e7000b' : '#737373',
        borderRadius: [6, 6, 0, 0]
      }
    })
  }

  const finalSurplus = Math.max(0, fin.surplusAmount)
  labels.push('Superávit')
  baselines.push(0)
  values.push({
    value: finalSurplus,
    itemStyle: {
      color: fin.surplusAmount < 0 ? '#e7000b' : '#171717',
      borderRadius: [6, 6, 0, 0]
    }
  })

  return { labels, baselines, values }
})

const option = computed(() => {
  const { labels, baselines, values } = waterfallData.value
  const isPrivate = fin.privacy

  return {
    animationDuration: 500,
    grid: {
      left: 12,
      right: 12,
      top: 20,
      bottom: 28,
      containLabel: true
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: {
        type: 'shadow',
        shadowStyle: { color: 'rgba(10, 10, 10, 0.04)' }
      },
      backgroundColor: '#ffffff',
      borderColor: '#e5e5e5',
      borderWidth: 1,
      padding: [10, 14],
      textStyle: {
        color: '#0a0a0a',
        fontFamily: 'Geist, Inter, sans-serif',
        fontSize: 12
      },
      formatter: (params: any) => {
        const list = Array.isArray(params) ? params : [params]
        const main = list[1] || list[0]
        if (!main) return ''
        const idx = main.dataIndex
        const label = labels[idx]
        const rawVal = values[idx]?.value ?? 0
        const formatted = isPrivate ? 'R$ •••••' : brl(rawVal)
        const prefix = idx === 0 || idx === labels.length - 1 ? '' : '− '
        const statusTag = values[idx]?.overBudget
          ? '<div style="color:#e7000b;margin-top:4px;font-weight:500;">Acima do teto mensal</div>'
          : ''
        return `
          <div style="font-weight:600;margin-bottom:4px;">${label}</div>
          <div style="font-family:'JetBrains Mono',monospace;font-variant-numeric:tabular-nums;font-size:13px;">
            ${prefix}${formatted}
          </div>
          ${statusTag}
        `
      }
    },
    xAxis: {
      type: 'category',
      data: labels,
      axisLine: { lineStyle: { color: '#e5e5e5' } },
      axisTick: { show: false },
      axisLabel: {
        color: '#737373',
        fontSize: 11,
        fontFamily: 'Geist, Inter, sans-serif',
        interval: 0
      }
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: '#e5e5e5', type: 'dashed' } },
      axisLabel: {
        color: '#737373',
        fontSize: 11,
        fontFamily: 'JetBrains Mono, monospace',
        formatter: (v: number) => (isPrivate ? '•••' : `R$ ${v}`)
      }
    },
    series: [
      {
        name: 'Base',
        type: 'bar',
        stack: 'waterfall',
        silent: true,
        itemStyle: {
          borderColor: 'transparent',
          color: 'transparent'
        },
        emphasis: {
          itemStyle: {
            borderColor: 'transparent',
            color: 'transparent'
          }
        },
        data: baselines
      },
      {
        name: 'Fluxo',
        type: 'bar',
        stack: 'waterfall',
        barMaxWidth: 42,
        data: values
      }
    ]
  }
})
</script>

<template>
  <section
    v-motion
    :initial="{ opacity: 0, y: 12 }"
    :enter="{ opacity: 1, y: 0, transition: { type: 'spring', stiffness: 120, damping: 20, delay: 120 } }"
    class="card flex flex-col"
  >
    <div class="flex flex-wrap items-start justify-between gap-2 mb-4">
      <div>
        <div class="caption">Demonstração de Fluxo Mensal</div>
        <h2 class="h2 mt-0.5">Cascata P&amp;L</h2>
      </div>
      <div class="flex flex-wrap items-center gap-3 text-[11px] text-[var(--color-mid-gray)]">
        <span class="flex items-center gap-1.5">
          <i class="w-2.5 h-2.5 rounded-[4px] bg-[#0a0a0a] inline-block" /> Entrada
        </span>
        <span class="flex items-center gap-1.5">
          <i class="w-2.5 h-2.5 rounded-[4px] bg-[#737373] inline-block" /> No teto
        </span>
        <span class="flex items-center gap-1.5">
          <i class="w-2.5 h-2.5 rounded-[4px] bg-[#e7000b] inline-block" /> Estouro
        </span>
        <span class="flex items-center gap-1.5">
          <i class="w-2.5 h-2.5 rounded-[4px] bg-[#171717] inline-block" /> Superávit
        </span>
      </div>
    </div>

    <div class="h-[290px] w-full">
      <ClientOnly>
        <VChart :option="option" autoresize class="h-full w-full" />
        <template #fallback>
          <div class="skeleton h-full w-full" />
        </template>
      </ClientOnly>
    </div>
  </section>
</template>
