"use client";

/**
 * ROUTER — Punto de entrada público de creación de órdenes.
 *
 * Este archivo NO implementa ninguno de los dos formularios. Solo decide:
 * - `isAutomatedMode=false` → `manual/ManualOrderForm` (sin Excel)
 * - `isAutomatedMode=true`  → `automated/AutomatedOrderForm` (con Excel)
 *
 * Las props públicas se mantienen para `src/app/(main)/service-order/page.tsx`.
 * PROHIBIDO agregar aquí Excel, uploader, búsqueda de file o lógica de negocio:
 * eso debe vivir en `automated/`. Lo compartido va en `shared/`.
 */

import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import { ManualOrderForm } from './manual/ManualOrderForm';
import { AutomatedOrderForm } from './automated/AutomatedOrderForm';
import type { ServiceOrderGeneratorSheetProps } from './shared/types';

export type { ServiceOrderGeneratorSheetProps };

export function ServiceOrderGeneratorSheet({
  isOpen,
  onClose,
  onSave,
  orderData,
  setOrderData,
  onClearAndNew,
  isAutomatedMode,
  guides,
  hotels,
  drivers,
  activities,
  flights,
  buses,
}: ServiceOrderGeneratorSheetProps) {
  const formProps = {
    isOpen,
    orderData,
    setOrderData,
    onSave,
    onClose,
    onClearAndNew,
    guides,
    hotels,
    drivers,
    activities,
    flights,
    buses,
  };

  return (
    <Sheet open={isOpen} onOpenChange={onClose}>
      <SheetContent side="top" aria-describedby={undefined} className={cn(
        'w-full h-full max-h-screen flex flex-col sm:max-w-full overflow-y-auto border-2',
        isAutomatedMode
          ? 'flow-auto border-green-500 dark:border-green-400'
          : 'border-[hsl(var(--flow))]'
      )}>
        <TooltipProvider>
          <SheetHeader className="space-y-0">
            <SheetTitle className="text-2xl font-headline text-[hsl(var(--flow))]">
              {isAutomatedMode ? 'Generar orden automatizada' : 'Nueva orden de servicio'}
            </SheetTitle>
          </SheetHeader>

          {isAutomatedMode
            ? <AutomatedOrderForm {...formProps} />
            : <ManualOrderForm {...formProps} />}
        </TooltipProvider>
      </SheetContent>
    </Sheet>
  );
}
