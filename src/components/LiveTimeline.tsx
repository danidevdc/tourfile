"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Maximize2,
  Minimize2,
  Search,
  Users,
  X,
} from 'lucide-react';
import { addDays, format, isSameDay, parse, startOfDay } from 'date-fns';
import { es } from 'date-fns/locale';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { getServiceOrdersByMonth, type StoredServiceOrder } from '@/lib/serviceOrderStorage';
import { getMonthKey } from '@/lib/orderMonth';
import {
  buildOrderTimelines,
  buildTimelineRange,
  filterTimelines,
  filterTimelinesByMonth,
  findScrollRowIndex,
  formatTimelinePerson,
  getNowMarker,
  getTimelineStats,
  getVisibleRows,
  type OrderTimeline,
  type TimelineFilters,
  type TimelineStatus,
  type VisibleSegment,
} from '@/lib/orderTimeline';

interface LiveTimelineProps {
  isActive?: boolean;
  /** Optional data for previews/tests. When provided, Firestore is not queried. */
  orders?: StoredServiceOrder[];
}

const RAIL_WIDTH = 'w-[116px] shrink-0 sm:w-[184px] lg:w-[224px]';
const ROW_HEIGHT = 98;
const RANGE_RADIUS = 5;
const MIN_DAY_WIDTH = 96;

const STATUS_META: Record<TimelineStatus, { label: string; dot: string; chip: string }> = {
  active: {
    label: 'En curso',
    dot: 'bg-emerald-500',
    chip: 'bg-emerald-500 text-white',
  },
  upcoming: {
    label: 'Próxima',
    dot: 'bg-sky-500',
    chip: 'bg-sky-500 text-white',
  },
  completed: {
    label: 'Completada',
    dot: 'bg-slate-400',
    chip: 'bg-secondary text-secondary-foreground',
  },
};

const STATUS_FILTERS: Array<{ value: TimelineFilters['status']; label: string; dot?: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'active', label: 'En curso', dot: 'bg-emerald-500' },
  { value: 'upcoming', label: 'Próximas', dot: 'bg-sky-500' },
  { value: 'completed', label: 'Completadas', dot: 'bg-slate-400' },
];

function segmentTooltip(timeline: OrderTimeline, segment: VisibleSegment): string {
  return [
    `${timeline.file} · ${timeline.groupName}`,
    timeline.pax ? `${timeline.pax} pax` : null,
    segment.guide ? `Guía: ${segment.guide}` : null,
    segment.driver ? `Chofer: ${segment.driver}` : null,
    segment.serviceCount && segment.serviceCount > 1
      ? `${segment.serviceCount} servicios ese día`
      : null,
  ].filter(Boolean).join(' · ');
}

function ServiceBar({
  timeline,
  segment,
}: {
  timeline: OrderTimeline;
  segment: VisibleSegment;
}) {
  const width = segment.width;
  const title = segmentTooltip(timeline, segment);
  const pax = timeline.pax.trim();
  const showGuide = Boolean(segment.guide) && width >= 7;
  const showDriver = Boolean(segment.driver) && width >= 7;
  const showPax = Boolean(pax) && width >= 7;

  return (
    <div
      role="group"
      aria-label={title}
      title={title}
      tabIndex={0}
      className="absolute top-1/2 z-10 flex h-[62px] -translate-y-1/2 cursor-default items-center gap-1 overflow-hidden rounded-lg border border-black/10 px-1.5 shadow-sm transition-[transform,box-shadow] duration-200 hover:z-20 hover:scale-[1.015] hover:shadow-lg focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
      style={{
        left: `${segment.left}%`,
        width: `${width}%`,
        backgroundColor: timeline.color,
        minWidth: 6,
      }}
    >
      {(showGuide || showDriver) && (
        <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-0.5">
          {showGuide && (
            <span className="inline-flex min-w-0 max-w-full items-center gap-0.5 rounded-full bg-white/75 px-0.5 py-0.5 text-[9px] font-semibold leading-none text-gray-900">
              <span className="min-w-0 truncate">
                {formatTimelinePerson(segment.guide)}
              </span>
            </span>
          )}
          {showDriver && (
            <span className="inline-flex min-w-0 max-w-full items-center gap-0.5 rounded-full bg-gray-900/10 px-0.5 py-0.5 text-[9px] font-semibold leading-none text-gray-900">
              <span className="min-w-0 truncate">
                {formatTimelinePerson(segment.driver)}
              </span>
            </span>
          )}
        </div>
      )}
      {showPax && (
        <span
          aria-label={`${pax} pasajeros`}
          className="shrink-0 rounded-full bg-gray-900/10 px-1 py-0.5 text-[9px] font-bold leading-none text-gray-900"
        >
          ×{pax}
        </span>
      )}
    </div>
  );
}

function TimelineSkeleton() {
  return (
    <Card className="shadow-lg">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <Calendar className="animate-pulse text-primary" />
          Timeline en Vivo <Badge variant="outline" className="ml-2">BETA</Badge>
        </CardTitle>
        <CardDescription>Vista en tiempo real de órdenes de servicio</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex h-40 items-center justify-center gap-3 text-muted-foreground">
          <Calendar className="h-7 w-7 animate-spin text-primary" />
          <span className="text-sm">Cargando órdenes…</span>
        </div>
      </CardContent>
    </Card>
  );
}

export function LiveTimeline({ isActive = true, orders: providedOrders }: LiveTimelineProps) {
  const [loadedOrders, setLoadedOrders] = useState<StoredServiceOrder[]>([]);
  const [isLoading, setIsLoading] = useState(providedOrders === undefined);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [centerDate, setCenterDate] = useState(() => startOfDay(new Date()));
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<TimelineFilters['status']>('all');
  const [isMounted, setIsMounted] = useState(false);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const pendingScrollDate = useRef<Date | null>(null);
  const centerDateRef = useRef(centerDate);
  const fetchRequestId = useRef(0);

  const todayKey = format(currentTime, 'yyyy-MM-dd');
  const today = useMemo(
    () => parse(todayKey, 'yyyy-MM-dd', new Date()),
    [todayKey],
  );

  const visibleMonthKey = useMemo(() => getMonthKey(centerDate), [centerDate]);

  const fetchOrderTimelines = useCallback(async (monthKey: string) => {
    const requestId = fetchRequestId.current + 1;
    fetchRequestId.current = requestId;

    setIsLoading(true);
    setError(null);
    try {
      const monthOrders = await getServiceOrdersByMonth(monthKey);
      if (requestId !== fetchRequestId.current) return;
      setLoadedOrders(monthOrders);
    } catch (fetchError) {
      if (requestId !== fetchRequestId.current) return;
      console.error('Error fetching order timelines:', fetchError);
      setError('No se pudieron cargar las órdenes. Intenta nuevamente.');
    } finally {
      if (requestId === fetchRequestId.current) {
        setIsLoading(false);
      }
    }
  }, []);

  const orders = providedOrders ?? loadedOrders;

  useEffect(() => {
    setIsMounted(true);
    const timer = setInterval(() => setCurrentTime(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isActive) {
      setIsLoading(false);
      return;
    }

    if (providedOrders !== undefined) {
      setIsLoading(false);
      return;
    }

    fetchOrderTimelines(visibleMonthKey);
    const refreshInterval = setInterval(
      () => fetchOrderTimelines(visibleMonthKey),
      30 * 60 * 1000,
    );
    return () => {
      clearInterval(refreshInterval);
      fetchRequestId.current += 1;
    };
  }, [fetchOrderTimelines, isActive, providedOrders, visibleMonthKey]);

  const timelines = useMemo(
    () => buildOrderTimelines(orders, today),
    [orders, today],
  );

  // The counters follow the month being browsed, using the date encoded in the
  // ODS_..._<MONTH>_<YEAR>_ file name (not the Firestore creation date).
  const monthTimelines = useMemo(
    () => filterTimelinesByMonth(timelines, centerDate),
    [timelines, centerDate],
  );

  const range = useMemo(
    () => buildTimelineRange(centerDate, { before: RANGE_RADIUS, after: RANGE_RADIUS }),
    [centerDate],
  );

  const stats = useMemo(() => getTimelineStats(monthTimelines), [monthTimelines]);

  const filters = useMemo<TimelineFilters>(() => ({ query, status }), [query, status]);
  const filteredTimelines = useMemo(
    () => filterTimelines(monthTimelines, filters),
    [monthTimelines, filters],
  );
  const rows = useMemo(
    () => getVisibleRows(filteredTimelines, range),
    [filteredTimelines, range],
  );

  const serviceLoadByDay = useMemo(() => {
    const loads = new Map<number, number>();
    filteredTimelines.forEach((timeline) => {
      timeline.dailyAssignments.forEach((_assignment, timestamp) => {
        loads.set(timestamp, (loads.get(timestamp) ?? 0) + 1);
      });
    });
    return loads;
  }, [filteredTimelines]);

  const nowMarker = useMemo(
    () => getNowMarker(range, currentTime),
    [currentTime, range],
  );

  const isCenterToday = isSameDay(centerDate, today);
  const hasFilters = query.trim().length > 0 || status !== 'all';
  const monthName = format(centerDate, 'MMMM', { locale: es });
  const monthLabel = monthName.charAt(0).toUpperCase() + monthName.slice(1);
  const monthYearLabel = `${monthLabel} ${format(centerDate, 'yyyy', { locale: es })}`;

  const scrollToDate = useCallback((targetDate: Date) => {
    const scrollContainer = scrollAreaRef.current?.querySelector<HTMLElement>(
      '[data-radix-scroll-area-viewport]',
    );
    const targetIndex = findScrollRowIndex(
      rows.map((row) => row.timeline),
      targetDate,
    );
    if (!scrollContainer || targetIndex === null) return;

    const targetRow = scrollContainer.querySelector<HTMLElement>(
      `[data-row-index="${targetIndex}"]`,
    );
    if (targetRow) {
      scrollContainer.scrollTo({
        top: Math.max(0, targetRow.offsetTop - 84 - ROW_HEIGHT / 2),
        behavior: 'smooth',
      });
    } else {
      scrollContainer.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [rows]);

  useEffect(() => {
    if (!pendingScrollDate.current) return;
    const target = pendingScrollDate.current;
    pendingScrollDate.current = null;
    scrollToDate(target);
  }, [centerDate, scrollToDate]);

  // Keep the focused day horizontally centered on narrow screens, where the
  // board is wider than the viewport and the rail stays sticky on the left.
  useEffect(() => {
    const viewport = scrollAreaRef.current?.querySelector<HTMLElement>(
      '[data-radix-scroll-area-viewport]',
    );
    if (!viewport || typeof window.requestAnimationFrame !== 'function') return;

    const frame = window.requestAnimationFrame(() => {
      const centerCell = viewport.querySelector<HTMLElement>(
        `[data-day-index="${RANGE_RADIUS}"]`,
      );
      const rail = viewport.querySelector<HTMLElement>('[data-timeline-rail]');
      if (!centerCell) return;

      const railWidth = rail?.getBoundingClientRect().width ?? 0;
      const visibleCenter = railWidth + Math.max(0, viewport.clientWidth - railWidth) / 2;
      viewport.scrollLeft = Math.max(
        0,
        centerCell.offsetLeft + centerCell.offsetWidth / 2 - visibleCenter,
      );
    });

    return () => window.cancelAnimationFrame(frame);
  }, [centerDate, isFullscreen]);

  const goToDate = useCallback((date: Date) => {
    const normalized = startOfDay(date);
    centerDateRef.current = normalized;
    setIsTransitioning(true);
    pendingScrollDate.current = normalized;
    setCenterDate(normalized);
    window.setTimeout(() => setIsTransitioning(false), 220);
  }, []);

  const goToPreviousDay = useCallback(
    () => goToDate(addDays(centerDateRef.current, -1)),
    [goToDate],
  );
  const goToNextDay = useCallback(
    () => goToDate(addDays(centerDateRef.current, 1)),
    [goToDate],
  );
  const goToToday = useCallback(() => goToDate(today), [goToDate, today]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToPreviousDay();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToNextDay();
    } else if (event.key === 'Home') {
      event.preventDefault();
      goToToday();
    }
  };

  const clearFilters = () => {
    setQuery('');
    setStatus('all');
  };

  if (!isActive) return null;
  if (isLoading) return <TimelineSkeleton />;

  if (error) {
    return (
      <Card className="shadow-lg">
        <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <AlertCircle className="h-9 w-9 text-destructive" />
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button variant="outline" onClick={() => fetchOrderTimelines(visibleMonthKey)}>Reintentar</Button>
        </CardContent>
      </Card>
    );
  }

  if (timelines.length === 0) {
    return (
      <Card className="shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <Calendar className="text-primary" />
            Timeline en Vivo <Badge variant="outline" className="ml-2">BETA</Badge>
          </CardTitle>
          <CardDescription>Vista en tiempo real de órdenes de servicio</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-36 flex-col items-center justify-center text-muted-foreground">
            <AlertCircle className="mb-2 h-8 w-8" />
            <p>No hay órdenes activas.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className={cn(
        'shadow-lg transition-all duration-300',
        isFullscreen && 'fixed inset-2 z-50 sm:inset-4',
      )}
    >
      <CardHeader className="space-y-3 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-xl">
              <Calendar className="text-primary" />
              Timeline en Vivo <Badge variant="outline" className="ml-1">BETA</Badge>
            </CardTitle>
            <CardDescription className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <span className="relative flex h-2 w-2">
                  {stats.activeToday > 0 && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  )}
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                {stats.activeToday} {stats.activeToday === 1 ? 'orden activa hoy' : 'órdenes activas hoy'}
              </span>
              <span className="hidden text-border sm:inline">|</span>
              <span>{stats.upcoming} próximas</span>
              <span className="hidden text-border sm:inline">|</span>
              <span>{stats.completed} completadas</span>
              <span className="hidden text-border sm:inline">|</span>
              <span
                title="Los contadores se calculan con la fecha del nombre ODS del file"
                className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground"
              >
                <Calendar className="h-3 w-3" aria-hidden="true" />
                {monthYearLabel}
              </span>
              <span className="hidden text-border sm:inline">|</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                Actualizado: {format(currentTime, 'HH:mm', { locale: es })}
              </span>
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border border-border bg-background p-0.5">
              <Button
                variant="ghost"
                size="icon"
                onClick={goToPreviousDay}
                title="Día anterior"
                aria-label="Día anterior"
                className="h-8 w-8"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <button
                type="button"
                onClick={goToToday}
                disabled={isCenterToday}
                className="min-w-[104px] rounded-md px-2 py-1 text-sm font-semibold transition-colors hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent"
              >
                <span data-testid="timeline-center-day">
                  {isCenterToday ? 'Hoy' : format(centerDate, 'EEE d MMM', { locale: es })}
                </span>
              </button>
              <Button
                variant="ghost"
                size="icon"
                onClick={goToNextDay}
                title="Día siguiente"
                aria-label="Día siguiente"
                className="h-8 w-8"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setIsFullscreen((previous) => !previous)}
              title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              className="h-9 w-9"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-[250px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar file, grupo, guía o chofer…"
              aria-label="Buscar órdenes"
              className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-8 text-sm outline-none transition-shadow placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Filtrar por estado"
            className="flex max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-border bg-muted/40 p-0.5"
          >
            {STATUS_FILTERS.map((filter) => {
              const count = filter.value === 'all'
                ? stats.total
                : filter.value === 'active'
                  ? stats.activeToday
                  : filter.value === 'upcoming'
                    ? stats.upcoming
                    : stats.completed;
              const isSelected = status === filter.value;
              const label = filter.value === 'all' ? `Todas ${monthLabel}` : filter.label;

              return (
                <button
                  key={filter.value}
                  type="button"
                  aria-label={label}
                  aria-pressed={isSelected}
                  onClick={() => setStatus(filter.value)}
                  className={cn(
                    'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-semibold transition-all',
                    isSelected
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-background/60 hover:text-foreground',
                  )}
                >
                  {filter.dot && <span className={cn('h-1.5 w-1.5 rounded-full', filter.dot)} />}
                  {label}
                  <span className="rounded-full bg-muted px-1 text-[10px] tabular-nums text-muted-foreground">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="h-8 gap-1 px-2 text-xs">
              <X className="h-3.5 w-3.5" />
              Limpiar
            </Button>
          )}

          <div className="ml-auto hidden items-center gap-3 text-[11px] text-muted-foreground md:flex">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-5 rounded-sm border border-black/10 bg-[#BAFFC9]" />
              Con servicio
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0 w-5 border-t-2 border-dashed border-muted-foreground/60" />
              Sin servicio
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0 w-5 border-t-2 border-red-500" />
              Ahora
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-0">
        <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
          <ScrollArea
            ref={scrollAreaRef}
            className={cn(
              'transition-all duration-300 [scrollbar-width:thin]',
              isFullscreen ? 'h-[calc(100vh-16rem)]' : 'h-[470px]',
            )}
          >
            <div
              data-testid="timeline-board"
              role="region"
              aria-label="Tablero de timeline de órdenes"
              tabIndex={0}
              onKeyDown={handleKeyDown}
              className="relative min-w-[720px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              style={{ minWidth: `${range.days.length * MIN_DAY_WIDTH + 224}px` }}
            >
              <div className="sticky top-0 z-30 flex border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
                <div data-timeline-rail="true" className={cn(RAIL_WIDTH, 'sticky left-0 z-40 flex items-center gap-2 border-r border-border bg-background px-3 py-2')}>
                  <span className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wide text-muted-foreground sm:text-[11px]">
                    Orden<span className="hidden sm:inline"> · Grupo</span>
                  </span>
                  <Badge variant="secondary" className="ml-auto h-5 px-1.5 text-[10px] tabular-nums">
                    {rows.length}
                  </Badge>
                </div>
                <div className="flex min-w-0 flex-1">
                  {range.days.map((day, dayIndex) => {
                    const isToday = isSameDay(day, today);
                    const isCenterDay = isSameDay(day, centerDate);
                    const isWeekend = day.getDay() === 0 || day.getDay() === 6;
                    const dayLoad = serviceLoadByDay.get(day.getTime()) ?? 0;

                    return (
                      <div
                        key={day.getTime()}
                        data-day-index={dayIndex}
                        className={cn(
                          'flex-1 border-r border-dashed border-border/70 py-1.5 text-center transition-colors last:border-r-0',
                          isWeekend && !isCenterDay && !isToday && 'bg-muted/30',
                          isToday && !isCenterDay && 'bg-primary/5',
                          isCenterDay && 'border-r border-solid border-primary/40 bg-primary/10',
                        )}
                      >
                        <div
                          className={cn(
                            'text-sm font-semibold tabular-nums',
                            isToday && 'text-primary',
                            isCenterDay && 'text-primary',
                          )}
                        >
                          {format(day, 'd', { locale: es })}
                        </div>
                        <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                          {format(day, 'EEE', { locale: es })}
                        </div>
                        <div className="mt-0.5 flex h-4 items-center justify-center">
                          {dayLoad > 0 ? (
                            <span className="rounded-full bg-primary/10 px-1.5 text-[10px] font-semibold tabular-nums text-primary">
                              {dayLoad}
                            </span>
                          ) : (
                            <span className="text-[10px] text-muted-foreground/40">—</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className={cn('relative transition-opacity duration-200', isTransitioning && 'opacity-50')}>
                <div className="pointer-events-none absolute inset-0 z-0 flex">
                  <div className={cn(RAIL_WIDTH, 'h-full')} aria-hidden="true" />
                  <div className="flex min-w-0 flex-1">
                    {range.days.map((day) => {
                      const isToday = isSameDay(day, today);
                      const isCenterDay = isSameDay(day, centerDate);
                      const isWeekend = day.getDay() === 0 || day.getDay() === 6;

                      return (
                        <div
                          key={day.getTime()}
                          className={cn(
                            'flex-1 border-r border-dashed border-border/50 last:border-r-0',
                            isWeekend && !isCenterDay && !isToday && 'bg-muted/20',
                            isToday && !isCenterDay && 'bg-primary/[0.03]',
                            isCenterDay && 'border-r border-solid border-primary/20 bg-primary/[0.05]',
                          )}
                        />
                      );
                    })}
                  </div>
                </div>

                {isMounted && nowMarker.visible && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-20 flex"
                  >
                    <div className={cn(RAIL_WIDTH, 'h-full')} />
                    <div className="relative h-full min-w-0 flex-1">
                      <div
                        data-testid="now-marker"
                        aria-label={`Hora actual ${format(currentTime, 'HH:mm', { locale: es })}`}
                        className="absolute bottom-0 top-0 w-0.5 bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]"
                        style={{ left: `${Math.min(99.8, Math.max(0.2, nowMarker.left))}%` }}
                      >
                        <span className="absolute -left-[5px] -top-1 h-3 w-3 rounded-full border-2 border-background bg-red-500 shadow" />
                      </div>
                    </div>
                  </div>
                )}

                {rows.length === 0 ? (
                  <div className="relative z-10 flex min-h-[220px] flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                    <Search className="h-7 w-7 text-muted-foreground/60" />
                    <p className="text-sm font-medium">No hay órdenes que coincidan con los filtros.</p>
                    <p className="text-xs text-muted-foreground">
                      Prueba con otro file, grupo o responsable.
                    </p>
                    <Button variant="outline" size="sm" onClick={clearFilters} className="mt-1">
                      Limpiar filtros
                    </Button>
                  </div>
                ) : (
                  <div className="relative z-10">
                    {rows.map(({ timeline, segments }, rowIndex) => {
                      const meta = STATUS_META[timeline.status];

                      return (
                        <div
                          key={timeline.orderId}
                          data-testid="timeline-row"
                          data-row-index={rowIndex}
                          data-order-id={timeline.orderId}
                          data-file={timeline.file}
                          className="group flex border-b border-border/60 bg-transparent transition-colors last:border-b-0 hover:bg-primary/[0.025]"
                          style={{ height: ROW_HEIGHT }}
                        >
                          <div
                            className={cn(
                              RAIL_WIDTH,
                              'sticky left-0 z-20 flex flex-col justify-center gap-0.5 border-r border-border/60 bg-card px-2.5 py-2 transition-colors group-hover:bg-muted/30 sm:px-3',
                            )}
                          >
                            <div className="flex items-center gap-1.5">
                              <span className={cn('h-2 w-2 shrink-0 rounded-full', meta.dot)} title={meta.label} />
                              <span
                                className="truncate text-[13px] font-bold leading-tight text-foreground"
                                title={timeline.file}
                              >
                                {timeline.file}
                              </span>
                            </div>
                            <span
                              className="truncate text-[11px] leading-tight text-muted-foreground"
                              title={timeline.groupName}
                            >
                              {timeline.groupName}
                            </span>
                            <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                              <Calendar className="h-2.5 w-2.5" aria-hidden="true" />
                              <span className="tabular-nums">
                                {format(timeline.startDate, 'd MMM', { locale: es })}
                                {timeline.totalDays > 1 && ` – ${format(timeline.endDate, 'd MMM', { locale: es })}`}
                              </span>
                            </span>
                            <span className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10px] text-muted-foreground">
                              <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} />
                              {meta.label}
                              <span className="text-border">·</span>
                              <span className="tabular-nums">{timeline.serviceDays} serv.</span>
                              {timeline.pax && (
                                <>
                                  <span className="text-border">·</span>
                                  <span className="inline-flex items-center gap-0.5">
                                    <Users className="h-2.5 w-2.5" aria-hidden="true" />
                                    <span className="tabular-nums">{timeline.pax} pax</span>
                                  </span>
                                </>
                              )}
                            </span>
                          </div>

                          <div className="relative min-w-0 flex-1">
                            {segments.map((segment, segmentIndex) => {
                              if (segment.kind === 'gap') {
                                return (
                                  <div
                                    key={`gap-${segmentIndex}`}
                                    aria-hidden="true"
                                    className="absolute top-1/2 z-10 h-0 -translate-y-1/2 border-t-2 border-dashed"
                                    style={{
                                      left: `${segment.left}%`,
                                      width: `${segment.width}%`,
                                      borderColor: timeline.color,
                                      opacity: 0.75,
                                    }}
                                  />
                                );
                              }

                              const guide = segment.guide?.trim();
                              const driver = segment.driver?.trim();

                              return (
                                <ServiceBar
                                  key={`service-${segmentIndex}`}
                                  timeline={timeline}
                                  segment={{ ...segment, guide, driver }}
                                />
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </ScrollArea>
        </div>

        <p className="mt-2 hidden text-[11px] text-muted-foreground sm:block">
          Usa <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">←</kbd>{' '}
          <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">→</kbd> para moverte entre días y{' '}
          <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">Inicio</kbd> para volver a hoy.
        </p>
      </CardContent>
    </Card>
  );
}
