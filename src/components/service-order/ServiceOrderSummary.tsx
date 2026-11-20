"use client";

import React, { useId } from "react";
import { format, isValid, parse } from "date-fns";
import { es } from "date-fns/locale";
import { Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox, type ComboboxOption } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { PredefinedFlight, ServiceItem } from "@/lib/serviceOrderService";
import { cn } from "@/lib/utils";
import styles from "./ServiceOrderSummaryLayout.module.css";
import viewStyles from "./ServiceOrderSummaryView.module.css";
import { ServiceOrderDesktopTable } from "./ServiceOrderDesktopTable";

export interface ServiceOrderSummaryProps {
  services: ServiceItem[];
  headerGuide: string;
  activityOptions: ComboboxOption[];
  guideOptions: ComboboxOption[];
  busOptions: ComboboxOption[];
  driverOptions: ComboboxOption[];
  flights: PredefinedFlight[];
  selectedServices: Set<number>;
  onSelectService(index: number, checked: boolean): void;
  onSelectAll(checked: boolean): void;
  onChange(index: number, field: keyof ServiceItem, value: string): void;
  onTimeChange(index: number, value: string): void;
  onTimeBlur(index: number, value: string): void;
  onRemove(index: number): void;
  showSelection?: boolean;
  showTarifa?: boolean;
  canRemove?: (index: number) => boolean;
  disableAssignment?: boolean;
  /** Mensaje cuando no hay servicios. El flujo manual no debe mencionar Excel. */
  emptyMessage?: string;
}

function readDate(value: string) {
  const date = parse(value, "dd/MM/yyyy", new Date());
  return isValid(date) ? date : null;
}

export function CompactServiceOrderSummary({
  services, headerGuide, activityOptions, guideOptions, busOptions, driverOptions, flights,
  selectedServices, onSelectService, onSelectAll, onChange, onTimeChange, onTimeBlur, onRemove,
  showSelection = true, showTarifa = false, canRemove = () => true, disableAssignment = false,
  emptyMessage = "Aún no hay servicios. Genera los del Excel o añade uno manualmente.",
}: ServiceOrderSummaryProps) {
  const id = useId();
  const allSelected = services.length > 0 && services.every((_, index) => selectedServices.has(index));
  const someSelected = services.some((_, index) => selectedServices.has(index));
  const flightOptions = flights.map((flight) => ({ value: flight.flightNumber, label: `${flight.flightNumber} (${flight.time})` }));
  let dayGroup = -1;

  return (
    <section className={styles.summary} aria-label="Resumen de servicios">
      <div className={styles.header}>
        <h3>Resumen ({services.length} servicios)</h3>
        {showSelection && (
          <label className={styles.selectAll}>
            <Checkbox
              aria-label="Seleccionar todos los servicios"
              disabled={services.length === 0}
              checked={allSelected ? true : someSelected ? "indeterminate" : false}
              onCheckedChange={(checked) => onSelectAll(checked === true)}
            />
            Seleccionar todos
          </label>
        )}
      </div>
      <div className={styles.list}>
        {services.length === 0 && <p className={styles.empty}>{emptyMessage}</p>}
        {services.map((service, index) => {
          const sameDay = index > 0 && services[index - 1].fecha === service.fecha;
          if (!sameDay) dayGroup++;
          const date = readDate(service.fecha);
          const weekday = date ? format(date, "EEEE", { locale: es }) : "";
          const isTransfer = /TRF|APTO/.test(service.servicio?.toUpperCase() || "");
          const flight = flights.find((item) => item.flightNumber.toUpperCase() === service.vuelo?.toUpperCase());
          const notesId = `${id}-notes-${index}`;

          function selectField(field: keyof ServiceItem, label: string, options: ComboboxOption[], value: string, placeholder: string) {
            return (
              <div className={styles.field}>
                <span className={styles.fieldLabel}>{label}</span>
                <Combobox
                  aria-label={`${label} del servicio ${index + 1}`}
                  options={options}
                  value={value}
                  onSelect={(next) => onChange(index, field, next === "NONE" ? "" : next)}
                  placeholder={placeholder}
                  disabled={disableAssignment && (field === "guia" || field === "bus" || field === "chofer")}
                  triggerClassName={cn(styles.control, field === "servicio" && styles.serviceControl)}
                />
              </div>
            );
          }

          return (
            <article key={service.id || index} aria-label={`Servicio ${index + 1}`} className={cn(styles.service, dayGroup % 2 === 1 && styles.dayAlt, sameDay && styles.sameDay)}>
              <aside className={cn(styles.dateRail, !showSelection && styles.dateRailNoSelection)}>
                {showSelection && (
                  <Checkbox aria-label={`Seleccionar servicio ${index + 1}`} checked={selectedServices.has(index)} onCheckedChange={(checked) => onSelectService(index, checked === true)} />
                )}
                <label className={styles.dateControl} title="Cambiar fecha">
                  <strong className={styles.dateText}>{date ? format(date, "dd/MM/yy") : "Sin fecha"}</strong>
                  <input
                    className={styles.dateInput}
                    type="date"
                    aria-label={`Fecha del servicio ${index + 1}`}
                    value={date ? format(date, "yyyy-MM-dd") : ""}
                    onClick={(event) => { try { event.currentTarget.showPicker?.(); } catch { /* Native input remains usable when showPicker is unavailable. */ } }}
                    onChange={(event) => {
                      const next = event.target.value;
                      onChange(index, "fecha", next ? format(parse(next, "yyyy-MM-dd", new Date()), "dd/MM/yyyy") : "");
                    }}
                  />
                </label>
                <span className={styles.weekday}>{weekday.charAt(0).toUpperCase() + weekday.slice(1)}</span>
                <Input className={styles.timeInput} aria-label={`Hora del servicio ${index + 1}`} value={service.hora || ""} placeholder="HH:mm" maxLength={5} onChange={(event) => onTimeChange(index, event.target.value)} onBlur={(event) => onTimeBlur(index, event.target.value)} />
              </aside>
              <div className={styles.fields}>
                {selectField("servicio", "Servicio", activityOptions, service.servicio || "", "Actividad...")}
                <div className={styles.field}>
                  <span className={styles.fieldLabel}>Vuelo</span>
                  <Combobox
                    aria-label={`Vuelo del servicio ${index + 1}`}
                    options={flightOptions}
                    value={service.vuelo || ""}
                    onSelect={(value) => onChange(index, "vuelo", value)}
                    placeholder={isTransfer ? "Vuelo..." : "No aplica"}
                    disabled={!isTransfer}
                    triggerClassName={styles.control}
                    renderSelectedValue={() => <><strong className={styles.flightCode}>{service.vuelo}</strong>{flight && <span className={styles.flightTime}> · {flight.time}</span>}</>}
                  />
                </div>
                {selectField("guia", "Guía", guideOptions, service.guia || headerGuide || "NONE", "Buscar guía...")}
                <div className={styles.field}>
                  <label htmlFor={notesId} className={styles.fieldLabel}>Observaciones</label>
                  <Textarea id={notesId} aria-label={`Observaciones del servicio ${index + 1}`} className={cn(styles.control, styles.notes)} rows={1} value={service.observaciones || ""} onChange={(event) => onChange(index, "observaciones", event.target.value)} />
                </div>
                {selectField("bus", "Bus", busOptions, service.bus || "NONE", "Buscar bus...")}
                {selectField("chofer", "Chofer", driverOptions, service.chofer || "NONE", "Buscar chofer...")}
                {showTarifa && (
                  <div className={cn(styles.field, styles.tarifaField)}>
                    <label htmlFor={`${id}-tarifa-${index}`} className={styles.fieldLabel}>Tarifa</label>
                    <Input
                      id={`${id}-tarifa-${index}`}
                      aria-label={`Tarifa del servicio ${index + 1}`}
                      className={cn(styles.control, styles.tarifaInput)}
                      value={service.tarifa || ""}
                      placeholder="0.00"
                      inputMode="decimal"
                      onChange={(event) => onChange(index, "tarifa", event.target.value)}
                    />
                  </div>
                )}
              </div>
              <button
                type="button"
                className={styles.remove}
                aria-label={`Eliminar servicio ${index + 1}`}
                title={canRemove(index) ? "Eliminar servicio" : "No se puede eliminar el último servicio"}
                disabled={!canRemove(index)}
                onClick={() => { if (canRemove(index)) onRemove(index); }}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function ServiceOrderSummary(props: ServiceOrderSummaryProps) {
  return (
    <div className={viewStyles.responsive}>
      <div className={viewStyles.desktop}><ServiceOrderDesktopTable {...props} /></div>
      <div className={viewStyles.compact}><CompactServiceOrderSummary {...props} /></div>
    </div>
  );
}
