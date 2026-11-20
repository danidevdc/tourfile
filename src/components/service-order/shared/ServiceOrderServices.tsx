"use client";

/**
 * SHARED — Resumen editable de servicios y barra de asignación masiva de fecha.
 *
 * Ambos flujos comparten la misma tabla/lista y los mismos handlers del draft.
 * El mensaje de "sin servicios" cambia por flujo: el manual no menciona Excel.
 */

import { XCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ServiceOrderSummary } from '../ServiceOrderSummary';
import type { ServiceOrderDraft } from './useServiceOrderDraft';

interface ServiceOrderServicesProps {
  draft: ServiceOrderDraft;
  emptyMessage?: string;
}

export function ServiceOrderServices({ draft, emptyMessage }: ServiceOrderServicesProps) {
  const {
    orderData,
    flights,
    activityOptions,
    serviceGuideOptions,
    busCellOptions,
    serviceDriverOptions,
    selectedServices,
    setSelectedServices,
    handleSelectService,
    handleServiceSummaryChange,
    handleSummaryTimeChange,
    handleSummaryTimeBlur,
    removeServiceRow,
    masterDate,
    setMasterDate,
    handleApplyDateToSelected,
  } = draft;

  return (
    <>
      <ServiceOrderSummary
        services={orderData.services}
        headerGuide={orderData.guia}
        activityOptions={activityOptions}
        guideOptions={serviceGuideOptions}
        busOptions={busCellOptions}
        driverOptions={serviceDriverOptions}
        flights={flights}
        selectedServices={selectedServices}
        onSelectService={handleSelectService}
        onSelectAll={(checked) => setSelectedServices(checked
          ? new Set(orderData.services.map((_, index) => index))
          : new Set())}
        onChange={handleServiceSummaryChange}
        onTimeChange={handleSummaryTimeChange}
        onTimeBlur={handleSummaryTimeBlur}
        onRemove={removeServiceRow}
        emptyMessage={emptyMessage}
      />

      {selectedServices.size > 1 && (
        <div className="sticky bottom-4 w-full flex justify-center">
          <div className="flex flex-wrap justify-center items-center gap-2 max-w-full p-2 rounded-lg border bg-background shadow-lg animate-in fade-in-50 slide-in-from-bottom-5">
            <span className="text-sm font-medium pl-2">{selectedServices.size} servicio(s) seleccionado(s)</span>
            <Input
              type="date"
              id="master-date"
              value={masterDate}
              onChange={(e) => setMasterDate(e.target.value)}
              className="h-9 w-36"
            />
            <Button onClick={handleApplyDateToSelected} size="sm" variant="default" disabled={!masterDate}>
              Asignar Fecha
            </Button>
            <Button onClick={() => setSelectedServices(new Set())} size="sm" variant="ghost">
              <XCircle className="mr-2 h-4 w-4" />
              Limpiar
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
