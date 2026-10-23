"use client";

import { useId, useMemo, useRef, useState } from 'react';
import { Copy, Download, FileText, Loader2, Maximize2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Button } from '@/components/ui/button';
import { ChartContainer, type ChartConfig } from '@/components/ui/chart';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ChartTypeToggle } from '@/components/statistics/ChartTypeToggle';
import { ExportableCard } from '@/components/statistics/ExportableCard';
import { useToast } from '@/hooks/use-toast';
import { buildRanking, metricValue } from '@/lib/statistics/statsAggregator';
import {
  buildStatsExportFilename,
  copyStatsCardImage,
  exportStatsCardToPdf,
} from '@/lib/statistics/statsExport';
import { formatPeriodRange } from '@/lib/statistics/statsPeriod';
import type {
  ChartType,
  EntityDimension,
  RankedItem,
  RankingMetric,
  ServiceEvent,
  StatsPeriod,
} from '@/lib/statistics/types';
import { cn } from '@/lib/utils';

type DriverScope = 'own' | 'contractor';

const METRIC_LABELS: Record<RankingMetric, string> = {
  services: 'servicios',
  files: 'files',
  pax: 'pax',
};

const PIE_COLORS = [
  '#2563eb',
  '#0ea5e9',
  '#14b8a6',
  '#22c55e',
  '#eab308',
  '#f97316',
  '#ef4444',
  '#ec4899',
  '#a855f7',
  '#6366f1',
  '#64748b',
  '#84cc16',
];

interface RankingCardProps {
  eyebrow: string;
  subtitle: string;
  period: StatsPeriod;
  events: ServiceEvent[];
  metric: RankingMetric;
  color: 'chart-1' | 'chart-2';
  emptyLabel: string;
}

type ChartDatum = Omit<RankedItem, 'value'> & { metricValue: number };

function shorten(value: string, max = 19): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

const PIE_RADIAN = Math.PI / 180;

interface PieLabelPosition {
  y: number;
  side: 1 | -1;
}

/**
 * Places the outside labels in two columns (left/right) and pushes them apart
 * vertically so text never overlaps text. Labels keep the angular order of the
 * slices, so the leader lines do not cross each other.
 */
function layoutPieLabels(
  data: ChartDatum[],
  total: number,
  outerRadius: number,
  svgHeight: number,
  threshold: number,
): Map<number, PieLabelPosition> {
  const cy = svgHeight / 2;
  const top = 16;
  const bottom = svgHeight - 26;
  const minGap = 24;

  const entries: Array<{ index: number; rawY: number; side: 1 | -1; y: number }> = [];
  let cursor = 90;

  data.forEach((item, index) => {
    const share = total > 0 ? item.metricValue / total : 0;
    const sweep = share * 360;
    const mid = cursor - sweep / 2;
    cursor -= sweep;
    if (share < threshold) return;

    const radians = mid * PIE_RADIAN;
    entries.push({
      index,
      rawY: cy + outerRadius * Math.sin(-radians),
      side: Math.cos(-radians) >= 0 ? 1 : -1,
      y: cy + outerRadius * Math.sin(-radians),
    });
  });

  const positions = new Map<number, PieLabelPosition>();
  ([1, -1] as const).forEach((side) => {
    const sideEntries = entries
      .filter((entry) => entry.side === side)
      .sort((a, b) => a.rawY - b.rawY);
    const count = sideEntries.length;
    if (count === 0) return;

    const gap = count > 1 ? Math.min(minGap, (bottom - top) / (count - 1)) : 0;
    for (let index = 0; index < count; index += 1) {
      const previous = index > 0 ? sideEntries[index - 1].y + gap : top;
      sideEntries[index].y = Math.max(sideEntries[index].rawY, previous);
    }

    const overflow = sideEntries[count - 1].y - bottom;
    if (overflow > 0) {
      for (const entry of sideEntries) entry.y -= overflow;
    }
    const underflow = top - sideEntries[0].y;
    if (underflow > 0) {
      for (const entry of sideEntries) entry.y += underflow;
    }

    for (const entry of sideEntries) {
      positions.set(entry.index, { y: entry.y, side });
    }
  });

  return positions;
}

function renderPieLabel(
  props: {
    cx?: number;
    cy?: number;
    midAngle?: number;
    outerRadius?: number;
    index?: number;
  },
  positions: Map<number, PieLabelPosition>,
  data: ChartDatum[],
  total: number,
  variant: 'inline' | 'modal',
) {
  const { cx = 0, cy = 0, midAngle = 0, outerRadius = 0, index = 0 } = props;
  const position = positions.get(index);
  const item = data[index];
  if (!position || !item || total <= 0) return null;

  const cos = Math.cos(-midAngle * PIE_RADIAN);
  const sin = Math.sin(-midAngle * PIE_RADIAN);
  const edgeX = cx + (outerRadius + 2) * cos;
  const edgeY = cy + (outerRadius + 2) * sin;
  const elbowX = cx + (outerRadius + 14) * cos;
  const elbowY = cy + (outerRadius + 14) * sin;
  const columnX = cx + position.side * (outerRadius + 30);
  const textX = columnX + position.side * 4;
  const anchor = position.side > 0 ? 'start' : 'end';
  const color = PIE_COLORS[index % PIE_COLORS.length];
  const share = (item.metricValue / total) * 100;

  return (
    <g>
      <path
        d={`M${edgeX},${edgeY}L${elbowX},${elbowY}L${columnX},${elbowY}L${columnX},${position.y}`}
        stroke={color}
        strokeWidth={1}
        fill="none"
        opacity={0.8}
      />
      <text
        x={textX}
        y={position.y - 3}
        textAnchor={anchor}
        fontSize={9}
        fill="hsl(var(--foreground))"
      >
        {shorten(item.label, variant === 'modal' ? 18 : 13)}
      </text>
      <text
        x={textX}
        y={position.y + 8}
        textAnchor={anchor}
        fontSize={9}
        fill="hsl(var(--muted-foreground))"
      >
        {`${item.metricValue} · ${share.toFixed(0)}%`}
      </text>
    </g>
  );
}

function RankingTooltip({
  active,
  payload,
  metric,
}: {
  active?: boolean;
  payload?: Array<{ payload?: RankedItem }>;
  metric: RankingMetric;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const rows = [
    { label: 'Servicios', value: item.count, active: metric === 'services' },
    { label: 'Files', value: item.fileCount, active: metric === 'files' },
    { label: 'Pax', value: item.pax, active: metric === 'pax' },
  ];

  return (
    <div className="min-w-[11rem] rounded-lg border border-border/70 bg-popover px-3 py-2.5 text-xs shadow-xl">
      <p className="font-medium">{item.label}</p>
      <div className="mt-2 space-y-1.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-4">
            <span className={row.active ? 'text-foreground' : 'text-muted-foreground'}>
              {row.label}
            </span>
            <span className={cn('font-mono tabular-nums', row.active && 'font-semibold')}>
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function RankingChart({
  data,
  config,
  chartType,
  height,
  metric,
  gradientId,
  variant,
}: {
  data: ChartDatum[];
  config: ChartConfig;
  chartType: ChartType;
  height: number;
  metric: RankingMetric;
  gradientId: string;
  variant: 'inline' | 'modal';
}) {
  const tooltip = <RankingTooltip metric={metric} />;
  const labelWidth = variant === 'modal' ? 190 : 112;
  const labelMax = variant === 'modal' ? 26 : 19;

  if (chartType === 'pie') {
    const total = data.reduce((sum, item) => sum + item.metricValue, 0);
    const isModal = variant === 'modal';
    const svgHeight = isModal ? 320 : 240;
    const outerRadius = isModal ? 118 : 64;
    const positions = layoutPieLabels(
      data,
      total,
      outerRadius,
      svgHeight,
      isModal ? 0.04 : 0.03,
    );

    return (
      <div className="flex flex-col" style={{ height: isModal ? height : 360 }}>
        <ChartContainer config={config} className="aspect-auto w-full" style={{ height: svgHeight }}>
          <PieChart margin={{ top: 6, right: 6, bottom: 6, left: 6 }}>
            <Tooltip content={tooltip} />
            <Pie
              data={data}
              dataKey="metricValue"
              nameKey="label"
              startAngle={90}
              endAngle={-270}
              innerRadius={isModal ? 64 : 38}
              outerRadius={outerRadius}
              paddingAngle={1}
              strokeWidth={0}
              isAnimationActive={false}
              label={(labelProps) => renderPieLabel(labelProps, positions, data, total, variant)}
              labelLine={false}
            >
              {data.map((item, index) => (
                <Cell key={item.key} fill={PIE_COLORS[index % PIE_COLORS.length]} />
              ))}
            </Pie>
          </PieChart>
        </ChartContainer>
        <div
          className={cn(
            'mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[10px]',
            isModal ? 'max-h-[110px] shrink-0 overflow-y-auto md:grid-cols-3' : 'flex-1 overflow-y-auto',
          )}
        >
          {data.map((item, index) => {
            const share = total > 0 ? (item.metricValue / total) * 100 : 0;
            return (
              <div key={item.key} className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }}
                />
                <span className="truncate text-muted-foreground">{item.label}</span>
                <span className="ml-auto font-mono tabular-nums">
                  {item.metricValue} · {share.toFixed(0)}%
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (chartType === 'bar') {
    return (
      <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
        <BarChart data={data} layout="vertical" margin={{ top: 18, right: 40, left: 2, bottom: 8 }}>
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="label"
            width={labelWidth}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 10 }}
            tickFormatter={(value: string) => shorten(value, labelMax)}
          />
          <Tooltip cursor={{ fill: 'hsl(var(--muted) / 0.7)' }} content={tooltip} />
          <Bar dataKey="metricValue" radius={[0, 6, 6, 0]} barSize={16} isAnimationActive={false}>
            {data.map((item, index) => (
              <Cell
                key={item.key}
                fill="var(--color-value)"
                fillOpacity={Math.max(0.45, 1 - index * 0.07)}
              />
            ))}
            <LabelList
              dataKey="metricValue"
              position="right"
              className="fill-muted-foreground font-mono text-[10px]"
            />
          </Bar>
        </BarChart>
      </ChartContainer>
    );
  }

  const axisProps = {
    dataKey: 'label',
    tickLine: false,
    axisLine: false,
    interval: 0,
    angle: -28,
    textAnchor: 'end' as const,
    height: 70,
    tick: { fontSize: 9 },
    tickFormatter: (value: string) => shorten(value, variant === 'modal' ? 18 : 13),
    minTickGap: variant === 'modal' ? 0 : 8,
  };

  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      {chartType === 'line' ? (
        <LineChart data={data} margin={{ top: 12, right: 16, left: -12, bottom: 20 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis {...axisProps} />
          <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} tick={{ fontSize: 10 }} />
          <Tooltip cursor={{ stroke: 'hsl(var(--border))', strokeDasharray: '3 3' }} content={tooltip} />
          <Line
            type="monotone"
            dataKey="metricValue"
            stroke="var(--color-value)"
            strokeWidth={2}
            dot={{ r: 2.5, strokeWidth: 0, fill: 'var(--color-value)' }}
            isAnimationActive={false}
          />
        </LineChart>
      ) : (
        <AreaChart data={data} margin={{ top: 12, right: 16, left: -12, bottom: 20 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-value)" stopOpacity={0.3} />
              <stop offset="95%" stopColor="var(--color-value)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis {...axisProps} />
          <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} tick={{ fontSize: 10 }} />
          <Tooltip cursor={{ stroke: 'hsl(var(--border))', strokeDasharray: '3 3' }} content={tooltip} />
          <Area
            type="monotone"
            dataKey="metricValue"
            stroke="var(--color-value)"
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            isAnimationActive={false}
          />
        </AreaChart>
      )}
    </ChartContainer>
  );
}

export function RankingCard({
  eyebrow,
  subtitle,
  period,
  events,
  metric,
  color,
  emptyLabel,
}: RankingCardProps) {
  const [dimension, setDimension] = useState<'guide' | 'driver'>('guide');
  const [driverScope, setDriverScope] = useState<DriverScope>('own');
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [open, setOpen] = useState(false);
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState<'copy' | 'pdf' | null>(null);
  const { toast } = useToast();

  const rankingDimension: EntityDimension = dimension === 'guide' ? 'guide' : driverScope;
  const items = useMemo(
    () => buildRanking(events, rankingDimension, metric),
    [events, rankingDimension, metric],
  );
  const metricLabel = METRIC_LABELS[metric];
  const periodLabel = formatPeriodRange(period);
  const dimensionLabel = dimension === 'guide'
    ? 'Guías'
    : driverScope === 'own' ? 'Choferes propios' : 'Contratistas';
  const title = `${dimensionLabel} con más ${metricLabel} en ${periodLabel}`;

  const toData = (list: RankedItem[]): ChartDatum[] => list.map((item) => ({
    ...item,
    metricValue: metricValue(item, metric),
  }));

  const data = toData(items.slice(0, 8));
  const modalData = toData(items);
  const total = items.reduce((sum, item) => sum + metricValue(item, metric), 0);
  const gradientId = `ranking-area-${useId().replace(/:/g, '')}`;
  const modalGradientId = `${gradientId}-modal`;
  const modalHeight = chartType === 'pie'
    ? 470
    : Math.min(1400, Math.max(360, items.length * 26));
  const modalSubtitle = `${periodLabel} · ${items.length} ${dimensionLabel.toLocaleLowerCase('es')} · ${total.toLocaleString('es-BO')} ${metricLabel}`;

  const handleExport = async (format: 'copy' | 'pdf') => {
    const node = modalBodyRef.current;
    if (!node || exporting) return;

    setExporting(format);
    try {
      if (format === 'copy') {
        const result = await copyStatsCardImage(node);
        if (result === 'copied' || result === 'shared') {
          toast({
            title: 'Captura copiada',
            description: 'Ya podés pegarla con Ctrl+V en WhatsApp, Word o donde la necesites.',
          });
        } else if (result === 'downloaded') {
          toast({
            title: 'Captura descargada',
            description: 'Tu navegador no permite copiar imágenes; se guardó el PNG.',
          });
        } else {
          toast({
            title: 'No se pudo copiar la captura',
            description: 'Intenta de nuevo o descargala en PDF.',
            variant: 'destructive',
          });
        }
        return;
      }

      const filename = buildStatsExportFilename(
        title,
        period.startMonth,
        period.endMonth,
        'pdf',
      );
      await exportStatsCardToPdf(node, { title, subtitle: modalSubtitle, filename });
      toast({ title: 'PDF exportado', description: filename });
    } catch (cause) {
      toast({
        title: 'No se pudo exportar',
        description: cause instanceof Error ? cause.message : 'Intenta nuevamente.',
        variant: 'destructive',
      });
    } finally {
      setExporting(null);
    }
  };

  const config = {
    value: { label: metricLabel, color: `hsl(var(--${color}))` },
  } satisfies ChartConfig;

  return (
    <>
      <ExportableCard
        eyebrow={eyebrow}
        title={title}
        subtitle={subtitle}
        period={period}
        badge={(
          <span className="rounded-full border border-border/70 bg-muted/40 px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
            {total.toLocaleString('es-BO')} {metricLabel}
          </span>
        )}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Select
            value={dimension}
            onValueChange={(value) => setDimension(value as 'guide' | 'driver')}
          >
            <SelectTrigger className="h-8 w-[8.5rem] text-xs" aria-label="Dimensión del ranking">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="guide" className="text-xs">Guías</SelectItem>
              <SelectItem value="driver" className="text-xs">Choferes</SelectItem>
            </SelectContent>
          </Select>

          {dimension === 'driver' && (
            <Select
              value={driverScope}
              onValueChange={(value) => setDriverScope(value as DriverScope)}
            >
              <SelectTrigger className="h-8 w-[8.5rem] text-xs" aria-label="Tipo de chofer">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="own" className="text-xs">Propios</SelectItem>
                <SelectItem value="contractor" className="text-xs">Contratistas</SelectItem>
              </SelectContent>
            </Select>
          )}

          <div className="ml-auto flex items-center gap-1.5">
            <ChartTypeToggle value={chartType} onChange={setChartType} />
            {items.length > 8 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpen(true)}
                className="h-8 gap-1 px-2 text-[11px]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Ver todos ({items.length})
              </Button>
            )}
          </div>
        </div>

        {items.length === 0 ? (
          <div className="flex h-[268px] items-center justify-center rounded-xl border border-dashed border-border/70 bg-muted/20 px-6 text-center text-xs text-muted-foreground">
            {emptyLabel}
          </div>
        ) : (
          <RankingChart
            data={data}
            config={config}
            chartType={chartType}
            height={268}
            metric={metric}
            gradientId={gradientId}
            variant="inline"
          />
        )}
      </ExportableCard>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] w-[min(96vw,80rem)] max-w-[min(96vw,80rem)] overflow-y-auto p-0">
          <div ref={modalBodyRef} className="space-y-4 rounded-lg bg-background p-6">
            <DialogHeader>
              <DialogTitle className="pr-8 text-lg">{title}</DialogTitle>
              <DialogDescription>{modalSubtitle}</DialogDescription>
            </DialogHeader>

            <div
              data-export-ignore="true"
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <ChartTypeToggle value={chartType} onChange={setChartType} />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1 px-2 text-[11px]"
                    disabled={exporting !== null}
                  >
                    {exporting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    Descargar
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onSelect={() => void handleExport('copy')}>
                    <Copy className="h-4 w-4" />
                    Copiar captura
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void handleExport('pdf')}>
                    <FileText className="h-4 w-4" />
                    Documento PDF
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <RankingChart
              data={modalData}
              config={config}
              chartType={chartType}
              height={modalHeight}
              metric={metric}
              gradientId={modalGradientId}
              variant="modal"
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
