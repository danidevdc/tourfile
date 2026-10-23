"use client";

import { CalendarRange, Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { formatPeriodRange, MAX_STATS_PERIOD_MONTHS } from '@/lib/statistics/statsPeriod';
import type { StatsPeriod } from '@/lib/statistics/types';

export type PeriodPreset = '1m' | '3m' | '6m' | '12m' | 'custom';

export const PERIOD_PRESETS: { value: PeriodPreset; label: string }[] = [
  { value: '1m', label: '1 mes' },
  { value: '3m', label: '3 meses' },
  { value: '6m', label: '6 meses' },
  { value: '12m', label: '12 meses' },
  { value: 'custom', label: 'Personalizado' },
];

interface PeriodPickerProps {
  period: StatsPeriod;
  preset: PeriodPreset;
  onPresetChange: (preset: PeriodPreset) => void;
  customStart: string;
  customEnd: string;
  onCustomStartChange: (value: string) => void;
  onCustomEndChange: (value: string) => void;
  onApplyCustom: () => void;
  customError: string | null;
  isLoading: boolean;
  children?: ReactNode;
}

export function PeriodPicker({
  period,
  preset,
  onPresetChange,
  customStart,
  customEnd,
  onCustomStartChange,
  onCustomEndChange,
  onApplyCustom,
  customError,
  isLoading,
  children,
}: PeriodPickerProps) {
  return (
    <Card className="overflow-hidden border-border/70 shadow-sm">
      <CardContent className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="rounded-xl border border-primary/15 bg-primary/10 p-2.5 text-primary">
              <CalendarRange className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                Periodo
              </p>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
                  {formatPeriodRange(period)}
                </h2>
                <Badge variant="secondary" className="font-mono text-[10px]">
                  {period.months.length} {period.months.length === 1 ? 'mes' : 'meses'}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {PERIOD_PRESETS.map((item) => (
              <Button
                key={item.value}
                type="button"
                size="sm"
                variant={preset === item.value ? 'default' : 'outline'}
                onClick={() => onPresetChange(item.value)}
                className={cn(
                  'h-8 rounded-full px-3 text-xs',
                  preset !== item.value && 'border-border/80',
                )}
                disabled={isLoading}
              >
                {item.label}
              </Button>
            ))}
          </div>
        </div>

        {preset === 'custom' && (
          <div className="mt-4 rounded-xl border border-border/70 bg-muted/30 p-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="flex-1 space-y-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">Desde</span>
                <Input
                  type="month"
                  value={customStart}
                  onChange={(event) => onCustomStartChange(event.target.value)}
                  className="h-9 bg-background"
                  aria-label="Mes inicial"
                />
              </label>
              <label className="flex-1 space-y-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">Hasta</span>
                <Input
                  type="month"
                  value={customEnd}
                  onChange={(event) => onCustomEndChange(event.target.value)}
                  className="h-9 bg-background"
                  aria-label="Mes final"
                />
              </label>
              <Button
                type="button"
                size="sm"
                onClick={onApplyCustom}
                disabled={isLoading}
                className="h-9 px-4"
              >
                {isLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Aplicar
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Máximo {MAX_STATS_PERIOD_MONTHS} meses por consulta.
            </p>
            {customError && (
              <p className="mt-2 text-xs font-medium text-destructive" role="alert">
                {customError}
              </p>
            )}
          </div>
        )}

        {children && (
          <div className="mt-4 border-t border-border/60 pt-4">
            {children}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
