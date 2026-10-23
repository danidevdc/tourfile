"use client";

import { useRef, useState, type ReactNode } from 'react';
import { Copy, Download, FileText, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  copyStatsCardImage,
  exportStatsCardToPdf,
  buildStatsExportFilename,
} from '@/lib/statistics/statsExport';
import type { StatsPeriod } from '@/lib/statistics/types';

interface ExportableCardProps {
  title: string;
  description?: string;
  subtitle: string;
  period: StatsPeriod;
  eyebrow?: string;
  badge?: ReactNode;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}

export function ExportableCard({
  title,
  description,
  subtitle,
  period,
  eyebrow,
  badge,
  className,
  contentClassName,
  children,
}: ExportableCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState<'copy' | 'pdf' | null>(null);
  const { toast } = useToast();

  const handleExport = async (format: 'copy' | 'pdf') => {
    const node = cardRef.current;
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
      await exportStatsCardToPdf(node, { title, subtitle, filename });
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

  return (
    <Card
      ref={cardRef}
      className={cn(
        'relative overflow-hidden border-border/70 bg-card shadow-sm',
        className,
      )}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
      <CardHeader className="space-y-1.5 pb-4 pr-14">
        <div className="flex flex-wrap items-center gap-2">
          {eyebrow && (
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
              {eyebrow}
            </p>
          )}
          {badge}
        </div>
        <CardTitle className="text-base font-semibold tracking-tight">{title}</CardTitle>
        {description && (
          <CardDescription className="max-w-2xl text-xs leading-relaxed">
            {description}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className={cn('pt-0', contentClassName)}>
        {children}
      </CardContent>

      <div data-export-ignore="true" className="absolute right-3 top-3 z-10">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={`Exportar ${title}`}
              disabled={exporting !== null}
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onSelect={() => void handleExport('copy')}>
              <Copy className="h-4 w-4" />
              Copiar captura
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void handleExport('pdf')}>
              <FileText className="h-4 w-4" />
              Exportar como PDF
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </Card>
  );
}
