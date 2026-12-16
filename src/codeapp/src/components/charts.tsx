import ReactEChartsCore from "echarts-for-react/lib/core";
import * as echarts from "echarts/core";
import { BarChart, LineChart, SunburstChart, HeatmapChart, PieChart, GaugeChart, ScatterChart } from "echarts/charts";
import { GridComponent, TooltipComponent, LegendComponent, VisualMapComponent, MarkLineComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import "echarts-wordcloud";
import type { EChartsOption } from "echarts";

// Register only what Vox uses (keeps the bundle small).
echarts.use([BarChart, LineChart, SunburstChart, HeatmapChart, PieChart, GaugeChart, ScatterChart, GridComponent, TooltipComponent, LegendComponent, VisualMapComponent, MarkLineComponent, CanvasRenderer]);

import { PALETTE } from "./palette";

export function Chart({ option, height = 280, onClick }: { option: EChartsOption; height?: number; onClick?: (p: { name: string; data: unknown }) => void }) {
  return (
    <ReactEChartsCore
      echarts={echarts}
      option={{ color: PALETTE, textStyle: { fontFamily: "Segoe UI, sans-serif" }, ...option }}
      style={{ height, width: "100%" }}
      notMerge
      onEvents={onClick ? { click: (p: { name: string; data: unknown }) => onClick(p) } : undefined}
    />
  );
}

export function StackedTrend({ points, series, height = 260 }: { points: Record<string, number | string>[]; series: string[]; height?: number }) {
  return (
    <Chart
      height={height}
      option={{
        tooltip: { trigger: "axis" },
        legend: { bottom: 0 },
        grid: { left: 36, right: 12, top: 12, bottom: 48 },
        xAxis: { type: "category", data: points.map((p) => p.date as string), axisLabel: { formatter: (v: string) => v.slice(5) } },
        yAxis: { type: "value", minInterval: 1 },
        series: series.map((s) => ({ name: s, type: "bar", stack: "total", data: points.map((p) => p[s] as number), barMaxWidth: 18 })),
      }}
    />
  );
}

export function WordCloud({ words, height = 260, onClick }: { words: { text: string; value: number }[]; height?: number; onClick?: (w: string) => void }) {
  return (
    <Chart
      height={height}
      onClick={onClick ? (p) => onClick(p.name) : undefined}
      option={{
        tooltip: { show: true },
        series: [
          {
            type: "wordCloud",
            shape: "circle",
            sizeRange: [12, 42],
            rotationRange: [0, 0],
            gridSize: 8,
            textStyle: { color: () => PALETTE[Math.floor(Math.random() * 5)] },
            data: words.map((w) => ({ name: w.text, value: w.value })),
          } as never,
        ],
      }}
    />
  );
}

export function HBar({ data, height, valueFormatter, onClick }: { data: { name: string; value: number; id?: string }[]; height?: number; valueFormatter?: (v: number) => string; onClick?: (id: string) => void }) {
  const h = height ?? Math.max(160, data.length * 30 + 30);
  return (
    <Chart
      height={h}
      onClick={onClick ? (p) => onClick(((p.data as { id?: string })?.id) ?? p.name) : undefined}
      option={{
        tooltip: { trigger: "item", valueFormatter: valueFormatter as never },
        grid: { left: 8, right: 40, top: 8, bottom: 8, containLabel: true },
        xAxis: { type: "value", show: false },
        yAxis: { type: "category", inverse: true, data: data.map((d) => d.name), axisTick: { show: false }, axisLine: { show: false } },
        series: [{ type: "bar", data: data.map((d) => ({ value: d.value, id: d.id })), barMaxWidth: 18, label: { show: true, position: "right", formatter: valueFormatter ? ((p: { value: unknown }) => valueFormatter(Number(p.value))) as never : undefined }, itemStyle: { borderRadius: [0, 4, 4, 0] } }],
      }}
    />
  );
}

export function Sunburst({ data, onClick, height = 360 }: { data: { name: string; value?: number; id: string; children?: { name: string; value: number; id: string }[] }[]; onClick?: (id: string) => void; height?: number }) {
  return (
    <Chart
      height={height}
      onClick={onClick ? (p) => onClick((p.data as { id: string }).id) : undefined}
      option={{
        tooltip: { trigger: "item" },
        series: [{ type: "sunburst", data, radius: ["18%", "95%"], label: { rotate: "radial", minAngle: 12, overflow: "truncate", width: 90 }, itemStyle: { borderColor: "#ffffff", borderWidth: 2 }, nodeClick: false } as never],
      }}
    />
  );
}

export function SentimentLine({ points, height = 200 }: { points: { date: string; value: number | null }[]; height?: number }) {
  return (
    <Chart
      height={height}
      option={{
        tooltip: { trigger: "axis" },
        grid: { left: 36, right: 12, top: 12, bottom: 24 },
        xAxis: { type: "category", data: points.map((p) => p.date), axisLabel: { formatter: (v: string) => v.slice(5) } },
        yAxis: { type: "value", min: -1, max: 1 },
        series: [{ type: "line", smooth: true, connectNulls: true, data: points.map((p) => p.value), areaStyle: { opacity: 0.15 }, markLine: { silent: true, data: [{ yAxis: 0 }], symbol: "none" } }],
      }}
    />
  );
}

export function Donut({ data, height = 240, onClick }: { data: { name: string; value: number }[]; height?: number; onClick?: (name: string) => void }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <Chart
      height={height}
      onClick={onClick ? (p) => onClick(p.name) : undefined}
      option={{
        tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
        legend: { orient: "vertical", right: 0, top: "middle", type: "scroll" },
        title: { text: String(total), subtext: "conversations", left: "34%", top: "40%", textAlign: "center", textStyle: { fontSize: 22, fontWeight: 600 }, subtextStyle: { fontSize: 11 } },
        series: [{ type: "pie", radius: ["55%", "80%"], center: ["35%", "50%"], avoidLabelOverlap: true, label: { show: false }, data }],
      }}
    />
  );
}

/** Customer sentiment gauge from −1 to +1. */
export function SentimentGauge({ value, height = 200 }: { value: number | undefined; height?: number }) {
  return (
    <Chart
      height={height}
      option={{
        series: [
          {
            type: "gauge", min: -1, max: 1, startAngle: 200, endAngle: -20, radius: "100%", center: ["50%", "62%"], splitNumber: 4,
            axisLine: { lineStyle: { width: 16, color: [[0.3, "#d64550"], [0.45, "#e8a33d"], [0.55, "#c9c6d6"], [0.7, "#7cc5b8"], [1, "#0f9d8a"]] } },
            pointer: { width: 5, length: "60%" }, axisTick: { show: false }, splitLine: { show: false },
            axisLabel: { distance: -34, fontSize: 10, formatter: (v: number) => (v === -1 ? "−1" : v === 1 ? "+1" : v === 0 ? "0" : "") },
            detail: { valueAnimation: true, formatter: (v: number) => (value === undefined ? "–" : v.toFixed(2)), fontSize: 22, offsetCenter: [0, "35%"] },
            data: [{ value: value ?? 0 }],
          } as never,
        ],
      }}
    />
  );
}

export function Sparkline({ values, color = PALETTE[0], height = 36 }: { values: (number | null)[]; color?: string; height?: number }) {
  return (
    <Chart
      height={height}
      option={{
        grid: { left: 0, right: 0, top: 2, bottom: 2 },
        xAxis: { type: "category", show: false, data: values.map((_, i) => i) },
        yAxis: { type: "value", show: false, scale: true },
        series: [{ type: "line", data: values, smooth: true, symbol: "none", connectNulls: true, lineStyle: { width: 2, color }, areaStyle: { color, opacity: 0.12 } }],
      }}
    />
  );
}

export function StackedArea({ points, series, height = 280 }: { points: Record<string, number | string>[]; series: string[]; height?: number }) {
  return (
    <Chart
      height={height}
      option={{
        tooltip: { trigger: "axis" },
        legend: { bottom: 0, type: "scroll" },
        grid: { left: 36, right: 12, top: 12, bottom: 48 },
        xAxis: { type: "category", boundaryGap: false, data: points.map((p) => p.date as string), axisLabel: { formatter: (v: string) => v.slice(5) } },
        yAxis: { type: "value", minInterval: 1 },
        series: series.map((s) => ({ name: s, type: "line", stack: "total", smooth: true, symbol: "none", areaStyle: { opacity: 0.55 }, lineStyle: { width: 1 }, data: points.map((p) => p[s] as number) })),
      }}
    />
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function WeekdayHourHeatmap({ data, height = 230 }: { data: [number, number, number][]; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d[2]));
  return (
    <Chart
      height={height}
      option={{
        tooltip: { formatter: (p: unknown) => { const d = (p as { data: [number, number, number] }).data; return `${DAYS[d[1]]} ${d[0]}:00 — ${d[2]} conversations`; } },
        grid: { left: 40, right: 8, top: 4, bottom: 40 },
        xAxis: { type: "category", data: [...Array(24).keys()].map((h) => `${h}`), splitArea: { show: true } },
        yAxis: { type: "category", data: DAYS, inverse: true, splitArea: { show: true } },
        visualMap: { min: 0, max, show: false, inRange: { color: ["#f4f2ff", "#5b3df5"] } },
        series: [{ type: "heatmap", data }],
      }}
    />
  );
}

export function ExpectedVsActual({ expected, actual, height = 220 }: { expected: number; actual: number; height?: number }) {
  const up = actual >= expected;
  return (
    <Chart
      height={height}
      option={{
        grid: { left: 8, right: 8, top: 24, bottom: 24, containLabel: true },
        xAxis: { type: "category", data: ["Expected", "Actual"], axisTick: { show: false } },
        yAxis: { type: "value", show: false },
        series: [{
          type: "bar", barWidth: "48%",
          label: { show: true, position: "top", fontWeight: 600 },
          data: [
            { value: Math.round(expected * 10) / 10, itemStyle: { color: "#c9c6d6", borderRadius: [6, 6, 0, 0] } },
            { value: actual, itemStyle: { color: up ? "#5b3df5" : "#0f9d8a", borderRadius: [6, 6, 0, 0] } },
          ],
        }],
      }}
    />
  );
}
