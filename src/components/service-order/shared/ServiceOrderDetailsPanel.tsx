"use client";

/**
 * SHARED — Guías/choferes adicionales y alta manual de servicios.
 *
 * Estos paneles son idénticos en MANUAL y AUTOMATIZADO. La única diferencia
 * es el texto del tooltip ("Manualmente" vs "Adicional"), recibido por prop.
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
      {/* Botones-ícono lado a lado: cada uno activa/desactiva su propia ficha debajo */}
      <div className="flex items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={isAdicionalesOpen ? "secondary" : "outline"}
              size="icon"
              onClick={() => setIsAdicionalesOpen(v => !v)}
            >
              <UsersRound className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Guías / Choferes Adicionales</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={isAddServiceOpen ? "secondary" : "outline"}
              size="icon"
              onClick={() => setIsAddServiceOpen(v => !v)}
            >
              <CirclePlus className="h-4 w-4" />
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
        <div className="flex items-end gap-2 mt-3 p-3 rounded-lg border bg-zinc-50 dark:bg-zinc-900/50">
          <div style={{ width: '150px' }}>
            <Label>Fecha</Label>
            <Input type="date" value={newService.fecha} onChange={(e) => handleNewServiceChange('fecha', e.target.value)} className="mt-1 w-full" />
          </div>
          <div className="flex-grow" style={{ minWidth: '250px' }}>
            <Label>Actividad</Label>
            <Combobox
              options={activityOptions}
              value={newService.servicio}
              onSelect={handleActivitySelect}
              placeholder="Buscar actividad..."
              className="mt-1 bg-card dark:bg-slate-800/80 dark:border-slate-600"
              triggerClassName={cn("dark:bg-slate-800/80 dark:border-slate-600", newService.servicio && "border-green-500 font-medium")}
            />
          </div>
          <div className="flex-grow" style={{ minWidth: '200px' }}>
            <Label>Vuelo</Label>
            <Combobox
              options={filteredFlightOptions}
              value={newService.vuelo || ''}
              onSelect={handleFlightSelect}
              placeholder="Seleccionar vuelo..."
              className="mt-1 bg-card dark:bg-slate-800/80 dark:border-slate-600"
              triggerClassName={cn("dark:bg-slate-800/80 dark:border-slate-600", newService.vuelo && "border-green-500 font-medium")}
              disabled={!(newService.servicio?.toUpperCase().includes('TRF') || newService.servicio?.toUpperCase().includes('APTO'))}
            />
          </div>
          <div style={{ width: '100px' }}>
            <Label>Hora</Label>
            <Input value={newService.hora} onChange={handleTimeInputChange} onBlur={handleTimeInputBlur} placeholder="HH:mm" maxLength={5} className="mt-1 w-full" />
          </div>
          <div>
            <Button onClick={addNewServiceRow} variant="default" className="w-full bg-blue-600 hover:bg-blue-700" disabled={isAddServiceDisabled}>
              <PlusCircle className="mr-2 h-5 w-5" />Añadir
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
