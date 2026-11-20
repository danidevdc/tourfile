"use client";

/**
 * SHARED — Pie del formulario: switches de separación/duplicado, guardado,
 * aviso de validación y diálogo de file duplicado.
 *
 * La validación (`getServiceOrderDraftError`) y el guardado con split viven en
 * `useServiceOrderDraft`; aquí solo se pinta y se dispara.
 *
 * PROHIBIDO: exigir Excel/archivo para habilitar Guardar. El manual se guarda
 * solo con file + idioma + guía + servicios completos.
 */

import { format } from 'date-fns';
import { Copy, Eraser, Loader2, Save, Split } from 'lucide-react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { ServiceOrderDraft } from './useServiceOrderDraft';

export interface ServiceOrderSaveWarnings {
  skippedTransfers: number;
  gapWarnings: number;
  manualReviewWarnings: number;
}

interface ServiceOrderFooterProps {
  draft: ServiceOrderDraft;
  onClose: () => void;
  /** Solo el flujo automatizado reporta advertencias de generación. */
  saveWarnings?: ServiceOrderSaveWarnings;
  /** Bloquea Guardar mientras se cargan datos exclusivos del flujo (p. ej. reglas). */
  isLoadingData?: boolean;
}

export function ServiceOrderFooter({ draft, onClose, saveWarnings, isLoadingData = false }: ServiceOrderFooterProps) {
  const {
    isSaving,
    isCheckingDuplicate,
    draftError,
    isSplitMode,
    setIsSplitMode,
    isDuplicatedMode,
    setIsDuplicatedMode,
    splitModeStatus,
    canEnableDuplicate,
    handleClearForm,
    handleSaveOrder,
    isDuplicateOpen,
    setIsDuplicateOpen,
    duplicateOrders,
    orderData,
  } = draft;

  return (
    <>
      <div className="pt-4 border-t gap-2 flex flex-wrap justify-end items-center">
        {draftError && !isSaving && (
          <p className="w-full text-xs text-muted-foreground" role="status">
            Complete la orden para guardar: {draftError}
          </p>
        )}
        <Button variant="outline" onClick={handleClearForm} className="mr-auto border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive">
          <Eraser className="mr-2 h-4 w-4" />
          Limpiar Formulario
        </Button>
        {/* Split Mode Toggle */}
        <Tooltip>
          <TooltipTrigger asChild>
            <div className={cn(
              "flex shrink-0 items-center gap-2 px-3 lg:px-4 py-2 rounded-md border border-purple-300 dark:border-purple-500/40 bg-purple-50 dark:bg-purple-950/30",
              !splitModeStatus.canEnableSplit && "opacity-60"
            )}>
              <div className="flex items-center gap-2">
                <Split className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                <Label htmlFor="split-mode" className="sr-only lg:not-sr-only text-sm font-medium cursor-pointer text-purple-900 dark:text-purple-100">
                  {splitModeStatus.willBeDivided
                    ? `Dividida (${splitModeStatus.totalGuides}G/${splitModeStatus.totalDrivers}C${splitModeStatus.tbaSplit ? ' · TBA' : ''})`
                    : "Orden Separada"}
                </Label>
              </div>
              <Switch
                id="split-mode"
                checked={isSplitMode}
                onCheckedChange={(checked) => { setIsSplitMode(checked); if (checked) setIsDuplicatedMode(false); }}
                disabled={!splitModeStatus.canEnableSplit || isDuplicatedMode}
                className="data-[state=checked]:bg-purple-600 data-[state=unchecked]:bg-purple-200 dark:data-[state=unchecked]:bg-purple-900/60"
              />
            </div>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            {splitModeStatus.tbaSplit ? (
              <p>Hay servicios con bus/tipo TBA: la orden se dividirá automáticamente y se creará una orden «TBA» solo con esos servicios. Para usar este switch, deja todos los servicios con el mismo bus/tipo.</p>
            ) : splitModeStatus.canEnableSplit ? (
              <p>Activar para crear 2 órdenes idénticas: una para el guía y otra para el chofer. Solo disponible con 1 guía y 1 chofer.</p>
            ) : splitModeStatus.willBeDivided ? (
              <p>Con más de 1 guía o chofer, la orden se dividirá automáticamente (cada responsable recibe solo sus servicios). Usa «Duplicar Órdenes» si prefieres que cada uno reciba la orden completa.</p>
            ) : (
              <p>Necesitas asignar 1 guía y 1 chofer para habilitar la orden separada.</p>
            )}
          </TooltipContent>
        </Tooltip>
        {/* Duplicar Órdenes (switch ámbar) */}
        <Tooltip>
          <TooltipTrigger asChild>
            <div className={cn(
              "flex shrink-0 items-center gap-2 px-3 lg:px-4 py-2 rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30",
              !canEnableDuplicate && "opacity-60"
            )}>
              <div className="flex items-center gap-2">
                <Copy className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <Label htmlFor="duplicated-mode" className="sr-only lg:not-sr-only text-sm font-medium cursor-pointer text-amber-900 dark:text-amber-100">
                  {isDuplicatedMode
                    ? `Duplicada (${splitModeStatus.totalGuides}G/${splitModeStatus.totalDrivers}C)`
                    : "Duplicar Órdenes"}
                </Label>
              </div>
              <Switch
                id="duplicated-mode"
                checked={isDuplicatedMode}
                onCheckedChange={(checked) => { setIsDuplicatedMode(checked); if (checked) setIsSplitMode(false); }}
                disabled={!canEnableDuplicate}
                className="data-[state=checked]:bg-amber-500 data-[state=unchecked]:bg-amber-200 dark:data-[state=unchecked]:bg-amber-900/60"
              />
            </div>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            {splitModeStatus.tbaSplit ? (
              <p>Hay servicios con bus/tipo TBA: la orden se dividirá automáticamente y se creará una orden «TBA» solo con esos servicios, así que este modo no está disponible.</p>
            ) : canEnableDuplicate ? (
              isDuplicatedMode
                ? <p>Se crearán {splitModeStatus.totalGuides + splitModeStatus.totalDrivers} órdenes idénticas con todos los servicios: {splitModeStatus.totalGuides} para guía(s) y {splitModeStatus.totalDrivers} para chofer(es). Solo cambia el nombre del responsable.</p>
                : <p>Apagado: la orden se dividirá y cada responsable recibirá solo sus servicios. Actívalo para que cada guía y chofer reciba la orden completa.</p>
            ) : (
              <p>Agrega otro guía u otro chofer para poder duplicar la orden.</p>
            )}
          </TooltipContent>
        </Tooltip>
        <Button variant="outline" onClick={onClose} className="border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive">Cerrar</Button>
        <Button onClick={() => void handleSaveOrder()} disabled={isSaving || isLoadingData || isCheckingDuplicate || Boolean(draftError)}>
          <Save className="mr-2 h-4 w-4" />
          {isCheckingDuplicate ? 'Verificando file...' : 'Guardar orden'}
        </Button>
      </div>

      <AlertDialog open={isDuplicateOpen} onOpenChange={setIsDuplicateOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ya existe una orden con este file</AlertDialogTitle>
            <AlertDialogDescription>
              Se encontraron {duplicateOrders.length === 1 ? 'estos datos' : 'estas órdenes'} para el file <strong>{orderData.file}</strong>. ¿Desea crear otra orden?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-48 space-y-2 overflow-y-auto rounded-md border bg-muted/30 p-3 text-sm">
            {duplicateOrders.map(existingOrder => (
              <li key={existingOrder.id} className="duplicate-order-pulse flex items-center justify-between gap-3 rounded-md border border-red-400 bg-red-50/70 px-2 py-1.5 text-red-950 dark:border-red-500/70 dark:bg-red-950/30 dark:text-red-100">
                <span className="font-medium">{existingOrder.orderName.replace(/_/g, ' ')}</span>
                <span className="shrink-0 text-muted-foreground">{format(existingOrder.createdAt, 'dd/MM/yyyy')}</span>
              </li>
            ))}
          </ul>
          {saveWarnings && saveWarnings.skippedTransfers > 0 && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">Atención: {saveWarnings.skippedTransfers} traslados no se incluyeron. Puedes volver al resumen para revisarlos.</p>}
          {saveWarnings && saveWarnings.gapWarnings > 0 && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">Atención: se detectaron {saveWarnings.gapWarnings === 1 ? '1 inconsistencia' : `${saveWarnings.gapWarnings} inconsistencias`}. Revise el resumen antes de guardar.</p>}
          {saveWarnings && saveWarnings.manualReviewWarnings > 0 && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">Atención: {saveWarnings.manualReviewWarnings === 1 ? '1 servicio se registró' : `${saveWarnings.manualReviewWarnings} servicios se registraron`} sin código de vuelo. Complete la información en el resumen.</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSaving} className="border-red-400 text-red-600 shadow-[0_0_10px_rgba(239,68,68,0.18)] hover:bg-red-50 hover:text-red-700 dark:border-red-500/70 dark:text-red-300 dark:hover:bg-red-950/40">Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={isSaving} onClick={(event) => { event.preventDefault(); setIsDuplicateOpen(false); void handleSaveOrder(true); }}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Crear de todas formas
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
