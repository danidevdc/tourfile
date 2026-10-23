"use client";

import { BarChart3, LineChart, PieChart, TrendingUp } from 'lucide-react';

import { cn } from '@/lib/utils';
import type { ChartType } from '@/lib/statistics/types';

const OPTIONS: { value: ChartType; label: string; icon: typeof BarChart3 }[] = [
  { value: 'bar', label: 'Barras', icon: BarChart3 },
  { value: 'line', label: 'Línea', icon: LineChart },
  { value: 'area', label: 'Área', icon: TrendingUp },
  { value: 'pie', label: 'Torta', icon: PieChart },
];

interface ChartTypeToggleProps {
  value: ChartType;
  onChange: (next: ChartType) => void;
  allowed?: ChartType[];
  className?: string;
}

export function ChartTypeToggle({
  value,
  onChange,
  allowed = ['bar', 'line', 'area', 'pie'],
  className,
}: ChartTypeToggleProps) {
  return (
    <div
      role="group"
      aria-label="Tipo de gráfico"
      className={cn('inline-flex items-center gap-0.5 rounded-lg border border-border/70 bg-muted/40 p-0.5', className)}
    >
      {OPTIONS.filter((option) => allowed.includes(option.value)).map((option) => {
        const Icon = option.icon;
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            aria-label={`Gráfico de ${option.label.toLocaleLowerCase('es')}`}
            title={option.label}
            className={cn(
              'rounded-md p-1.5 text-muted-foreground transition-colors hover:text-foreground',
              active && 'bg-background text-foreground shadow-sm',
            )}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
    </div>
  );
}
