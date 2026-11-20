"use client";

/**
 * SHARED — Estado y handlers comunes a los flujos MANUAL y AUTOMATIZADO.
 *
 * Aquí vive todo lo que NO es exclusivo de Excel: datos de la orden, servicios,
 * guías/choferes adicionales, idioma, separación/duplicado y guardado.
 *
 * PROHIBIDO en este archivo: `xlsx`, `exceljs`, `excel-utils`,
 * `excelCellStyles`, `serviceOrderProcessor`, `serviceOrderGeneratorHelpers`
 * y cualquier cosa de `components/service-order/automated/`.
 * El flujo automatizado agrega su estado de Excel por fuera, en
 * `AutomatedOrderForm`.
 */

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type Dispatch, type FocusEvent, type SetStateAction } from 'react';
import { format, parse } from 'date-fns';

import {
  getSuggestedTimeForActivity,
  recordActivityTimeUsage,
  type Activity,
  type Bus,
  type Driver,
  type Hotel,
  type PredefinedFlight,
  type ServiceItem,
  type ServiceOrderGuide,
} from '@/lib/serviceOrderService';
import { type ServiceOrderData } from '@/lib/serviceOrderGenerator';
import { getServiceOrderDraftError } from '@/lib/serviceOrderDraftValidation';
import {
  hasTbaSplitServices,
  isTbaBus,
  saveServiceOrderDuplicated,
  saveServiceOrderInSplitMode,
  saveServiceOrderWithSplit,
  type StoredServiceOrder,
} from '@/lib/serviceOrderStorage';
import { findActiveRootOrdersByExactFile } from '@/lib/serviceOrderSearch';
import { sortServiceItems } from '@/lib/serviceOrderSorting';
import { dedupeComboboxOptions, type ComboboxOption } from '@/components/ui/combobox';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';

const initialNewServiceState: ServiceItem = {
  fecha: '',
  hora: '',
  servicio: '',
  vuelo: '',
  guia: '',
  bus: '',
  chofer: '',
  observaciones: '',
};

interface UseServiceOrderDraftParams {
  orderData: ServiceOrderData;
  setOrderData: Dispatch<SetStateAction<ServiceOrderData>>;
  onSave: () => void;
  onClearAndNew: () => void;
  guides: ServiceOrderGuide[];
  hotels: Hotel[];
  drivers: Driver[];
  activities: Activity[];
  flights: PredefinedFlight[];
  buses: Bus[];
  /** Solo automatizado: invalida una búsqueda de file en curso al editar el File. */
  onFileEdited?: () => void;
  /** Solo automatizado: limpia resúmenes/diagnósticos tras guardar. */
  onOrderSaved?: () => void;
  /** Solo automatizado: limpia estado de Excel/diagnósticos al limpiar el formulario. */
  onAfterClear?: () => void;
  /** Abre la ficha de alta de servicios al montar (solo flujo manual). */
  initialAddServiceOpen?: boolean;
}

export function useServiceOrderDraft({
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
  onFileEdited,
  onOrderSaved,
  onAfterClear,
  initialAddServiceOpen = false,
}: UseServiceOrderDraftParams) {
  const { currentUser } = useAuth();
  const { toast } = useToast();

  const [isSaving, setIsSaving] = useState(false);
  const [isDuplicateOpen, setIsDuplicateOpen] = useState(false);
  const [duplicateOrders, setDuplicateOrders] = useState<StoredServiceOrder[]>([]);
  const [isCheckingDuplicate, setIsCheckingDuplicate] = useState(false);

  const [ownDrivers, setOwnDrivers] = useState<Driver[]>([]);
  const [externalDrivers, setExternalDrivers] = useState<Driver[]>([]);

  const [newService, setNewService] = useState<ServiceItem>(initialNewServiceState);
  const [busTypeSelection, setBusTypeSelection] = useState('');
  const [choferSelection, setChoferSelection] = useState('');

  const [selectedServices, setSelectedServices] = useState<Set<number>>(new Set());
  const [masterDate, setMasterDate] = useState<string>('');

  const [additionalGuides, setAdditionalGuides] = useState<string[]>([]);
  const [additionalDrivers, setAdditionalDrivers] = useState<string[]>([]);
  const [isSplitMode, setIsSplitMode] = useState(false);
  // Switch ámbar "Duplicar Órdenes": crea una copia idéntica por cada guía/chofer agregado.
  // Por defecto siempre apagado.
  const [isDuplicatedMode, setIsDuplicatedMode] = useState(false);

  const [isAdicionalesOpen, setIsAdicionalesOpen] = useState(false);
  const [isAddServiceOpen, setIsAddServiceOpen] = useState(initialAddServiceOpen);

  // Calculate if split mode can be enabled (only with exactly 1 guide and 1 driver)
  const splitModeStatus = useMemo(() => {
    const totalGuides = orderData.guia ? 1 + additionalGuides.length : additionalGuides.length;
    const totalDrivers = choferSelection ? 1 + additionalDrivers.length : additionalDrivers.length;

    // Servicios con bus/tipo TBA mezclados con el resto: el sistema los separa
    // automáticamente en su propia orden (gana sobre los dos switches).
    const tbaSplit = hasTbaSplitServices(orderData.services);
    const canEnableSplit = totalGuides === 1 && totalDrivers === 1 && !tbaSplit;
    const willBeDivided = totalGuides > 1 || totalDrivers > 1 || tbaSplit;

    return { canEnableSplit, willBeDivided, totalGuides, totalDrivers, tbaSplit };
  }, [orderData.guia, orderData.services, additionalGuides, choferSelection, additionalDrivers]);

  // Sincronizar cabecera→filas: solo con 1 guía y 1 chofer (independiente del TBA)
  const canSyncSingleResponsibles = splitModeStatus.totalGuides === 1 && splitModeStatus.totalDrivers === 1;

  // La duplicación solo tiene sentido cuando la orden se dividiría por responsables
  // (>1 guía o >1 chofer) y no hay servicios TBA (entonces manda la división automática).
  const canEnableDuplicate = (splitModeStatus.totalGuides > 1 || splitModeStatus.totalDrivers > 1) && !splitModeStatus.tbaSplit;

  // Si ya no hay varios responsibles, el switch vuelve a su estado por defecto: apagado.
  useEffect(() => {
    if (isDuplicatedMode && !canEnableDuplicate) setIsDuplicatedMode(false);
  }, [isDuplicatedMode, canEnableDuplicate]);

  // Si ya no se puede separar (o hay servicios TBA), el switch morado se apaga.
  useEffect(() => {
    if (isSplitMode && !splitModeStatus.canEnableSplit) setIsSplitMode(false);
  }, [isSplitMode, splitModeStatus.canEnableSplit]);

  // Cuando hay un único guía/bus/chofer asignado (sin adicionales), cambiar el
  // valor principal actualiza las filas de la tabla que aún coincidían con el
  // valor anterior — las que ya fueron editadas manualmente a otro valor no se tocan.
  const prevGuiaRef = useRef(orderData.guia);
  const prevBusRef = useRef(busTypeSelection);
  const prevChoferRef = useRef(choferSelection);

  useEffect(() => {
    const prevGuia = prevGuiaRef.current;
    prevGuiaRef.current = orderData.guia;
    if (!canSyncSingleResponsibles) return;
    if (!prevGuia || prevGuia === orderData.guia) return;
    setOrderData((prev: ServiceOrderData) => ({
      ...prev,
      services: prev.services.map(s => s.guia === prevGuia ? { ...s, guia: orderData.guia } : s),
    }));
  }, [orderData.guia, canSyncSingleResponsibles, setOrderData]);

  useEffect(() => {
    const prevBus = prevBusRef.current;
    prevBusRef.current = busTypeSelection;
    if (!canSyncSingleResponsibles) return;
    if (!prevBus || prevBus === busTypeSelection) return;
    setOrderData((prev: ServiceOrderData) => ({
      ...prev,
      // Si el nuevo bus/tipo es TBA, esas filas quedan sin chofer ("Ninguno")
      services: prev.services.map(s => s.bus === prevBus
        ? { ...s, bus: busTypeSelection, ...(isTbaBus(busTypeSelection) ? { chofer: '' } : {}) }
        : s),
    }));
  }, [busTypeSelection, canSyncSingleResponsibles, setOrderData]);

  useEffect(() => {
    const prevChofer = prevChoferRef.current;
    prevChoferRef.current = choferSelection;
    if (!canSyncSingleResponsibles) return;
    if (!prevChofer || prevChofer === choferSelection) return;
    setOrderData((prev: ServiceOrderData) => ({
      ...prev,
      services: prev.services.map(s => s.chofer === prevChofer ? { ...s, chofer: choferSelection } : s),
    }));
  }, [choferSelection, canSyncSingleResponsibles, setOrderData]);

  useEffect(() => {
    if (drivers.length > 0) {
      setOwnDrivers(drivers.filter(d => !d.name.startsWith('CONT ')));
      setExternalDrivers(drivers.filter(d => d.name.startsWith('CONT ')));
    }
  }, [drivers]);

  // Automatic sorting with debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      setOrderData((prev: ServiceOrderData) => {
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
  }, [orderData.services, setOrderData]);

  const handleClearForm = () => {
    onClearAndNew(); // This resets the main order data object in the parent
    onAfterClear?.();
    setBusTypeSelection('');
    setChoferSelection('');
    setNewService(initialNewServiceState);
    setSelectedServices(new Set());
    setMasterDate('');
    toast({ title: "Formulario restablecido" });
  };

  const handleInputChange = (field: keyof ServiceOrderData, value: string) => {
    if (field === 'file') onFileEdited?.();
    setOrderData({ ...orderData, [field]: value.toUpperCase() });
  };

  const handleSelectChange = (type: 'guide' | 'hotel', value: string) => {
    const upperValue = value.toUpperCase();
    if (type === 'guide') setOrderData({ ...orderData, guia: upperValue });
    else if (type === 'hotel') setOrderData({ ...orderData, hotel: upperValue });
  };

  const handleIdiomaChange = (value: string) => {
    setOrderData((prev: ServiceOrderData) => ({ ...prev, idioma: value }));
  };

  const handleNewServiceChange = (field: keyof ServiceItem, value: string) => {
    setNewService((prev: ServiceItem) => ({ ...prev, [field]: value.toUpperCase() }));
  };

  const handleServiceSummaryChange = (index: number, field: keyof ServiceItem, value: string) => {
    const updatedServices = [...orderData.services];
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

    setOrderData((prev: ServiceOrderData) => ({ ...prev, services: updatedServices }));
  };

  const handleTimeInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    const numbersOnly = rawValue.replace(/[^0-9]/g, '');
    let formatted = '';

    if (numbersOnly.length > 0) formatted = numbersOnly.slice(0, 2);
    if (numbersOnly.length > 2) formatted += ':' + numbersOnly.slice(2, 4);

    handleNewServiceChange('hora', formatted);
  };

  const handleTimeInputBlur = (e: FocusEvent<HTMLInputElement>) => {
    const rawValue = e.target.value.replace(/[^0-9]/g, '');
    if (rawValue.length === 4) {
      handleNewServiceChange('hora', `${rawValue.slice(0, 2)}:${rawValue.slice(2, 4)}`);
    }
  };

  const handleSummaryTimeChange = (index: number, rawValue: string) => {
    const numbersOnly = rawValue.replace(/[^0-9]/g, '');
    let formatted = '';
    if (numbersOnly.length > 0) formatted = numbersOnly.slice(0, 2);
    if (numbersOnly.length > 2) formatted += ':' + numbersOnly.slice(2, 4);
    handleServiceSummaryChange(index, 'hora', formatted);
  };

  const handleSummaryTimeBlur = (index: number, rawValue: string) => {
    const numbersOnly = rawValue.replace(/[^0-9]/g, '');
    if (numbersOnly.length === 4) {
      handleServiceSummaryChange(index, 'hora', `${numbersOnly.slice(0, 2)}:${numbersOnly.slice(2, 4)}`);
    }
  };

  const handleActivitySelect = async (activityName: string) => {
    const upperActivityName = activityName.toUpperCase();
    setNewService(prev => ({ ...prev, servicio: upperActivityName, hora: '' }));
    if (upperActivityName !== 'TRF IN' && upperActivityName !== 'TRF OUT' && !newService.hora) {
      const suggestedTime = await getSuggestedTimeForActivity(upperActivityName);
      if (suggestedTime) { handleNewServiceChange('hora', suggestedTime); }
    }
  };

  const handleFlightSelect = (flightNumber: string) => {
    const selectedFlight = flights.find(f => f.flightNumber.toUpperCase() === flightNumber.toUpperCase());
    if (selectedFlight) {
      setNewService(prev => ({ ...prev, vuelo: selectedFlight.flightNumber, hora: selectedFlight.time, observaciones: selectedFlight.observations }));
    }
  };

  const addNewServiceRow = () => {
    const lastService = orderData.services[orderData.services.length - 1];
    const bus = busTypeSelection || lastService?.bus || '';
    const serviceToAdd: ServiceItem = {
      ...newService,
      id: crypto.randomUUID(),
      fecha: newService.fecha ? format(parse(newService.fecha, 'yyyy-MM-dd', new Date()), 'dd/MM/yyyy') : '',
      guia: orderData.guia, // Always use main guide (like EditModal)
      bus,
      // Bus/tipo TBA (por asignar): esa fila queda sin chofer
      chofer: isTbaBus(bus) ? '' : (choferSelection || lastService?.chofer || ''),
    };
    recordActivityTimeUsage(serviceToAdd.servicio, serviceToAdd.hora);
    setOrderData({ ...orderData, services: [...orderData.services, serviceToAdd] });
    setNewService(prev => ({ ...initialNewServiceState, fecha: prev.fecha, }));
  };

  const removeServiceRow = (index: number) => {
    setOrderData({ ...orderData, services: orderData.services.filter((_, i) => i !== index) });
  };

  const handleSaveOrder = async (skipDuplicateCheck = false) => {
    const draftError = getServiceOrderDraftError(orderData);
    if (draftError || !currentUser?.email) {
      toast({ title: "Revisa la orden", description: draftError || "Inicia sesión antes de guardar.", variant: "destructive" }); return;
    }

    if (!skipDuplicateCheck) {
      setIsCheckingDuplicate(true);
      try {
        const matches = await findActiveRootOrdersByExactFile(orderData.file);
        if (matches.length > 0) {
          setDuplicateOrders(matches);
          setIsDuplicateOpen(true);
          return;
        }
      } catch (error: unknown) {
        toast({ title: "No se pudo verificar el file", description: error instanceof Error ? error.message : "Intente nuevamente.", variant: "destructive" });
        return;
      } finally {
        setIsCheckingDuplicate(false);
      }
    }

    setIsSaving(true);
    try {
      // If split mode is enabled and conditions are met, use split mode
      if (isSplitMode && splitModeStatus.canEnableSplit) {
        await saveServiceOrderInSplitMode(orderData, currentUser.email);
        toast({ title: "Éxito", description: "Orden de servicio separada guardada exitosamente (1 para guía, 1 para chofer).", variant: "success" });
      } else if (isDuplicatedMode && splitModeStatus.willBeDivided) {
        // Duplicar Órdenes: una copia idéntica por cada guía y chofer agregado
        await saveServiceOrderDuplicated(orderData, currentUser.email, {
          guides: [orderData.guia, ...additionalGuides].filter(Boolean) as string[],
          drivers: [choferSelection, ...additionalDrivers].filter(Boolean) as string[],
        });
        const { totalGuides, totalDrivers } = splitModeStatus;
        toast({ title: "Éxito", description: `Orden duplicada: ${totalGuides} orden(es) para guía(s) y ${totalDrivers} para chofer(es).`, variant: "success" });
      } else {
        // Otherwise, use the automatic split function
        await saveServiceOrderWithSplit(orderData, currentUser.email);
        const message = splitModeStatus.tbaSplit
          ? "Orden guardada y dividida: se creó una orden «TBA» con los servicios de bus/tipo TBA."
          : splitModeStatus.willBeDivided
            ? "Orden de servicio guardada y dividida exitosamente."
            : "Orden de servicio guardada exitosamente.";
        toast({ title: "Éxito", description: message, variant: "success" });
      }
      setIsDuplicateOpen(false);
      onOrderSaved?.();
      onSave();
    } catch (error: unknown) {
      toast({ title: "Error", description: error instanceof Error ? error.message : "No se pudo guardar la orden de servicio.", variant: "destructive" });
    } finally {
      setIsSaving(false);
    }
  };

  const handleApplyDateToSelected = () => {
    if (!masterDate || selectedServices.size === 0) {
      toast({ title: "Datos incompletos", description: "Seleccione una fecha y al menos un servicio.", variant: "destructive" }); return;
    }
    const formattedDate = format(parse(masterDate, 'yyyy-MM-dd', new Date()), 'dd/MM/yyyy');
    const updatedServices = orderData.services.map((service, index) => {
      if (selectedServices.has(index)) {
        return { ...service, fecha: formattedDate };
      }
      return service;
    });
    setOrderData({ ...orderData, services: updatedServices });
    setSelectedServices(new Set()); // Clear selection after applying
  };

  const handleSelectService = (index: number, checked: boolean) => {
    const newSelection = new Set(selectedServices);
    if (checked) {
      newSelection.add(index);
    } else {
      newSelection.delete(index);
    }
    setSelectedServices(newSelection);
  };

  const guideOptions: ComboboxOption[] = guides.map(g => ({ value: g.fullName.toUpperCase(), label: g.fullName, key: g.uid }));
  const hotelOptions: ComboboxOption[] = hotels.map(h => ({ value: h.name.toUpperCase(), label: h.name, key: h.id }));
  const driverOptions: ComboboxOption[] = (busTypeSelection === 'CONT.' ? externalDrivers : ownDrivers).map(d => ({ value: d.name.toUpperCase(), label: d.name.replace(/^CONT\s/i, ''), key: d.id }));
  const activityOptions: ComboboxOption[] = activities.map(a => ({ value: a.name.toUpperCase(), label: a.name, key: a.id }));
  const isAddServiceDisabled = !newService.fecha.trim() || !newService.servicio.trim();

  const filteredFlightOptions = useMemo(() => {
    const createOption = (f: PredefinedFlight) => ({ value: f.flightNumber, key: f.id, label: `${f.flightNumber} (${f.time})` });
    const service = newService.servicio?.toUpperCase();
    if (service === 'TRF IN') { return flights.filter(f => f.observations.toUpperCase().includes('LLEGA')).map(createOption); }
    if (service === 'TRF OUT') { return flights.filter(f => f.observations.toUpperCase().includes('SALE')).map(createOption); }
    return flights.map(createOption);
  }, [newService.servicio, flights]);

  const busOptions = buses.map(b => ({ value: b.name.toUpperCase(), label: b.name }));
  const finalBusOptions = dedupeComboboxOptions([...busOptions, { value: 'CONT.', label: 'Contratado' }]);
  // Mismo listado pero con las opciones manuales (Ninguno / a pie) para las filas de servicios
  const busCellOptions = dedupeComboboxOptions([
    { value: 'NONE', label: 'Ninguno' },
    { value: 'SIN BUS', label: 'SIN BUS (A PIE)' },
    ...busOptions,
    { value: 'CONT.', label: 'Contratado' }
  ]);

  // Options for selecting guide/driver per service (from assigned ones)
  const allAvailableGuides: ComboboxOption[] = guides.map(g => ({ value: g.fullName.toUpperCase(), label: g.fullName, key: g.uid }));
  const allAvailableDrivers: ComboboxOption[] = drivers.map(d => ({ value: d.name.toUpperCase(), label: d.name, key: d.id }));

  const assignedGuides = [orderData.guia, ...additionalGuides].filter(Boolean);
  const serviceGuideOptions = dedupeComboboxOptions([
    { value: 'NONE', label: 'Ninguno' },
    ...assignedGuides.map(g => ({ value: g.toUpperCase(), label: g.toUpperCase() }))
  ]);

  const assignedDrivers = [choferSelection, ...additionalDrivers].filter(Boolean);
  const serviceDriverOptions = dedupeComboboxOptions([
    { value: 'NONE', label: 'Ninguno' },
    ...assignedDrivers.map(d => ({ value: d.toUpperCase(), label: d.toUpperCase() }))
  ]);

  // Evita que el botón Guardar llegue a Firestore con una orden incompleta.
  const draftError = getServiceOrderDraftError(orderData);

  return {
    // Datos y setters de la orden
    orderData,
    setOrderData,
    guides,
    hotels,
    drivers,
    activities,
    flights,
    buses,

    // Estado de guardado / duplicados
    isSaving,
    isCheckingDuplicate,
    isDuplicateOpen,
    setIsDuplicateOpen,
    duplicateOrders,
    handleSaveOrder,

    // Separación / duplicado
    isSplitMode,
    setIsSplitMode,
    isDuplicatedMode,
    setIsDuplicatedMode,
    splitModeStatus,
    canEnableDuplicate,

    // Responsables y servicios
    newService,
    busTypeSelection,
    setBusTypeSelection,
    choferSelection,
    setChoferSelection,
    additionalGuides,
    setAdditionalGuides,
    additionalDrivers,
    setAdditionalDrivers,
    selectedServices,
    setSelectedServices,
    masterDate,
    setMasterDate,

    // Paneles
    isAdicionalesOpen,
    setIsAdicionalesOpen,
    isAddServiceOpen,
    setIsAddServiceOpen,

    // Opciones derivadas
    guideOptions,
    hotelOptions,
    driverOptions,
    activityOptions,
    filteredFlightOptions,
    finalBusOptions,
    busCellOptions,
    serviceGuideOptions,
    serviceDriverOptions,
    allAvailableGuides,
    allAvailableDrivers,
    isAddServiceDisabled,

    // Handlers
    handleClearForm,
    handleInputChange,
    handleSelectChange,
    handleIdiomaChange,
    handleNewServiceChange,
    handleServiceSummaryChange,
    handleTimeInputChange,
    handleTimeInputBlur,
    handleSummaryTimeChange,
    handleSummaryTimeBlur,
    handleActivitySelect,
    handleFlightSelect,
    addNewServiceRow,
    removeServiceRow,
    handleApplyDateToSelected,
    handleSelectService,

    // Validación
    draftError,
  };
}

export type ServiceOrderDraft = ReturnType<typeof useServiceOrderDraft>;
