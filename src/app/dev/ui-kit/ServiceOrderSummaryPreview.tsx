"use client";

import { useEffect, useState } from "react";
import { ServiceOrderSummary } from "@/components/service-order/ServiceOrderSummary";
import type { ServiceItem, PredefinedFlight } from "@/lib/serviceOrderService";

const flights: PredefinedFlight[] = [
  { id: "av105", flightNumber: "AV 105", time: "13:15", observations: "VUELO LLEGA 13:15" },
  { id: "ob306", flightNumber: "OB 306", time: "06:30", observations: "VUELO SALE 06:30" },
  { id: "ob305", flightNumber: "OB 305", time: "09:00", observations: "VUELO LLEGA 09:00" },
  { id: "la890", flightNumber: "LA 890", time: "06:00", observations: "VUELO SALE 06:00" },
];

const initialServices: ServiceItem[] = [
  { id: "preview-1", fecha: "03/11/2026", hora: "13:15", servicio: "TRF IN", vuelo: "AV 105", observaciones: "VUELO LLEGA 13:15" },
  { id: "preview-2", fecha: "04/11/2026", hora: "06:30", servicio: "TRF OUT", vuelo: "OB 306", observaciones: "VUELO SALE 06:30" },
  { id: "preview-3", fecha: "06/11/2026", hora: "09:00", servicio: "TRF IN", vuelo: "OB 305", observaciones: "VUELO LLEGA 09:00" },
  { id: "preview-4", fecha: "06/11/2026", hora: "", servicio: "HD CITY + TELEFÉRICO + VALLE", observaciones: "Sin observaciones" },
  { id: "preview-5", fecha: "07/11/2026", hora: "06:00", servicio: "TRF OUT", vuelo: "LA 890", observaciones: "VUELO SALE 06:00" },
].map((service) => ({ ...service, guia: "JHANECA ROQUE", bus: "CONTRATADO", chofer: "CONT NESTOR CRUZ" }));

const options = (values: string[]) => values.map((value) => ({ value, label: value }));

/** Development-only fixture: exercises the production summary without Firestore or auth. */
export function ServiceOrderSummaryPreview() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [services, setServices] = useState(initialServices);
  const [selected, setSelected] = useState(new Set<number>());

  function change(index: number, field: keyof ServiceItem, value: string) {
    setServices((current) => current.map((service, row) => row === index ? { ...service, [field]: value } : service));
  }

  return (
    <section data-testid="service-summary-preview" data-ready={ready} className="min-w-0 max-w-5xl space-y-3">
      <h2 className="text-sm font-semibold text-muted-foreground">Resumen editable de servicios</h2>
      <ServiceOrderSummary
        services={services}
        headerGuide="JHANECA ROQUE"
        activityOptions={options(["TRF IN", "TRF OUT", "HD CITY + TELEFÉRICO + VALLE"])}
        guideOptions={[{ value: "NONE", label: "Ninguno" }, ...options(["JHANECA ROQUE", "MARÍA FERNÁNDEZ"])]}
        busOptions={[{ value: "NONE", label: "Ninguno" }, ...options(["CONTRATADO", "BUS 8", "TBA"])]}
        driverOptions={[{ value: "NONE", label: "Ninguno" }, ...options(["CONT NESTOR CRUZ", "CONT PEDRO ROJAS"])]}
        flights={flights}
        selectedServices={selected}
        onSelectService={(index, checked) => setSelected((current) => {
          const next = new Set(current);
          if (checked) next.add(index); else next.delete(index);
          return next;
        })}
        onSelectAll={(checked) => setSelected(checked ? new Set(services.map((_, index) => index)) : new Set())}
        onChange={change}
        onTimeChange={(index, value) => change(index, "hora", value)}
        onTimeBlur={(index, value) => change(index, "hora", value)}
        onRemove={(index) => { setServices((current) => current.filter((_, row) => row !== index)); setSelected(new Set()); }}
      />
    </section>
  );
}
