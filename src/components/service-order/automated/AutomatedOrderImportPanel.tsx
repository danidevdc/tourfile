"use client";

/**
 * AUTOMATIZADO — Controles y diagnóstico exclusivos del flujo con Excel.
 *
 * Incluye:
 * - uploader/chip del archivo .xlsx (`AutomatedOrderImportPanel`)
 * - botón "Generar Servicios" y sus pendientes
 * - panel de generación (faltantes, advertencias, traslados omitidos)
 *
 * PROHIBIDO reutilizar este archivo desde el flujo MANUAL. La búsqueda y las
 * sugerencias de file se pintan en `shared/ServiceOrderFileField`, pero sus
 * datos los provee `AutomatedOrderForm`.
 */

import type { ChangeEvent, RefObject } from 'react';
import { AlertTriangle, CalendarDays, CheckCircle, FileSpreadsheet, PlusCircle, Upload, X, XCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { NearRuleMatch } from '@/lib/serviceOrderRuleMatching';
import type { ServiceGenerationDiagnostics, SkippedTransfer, UnmatchedServiceLine } from '@/lib/serviceOrderProcessor';

interface AutomatedOrderImportPanelProps {
  selectedFile: { name: string } | null;
  fileInputRef: RefObject<HTMLInputElement>;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onSelectFile: () => void;
  onClearFile: () => void;
}

export function AutomatedOrderImportPanel({
  selectedFile,
  fileInputRef,
  onFileChange,
  onSelectFile,
  onClearFile,
}: AutomatedOrderImportPanelProps) {
  return (
    <>
      {selectedFile ? (
        <div className="flex items-center gap-2 w-fit rounded-full border border-green-500/50 bg-green-50 dark:bg-emerald-950/30 px-3 py-1.5 text-sm">
          <span className="h-2 w-2 rounded-full bg-green-500 shrink-0" />
          <FileSpreadsheet className="h-3.5 w-3.5 text-green-700 dark:text-emerald-400 shrink-0" />
          <span className="text-green-800 dark:text-emerald-200 font-medium truncate max-w-[240px]">{selectedFile.name}</span>
          <button type="button" onClick={onClearFile} className="text-green-600/60 hover:text-destructive transition-colors">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div>
          <Button
            type="button"
            variant="softGreen"
            onClick={onSelectFile}
            className="h-auto w-fit justify-start gap-3 rounded-xl px-4 py-2 text-left shadow-sm"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-green-100 dark:bg-green-500/20">
              <Upload className="h-4 w-4" />
            </span>
            <span className="flex flex-col items-start leading-tight">
              <span className="text-sm font-semibold">Subir archivo Excel</span>
              <span className="text-[11px] font-normal opacity-80">.xlsx o .xls</span>
            </span>
          </Button>
        </div>
      )}
      <input type="file" ref={fileInputRef} onChange={onFileChange} className="hidden" accept=".xlsx,.xls" />
    </>
  );
}

interface AutomatedGenerateServicesButtonProps {
  pending: string[];
  onGenerate: () => void;
}

export function AutomatedGenerateServicesButton({ pending, onGenerate }: AutomatedGenerateServicesButtonProps) {
  const isReady = pending.length === 0;

  return (
    <>
      {!isReady && (
        <p className="text-[11px] leading-tight text-muted-foreground" role="status">
          Pendiente: {pending.join(', ')}.
        </p>
      )}
      <Button
        onClick={onGenerate}
        disabled={!isReady}
        className="w-full h-10 bg-green-600 hover:bg-green-700 text-white"
      >
        <span className="flex items-center">
          <CheckCircle className="mr-2 h-5 w-5" />
          Generar Servicios
        </span>
      </Button>
    </>
  );
}

interface AutomatedGenerationPanelProps {
  summary: {
    generatedCount: number;
    skippedTransfers: SkippedTransfer[];
    diagnostics: ServiceGenerationDiagnostics;
  } | null;
  canEditRules: boolean;
  ignoredSuggestionRows: Set<number>;
  onAddVariant: (line: UnmatchedServiceLine, nearMatch: NearRuleMatch) => void;
  onDiscardRow: (rowNumber: number) => void;
}

export function AutomatedGenerationPanel({
  summary,
  canEditRules,
  ignoredSuggestionRows,
  onAddVariant,
  onDiscardRow,
}: AutomatedGenerationPanelProps) {
  if (!summary) return null;

  const unmatchedServiceLines = summary.diagnostics.unmatchedLines.filter(line => line.kind === 'service');
  const gapWarnings = summary.diagnostics.gapWarnings ?? [];
  const manualReviewWarnings = summary.diagnostics.manualReviewWarnings ?? [];
  const possibleMissingLines = gapWarnings.length > 0
    ? Array.from(
      new Map(
        unmatchedServiceLines
          .filter(line => Boolean(line.nearMatch))
          .map(line => [line.rowNumber, line])
      ).values()
    )
    : [];
  const visibleMissingLines = possibleMissingLines.filter(line => !ignoredSuggestionRows.has(line.rowNumber));
  const showPanel = visibleMissingLines.length > 0
    || manualReviewWarnings.length > 0
    || summary.skippedTransfers.length > 0;

  if (!showPanel) return null;

  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100" role="status">
      <div className="flex items-start gap-2 font-semibold">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {visibleMissingLines.length > 0
            ? 'Servicios posiblemente omitidos'
            : manualReviewWarnings.length > 0
              ? 'Información pendiente'
              : 'Traslados no incluidos'}
        </span>
      </div>

      {visibleMissingLines.length > 0 && (
        <div className="mt-2 space-y-2">
          {visibleMissingLines.map((line) => (
            <div key={line.rowNumber} className="rounded border border-amber-200 bg-background/80 p-2 text-xs dark:border-amber-800">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                <CalendarDays className="h-3.5 w-3.5" />
                Fecha: {line.fecha || 'sin fecha'}
              </div>
              <div className="mt-0.5 break-words" title={line.text}>
                {line.text.length > 220 ? `${line.text.slice(0, 220)}…` : line.text}
              </div>
              {line.nearMatch && (
                <div className="mt-1 rounded border border-sky-300 bg-sky-50 p-1 text-[11px] text-sky-900 dark:border-sky-700 dark:bg-sky-950/30 dark:text-sky-100">
                  Coincide con la regla <span className="font-semibold">«{line.nearMatch.keyword}»</span> (actividad: {line.nearMatch.rule.activity}). Diferencia: {line.nearMatch.difference}.
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {canEditRules && line.nearMatch && (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 bg-blue-600 text-white shadow-sm hover:bg-blue-700"
                    onClick={() => onAddVariant(line, line.nearMatch!)}
                  >
                    <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
                    Agregar variante a la regla
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  className="h-8 bg-red-600 text-white shadow-sm hover:bg-red-700"
                  onClick={() => onDiscardRow(line.rowNumber)}
                >
                  <XCircle className="mr-1.5 h-3.5 w-3.5" />
                  Descartar sugerencia
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {manualReviewWarnings.length > 0 && (
        <div className={visibleMissingLines.length > 0 ? 'mt-3' : 'mt-2'}>
          {visibleMissingLines.length > 0 && (
            <p className="text-xs font-semibold">Información pendiente:</p>
          )}
          <ul className="mt-1 ml-5 list-disc space-y-1 text-xs">
            {manualReviewWarnings.map((warning) => (
              <li key={`${warning.rowNumber}-${warning.activity}`}>
                Fecha: {warning.fecha || 'sin fecha'} — {warning.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {summary.skippedTransfers.length > 0 && (
        <div className="mt-3">
          {(visibleMissingLines.length > 0 || manualReviewWarnings.length > 0) && (
            <p className="text-xs font-semibold">Traslados no incluidos:</p>
          )}
          <ul className="mt-1 ml-5 list-disc space-y-1 text-xs">
            {summary.skippedTransfers.map((transfer) => (
              <li key={`${transfer.rowNumber}-${transfer.activity}`}>
                Fila {transfer.rowNumber}: {transfer.activity} {transfer.detectedFlightNumbers.length > 0 ? `(${transfer.detectedFlightNumbers.join(', ')})` : '(sin código de vuelo)'} — {transfer.reason === 'DIRECTION_MISMATCH' ? 'dirección incompatible' : transfer.reason === 'FLIGHT_NOT_IN_DATABASE' ? 'vuelo no registrado' : 'sin código de vuelo'}.
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
