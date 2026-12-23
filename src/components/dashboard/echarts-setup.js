/**
 * ECharts 按需引入入口（大屏专用）。
 *
 * <p>为什么按需：`import * as echarts from 'echarts'` 会把全部图表和组件打进包里（约 1MB），
 * 大屏只用到饼图、折线图加上四个通用组件，按需注册后体积约为原来的三分之一。</p>
 *
 * <p>为什么单独抽一个文件：`echarts.use` 是全局一次性注册，两个图表组件各自注册会重复执行，
 * 统一在这里注册一次，组件只负责生命周期和 option。</p>
 */
import * as echarts from 'echarts/core'
import { LineChart, PieChart } from 'echarts/charts'
import {
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([
  LineChart,
  PieChart,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  CanvasRenderer
])

export default echarts
