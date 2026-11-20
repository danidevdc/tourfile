"use client";

/**
 * MANUAL — "Nueva orden de servicio".
 *
 * Este formulario se crea desde cero, sin Excel. Reglas del flujo:
 * - No agregar uploader, `input[type=file]`, búsqueda/sugerencias de file,
 *   "Generar Servicios" ni panel de generación.
 * - Ref y Pax son editables desde el inicio (sin candado ni lápiz).
 * - El bloque Ref/Pax/Hotel/Idioma NO se atenúa.
 * - Guardar solo exige file + idioma + guía + servicios con fecha/actividad;
 *   nunca `selectedFile`, `excelData` ni `fileSearchStatus`.
 *
 * PROHIBIDO importar: `xlsx`, `exceljs`, `@/lib/excel-utils`,
 * `@/lib/excelCellStyles`, `@/lib/serviceOrderProcessor`,
 * `@/lib/serviceOrderGeneratorHelpers` o cualquier cosa de `../automated/`.
 */

import { ServiceOrderFormFields } from '../shared/ServiceOrderFormFields';
import { ServiceOrderFileField } from '../shared/ServiceOrderFileField';
import { ServiceOrderDetailsPanel } from '../shared/ServiceOrderDetailsPanel';
import { ServiceOrderServices } from '../shared/ServiceOrderServices';
import { ServiceOrderNotes } from '../shared/ServiceOrderNotes';
import { ServiceOrderFooter } from '../shared/ServiceOrderFooter';
import { useServiceOrderDraft } from '../shared/useServiceOrderDraft';
import type { ServiceOrderFormProps } from '../shared/types';

export function ManualOrderForm({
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
}: ServiceOrderFormProps) {
  const draft = useServiceOrderDraft({
    orderData,
    setOrderData,
    onSave,
    onClearAndNew,
    guides,
    hotels,
    drivers,
    activities,
    flights,
    buses,
    initialAddServiceOpen: true,
  });

  return (
    <>
      <div className="flex-grow min-h-0 overflow-y-auto mobile-padding relative -mt-2">
        <div className="space-y-4 py-2">
          <div className="space-y-4 p-3 sm:p-4 border rounded-lg bg-card">
            <ServiceOrderFormFields
              draft={draft}
              fileSlot={<ServiceOrderFileField draft={draft} />}
              dimDetails={false}
            />
            <ServiceOrderDetailsPanel draft={draft} isAutomatedMode={false} />
          </div>

          <ServiceOrderServices
            draft={draft}
            emptyMessage="Aún no hay servicios. Añade uno manualmente."
          />
          <ServiceOrderNotes draft={draft} />
        </div>
      </div>

      <ServiceOrderFooter draft={draft} onClose={onClose} />
    </>
  );
}
