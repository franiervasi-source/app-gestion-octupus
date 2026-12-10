import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import { useEffect, useRef } from 'react';

echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, LegendComponent, SVGRenderer]);

export interface Serie { nombre: string; tipo: 'barra' | 'linea'; valores: (number | null)[]; color: string; apilar?: string }

const fmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

/** Gráfico de barras y líneas por mes (ECharts en SVG). */
export function Grafico({ etiquetas, series, alto = 280, prefijo = '' }: { etiquetas: string[]; series: Serie[]; alto?: number; prefijo?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const g = echarts.init(ref.current, undefined, { renderer: 'svg' });
    g.setOption({
      textStyle: { fontFamily: 'IBM Plex Sans, system-ui, sans-serif' },
      grid: { left: 8, right: 12, top: 36, bottom: 8, containLabel: true },
      legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: '#566173' } },
      tooltip: { trigger: 'axis', valueFormatter: (v: number) => (v === null || v === undefined ? '—' : `${prefijo}${fmt.format(v)}`) },
      xAxis: { type: 'category', data: etiquetas, axisLine: { lineStyle: { color: '#DDE2E8' } }, axisTick: { show: false }, axisLabel: { color: '#566173' } },
      yAxis: { type: 'value', splitLine: { lineStyle: { color: '#EEF1F4' } }, axisLabel: { color: '#566173', formatter: (v: number) => fmt.format(Math.abs(v) >= 1e6 ? v / 1e6 : Math.abs(v) >= 1e3 ? v / 1e3 : v) + (Math.abs(v) >= 1e6 ? ' M' : Math.abs(v) >= 1e3 ? ' k' : '') } },
      series: series.map((s) => ({ name: s.nombre, type: s.tipo === 'barra' ? 'bar' : 'line', data: s.valores, stack: s.apilar, itemStyle: { color: s.color, borderRadius: s.tipo === 'barra' ? [3, 3, 0, 0] : 0 }, lineStyle: { width: 2.5 }, symbol: 'circle', symbolSize: 6, barMaxWidth: 28 })),
    });
    const r = new ResizeObserver(() => g.resize());
    r.observe(ref.current);
    return () => { r.disconnect(); g.dispose(); };
  }, [etiquetas, series, prefijo]);
  return <div ref={ref} style={{ height: alto }} role="img" aria-label={`Gráfico: ${series.map((s) => s.nombre).join(', ')}`} />;
}
