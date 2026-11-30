"use client";

import React from "react";
import { format, parse } from "date-fns";
import { XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ServiceOrderSummaryProps } from "./ServiceOrderSummary";

/** Original full-width editor, retained for desktop-sized panels. */
export function ServiceOrderDesktopTable({
  services, headerGuide, activityOptions, guideOptions, busOptions, driverOptions, flights,
  selectedServices, onSelectService, onSelectAll, onChange, onTimeChange, onTimeBlur, onRemove,
  showSelection = true, showTarifa = false, canRemove = () => true, disableAssignment = false,
}: ServiceOrderSummaryProps) {
  const columnCount = 9 + (showSelection ? 1 : 0) + (showTarifa ? 1 : 0);
  return (
    <section aria-label="Resumen de servicios en tabla">
      <h3 className="font-semibold mobile-text-base mb-2 px-1">Resumen ({services.length} servicios)</h3>
      <div className="max-h-96 overflow-y-auto overflow-x-auto rounded-lg border bg-card ring-2 ring-[hsl(var(--flow-ring))] shadow-[0_0_0_4px_hsl(var(--flow)/0.1)]">
          <Table aria-label="Servicios de la orden" className="table-fixed min-w-[1050px]">
              <TableHeader className="sticky top-0 bg-[hsl(var(--flow)/0.1)] z-10 hover:bg-[hsl(var(--flow)/0.1)]">
                  <TableRow className="border-b-[hsl(var(--flow)/0.2)]">
                      {showSelection && (
                          <TableHead className="text-[hsl(var(--flow))] font-bold p-2 border-r border-[hsl(var(--flow)/0.2)]" style={{ width: '40px' }}>
                              <Checkbox
                                  checked={selectedServices.size > 0 && selectedServices.size === services.length}
                                  onCheckedChange={(checked) => onSelectAll(checked === true)}
                              />
                          </TableHead>
                      )}
                      <TableHead className="text-[hsl(var(--flow))] font-bold p-2 border-r border-[hsl(var(--flow)/0.2)]" style={{ width: '120px' }}>Fecha</TableHead>
                      <TableHead className="text-[hsl(var(--flow))] font-bold p-2 border-r border-[hsl(var(--flow)/0.2)]" style={{ width: '90px' }}>Hora</TableHead>
                      <TableHead className="text-[hsl(var(--flow))] font-bold p-2 border-r border-[hsl(var(--flow)/0.2)]">Servicio</TableHead>
                      <TableHead className="text-[hsl(var(--flow))] font-bold p-2 border-r border-[hsl(var(--flow)/0.2)]" style={{ width: '200px' }}>Vuelo</TableHead>
                      <TableHead className="text-[hsl(var(--flow))] font-bold p-2 border-r border-[hsl(var(--flow)/0.2)]" style={{ width: '120px' }}>Guía</TableHead>
                      <TableHead className="text-[hsl(var(--flow))] font-bold p-2 border-r border-[hsl(var(--flow)/0.2)]" style={{ width: '70px' }}>Bus</TableHead>
                      <TableHead className="text-[hsl(var(--flow))] font-bold p-2 border-r border-[hsl(var(--flow)/0.2)]" style={{ width: '120px' }}>Chofer</TableHead>
                      {showTarifa && <TableHead className="text-[hsl(var(--flow))] font-bold p-2 border-r border-[hsl(var(--flow)/0.2)]" style={{ width: '100px' }}>Tarifa</TableHead>}
                      <TableHead className="text-[hsl(var(--flow))] font-bold p-2 border-r border-[hsl(var(--flow)/0.2)]">Observaciones</TableHead>
                      <TableHead className="text-[hsl(var(--flow))] font-bold p-2" style={{ width: '40px' }}></TableHead>
                  </TableRow>
              </TableHeader>
              <TableBody>
                  {services.length > 0 ? (
                      services.map((s, i) => {
                          const originalIndex = i;
                          const isTransfer = s.servicio?.toUpperCase().includes('TRF') || s.servicio?.toUpperCase().includes('APTO');

                          return (
                              <TableRow key={s.id || i} className="border-b-[hsl(var(--flow)/0.2)]">
                                  {showSelection && (
                                      <TableCell className="p-1 border-r border-[hsl(var(--flow)/0.2)] text-center">
                                          <Checkbox
                                              checked={selectedServices.has(originalIndex)}
                                              onCheckedChange={(checked) => onSelectService(originalIndex, !!checked)}
                                          />
                                      </TableCell>
                                  )}
                                  <TableCell className="p-1 border-r border-[hsl(var(--flow)/0.2)]">
                                      <Input type="date" aria-label={`Fecha del servicio ${i + 1}`} value={s.fecha ? format(parse(s.fecha, 'dd/MM/yyyy', new Date()), 'yyyy-MM-dd') : ''} onChange={(e) => onChange(originalIndex, 'fecha', e.target.value ? format(parse(e.target.value, 'yyyy-MM-dd', new Date()), 'dd/MM/yyyy') : '')} className="h-8 text-xs bg-card/80 dark:bg-slate-800/90 dark:border-slate-600" />
                                  </TableCell>
                                  <TableCell className="p-1 border-r border-[hsl(var(--flow)/0.2)]">
                                      <Input aria-label={`Hora del servicio ${i + 1}`} value={s.hora} onChange={(e) => onTimeChange(originalIndex, e.target.value)} onBlur={(e) => onTimeBlur(originalIndex, e.target.value)} placeholder="HH:mm" maxLength={5} className="h-8 text-xs bg-card/80 dark:bg-slate-800/90 dark:border-slate-600" />
                                  </TableCell>
                                  <TableCell className="p-1 border-r border-[hsl(var(--flow)/0.2)]">
                                      <Combobox
                                          options={activityOptions}
                                          value={s.servicio || ''}
                                          onSelect={(value) => onChange(originalIndex, 'servicio', value)}
                                          placeholder="Actividad..."
                                          className="h-8 text-xs"
                                          triggerClassName="bg-card/80 dark:bg-slate-800/90 dark:border-slate-600"
                                      />
                                  </TableCell>
                                  <TableCell className="p-1 border-r border-[hsl(var(--flow)/0.2)]">
                                      <Combobox
                                          options={flights.map(f => ({ value: f.flightNumber, label: `${f.flightNumber} (${f.time})` }))}
                                          value={s.vuelo || ''}
                                          onSelect={(val) => onChange(originalIndex, 'vuelo', val)}
                                          placeholder="Vuelo..."
                                          className="h-8 text-xs" triggerClassName="bg-card/80 dark:bg-slate-800/90 dark:border-slate-600"
                                          disabled={!isTransfer}
                                      />
                                  </TableCell>
                                  <TableCell className="p-1 border-r border-[hsl(var(--flow)/0.2)]">
                                      <Combobox
                                          options={guideOptions}
                                          value={s.guia || headerGuide || 'NONE'}
                                          onSelect={(value) => onChange(originalIndex, 'guia', value === 'NONE' ? '' : value)}
                                          placeholder="Buscar guía..."
                                          disabled={disableAssignment}
                                          className="h-8 text-xs"
                                          triggerClassName="h-8 text-xs bg-card/80 dark:bg-slate-800/90 dark:border-slate-600"
                                      />
                                  </TableCell>
                                  <TableCell className="p-1 border-r border-[hsl(var(--flow)/0.2)]">
                                      <Combobox
                                          options={busOptions}
                                          value={s.bus || 'NONE'}
                                          onSelect={(value) => onChange(originalIndex, 'bus', value === 'NONE' ? '' : value)}
                                          placeholder="Buscar bus..."
                                          disabled={disableAssignment}
                                          className="h-8 text-xs"
                                          triggerClassName="h-8 text-xs bg-card/80 dark:bg-slate-800/90 dark:border-slate-600"
                                      />
                                  </TableCell>
                                  <TableCell className="p-1 border-r border-[hsl(var(--flow)/0.2)]">
                                      <Combobox
                                          options={driverOptions}
                                          value={s.chofer || 'NONE'}
                                          onSelect={(value) => onChange(originalIndex, 'chofer', value === 'NONE' ? '' : value)}
                                          placeholder="Buscar chofer..."
                                          disabled={disableAssignment}
                                          className="h-8 text-xs"
                                          triggerClassName="h-8 text-xs bg-card/80 dark:bg-slate-800/90 dark:border-slate-600"
                                      />
                                  </TableCell>
                                  {showTarifa && (
                                      <TableCell className="p-1 border-r border-[hsl(var(--flow)/0.2)]">
                                          <Input
                                              aria-label={`Tarifa del servicio ${i + 1}`}
                                              value={s.tarifa || ''}
                                              onChange={(e) => onChange(originalIndex, 'tarifa', e.target.value)}
                                              placeholder="0.00"
                                              inputMode="decimal"
                                              className="h-8 text-xs bg-card/80 dark:bg-slate-800/90 dark:border-slate-600 text-right tabular-nums"
                                          />
                                      </TableCell>
                                  )}
                                  <TableCell className="p-1 border-r border-[hsl(var(--flow)/0.2)]">
                                      <Input
                                          aria-label={`Observaciones del servicio ${i + 1}`} value={s.observaciones || ''}
                                          onChange={(e) => onChange(originalIndex, 'observaciones', e.target.value)}
                                          className="h-8 text-xs bg-card/80 dark:bg-slate-800/90 dark:border-slate-600"
                                      />
                                  </TableCell>
                                  <TableCell className="p-1 text-center">
                                      <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-6 w-6 text-destructive/70 hover:text-destructive hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-40"
                                          aria-label={`Eliminar servicio ${i + 1}`}
                                          title={canRemove(originalIndex) ? "Eliminar servicio" : "No se puede eliminar el último servicio"}
                                          disabled={!canRemove(originalIndex)}
                                          onClick={() => onRemove(originalIndex)}
                                      >
                                          <XCircle className="h-4 w-4" />
                                      </Button>
                                  </TableCell>
                              </TableRow>
                          )
                      })
                  ) : (
                      <TableRow>
                          <TableCell colSpan={columnCount} className="h-24 text-center text-muted-foreground">
                              El resumen está vacío.
                          </TableCell>
                      </TableRow>
                  )}
              </TableBody>
          </Table>
      </div>
    </section>
  );
}
