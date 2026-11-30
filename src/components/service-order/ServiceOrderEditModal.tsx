

"use client";

import { useState, useEffect, useMemo, ChangeEvent } from "react";
import { parse, format } from "date-fns";
import { StoredServiceOrder, hasTbaSplitServices, isTbaBus } from "@/lib/serviceOrderStorage";
import { ServiceOrderData, ServiceItem, ServiceOrderGuide, Activity, Driver, PredefinedFlight, Hotel, Bus, recordActivityTimeUsage, getSuggestedTimeForActivity } from "@/lib/serviceOrderService";
import { cn } from "@/lib/utils";
import { shortPerson } from "@/lib/serviceOrderFamily";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Combobox, ComboboxOption, dedupeComboboxOptions } from "@/components/ui/combobox";
import { Save, XCircle, PlusCircle, UserPlus, Car, Loader2, Split, Copy } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Textarea } from "../ui/textarea";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { IdiomaSelector } from "@/components/ui/idioma-selector";
import { ServiceOrderSummary } from "@/components/service-order/ServiceOrderSummary";
import { useToast } from "@/hooks/use-toast";


interface ServiceOrderEditModalProps {
  order: StoredServiceOrder;
  guides: ServiceOrderGuide[];
  activities: Activity[];
  drivers: Driver[];
  flights: PredefinedFlight[];
  hotels: Hotel[];
  buses: Bus[];
  onSave: (updatedOrderData: ServiceOrderData, options?: { splitSeparated?: boolean; duplicated?: boolean; responsibles?: { guides?: string[]; drivers?: string[] } }) => void;
  onClose: () => void;
  isSaving?: boolean;
  /** Hijas de esta orden en la familia (para reconstruir responsables en órdenes duplicadas antiguas). */
  familyChildren?: StoredServiceOrder[];
}

const initialNewServiceState: ServiceItem = {
  fecha: '', hora: '', servicio: '', vuelo: '', guia: '', bus: '', chofer: '', tarifa: '', observaciones: ''
};


export function ServiceOrderEditModal({ order, guides, activities, drivers, flights, hotels, buses, onSave, onClose, isSaving = false, familyChildren = [] }: ServiceOrderEditModalProps) {
  const { toast } = useToast();
  const [editableOrderData, setEditableOrderData] = useState<ServiceOrderData>(JSON.parse(JSON.stringify(order.data)));
  const [newService, setNewService] = useState<ServiceItem>(initialNewServiceState);

  const [additionalGuides, setAdditionalGuides] = useState<string[]>([]);
  const [additionalDrivers, setAdditionalDrivers] = useState<string[]>([]);
  const [isSplitMode, setIsSplitMode] = useState(false);
  // Switch ámbar "Duplicar Órdenes": copia idéntica por cada guía/chofer. Por defecto apagado.
  const [isDuplicatedMode, setIsDuplicatedMode] = useState(false);

  const isChildOrder = !!order.splitFrom;

  useEffect(() => {
    // Switches según los flags guardados en la orden
    setIsSplitMode(order.data.isSplitSeparated === true && order.data.isSplitDuplicated !== true);
    setIsDuplicatedMode(order.data.isSplitDuplicated === true);

    const servicesWithIds = order.data.services.map(s => ({
      ...s,
      id: s.id || crypto.randomUUID()
    }));
    setEditableOrderData(JSON.parse(JSON.stringify({ ...order.data, services: servicesWithIds })));
  }, [order]);

  /**
   * Guías/choferes adicionales (los chips).
   * Se arman desde 3 orígenes: los servicios, los responsables guardados al duplicar
   * (`splitResponsibles`) y, en órdenes duplicadas antiguas sin ese dato, desde las
   * hijas de la familia. Sin esto, los responsables que no estaban asignados a un
   * servicio no aparecían al editar y no se podía volver a una orden normal.
   */
  useEffect(() => {
    const guidesSet = new Set<string>();
    const driversSet = new Set<string>();
    // Alta sin duplicar, ignorando mayúsculas/minúsculas y espacios de sobra.
    const addUnique = (set: Set<string>, value?: string | null) => {
      const trimmed = (value || '').trim();
      if (!trimmed) return;
      const normalized = trimmed.toUpperCase();
      for (const existing of set) {
        if (existing.trim().toUpperCase() === normalized) return;
      }
      set.add(trimmed);
    };

    order.data.services.forEach(service => {
      addUnique(guidesSet, service.guia);
      addUnique(driversSet, service.chofer);
    });

    if (!isChildOrder) {
      const stored = order.data.splitResponsibles;
      if (stored) {
        stored.guides?.forEach(guide => addUnique(guidesSet, guide));
        stored.drivers?.forEach(driver => addUnique(driversSet, driver));
      } else {
        // Datos antiguos (sin splitResponsibles): reconstruir desde las hijas.
        familyChildren.forEach(child => {
          (child.data.guia || '').split(',').forEach(guide => addUnique(guidesSet, guide));

          // El nombre del chofer solo vive en el nombre de la hija ("... — C-NOMBRE").
          const suffix = child.orderName.split(' — ').slice(1).join(' — ');
          suffix.split('_').forEach(part => {
            if (!part.startsWith('C-')) return;
            const shortName = part.slice(2);
            // Si ese chofer ya está por otro origen, no añadimos un nombre corto suelto.
            const alreadyKnown = Array.from(driversSet).some(driver => shortPerson(driver) === shortName);
            if (alreadyKnown) return;
            addUnique(driversSet, drivers.find(d => shortPerson(d.name) === shortName)?.name ?? shortName);
          });
        });
      }
    }

    const mainGuide = (order.data.guia || '').trim().toUpperCase();
    setAdditionalGuides(Array.from(guidesSet).filter(guide => guide.toUpperCase() !== mainGuide));
    setAdditionalDrivers(Array.from(driversSet));
  }, [order, familyChildren, isChildOrder, drivers]);

  const handleDataChange = (field: keyof ServiceOrderData, value: string) => {
    setEditableOrderData((prev: ServiceOrderData) => ({ ...prev, [field]: value }));
  }

  const handleTextAreaChange = (field: 'observations' | 'nota', value: string) => {
    setEditableOrderData((prev: ServiceOrderData) => ({ ...prev, [field]: value }));
  };

  const handleServiceChange = (index: number, field: keyof ServiceItem, value: string) => {
    const updatedServices = [...editableOrderData.services];
    updatedServices[index] = { ...updatedServices[index], [field]: value };

    // Bus/tipo TBA (por asignar): esa fila queda sin chofer ("Ninguno")
    if (field === 'bus' && isTbaBus(value)) {
      updatedServices[index].chofer = '';
    }

    if (field === 'vuelo') {
      const selectedFlight = flights.find(f => f.flightNumber.toUpperCase() === value.toUpperCase());
      if (selectedFlight) {
        updatedServices[index].hora = selectedFlight.time;
        updatedServices[index].observaciones = selectedFlight.observations;
      }
    }
    setEditableOrderData(prev => ({ ...prev, services: updatedServices }));
  };

  const handleRemoveService = (indexToRemove: number) => {
    const updatedServices = editableOrderData.services.filter((_, index) => index !== indexToRemove);
    setEditableOrderData(prev => ({ ...prev, services: updatedServices }));
  };

  const handleNewServiceChange = (field: keyof ServiceItem, value: string) => {
    setNewService(prev => ({ ...prev, [field]: value }));
  };

  const handleActivitySelect = async (activityName: string) => {
    const upperActivityName = activityName.toUpperCase();
    const currentHora = newService.hora;

    setNewService(prev => ({ ...prev, servicio: upperActivityName, hora: '' }));

    if (upperActivityName !== 'TRF IN' && upperActivityName !== 'TRF OUT' && !currentHora) {
      const suggestedTime = await getSuggestedTimeForActivity(upperActivityName);
      if (suggestedTime) {
        handleNewServiceChange('hora', suggestedTime);
      }
    }
  };

  const handleFlightSelect = (flightNumber: string) => {
    const selectedFlight = flights.find(f => f.flightNumber.toUpperCase() === flightNumber.toUpperCase());
    if (selectedFlight) {
      setNewService(prev => ({ ...prev, vuelo: selectedFlight.flightNumber, hora: selectedFlight.time, observaciones: selectedFlight.observations }));
    }
  };

  const addNewServiceRow = () => {
    const lastService = editableOrderData.services[editableOrderData.services.length - 1];
    const bus = newService.bus || lastService?.bus || '';

    const serviceToAdd: ServiceItem = {
      ...newService,
      id: crypto.randomUUID(),
      fecha: newService.fecha ? format(parse(newService.fecha, 'yyyy-MM-dd', new Date()), 'dd/MM/yyyy') : '',
      guia: editableOrderData.guia,
      bus,
      // Bus/tipo TBA (por asignar): esa fila queda sin chofer
      chofer: isTbaBus(bus) ? '' : (newService.chofer || lastService?.chofer || ''),
    };

    if (serviceToAdd.servicio && serviceToAdd.hora) {
      recordActivityTimeUsage(serviceToAdd.servicio, serviceToAdd.hora);
    }
    setEditableOrderData(prev => ({ ...prev, services: [...prev.services, serviceToAdd] }));
    setNewService(prev => ({ ...initialNewServiceState, fecha: prev.fecha }));
  };

  const handleSaveClick = () => {
    const hadIdioma = Boolean(order.data.idioma?.trim());
    if (hadIdioma && !editableOrderData.idioma?.trim()) {
      toast({
        title: 'Idioma requerido',
        description: 'Seleccione un idioma o "--" para dejarlo sin idioma.',
        variant: 'destructive',
      });
      return;
    }

    onSave(editableOrderData, {
      splitSeparated: isSplitMode && !isDuplicatedMode,
      duplicated: isDuplicatedMode,
      responsibles: {
        guides: [editableOrderData.guia, ...additionalGuides].filter(Boolean) as string[],
        drivers: [...additionalDrivers].filter(Boolean) as string[],
      },
    });
  };

  const handleNewServiceTimeChange = (e: ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value.replace(/[^0-9]/g, '');
    let formatted = '';
    if (rawValue.length > 0) formatted = rawValue.slice(0, 2);
    if (rawValue.length > 2) formatted += ':' + rawValue.slice(2, 4);
    handleNewServiceChange('hora', formatted);
  };

  const handleTimeBlur = (index: number, rawValue: string) => {
    const numbersOnly = rawValue.replace(/[^0-9]/g, '');
    if (numbersOnly.length === 4) {
      handleServiceChange(index, 'hora', `${numbersOnly.slice(0, 2)}:${numbersOnly.slice(2, 4)}`);
    }
  };

  const sortServiceItems = (items: ServiceItem[]) => {
    return [...items].sort((a, b) => {
      try {
        const dateA = a.fecha ? parse(a.fecha, "dd/MM/yyyy", new Date()).getTime() : 0;
        const dateB = b.fecha ? parse(b.fecha, "dd/MM/yyyy", new Date()).getTime() : 0;
        if (dateA !== dateB) return dateA - dateB;
      } catch { }

      const hasTimeA = a.hora && a.hora.trim() !== '';
      const hasTimeB = b.hora && b.hora.trim() !== '';

      if (hasTimeA && hasTimeB) return a.hora.localeCompare(b.hora);
      if (hasTimeA) return -1;
      if (hasTimeB) return 1;
      return 0;
    });
  };

  // Automatic sorting with debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      setEditableOrderData((prev: ServiceOrderData) => {
        const sorted = sortServiceItems(prev.services);
        // Check if order actually changed to avoid unnecessary updates
        const isDifferent = JSON.stringify(sorted.map(s => ({ f: s.fecha, h: s.hora, s: s.servicio }))) !==
          JSON.stringify(prev.services.map(s => ({ f: s.fecha, h: s.hora, s: s.servicio })));

        if (isDifferent) {
          return { ...prev, services: sorted };
        }
        return prev;
      });
    }, 2000);
    return () => clearTimeout(timer);
  }, [editableOrderData.services]);


  const allAvailableGuides = dedupeComboboxOptions(guides.map(g => ({ value: g.fullName.toUpperCase(), label: g.fullName })));
  const allAvailableDrivers = dedupeComboboxOptions(drivers.map(d => ({ value: d.name.toUpperCase(), label: d.name })));

  const assignedGuides = [editableOrderData.guia, ...additionalGuides].filter(Boolean);
  const serviceGuideOptions = dedupeComboboxOptions([
    { value: 'NONE', label: 'Ninguno' },
    ...assignedGuides.map(g => ({ value: g.toUpperCase(), label: g.toUpperCase() }))
  ]);

  const assignedDrivers = [...additionalDrivers].filter(Boolean);
  const serviceDriverOptions = dedupeComboboxOptions([
    { value: 'NONE', label: 'Ninguno' },
    ...assignedDrivers.map(d => ({ value: d.toUpperCase(), label: d.toUpperCase() }))
  ]);

  const hotelOptions: ComboboxOption[] = dedupeComboboxOptions(hotels.map(h => ({ value: h.name.toUpperCase(), label: h.name })));
  const activityOptions: ComboboxOption[] = dedupeComboboxOptions(activities.map(a => ({ value: a.name.toUpperCase(), label: a.name })));

  const busOptions = buses.map(b => ({ value: b.name.toUpperCase(), label: b.name }));
  const finalBusOptions = dedupeComboboxOptions([
    { value: 'NONE', label: 'Ninguno' },
    { value: 'SIN BUS', label: 'SIN BUS (A PIE)' },
    ...busOptions,
    { value: 'CONT.', label: 'Contratado' }
  ]);

  const filteredFlightOptions = useMemo(() => {
    const createOption = (f: PredefinedFlight) => ({ value: f.flightNumber, key: f.id, label: `${f.flightNumber} (${f.time})` });
    const service = newService.servicio?.toUpperCase();
    if (service === 'TRF IN') return flights.filter(f => f.observations.toUpperCase().includes('LLEGA')).map(createOption);
    if (service === 'TRF OUT') return flights.filter(f => f.observations.toUpperCase().includes('SALE')).map(createOption);
    return flights.map(createOption);
  }, [newService.servicio, flights]);

  const isAddServiceDisabled = !newService.fecha.trim() || !newService.servicio.trim();

  // Contadores uniformados con el modal de creación: principal + servicios + chips "adicionales".
  // Así, agregar un guía/chofer en los adicionales habilita el switch sin necesidad de
  // asignarlo antes a una fila de servicio.
  const totalGuides = new Set(
    [editableOrderData.guia, ...editableOrderData.services.map(service => service.guia), ...additionalGuides]
      .filter((guide): guide is string => Boolean(guide && guide.trim()))
      .map(guide => guide.trim().toUpperCase())
  ).size;
  const totalDrivers = new Set(
    [
      ...editableOrderData.services
        .filter(service => service.chofer && service.chofer.toUpperCase() !== 'NONE' && service.bus?.toUpperCase() !== 'SIN BUS')
        .map(service => service.chofer),
      ...additionalDrivers,
    ]
      .filter((driver): driver is string => Boolean(driver && driver.trim()))
      .map(driver => driver.trim().toUpperCase())
  ).size;
  // Servicios con bus/tipo TBA mezclados con el resto: la orden se divide
  // automáticamente y se crea una orden «TBA» con esos servicios.
  const tbaSplit = hasTbaSplitServices(editableOrderData.services);
  const canEnableSplit = totalGuides === 1 && totalDrivers === 1 && !tbaSplit;
  // Duplicar solo aplica cuando se dividiría (varios guías y/o varios choferes)
  const canEnableDuplicate = (totalGuides > 1 || totalDrivers > 1) && !tbaSplit;

  useEffect(() => {
    if (!canEnableSplit && isSplitMode) setIsSplitMode(false);
    if (!canEnableDuplicate && isDuplicatedMode) setIsDuplicatedMode(false);
  }, [canEnableSplit, isSplitMode, canEnableDuplicate, isDuplicatedMode]);

  // Calculate total from tarifa column
  const totalTarifa = useMemo(() => {
    return editableOrderData.services.reduce((sum, service) => {
      const tarifa = parseFloat(service.tarifa || '0');
      return sum + (isNaN(tarifa) ? 0 : tarifa);
    }, 0);
  }, [editableOrderData.services]);

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="flow-edit max-w-[95vw] sm:max-w-[90vw] md:max-w-[1300px] w-full p-0 overflow-hidden flex flex-col max-h-[95vh] border-purple-300 dark:border-purple-500/40">
        <DialogHeader className="mobile-padding border-b">
          <DialogTitle className="mobile-text-lg text-[hsl(var(--flow))]">
            Editando Orden: {editableOrderData.file || order.orderName.replace(/_/g, ' ')}
          </DialogTitle>
          <DialogDescription>
            Modifica los detalles y servicios de esta orden de servicio
          </DialogDescription>
        </DialogHeader>

        <div className="flex-grow overflow-y-auto overflow-x-hidden mobile-padding space-y-4">
          {/* Main Details */}
          <div className="space-y-2 p-3 rounded-lg border bg-zinc-50 dark:bg-zinc-900/50">
            <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-[175px_minmax(0,1fr)] lg:items-end">
              <div className="min-w-0 min-[480px]:col-span-2 lg:col-span-1">
                <Label htmlFor="file-edit">File</Label>
                <Input id="file-edit" value={editableOrderData.file} onChange={(e) => handleDataChange('file', e.target.value)} readOnly={isChildOrder} tabIndex={isChildOrder ? -1 : undefined} onMouseDown={e => { if (isChildOrder) e.preventDefault(); }} className={cn("h-9 mt-1 bg-background ring-2 ring-[hsl(var(--flow-ring))] shadow-[0_0_0_3px_hsl(var(--flow)/0.1)]", isChildOrder && "cursor-default opacity-70")} />
              </div>
              <div className="flex min-w-0 flex-col gap-3 min-[480px]:col-span-2 lg:col-span-1 lg:grid lg:grid-cols-[minmax(0,1.6fr)_90px_minmax(0,1.2fr)_190px]">
                <div className="grid grid-cols-[minmax(0,1fr)_90px] gap-3 lg:contents">
                  <div className="min-w-0">
                    <Label htmlFor="ref-edit">Ref (Grupo)</Label>
                    <Input id="ref-edit" value={editableOrderData.ref} onChange={(e) => handleDataChange('ref', e.target.value)} readOnly={isChildOrder} tabIndex={isChildOrder ? -1 : undefined} onMouseDown={e => { if (isChildOrder) e.preventDefault(); }} className={cn("h-9 mt-1 bg-background", isChildOrder && "cursor-default opacity-70")} />
                  </div>
                  <div className="min-w-0">
                    <Label htmlFor="pax-edit">Nº Pax</Label>
                    <Input id="pax-edit" value={editableOrderData.nPax} onChange={(e) => handleDataChange('nPax', e.target.value)} className="h-9 mt-1 bg-background" />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:contents">
                  <div className="min-w-0">
                    <Label>Hotel</Label>
                    <Combobox options={hotelOptions} value={editableOrderData.hotel} onSelect={(value) => handleDataChange('hotel', value)} placeholder="Buscar hotel..." className="h-9 mt-1" triggerClassName="bg-background" />
                  </div>
                  <div className="min-w-0">
                    <Label>Idioma</Label>
                    <IdiomaSelector value={editableOrderData.idioma || ''} onChange={(value) => handleDataChange('idioma', value)} placeholder="Seleccionar idioma..." className="h-9 mt-1" triggerClassName="bg-background" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Responsibles */}
          {!isChildOrder && (
            <div className="space-y-3 p-3 rounded-lg border bg-zinc-50 dark:bg-zinc-900/50">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="w-full"><Label className="flex items-center gap-2"><UserPlus size={14} />Guía Principal (por defecto)</Label><Combobox options={allAvailableGuides} value={editableOrderData.guia} onSelect={(value) => handleDataChange('guia', value)} placeholder="Seleccionar guía..." className="h-9 mt-1" triggerClassName="bg-background" /></div>
                <div className="w-full"><Label className="flex items-center gap-2"><UserPlus size={14} />Guías Adicionales</Label><Combobox options={allAvailableGuides.filter(g => g.value !== editableOrderData.guia)} value={''} onSelect={(val) => { if (!additionalGuides.includes(val)) setAdditionalGuides([...additionalGuides, val]) }} placeholder="Añadir otro guía..." className="h-9 mt-1" triggerClassName="bg-background" /></div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {additionalGuides.map(g => <div key={g} className="flex items-center gap-1 text-xs bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-200 rounded-full px-2 py-0.5"><Button variant="ghost" size="icon" className="h-4 w-4 text-blue-500" onClick={() => setAdditionalGuides(additionalGuides.filter(ag => ag !== g))}><XCircle size={14} /></Button><span>{g}</span></div>)}
              </div>
              <hr className="my-2 border-zinc-200 dark:border-zinc-700" />
              <div className="flex items-end gap-2">
                <div className="flex-1"><Label className="flex items-center gap-2"><Car size={14} />Choferes Adicionales</Label><Combobox options={allAvailableDrivers} value={''} onSelect={(val) => { if (!additionalDrivers.includes(val)) setAdditionalDrivers([...additionalDrivers, val]) }} placeholder="Añadir otro chofer..." className="h-9 mt-1" triggerClassName="bg-background" /></div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {additionalDrivers.map(d => <div key={d} className="flex items-center gap-1 text-xs bg-green-100 dark:bg-green-900/50 text-green-800 dark:text-green-200 rounded-full px-2 py-0.5"><Button variant="ghost" size="icon" className="h-4 w-4 text-green-500" onClick={() => setAdditionalDrivers(additionalDrivers.filter(ad => ad !== d))}><XCircle size={14} /></Button><span>{d}</span></div>)}
              </div>
            </div>
          )}

          {/* Add New Service Form */}
          <div className="pt-2 space-y-2 p-3 rounded-lg border bg-zinc-50 dark:bg-zinc-900/50">
            <Label className="font-semibold mobile-text-base">Añadir Nuevo Servicio</Label>
            <div className="flex flex-wrap gap-2 items-end">
              <div style={{ width: '145px' }}><Label className="text-xs font-semibold">Fecha</Label><Input type="date" value={newService.fecha} onChange={(e) => handleNewServiceChange('fecha', e.target.value)} className="mt-1 h-8 text-xs bg-background" /></div>
              <div className="flex-1 min-w-[200px]"><Label className="text-xs font-semibold">Actividad</Label><Combobox options={activityOptions} value={newService.servicio} onSelect={handleActivitySelect} placeholder="Buscar actividad..." className="mt-1 h-8 text-xs" triggerClassName="bg-background" /></div>
              <div className="flex-1 min-w-[180px]"><Label className="text-xs font-semibold">Vuelo</Label><Combobox options={filteredFlightOptions} value={newService.vuelo || ''} onSelect={handleFlightSelect} placeholder="Seleccionar vuelo..." className="mt-1 h-8 text-xs" triggerClassName="bg-background" disabled={!(newService.servicio?.toUpperCase().includes('TRF') || newService.servicio?.toUpperCase().includes('APTO'))} /></div>
              <div style={{ width: '90px' }}><Label className="text-xs font-semibold">Hora</Label><Input value={newService.hora} onChange={handleNewServiceTimeChange} onBlur={(e) => handleTimeBlur(-1, e.target.value)} placeholder="HH:mm" maxLength={5} className="mt-1 h-8 text-xs bg-background" /></div>
              <div><Button onClick={addNewServiceRow} variant="flow" size="sm" className="h-8" disabled={isAddServiceDisabled}><PlusCircle className="mr-2 h-4 w-4" />Añadir</Button></div>
            </div>
          </div>

          {/* Services Summary */}
          <div className="mt-2">
            <ServiceOrderSummary
              services={editableOrderData.services}
              headerGuide={editableOrderData.guia}
              activityOptions={activityOptions}
              guideOptions={serviceGuideOptions}
              busOptions={finalBusOptions}
              driverOptions={serviceDriverOptions}
              flights={flights}
              selectedServices={new Set<number>()}
              onSelectService={() => {}}
              onSelectAll={() => {}}
              onChange={handleServiceChange}
              onTimeChange={(index, value) => handleServiceChange(index, 'hora', value)}
              onTimeBlur={handleTimeBlur}
              onRemove={handleRemoveService}
              showSelection={false}
              showTarifa
              canRemove={() => editableOrderData.services.length > 1}
              disableAssignment={isChildOrder}
            />
            <div className="mt-2 flex items-center justify-end gap-2 rounded-lg border bg-background px-3 py-2 text-sm">
              <span className="font-bold">TOTAL</span>
              <span className="font-bold tabular-nums">{totalTarifa.toFixed(2)}</span>
            </div>
          </div>

          <Accordion type="multiple" className="w-full pt-4">
            <AccordionItem value="item-1"><AccordionTrigger>Observaciones Generales</AccordionTrigger><AccordionContent><Textarea id="observations-edit" value={editableOrderData.observations || ""} onChange={(e) => handleTextAreaChange('observations', e.target.value)} className="mt-1 bg-background" rows={4} /></AccordionContent></AccordionItem>
            <AccordionItem value="item-2"><AccordionTrigger>Nota (Pie de página)</AccordionTrigger><AccordionContent><Textarea id="nota-edit" value={editableOrderData.nota || ""} onChange={(e) => handleTextAreaChange('nota', e.target.value)} className="mt-1 bg-background" rows={4} /></AccordionContent></AccordionItem>
          </Accordion>

        </div>

        <DialogFooter className="p-4 border-t bg-background flex-wrap items-center justify-end gap-2">
          {!isChildOrder && (
            <TooltipProvider>
              {/* Orden Separada (switch morado) */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className={cn(
                    "flex items-center gap-3 px-4 py-2 rounded-md border border-purple-300 dark:border-purple-500/40 bg-purple-50 dark:bg-purple-950/30",
                    !canEnableSplit && "opacity-60"
                  )}>
                    <div className="flex items-center gap-2">
                      <Split className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                      <Label htmlFor="edit-split-mode" className="text-sm font-medium cursor-pointer text-purple-900 dark:text-purple-100">
                        {canEnableDuplicate || tbaSplit
                          ? `Dividida (${totalGuides}G/${totalDrivers}C${tbaSplit ? ' · TBA' : ''})`
                          : "Orden Separada"}
                      </Label>
                    </div>
                    <Switch
                      id="edit-split-mode"
                      checked={isSplitMode}
                      onCheckedChange={(checked) => { setIsSplitMode(checked); if (checked) setIsDuplicatedMode(false); }}
                      disabled={!canEnableSplit || isDuplicatedMode}
                      className="data-[state=checked]:bg-purple-600 data-[state=unchecked]:bg-purple-200 dark:data-[state=unchecked]:bg-purple-900/60"
                    />
                  </div>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  {tbaSplit ? (
                    <p>Hay servicios con bus/tipo TBA: la orden se dividirá automáticamente y se creará una orden «TBA» solo con esos servicios. Para usar este switch, deja todos los servicios con el mismo bus/tipo.</p>
                  ) : canEnableSplit ? (
                    <p>Activar para crear 2 órdenes idénticas: una para el guía y otra para el chofer. Solo disponible con 1 guía y 1 chofer.</p>
                  ) : canEnableDuplicate ? (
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
                    "flex items-center gap-3 px-4 py-2 rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30",
                    !canEnableDuplicate && "opacity-60"
                  )}>
                    <div className="flex items-center gap-2">
                      <Copy className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      <Label htmlFor="edit-duplicated-mode" className="text-sm font-medium cursor-pointer text-amber-900 dark:text-amber-100">
                        {isDuplicatedMode
                          ? `Duplicada (${totalGuides}G/${totalDrivers}C)`
                          : "Duplicar Órdenes"}
                      </Label>
                    </div>
                    <Switch
                      id="edit-duplicated-mode"
                      checked={isDuplicatedMode}
                      onCheckedChange={(checked) => { setIsDuplicatedMode(checked); if (checked) setIsSplitMode(false); }}
                      disabled={!canEnableDuplicate}
                      className="data-[state=checked]:bg-amber-500 data-[state=unchecked]:bg-amber-200 dark:data-[state=unchecked]:bg-amber-900/60"
                    />
                  </div>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  {canEnableDuplicate ? (
                    isDuplicatedMode
                      ? <p>Se crearán {totalGuides + totalDrivers} órdenes idénticas con todos los servicios: {totalGuides} para guía(s) y {totalDrivers} para chofer(es). Solo cambia el nombre del responsable.</p>
                      : <p>Apagado: la orden se dividirá y cada responsable recibirá solo sus servicios. Actívalo para que cada guía y chofer reciba la orden completa.</p>
                  ) : tbaSplit ? (
                    <p>Hay servicios con bus/tipo TBA: la orden se dividirá automáticamente y se creará una orden «TBA» solo con esos servicios, así que la duplicación no está disponible.</p>
                  ) : (
                    <p>Agrega otro guía u otro chofer para poder duplicar la orden.</p>
                  )}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          <Button variant="outline" onClick={onClose} disabled={isSaving} className="border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive">Cerrar</Button>
          <Button variant="flow" onClick={handleSaveClick} disabled={isSaving}>
            {isSaving ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Guardando...</>
            ) : (
              <><Save className="mr-2 h-4 w-4" />Guardar Cambios</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
