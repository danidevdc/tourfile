"use client";

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CalendarDays,
  Clock3,
  Database,
  FileText,
  Layers3,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { InsightsTrendCard } from './InsightsTrendCard';
import { KpiCard } from './KpiCard';
import { MatrixCard } from './MatrixCard';
import { RankingCard } from './RankingCard';
import { MultiSelectFilter } from '@/components/statistics/MultiSelectFilter';
import { PeriodPicker, type PeriodPreset } from '@/components/statistics/PeriodPicker';
import { useStatistics } from '@/hooks/useStatistics';
import { cn } from '@/lib/utils';
import { buildStatsExportSubtitle } from '@/lib/statistics/statsExport';
import {
  createEmptyFilters,
  hasActiveFilters,
} from '@/lib/statistics/statsFilters';
import {
  getDefaultPeriod,
  getMonthRange,
  isValidMonthKey,
  MAX_STATS_PERIOD_MONTHS,
  resolveStatsPeriod,
  formatPeriodRange,
} from '@/lib/statistics/statsPeriod';
import type { StatsFilters } from '@/lib/statistics/types';

const PRESET_MONTHS: Record<Exclude<PeriodPreset, 'custom'>, number> = {
  '1m': 1,
  '3m': 3,
  '6m': 6,
  '12m': 12,
};

function formatNumber(value: number): string {
  return value.toLocaleString('es-BO');
}

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/5 px-2 py-1 text-[10px] font-medium text-primary">
      {label}
      <button
        type="button"
        onClick={onRemove}
        className="rounded-full p-0.5 transition-colors hover:bg-primary/10"
        aria-label={`Quitar filtro ${label}`}
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

function LoadingState() {
  return (
    <div className="mt-5 space-y-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
        Leyendo los meses seleccionados...
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-[150px] rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-[360px] rounded-xl" />
        <Skeleton className="h-[360px] rounded-xl" />
      </div>
      <div className="grid gap-4 xl:grid-cols-[0.85fr_1.45fr]">
        <Skeleton className="h-[360px] rounded-xl" />
        <Skeleton className="h-[360px] rounded-xl" />
      </div>
    </div>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card className="mt-5 border-destructive/30 bg-destructive/5">
      <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="rounded-2xl border border-destructive/20 bg-destructive/10 p-4 text-destructive">
          <AlertTriangle className="h-8 w-8" />
        </div>
        <h2 className="mt-4 text-lg font-semibold">No pudimos cargar las estadísticas</h2>
        <p className="mt-1 max-w-lg text-sm text-muted-foreground">{message}</p>
        <Button type="button" variant="outline" onClick={onRetry} className="mt-5">
          <RefreshCw className="h-4 w-4" />
          Reintentar
        </Button>
      </CardContent>
    </Card>
  );
}

function EmptyState({
  hasFilters,
  onClearFilters,
  onExpand,
}: {
  hasFilters: boolean;
  onClearFilters: () => void;
  onExpand: () => void;
}) {
  return (
    <Card className="mt-5 border-dashed border-border/80 shadow-none">
      <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="rounded-2xl border border-primary/15 bg-primary/10 p-4 text-primary">
          <BarChart3 className="h-8 w-8" />
        </div>
        <h2 className="mt-4 text-lg font-semibold">
          {hasFilters ? 'Los filtros no dejan servicios' : 'Este periodo todavía no tiene servicios'}
        </h2>
        <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
          {hasFilters
            ? 'Quita uno o más filtros para volver a ver el periodo completo.'
            : 'Amplía el rango para incluir más meses.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {hasFilters ? (
            <Button type="button" onClick={onClearFilters}>
              <X className="h-4 w-4" />
              Limpiar filtros
            </Button>
          ) : (
            <Button type="button" onClick={onExpand}>
              <Layers3 className="h-4 w-4" />
              Ampliar a 6 meses
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function StatisticsDashboard() {
  const {
    period,
    applyPeriod,
    applyMonthFilter,
    refresh,
    isLoading,
    error,
    loadedAt,
    filters,
    setFilters,
    options,
    snapshot,
    selectedLabels,
    totalLoadedOrders,
  } = useStatistics();

  const [preset, setPreset] = useState<PeriodPreset>('1m');
  const [customStart, setCustomStart] = useState(period.startMonth);
  const [customEnd, setCustomEnd] = useState(period.endMonth);
  const [customError, setCustomError] = useState<string | null>(null);

  useEffect(() => {
    setCustomStart(period.startMonth);
    setCustomEnd(period.endMonth);
  }, [period.startMonth, period.endMonth]);

  const subtitle = buildStatsExportSubtitle(period, selectedLabels);
  const activeFilters = hasActiveFilters(filters);
  const selectedMonths = filters.months.length > 0 ? filters.months : period.months;
  const hasLoadedData = snapshot.totalEvents > 0;
  const hasVisibleData = snapshot.events.length > 0;

  const removeFilter = (dimension: keyof StatsFilters, value: string) => {
    setFilters((previous) => ({
      ...previous,
      [dimension]: previous[dimension].filter((item) => item !== value),
    }));
  };

  const clearFilters = () => {
    setFilters(createEmptyFilters());
  };

  const handlePresetChange = (next: PeriodPreset) => {
    setPreset(next);
    setCustomError(null);
    if (next === 'custom') return;

    const now = new Date();
    const range = getDefaultPeriod(now, PRESET_MONTHS[next]);
    applyPeriod(resolveStatsPeriod(range.startMonth, range.endMonth));
  };

  const handleApplyCustom = () => {
    if (!isValidMonthKey(customStart) || !isValidMonthKey(customEnd)) {
      setCustomError('Selecciona un mes inicial y un mes final válidos.');
      return;
    }

    const months = getMonthRange(customStart, customEnd);
    if (months.length === 0) {
      setCustomError('El rango de meses no es válido.');
      return;
    }
    if (months.length > MAX_STATS_PERIOD_MONTHS) {
      setCustomError(`El rango no puede superar ${MAX_STATS_PERIOD_MONTHS} meses.`);
      return;
    }

    setCustomError(null);
    applyPeriod(resolveStatsPeriod(customStart, customEnd));
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
        <section className="relative overflow-hidden rounded-[1.75rem] border border-border/70 bg-card shadow-sm">
          <div
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
              backgroundImage: 'linear-gradient(hsl(var(--border) / 0.45) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--border) / 0.45) 1px, transparent 1px)',
              backgroundSize: '28px 28px',
              maskImage: 'linear-gradient(to bottom, black, transparent 88%)',
            }}
          />
          <div className="pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative p-5 sm:p-7 lg:p-8">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <Link
                  href="/home"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Volver al inicio
                </Link>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                  Estadísticas de OP
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="rounded-xl border border-border/70 bg-background/75 px-3 py-2">
                  <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground">
                    Periodo
                  </p>
                  <p className="mt-0.5 text-sm font-medium">
                    {formatPeriodRange(period, 'short')}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={refresh}
                  disabled={isLoading}
                  aria-label="Actualizar datos"
                  title="Volver a consultar Firestore"
                >
                  <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} />
                </Button>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/75 px-2.5 py-1 text-muted-foreground">
                <Database className="h-3 w-3" />
                {period.loadMonths.length} meses leídos
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/75 px-2.5 py-1 text-muted-foreground">
                <Layers3 className="h-3 w-3" />
                {formatNumber(totalLoadedOrders)} órdenes
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/75 px-2.5 py-1 text-muted-foreground">
                <Zap className="h-3 w-3" />
                Filtros locales · 0 lecturas
              </span>
              {loadedAt && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/75 px-2.5 py-1 text-muted-foreground">
                  <Clock3 className="h-3 w-3" />
                  Actualizado {loadedAt.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>
          </div>
        </section>

        <div className="mt-4">
          <PeriodPicker
            period={period}
            preset={preset}
            onPresetChange={handlePresetChange}
            customStart={customStart}
            customEnd={customEnd}
            onCustomStartChange={(value) => {
              setCustomStart(value);
              setCustomError(null);
            }}
            onCustomEndChange={(value) => {
              setCustomEnd(value);
              setCustomError(null);
            }}
            onApplyCustom={handleApplyCustom}
            customError={customError}
            isLoading={isLoading}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex items-center gap-2 sm:w-40 sm:shrink-0">
                <div className="rounded-lg border border-border/70 bg-muted/40 p-1.5 text-muted-foreground">
                  <SlidersHorizontal className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-medium">Meses</p>
                  <p className="text-[11px] text-muted-foreground">Seleccionados del periodo</p>
                </div>
              </div>

              <div className="flex-1 sm:max-w-xs">
                <MultiSelectFilter
                  label="Meses"
                  icon={<CalendarDays className="h-3.5 w-3.5" />}
                  options={options.months}
                  selected={selectedMonths}
                  onChange={applyMonthFilter}
                  placeholder="Todos los meses"
                  searchPlaceholder="Buscar mes..."
                />
              </div>

              {activeFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearFilters}
                  className="self-start text-muted-foreground sm:self-auto"
                >
                  <X className="h-3.5 w-3.5" />
                  Limpiar
                </Button>
              )}
            </div>

            {activeFilters && (
              <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/60 pt-3">
                {selectedLabels.months.map((label, index) => (
                  <FilterChip
                    key={`month-${filters.months[index]}`}
                    label={`Mes: ${label}`}
                    onRemove={() => removeFilter('months', filters.months[index])}
                  />
                ))}
              </div>
            )}
          </PeriodPicker>
        </div>

        {error && (hasLoadedData || isLoading) && (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-medium">No se pudieron actualizar los datos</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{error}</p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={refresh}>
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar
            </Button>
          </div>
        )}

        {isLoading && !hasLoadedData ? (
          <LoadingState />
        ) : !isLoading && error && !hasLoadedData ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : !hasVisibleData ? (
          <EmptyState
            hasFilters={activeFilters}
            onClearFilters={clearFilters}
            onExpand={() => handlePresetChange('6m')}
          />
        ) : (
          <>
            <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiCard
                label="Files"
                value={formatNumber(snapshot.summary.files)}
                detail={`${period.months.length} ${period.months.length === 1 ? 'mes' : 'meses'} en el periodo`}
                icon={FileText}
                tone="primary"
              />
              <KpiCard
                label="Servicios"
                value={formatNumber(snapshot.summary.services)}
                detail={`${snapshot.summary.averageServicesPerFile.toFixed(1)} por file`}
                icon={Layers3}
                tone="cyan"
              />
              <KpiCard
                label="Pax"
                value={formatNumber(snapshot.summary.pax)}
                detail="Pasajeros en files únicos"
                icon={Users}
                tone="violet"
              />
              <KpiCard
                label="Guías activas"
                value={formatNumber(snapshot.summary.guides)}
                detail={`${snapshot.summary.drivers} choferes`}
                icon={UserCheck}
                tone="amber"
              />
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <RankingCard
                eyebrow="01 / Servicios"
                subtitle={subtitle}
                period={period}
                events={snapshot.events}
                metric="services"
                color="chart-1"
                emptyLabel="No hay datos para esta dimensión."
              />
              <RankingCard
                eyebrow="02 / Files"
                subtitle={subtitle}
                period={period}
                events={snapshot.events}
                metric="files"
                color="chart-2"
                emptyLabel="No hay datos para esta dimensión."
              />
            </div>

            <div className="mt-4">
              <InsightsTrendCard
                snapshot={snapshot}
                period={period}
                subtitle={subtitle}
                options={options}
              />
            </div>

            {snapshot.matrix && (
              <div className="mt-4">
                <MatrixCard snapshot={snapshot} period={period} subtitle={subtitle} />
              </div>
            )}

            <footer className="mt-8 flex flex-col gap-1 border-t border-border/60 py-4 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>TourFile · Estadísticas de OP</span>
              <span>La matriz aparece con periodos de 6 meses o más.</span>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
