"use client";

import { Table2 } from 'lucide-react';

import { ExportableCard } from '@/components/statistics/ExportableCard';
import { matrixCellKey, MATRIX_OTHER_KEY } from '@/lib/statistics/statsAggregator';
import type { StatsPeriod, StatsSnapshot } from '@/lib/statistics/types';
import { cn } from '@/lib/utils';

interface MatrixCardProps {
  snapshot: StatsSnapshot;
  period: StatsPeriod;
  subtitle: string;
}

function shorten(value: string, max = 18): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function heatColor(value: number, max: number): string {
  if (value === 0 || max === 0) return 'hsl(var(--muted) / 0.25)';
  return `hsl(var(--primary) / ${0.12 + (value / max) * 0.7})`;
}

export function MatrixCard({ snapshot, period, subtitle }: MatrixCardProps) {
  const matrix = snapshot.matrix;
  if (!matrix) return null;

  const grandTotal = matrix.guides.reduce((total, guide) => total + guide.total, 0);

  return (
    <ExportableCard
      eyebrow="05 / Cruce"
      title="Matriz guía × mes"
      subtitle={subtitle}
      period={period}
      badge={(
        <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/40 px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
          <Table2 className="h-3 w-3" />
          {matrix.guides.length} × {matrix.months.length}
        </span>
      )}
    >
      <div className="overflow-x-auto rounded-xl border border-border/70">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-muted/50 text-muted-foreground">
              <th className="sticky left-0 z-10 w-48 min-w-[160px] bg-muted px-3 py-3 text-left font-medium">
                Guía
              </th>
              {matrix.months.map((month) => (
                <th
                  key={month.key}
                  title={month.label}
                  className="min-w-[72px] px-2 py-3 text-center font-medium"
                >
                  {month.label}
                </th>
              ))}
              <th className="px-3 py-3 text-center font-mono font-semibold text-foreground">Total</th>
            </tr>
          </thead>
          <tbody>
            {matrix.guides.map((guide) => (
              <tr key={guide.key} className="border-t border-border/40">
                <th
                  className={cn(
                    'sticky left-0 z-10 bg-card px-3 py-2 text-left font-medium',
                    guide.key === MATRIX_OTHER_KEY && 'italic text-muted-foreground',
                  )}
                >
                  {shorten(guide.label, 22)}
                </th>
                {matrix.months.map((month) => {
                  const count = matrix.cells[matrixCellKey(guide.key, month.key)] ?? 0;
                  return (
                    <td
                      key={month.key}
                      title={`${guide.label} · ${month.label}: ${count} servicios`}
                      className={cn(
                        'px-2 py-2 text-center font-mono text-[11px] tabular-nums',
                        count > matrix.max * 0.7 && 'font-semibold text-primary-foreground',
                        count === 0 && 'text-muted-foreground',
                      )}
                      style={{ backgroundColor: heatColor(count, matrix.max) }}
                    >
                      {count || '—'}
                    </td>
                  );
                })}
                <td className="px-3 py-2 text-center font-mono font-semibold tabular-nums">
                  {guide.total}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-border/70 bg-muted/40">
              <th className="sticky left-0 z-10 bg-muted px-3 py-3 text-left font-mono text-[10px] font-medium uppercase text-muted-foreground">
                Total
              </th>
              {matrix.months.map((month) => (
                <td key={month.key} className="px-2 py-3 text-center font-mono text-[11px] font-semibold tabular-nums">
                  {month.total}
                </td>
              ))}
              <td className="px-3 py-3 text-center font-mono font-semibold tabular-nums">
                {grandTotal}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-2">
          <span>Menos</span>
          <div className="flex overflow-hidden rounded-full">
            {[0.1, 0.25, 0.4, 0.55, 0.7, 1].map((level) => (
              <span key={level} className="h-1.5 w-4" style={{ backgroundColor: heatColor(level, 1) }} />
            ))}
          </div>
          <span>Más</span>
        </div>
        <span className="rounded-full border border-border/70 px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground">
          {grandTotal} servicios
        </span>
      </div>
    </ExportableCard>
  );
}
