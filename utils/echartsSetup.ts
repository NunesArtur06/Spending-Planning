import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'

let initialized = false

export function ensureECharts() {
  if (initialized) return
  use([CanvasRenderer, BarChart, LineChart, GridComponent, TooltipComponent])
  initialized = true
}
