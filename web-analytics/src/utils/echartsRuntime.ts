// Register only chart types used by the analytics panels. Imports of option types
// elsewhere are type-only and do not load the full ECharts package.
import { init, use } from 'echarts/core';
import { BarChart, LineChart, PieChart, RadarChart, HeatmapChart, SankeyChart, GaugeChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent, DataZoomComponent, VisualMapComponent, RadarComponent, TitleComponent, DatasetComponent, TransformComponent, AxisPointerComponent, GraphicComponent, MarkLineComponent, MarkPointComponent, MarkAreaComponent, AriaComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { LabelLayout, UniversalTransition } from 'echarts/features';
use([BarChart, LineChart, PieChart, RadarChart, HeatmapChart, SankeyChart, GaugeChart,
  GridComponent, TooltipComponent, LegendComponent, DataZoomComponent, VisualMapComponent,
  RadarComponent, TitleComponent, DatasetComponent, TransformComponent, AxisPointerComponent,
  GraphicComponent, MarkLineComponent, MarkPointComponent, MarkAreaComponent, AriaComponent,
  CanvasRenderer, LabelLayout, UniversalTransition]);
export { init };
