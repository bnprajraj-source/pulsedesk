import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "../../context/ThemeContext";
import { shortDay } from "../../utils/format";

/* eslint-disable @typescript-eslint/no-explicit-any */
// Recharts data arrays are intentionally loose — rows are assembled per chart.

export const CHART_COLORS = ["#8B5CF6", "#22D3EE", "#34D399", "#FBBF24", "#F87171", "#60A5FA", "#64748B"];

export interface ChartSeries {
  key: string;
  name: string;
  color: string;
  dashed?: boolean;
}

function isDayBucket(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(value);
}

function useChartTheme() {
  const { colors } = useTheme();
  return {
    colors,
    grid: { stroke: colors.line, strokeDasharray: "3 3" },
    axis: { fontSize: 11, fill: colors.muted },
    tooltip: {
      contentStyle: {
        backgroundColor: colors.surface,
        border: `1px solid ${colors.line}`,
        borderRadius: 12,
        fontSize: 12,
        color: colors.ink,
        boxShadow: "0 18px 44px -12px rgba(2,6,23,0.45)",
        padding: "8px 12px",
      },
      labelStyle: { color: colors.muted, fontSize: 11, marginBottom: 4 },
      itemStyle: { color: colors.ink, padding: "1px 0" },
      cursor: { fill: colors.line, fillOpacity: 0.3 },
    },
  };
}

interface TrendLineProps {
  data: any[];
  xKey: string;
  series: ChartSeries[];
  height?: number;
  area?: boolean;
  stacked?: boolean;
  /** Show a dashed reference (e.g. resolved) series. */
  hideYAxis?: boolean;
}

/** Multi-series line/area trend with themed grid and compact ticks. */
export function TrendLine({ data, xKey, series, height = 240, area = false, stacked = false, hideYAxis = false }: TrendLineProps) {
  const theme = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height={height}>
      {area ? (
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} {...theme.grid} />
          <XAxis
            dataKey={xKey}
            tick={theme.axis}
            axisLine={false}
            tickLine={false}
            minTickGap={28}
            tickFormatter={(v: string) => (isDayBucket(v) ? shortDay(v) : v)}
          />
          {!hideYAxis && <YAxis tick={theme.axis} axisLine={false} tickLine={false} width={44} allowDecimals={false} />}
          <Tooltip {...theme.tooltip} />
          {series.map((s) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.name}
              stroke={s.color}
              strokeWidth={2}
              fill={`url(#grad-${s.key})`}
              stackId={stacked ? "stack" : undefined}
              dot={false}
              activeDot={{ r: 3 }}
            />
          ))}
        </AreaChart>
      ) : (
        <LineChart data={data} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
          <CartesianGrid vertical={false} {...theme.grid} />
          <XAxis
            dataKey={xKey}
            tick={theme.axis}
            axisLine={false}
            tickLine={false}
            minTickGap={28}
            tickFormatter={(v: string) => (isDayBucket(v) ? shortDay(v) : v)}
          />
          {!hideYAxis && <YAxis tick={theme.axis} axisLine={false} tickLine={false} width={44} allowDecimals={false} />}
          <Tooltip {...theme.tooltip} />
          {series.map((s) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.name}
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dashed ? "5 4" : undefined}
              dot={false}
              activeDot={{ r: 3 }}
            />
          ))}
        </LineChart>
      )}
    </ResponsiveContainer>
  );
}

interface BarBreakdownProps {
  data: any[];
  xKey: string;
  yKey: string;
  color?: string;
  height?: number;
  /** Format the tooltip/axis label for each bar. */
  name?: string;
}

/** Simple vertical bar chart with rounded tops. */
export function BarBreakdown({ data, xKey, yKey, color = CHART_COLORS[0], height = 240, name }: BarBreakdownProps) {
  const theme = useChartTheme();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} {...theme.grid} />
        <XAxis
          dataKey={xKey}
          tick={theme.axis}
          axisLine={false}
          tickLine={false}
          minTickGap={24}
          tickFormatter={(v: string) => (isDayBucket(v) ? shortDay(v) : v.length > 10 ? `${v.slice(0, 10)}…` : v)}
        />
        <YAxis tick={theme.axis} axisLine={false} tickLine={false} width={44} allowDecimals={false} />
        <Tooltip {...theme.tooltip} />
        <Bar dataKey={yKey} name={name ?? yKey} fill={color} radius={[4, 4, 0, 0]} maxBarSize={40} />
      </BarChart>
    </ResponsiveContainer>
  );
}

interface DonutEntry {
  name: string;
  value: number;
  color: string;
}

/** Donut with a hand-rolled legend — no default recharts legend clutter. */
export function DonutChart({ data, height = 220, centerLabel }: { data: DonutEntry[]; height?: number; centerLabel?: string }) {
  const theme = useChartTheme();
  const total = data.reduce((sum, d) => sum + d.value, 0);
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <div className="relative w-full max-w-[240px]" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="90%"
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
            >
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip {...theme.tooltip} />
          </PieChart>
        </ResponsiveContainer>
        {centerLabel ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-lg font-semibold tabular-nums">{total}</span>
            <span className="caps">{centerLabel}</span>
          </div>
        ) : null}
      </div>
      <ul className="w-full space-y-1.5 sm:w-auto sm:flex-1">
        {data.map((entry) => (
          <li key={entry.name} className="flex items-center justify-between gap-3 text-[13px]">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: entry.color }} />
              <span className="truncate text-muted">{entry.name}</span>
            </span>
            <span className="font-medium tabular-nums">{entry.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Tiny inline trend used in server cards / stat rows. */
export function Sparkline({ values, color, height = 36 }: { values: number[]; color: string; height?: number }) {
  const data = values.map((v, i) => ({ i, v }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
        <Line type="monotone" dataKey="v" stroke={color} strokeWidth={1.5} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
