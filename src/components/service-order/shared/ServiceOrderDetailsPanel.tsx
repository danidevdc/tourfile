"use client";

/**
 * SHARED — Guías/choferes adicionales y alta manual de servicios.
 *
 * Mismo panel en MANUAL y AUTOMATIZADO. El flujo manual usa botones con texto
 * y la ficha de alta abierta por defecto; el automatizado conserva íconos con
 * tooltip y la ficha plegada.
 *
 * PROHIBIDO: Excel, uploader o generación automática de servicios.
 */

import { Car, CirclePlus, PlusCircle, UserPlus, UsersRound, XCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { ServiceOrderDraft } from './useServiceOrderDraft';

interface ServiceOrderDetailsPanelProps {
  draft: ServiceOrderDraft;
  isAutomatedMode: boolean;
}

export function ServiceOrderDetailsPanel({ draft, isAutomatedMode }: ServiceOrderDetailsPanelProps) {
  const {
    orderData,
    allAvailableGuides,
    allAvailableDrivers,
    additionalGuides,
    setAdditionalGuides,
    additionalDrivers,
    setAdditionalDrivers,
    isAdicionalesOpen,
    setIsAdicionalesOpen,
    isAddServiceOpen,
    setIsAddServiceOpen,
    newService,
    handleNewServiceChange,
    handleActivitySelect,
    handleFlightSelect,
    handleTimeInputChange,
    handleTimeInputBlur,
    activityOptions,
    filteredFlightOptions,
    isAddServiceDisabled,
    addNewServiceRow,
  } = draft;

  return (
    <>
      {/* Interruptores de las fichas: con texto en manual, solo ícono en automatizada */}
      <div className="flex flex-wrap items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={isAdicionalesOpen ? "flowSoft" : "outline"}
              size={isAutomatedMode ? "icon" : "default"}
              aria-expanded={isAdicionalesOpen}
              aria-label={isAutomatedMode ? 'Guías / Choferes adicionales' : undefined}
              onClick={() => setIsAdicionalesOpen(v => !v)}
            >
              <UsersRound className={cn("h-4 w-4", !isAutomatedMode && "mr-2")} />
              {!isAutomatedMode && "Guías / Choferes"}
            </Button>
          </TooltipTrigger>
          <TooltipContent>Guías / Choferes Adicionales</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={isAddServiceOpen ? "flowSoft" : "outline"}
              size={isAutomatedMode ? "icon" : "default"}
              aria-expanded={isAddServiceOpen}
              aria-label={isAutomatedMode ? 'Añadir servicio adicional' : undefined}
              onClick={() => setIsAddServiceOpen(v => !v)}
            >
              <CirclePlus className={cn("h-4 w-4", !isAutomatedMode && "mr-2")} />
              {!isAutomatedMode && "Agregar servicio"}
            </Button>
          </TooltipTrigger>
          <TooltipContent>Añadir Servicio {isAutomatedMode ? 'Adicional' : 'Manualmente'}</TooltipContent>
        </Tooltip>
      </div>

      {isAdicionalesOpen && (
        <div className="mt-3 space-y-3 p-3 rounded-lg border bg-zinc-50 dark:bg-zinc-900/50">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Label className="flex items-center gap-2"><UserPlus size={14} />Guías Adicionales</Label>
              <Combobox
                options={allAvailableGuides.filter(g => g.value !== orderData.guia && !additionalGuides.includes(g.value))}
                value={''}
                onSelect={(val) => {
                  if (!additionalGuides.includes(val)) {
                    setAdditionalGuides([...additionalGuides, val]);
                  }
                }}
                placeholder="Añadir otro guía..."
                className="h-9 mt-1"
                triggerClassName="bg-background dark:bg-slate-800/80 dark:border-slate-600"
              />
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {additionalGuides.map(g => (
              <div key={g} className="flex items-center gap-1 text-xs bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-200 rounded-full px-2 py-0.5">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-4 w-4 text-blue-500"
                  onClick={() => setAdditionalGuides(additionalGuides.filter(ag => ag !== g))}
                >
                  <XCircle size={14} />
                </Button>
                <span>{g}</span>
              </div>
            ))}
          </div>
          <hr className="my-2 border-zinc-200 dark:border-zinc-700" />
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Label className="flex items-center gap-2"><Car size={14} />Choferes Adicionales</Label>
              <Combobox
                options={allAvailableDrivers.filter(d => !additionalDrivers.includes(d.value))}
                value={''}
                onSelect={(val) => {
                  if (!additionalDrivers.includes(val)) {
                    setAdditionalDrivers([...additionalDrivers, val]);
                  }
                }}
                placeholder="Añadir otro chofer..."
                className="h-9 mt-1"
                triggerClassName="bg-background dark:bg-slate-800/80 dark:border-slate-600"
              />
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {additionalDrivers.map(d => (
              <div key={d} className="flex items-center gap-1 text-xs bg-green-100 dark:bg-green-900/50 text-green-800 dark:text-green-200 rounded-full px-2 py-0.5">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-4 w-4 text-green-500"
                  onClick={() => setAdditionalDrivers(additionalDrivers.filter(ad => ad !== d))}
                >
                  <XCircle size={14} />
                </Button>
                <span>{d}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {isAddServiceOpen && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[150px_minmax(250px,1fr)_minmax(200px,1fr)_100px_auto] items-end gap-2 mt-3 p-3 rounded-lg border bg-zinc-50 dark:bg-zinc-900/50">
          <div>
            <Label htmlFor="new-service-fecha">Fecha</Label>
            <Input id="new-service-fecha" type="date" value={newService.fecha} onChange={(e) => handleNewServiceChange('fecha', e.target.value)} className="mt-1 w-full" />
          </div>
          <div>
            <Label>Actividad</Label>
            <Combobox
              aria-label="Actividad"
              options={activityOptions}
              value={newService.servicio}
              onSelect={handleActivitySelect}
              placeholder="Buscar actividad..."
              className="mt-1 bg-card dark:bg-slate-800/80 dark:border-slate-600"
              triggerClassName={cn("dark:bg-slate-800/80 dark:border-slate-600", newService.servicio && "!border-[hsl(var(--flow))] font-medium")}
            />
          </div>
          <div>
            <Label>Vuelo</Label>
            <Combobox
              aria-label="Vuelo"
              options={filteredFlightOptions}
              value={newService.vuelo || ''}
              onSelect={handleFlightSelect}
              placeholder="Seleccionar vuelo..."
              className="mt-1 bg-card dark:bg-slate-800/80 dark:border-slate-600"
              triggerClassName={cn("dark:bg-slate-800/80 dark:border-slate-600", newService.vuelo && "!border-[hsl(var(--flow))] font-medium")}
              disabled={!(newService.servicio?.toUpperCase().includes('TRF') || newService.servicio?.toUpperCase().includes('APTO'))}
            />
          </div>
          <div>
            <Label htmlFor="new-service-hora">Hora</Label>
            <Input id="new-service-hora" value={newService.hora} onChange={handleTimeInputChange} onBlur={handleTimeInputBlur} placeholder="HH:mm" maxLength={5} className="mt-1 w-full" />
          </div>
          <div className="sm:col-span-2 lg:col-span-1">
            <Button onClick={addNewServiceRow} variant="default" className="w-full bg-blue-600 hover:bg-blue-700" disabled={isAddServiceDisabled}>
              <PlusCircle className="mr-2 h-5 w-5" />Añadir
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
