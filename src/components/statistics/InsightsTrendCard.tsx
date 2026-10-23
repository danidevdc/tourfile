"use client";

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Car,
  FileText,
  TrendingUp,
  Truck,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { ChartContainer, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ChartTypeToggle } from '@/components/statistics/ChartTypeToggle';
import { ExportableCard } from '@/components/statistics/ExportableCard';
import { buildComparison } from '@/lib/statistics/statsAggregator';
import { formatPeriodRange } from '@/lib/statistics/statsPeriod';
import type {
  ChartType,
  DailyPoint,
  EntityDimension,
  FilterOptions,
  RankedItem,
  RankingMetric,
  StatsPeriod,
  StatsSnapshot,
} from '@/lib/statistics/types';
import { cn } from '@/lib/utils';

const DIMENSIONS: { value: 'guide' | 'driver'; label: string }[] = [
  { value: 'guide', label: 'Guías' },
  { value: 'driver', label: 'Choferes' },
];

const METRICS: { value: RankingMetric; label: string }[] = [
  { value: 'services', label: 'Servicios' },
  { value: 'files', label: 'Files' },
  { value: 'pax', label: 'Pax' },
];

interface InsightsTrendCardProps {
  snapshot: StatsSnapshot;
  period: StatsPeriod;
  subtitle: string;
  options: FilterOptions;
}

function DailyTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: DailyPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="min-w-[12rem] rounded-lg border border-border/70 bg-popover px-3 py-2.5 text-xs shadow-xl">
      <p className="font-medium">{point.fullLabel}</p>
      <div className="mt-2 space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <span className="text-muted-foreground">Servicios</span>
          <span className="font-mono font-semibold tabular-nums">{point.services}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-muted-foreground">Files</span>
          <span className="font-mono font-semibold tabular-nums">{point.files}</span>
        </div>
      </div>
      <div className="mt-2 space-y-1 border-t border-border/60 pt-2 text-[11px]">
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">Guía top</span>
          <span className="max-w-[8.5rem] truncate text-right">
            {point.topGuide ?? '—'}
            {point.topGuide && (
              <span className="ml-1 font-mono text-muted-foreground">({point.topGuideFiles})</span>
            )}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">Chofer top</span>
          <span className="max-w-[8.5rem] truncate text-right">
            {point.topDriver ?? '—'}
            {point.topDriver && (
              <span className="ml-1 font-mono text-muted-foreground">({point.topDriverFiles})</span>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

function InsightItem({
  icon: Icon,
  label,
  item,
}: {
  icon: LucideIcon;
  label: string;
  item: RankedItem | null;
}) {
  return (
    <div className="flex items-start gap-2">
      <div className="rounded-md border border-border/70 bg-muted/30 p-1.5 text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0">
        <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground">
          {label}
        </p>
        <p className="truncate text-xs font-semibold">{item?.label ?? 'Sin datos'}</p>
        <p className="text-[10px] text-muted-foreground">
          {item ? `${item.count} servicios · ${item.fileCount} files` : 'Sin datos en el periodo'}
        </p>
      </div>
    </div>
  );
}

export function InsightsTrendCard({
  snapshot,
  period,
  subtitle,
  options,
}: InsightsTrendCardProps) {
  const [mode, setMode] = useState<'trend' | 'vs'>('trend');
  const [dimension, setDimension] = useState<EntityDimension>('guide');
  const [metric, setMetric] = useState<RankingMetric>('services');
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [keyA, setKeyA] = useState('');
  const [keyB, setKeyB] = useState('');

  const entityOptions = useMemo(
    () => (dimension === 'guide' ? options.guides : options.drivers),
    [dimension, options],
  );

  useEffect(() => {
    if (mode !== 'vs') return;
    const allowed = new Set(entityOptions.map((item) => item.value));
    setKeyA((previous) => (allowed.has(previous) ? previous : entityOptions[0]?.value ?? ''));
    setKeyB((previous) => (
      allowed.has(previous) && previous !== keyA
        ? previous
        : entityOptions[1]?.value ?? entityOptions[0]?.value ?? ''
    ));
  }, [mode, entityOptions, keyA]);

  const comparison = useMemo(
    () => buildComparison(snapshot.events, dimension, [keyA, keyB], period.months, metric),
    [snapshot.events, dimension, keyA, keyB, period.months, metric],
  );

  const comparisonData = period.months.map((month, index) => ({
    label: comparison.labels[index],
    a: comparison.series[0]?.values[index] ?? 0,
    b: comparison.series[1]?.values[index] ?? 0,
  }));

  const config = {
    a: { label: comparison.series[0]?.label ?? 'A', color: 'hsl(var(--chart-1))' },
    b: { label: comparison.series[1]?.label ?? 'B', color: 'hsl(var(--chart-2))' },
  } satisfies ChartConfig;

  const trendConfig = {
    services: { label: 'Servicios', color: 'hsl(var(--chart-1))' },
    files: { label: 'Files', color: 'hsl(var(--chart-2))' },
  } satisfies ChartConfig;

  const average = snapshot.monthly.length > 0
    ? snapshot.monthly.reduce((total, point) => total + point.services, 0) / snapshot.monthly.length
    : 0;

  const canCompare = comparison.series.length === 2;
  const dimensionLabel = DIMENSIONS.find((item) => item.value === dimension)?.label ?? 'Guías';
  const metricLabel = METRICS.find((item) => item.value === metric)?.label ?? 'Servicios';
  const periodLabel = formatPeriodRange(period);
  const { summary } = snapshot;

  return (
    <ExportableCard
      eyebrow="03 / Lectura y tendencia"
      title={mode === 'trend'
        ? `Tendencia diaria en ${periodLabel}`
        : `Comparativa en ${periodLabel}`}
      subtitle={subtitle}
      period={period}
      badge={mode === 'trend' ? (
        <span className="inline-flex items-center gap-1 rounded-full border border-primary/15 bg-primary/5 px-2 py-0.5 text-[10px] font-medium text-primary">
          <Activity className="h-3 w-3" />
          {average.toFixed(1)} servicios/mes
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/40 px-2 py-0.5 text-[10px] text-muted-foreground">
          <ArrowLeftRight className="h-3 w-3" />
          {dimensionLabel}
        </span>
      )}
    >
      <div className="mb-4 grid grid-cols-2 gap-3 border-b border-border/60 pb-4 lg:grid-cols-4">
        <InsightItem icon={UserRound} label="Guía con más servicios" item={summary.topGuide} />
        <InsightItem icon={Car} label="Chofer con más servicios" item={summary.topDriver} />
        <InsightItem icon={FileText} label="Guía con más files" item={summary.topGuideByFiles} />
        <InsightItem icon={Truck} label="Chofer con más files" item={summary.topDriverByFiles} />
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-border/70 bg-muted/40 p-0.5">
          <button
            type="button"
            onClick={() => setMode('trend')}
            aria-pressed={mode === 'trend'}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors',
              mode === 'trend' && 'bg-background text-foreground shadow-sm',
            )}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            Tendencia
          </button>
          <button
            type="button"
            onClick={() => setMode('vs')}
            aria-pressed={mode === 'vs'}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors',
              mode === 'vs' && 'bg-background text-foreground shadow-sm',
            )}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            VS
          </button>
        </div>

        {mode === 'vs' && (
          <ChartTypeToggle
            value={chartType}
            onChange={setChartType}
            allowed={['bar', 'line', 'area']}
          />
        )}
      </div>

      {mode === 'trend' ? (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-chart-1" />
              Servicios
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-chart-2" />
              Files
            </span>
          </div>

          <ChartContainer config={trendConfig} className="aspect-auto h-[300px] w-full">
            <LineChart data={snapshot.daily} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tickMargin={10}
                minTickGap={18}
                tick={{ fontSize: 10 }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={32}
                allowDecimals={false}
                tick={{ fontSize: 10 }}
              />
              <Tooltip content={<DailyTooltip />} />
              <Line
                type="monotone"
                dataKey="services"
                stroke="var(--color-services)"
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 0 }}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="files"
                stroke="var(--color-files)"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                activeDot={{ r: 3, strokeWidth: 0 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ChartContainer>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Select value={dimension} onValueChange={(value) => setDimension(value as EntityDimension)}>
              <SelectTrigger className="h-8 text-xs" aria-label="Dimensión de la comparación">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DIMENSIONS.map((item) => (
                  <SelectItem key={item.value} value={item.value} className="text-xs">
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={metric} onValueChange={(value) => setMetric(value as RankingMetric)}>
              <SelectTrigger className="h-8 text-xs" aria-label="Métrica de la comparación">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {METRICS.map((item) => (
                  <SelectItem key={item.value} value={item.value} className="text-xs">
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={keyA} onValueChange={setKeyA}>
              <SelectTrigger className="h-8 text-xs" aria-label="Primer elemento">
                <SelectValue placeholder="Elemento A" />
              </SelectTrigger>
              <SelectContent>
                {entityOptions.map((item) => (
                  <SelectItem key={item.value} value={item.value} className="text-xs">
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={keyB} onValueChange={setKeyB}>
              <SelectTrigger className="h-8 text-xs" aria-label="Segundo elemento">
                <SelectValue placeholder="Elemento B" />
              </SelectTrigger>
              <SelectContent>
                {entityOptions.map((item) => (
                  <SelectItem key={item.value} value={item.value} className="text-xs">
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!canCompare ? (
            <div className="mt-3 flex h-[280px] items-center justify-center rounded-xl border border-dashed border-border/70 bg-muted/20 px-6 text-center text-xs text-muted-foreground">
              Elige dos {dimensionLabel.toLocaleLowerCase('es')} para comparar.
            </div>
          ) : (
            <ChartContainer config={config} className="mt-3 aspect-auto h-[280px] w-full">
              {chartType === 'bar' ? (
                <BarChart data={comparisonData} margin={{ top: 12, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    tick={{ fontSize: 10 }}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={32}
                    allowDecimals={false}
                    tick={{ fontSize: 10 }}
                  />
                  <Tooltip content={<ChartTooltipContent indicator="dot" />} />
                  <Bar dataKey="a" fill="var(--color-a)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="b" fill="var(--color-b)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              ) : chartType === 'line' ? (
                <LineChart data={comparisonData} margin={{ top: 12, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} tick={{ fontSize: 10 }} />
                  <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip content={<ChartTooltipContent indicator="dot" />} />
                  <Line
                    type="monotone"
                    dataKey="a"
                    stroke="var(--color-a)"
                    strokeWidth={2}
                    dot={{ r: 3, strokeWidth: 0 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="b"
                    stroke="var(--color-b)"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={{ r: 3, strokeWidth: 0 }}
                    isAnimationActive={false}
                  />
                </LineChart>
              ) : (
                <AreaChart data={comparisonData} margin={{ top: 12, right: 8, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="vs-a-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--color-a)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="var(--color-a)" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="vs-b-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--color-b)" stopOpacity={0.24} />
                      <stop offset="95%" stopColor="var(--color-b)" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} tick={{ fontSize: 10 }} />
                  <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip content={<ChartTooltipContent indicator="dot" />} />
                  <Area
                    type="monotone"
                    dataKey="a"
                    stroke="var(--color-a)"
                    strokeWidth={2}
                    fill="url(#vs-a-fill)"
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="b"
                    stroke="var(--color-b)"
                    strokeWidth={2}
                    fill="url(#vs-b-fill)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              )}
            </ChartContainer>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
            {comparison.series.map((serie, index) => (
              <span key={serie.key} className="inline-flex items-center gap-1.5">
                <span className={cn('h-2 w-2 rounded-full', index === 0 ? 'bg-chart-1' : 'bg-chart-2')} />
                <span className="max-w-[10rem] truncate">{serie.label}</span>
                <span className="font-mono tabular-nums text-foreground">
                  {serie.total} {metricLabel.toLocaleLowerCase('es')}
                </span>
              </span>
            ))}
          </div>
        </>
      )}
    </ExportableCard>
  );
}
