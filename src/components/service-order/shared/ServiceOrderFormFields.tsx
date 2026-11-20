"use client";

/**
 * SHARED — Campos de cabecera y responsables de una orden.
 *
 * Lo usan MANUAL y AUTOMATIZADO. La única diferencia se pasa por props:
 * - MANUAL: sin `showLockControls`, Ref/Pax editables y sin atenuación.
 * - AUTOMATIZADO: lápices de Ref/Pax, bloque atenuado hasta encontrar el file
 *   y un slot para el botón "Generar Servicios".
 *
 * PROHIBIDO: agregar aquí lectura de Excel, uploader o llamadas a
 * `serviceOrderProcessor`. Eso vive en `automated/AutomatedOrderImportPanel`.
 */

import type { ReactNode } from 'react';
import { Lock, Pencil } from 'lucide-react';

import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { IdiomaSelector } from '@/components/ui/idioma-selector';
import { cn } from '@/lib/utils';
import type { ServiceOrderDraft } from './useServiceOrderDraft';

interface ServiceOrderFormFieldsProps {
  draft: ServiceOrderDraft;
  /** Contenido encima de la grilla (p. ej. el uploader .xlsx del flujo automatizado). */
  topSlot?: ReactNode;
  /** Celda File:* — cada flujo decide si tiene búsqueda/sugerencias. */
  fileSlot: ReactNode;
  /** Celda junto a Guía/Bus/Chofer (p. ej. "Generar Servicios"). */
  actionsSlot?: ReactNode;
  showLockControls?: boolean;
  refLocked?: boolean;
  paxLocked?: boolean;
  onToggleRefLock?: () => void;
  onTogglePaxLock?: () => void;
  /** Atenúa Ref/Pax/Hotel/Idioma mientras el flujo automatizado busca el file. */
  dimDetails?: boolean;
  idiomaRefreshToken?: number;
  idiomaTone?: 'valid' | 'warning';
}

export function ServiceOrderFormFields({
  draft,
  topSlot,
  fileSlot,
  actionsSlot,
  showLockControls = false,
  refLocked = false,
  paxLocked = false,
  onToggleRefLock,
  onTogglePaxLock,
  dimDetails = false,
  idiomaRefreshToken = 0,
  idiomaTone = 'valid',
}: ServiceOrderFormFieldsProps) {
  const {
    orderData,
    handleInputChange,
    handleSelectChange,
    handleIdiomaChange,
    guideOptions,
    hotelOptions,
    driverOptions,
    finalBusOptions,
    busTypeSelection,
    setBusTypeSelection,
    choferSelection,
    setChoferSelection,
  } = draft;

  return (
    <>
      {topSlot}

      <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 sm:grid-cols-2 lg:grid-cols-[175px_minmax(0,1fr)] lg:items-end">
        {fileSlot}

        <div className="flex flex-col gap-3 transition-opacity min-[480px]:col-span-2 sm:col-span-2 lg:col-span-1 lg:grid lg:grid-cols-[minmax(0,1.6fr)_90px_minmax(0,1.2fr)_190px]" style={{ opacity: dimDetails ? 0.45 : 1 }}>
          <div className="grid grid-cols-[minmax(0,1fr)_90px] gap-3 lg:contents">
            <div className="min-w-0">
              <Label htmlFor="ref">Ref (Grupo):</Label>
              <div className="relative mt-1">
                <Input
                  id="ref"
                  value={orderData.ref}
                  readOnly={refLocked}
                  tabIndex={refLocked ? -1 : 0}
                  onMouseDown={e => { if (refLocked) e.preventDefault(); }}
                  onChange={e => handleInputChange('ref', e.target.value)}
                  className={cn("pr-8", refLocked && "cursor-default", orderData.ref && !refLocked && "border-green-500 bg-green-50 dark:bg-emerald-950/20")}
                />
                {showLockControls && (
                  <button
                    type="button"
                    onClick={onToggleRefLock}
                    title={refLocked ? "Editar manualmente" : "Bloquear edición"}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {refLocked ? <Pencil className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  </button>
                )}
              </div>
            </div>
            <div className="min-w-0">
              <Label htmlFor="nPax">Nº Pax:</Label>
              <div className="relative mt-1">
                <Input
                  id="nPax"
                  value={orderData.nPax}
                  readOnly={paxLocked}
                  tabIndex={paxLocked ? -1 : 0}
                  onMouseDown={e => { if (paxLocked) e.preventDefault(); }}
                  onChange={e => handleInputChange('nPax', e.target.value)}
                  maxLength={3}
                  className={cn("text-left pr-7", paxLocked && "cursor-default", orderData.nPax && !paxLocked && "border-green-500 bg-green-50 dark:bg-emerald-950/20")}
                />
                {showLockControls && (
                  <button
                    type="button"
                    onClick={onTogglePaxLock}
                    title={paxLocked ? "Editar manualmente" : "Bloquear edición"}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {paxLocked ? <Pencil className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:contents">
            <div className="min-w-0 lg:col-span-1">
              <Label>Hotel</Label>
              <Combobox
                options={hotelOptions}
                value={orderData.hotel}
                onSelect={(val) => handleSelectChange('hotel', val)}
                placeholder="Buscar hotel..."
                className="mt-1 bg-card dark:bg-slate-800/80 dark:border-slate-600"
                triggerClassName={cn("dark:bg-slate-800/80 dark:border-slate-600", orderData.hotel && "border-green-500 font-medium")}
              />
            </div>
            <div className="min-w-0 lg:col-span-1">
              <Label>Idioma <span className="text-destructive">*</span></Label>
              <IdiomaSelector
                value={orderData.idioma || ''}
                onChange={handleIdiomaChange}
                placeholder="Seleccionar idioma..."
                className="mt-1"
                triggerClassName="dark:bg-slate-800/80 dark:border-slate-600"
                refreshToken={idiomaRefreshToken}
                tone={idiomaTone}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 items-end gap-4 min-[480px]:grid-cols-2 sm:grid-cols-2 lg:grid-cols-10">
        <div className="min-[480px]:col-span-2 sm:col-span-2 lg:col-span-3">
          <Label>Guía Principal*</Label>
          <Combobox
            options={guideOptions}
            value={orderData.guia}
            onSelect={(val) => handleSelectChange('guide', val)}
            placeholder="Buscar guía..."
            className="mt-1 bg-card dark:bg-slate-800/80 dark:border-slate-600"
            triggerClassName={cn("dark:bg-slate-800/80 dark:border-slate-600", orderData.guia && "border-green-500 font-medium")}
          />
        </div>
        <div className="min-w-0 lg:col-span-2">
          <Label>Bus/Tipo Chofer*</Label>
          <Combobox
            options={finalBusOptions}
            value={busTypeSelection}
            onSelect={setBusTypeSelection}
            placeholder="Buscar bus..."
            className="mt-1 bg-card dark:bg-slate-800/80 dark:border-slate-600"
            triggerClassName={cn("dark:bg-slate-800/80 dark:border-slate-600", busTypeSelection && "border-green-500 font-medium")}
          />
        </div>
        <div className="min-w-0 lg:col-span-3">
          <Label>Chofer*</Label>
          <Combobox
            options={driverOptions}
            value={choferSelection}
            onSelect={setChoferSelection}
            placeholder="Seleccionar chofer..."
            className="mt-1 bg-card dark:bg-slate-800/80 dark:border-slate-600"
            triggerClassName={cn("dark:bg-slate-800/80 dark:border-slate-600", choferSelection && "border-green-500 font-medium")}
            disabled={!busTypeSelection}
          />
        </div>
        {actionsSlot && (
          <div className="col-span-full space-y-1 lg:col-span-2">
            {actionsSlot}
          </div>
        )}
      </div>
    </>
  );
}
