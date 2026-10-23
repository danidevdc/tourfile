"use client";

import type { LucideIcon } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type KpiTone = 'primary' | 'cyan' | 'violet' | 'amber';

const TONES: Record<KpiTone, { icon: string; glow: string; bar: string }> = {
  primary: {
    icon: 'bg-primary/10 text-primary border-primary/15',
    glow: 'from-primary/12',
    bar: 'from-primary/80 to-primary/10',
  },
  cyan: {
    icon: 'bg-cyan-500/10 text-cyan-600 border-cyan-500/15 dark:text-cyan-400',
    glow: 'from-cyan-500/12',
    bar: 'from-cyan-500/80 to-cyan-500/10',
  },
  violet: {
    icon: 'bg-violet-500/10 text-violet-600 border-violet-500/15 dark:text-violet-400',
    glow: 'from-violet-500/12',
    bar: 'from-violet-500/80 to-violet-500/10',
  },
  amber: {
    icon: 'bg-amber-500/10 text-amber-600 border-amber-500/15 dark:text-amber-400',
    glow: 'from-amber-500/12',
    bar: 'from-amber-500/80 to-amber-500/10',
  },
};

interface KpiCardProps {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone: KpiTone;
}

export function KpiCard({ label, value, detail, icon: Icon, tone }: KpiCardProps) {
  const palette = TONES[tone];

  return (
    <Card className="relative overflow-hidden border-border/70 shadow-sm">
      <div className={cn('pointer-events-none absolute inset-0 bg-gradient-to-br to-transparent', palette.glow)} />
      <CardContent className="relative p-2.5 sm:p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-muted-foreground">
              {label}
            </p>
            <p className="mt-1 font-mono text-lg font-semibold leading-none tracking-tight tabular-nums sm:text-xl">
              {value}
            </p>
          </div>
          <div className={cn('rounded-md border p-1', palette.icon)}>
            <Icon className="h-3.5 w-3.5" />
          </div>
        </div>
        <p className="mt-1.5 truncate text-[9px] leading-tight text-muted-foreground">{detail}</p>
        <div className={cn('mt-1.5 h-px bg-gradient-to-r', palette.bar)} />
      </CardContent>
    </Card>
  );
}
