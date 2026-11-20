
"use client";

import { useState, useEffect, useRef, useMemo, type ChangeEvent } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { format, parse } from 'date-fns';
import { es } from 'date-fns/locale';

import {
    getGuidesFromFirestore, getHotelsFromFirestore, getDriversFromFirestore, getActivitiesFromFirestore, getFlightsFromFirestore, getBusesFromFirestore,
    recordActivityTimeUsage, getSuggestedTimeForActivity,
    type ServiceOrderGuide, type Hotel, type Driver, type Activity, type ServiceItem, type PredefinedFlight, type Bus,
} from '@/lib/serviceOrderService';
import { getServiceOrderRules, saveServiceOrderRules, type ServiceOrderRule } from '@/lib/serviceOrderRuleService';
import { type ServiceOrderData } from '@/lib/serviceOrderGenerator';
import { generateServicesFromExcelColumnWithDiagnostics, type SkippedTransfer, type ServiceGenerationDiagnostics, type UnmatchedServiceLine } from '@/lib/serviceOrderProcessor';
import { getRuleKeywords, normalizeRuleText, type NearRuleMatch } from '@/lib/serviceOrderRuleMatching';
import { buildLightGreenMatrix, type ExcelFillMatrix } from '@/lib/excelCellStyles';
import { getServiceOrderDraftError } from '@/lib/serviceOrderDraftValidation';
import { saveServiceOrderWithSplit, saveServiceOrderInSplitMode, saveServiceOrderDuplicated, hasTbaSplitServices, isTbaBus, type StoredServiceOrder } from '@/lib/serviceOrderStorage';
import { findActiveRootOrdersByExactFile } from '@/lib/serviceOrderSearch';
import { findFileInExcelData, sortServiceItems, type ExcelMatrix } from '@/lib/serviceOrderGeneratorHelpers';
import { IdiomaSelector } from '@/components/ui/idioma-selector';
import { IDIOMA_NONE } from '@/lib/idioma';
import { addServiceOrderIdioma, ignoreServiceOrderIdioma, resolveDetectedIdioma } from '@/lib/idiomaService';

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Combobox, dedupeComboboxOptions } from "@/components/ui/combobox";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Loader2, PlusCircle, Upload, Search, Plane, Save, Trash2, XCircle, Eraser, CheckCircle, UserPlus, Car, Split, FileSpreadsheet, X, Lock, Pencil, UsersRound, ChevronDown, CirclePlus, AlertTriangle, Copy, CalendarDays } from "lucide-react";
import { ServiceOrderSummary } from "./ServiceOrderSummary";
import { cn } from "@/lib/utils";
import type { FileSearchStatus } from "@/lib/report-generator";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const initialNewServiceState: ServiceItem = {
    fecha: '', hora: '', servicio: '', vuelo: '', guia: '', bus: '', chofer: '', observaciones: ''
};

const SESSION_STORAGE_FILE_KEY = 'serviceOrderProgramFile_v2';
const SESSION_STORAGE_FILENAME_KEY = 'serviceOrderProgramFileName_v2';

interface ServiceOrderGeneratorSheetProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: () => void;
    orderData: ServiceOrderData;
    setOrderData: React.Dispatch<React.SetStateAction<ServiceOrderData>>;
    onClearAndNew: () => void;
    isAutomatedMode: boolean;
    guides: ServiceOrderGuide[];
    hotels: Hotel[];
    drivers: Driver[];
    activities: Activity[];
    flights: PredefinedFlight[];
    buses: Bus[];
}

export function ServiceOrderGeneratorSheet({
    isOpen, onClose, onSave, orderData, setOrderData, onClearAndNew, isAutomatedMode,
    guides, hotels, drivers, activities, flights, buses
}: ServiceOrderGeneratorSheetProps) {
    const { currentUser, isCurrentUserAdmin } = useAuth();
    const { toast } = useToast();

    const [isSaving, setIsSaving] = useState(false);
    const [isLoadingData, setIsLoadingData] = useState(false);
    const [isDuplicateOpen, setIsDuplicateOpen] = useState(false);
    const [duplicateOrders, setDuplicateOrders] = useState<StoredServiceOrder[]>([]);
    const [isCheckingDuplicate, setIsCheckingDuplicate] = useState(false);
    const [unknownIdioma, setUnknownIdioma] = useState<string | null>(null);
    const [isResolvingIdioma, setIsResolvingIdioma] = useState(false);
    const [idiomaCatalogVersion, setIdiomaCatalogVersion] = useState(0);
    const [generationSummary, setGenerationSummary] = useState<{ generatedCount: number; skippedTransfers: SkippedTransfer[]; diagnostics: ServiceGenerationDiagnostics } | null>(null);
    const [variantToAdd, setVariantToAdd] = useState<{ line: UnmatchedServiceLine; nearMatch: NearRuleMatch } | null>(null);
    const [isAddingVariant, setIsAddingVariant] = useState(false);
    const [ignoredSuggestionRows, setIgnoredSuggestionRows] = useState<Set<number>>(new Set());

    const [ownDrivers, setOwnDrivers] = useState<Driver[]>([]);
    const [externalDrivers, setExternalDrivers] = useState<Driver[]>([]);
    const [serviceOrderRules, setServiceOrderRules] = useState<ServiceOrderRule[]>([]);

    const fileInputRef = useRef<HTMLInputElement>(null);
    const [selectedFile, setSelectedFile] = useState<{ name: string } | null>(null);
    const [excelData, setExcelData] = useState<any[][] | null>(null);
    const [excelGreenCells, setExcelGreenCells] = useState<ExcelFillMatrix | null>(null);
    const [fileSearchStatus, setFileSearchStatus] = useState<FileSearchStatus>("idle");
    const [isProcessingSearch, setIsProcessingSearch] = useState(false);
    const [foundFileColumnIndex, setFoundFileColumnIndex] = useState<number | null>(null);
    const [showFileSuggestions, setShowFileSuggestions] = useState(false);
    const fileFieldWrapperRef = useRef<HTMLDivElement>(null);
    // Identifica la búsqueda de file vigente para que una resolución tardía del
    // idioma no pise los datos de una búsqueda posterior.
    const searchRequestIdRef = useRef(0);

    // Números de file únicos detectados en el Excel cargado (ej. "CTFI109860"),
    // usados para sugerir mientras el usuario escribe en el campo File.
    const availableFileNumbers = useMemo(() => {
        if (!excelData) return [];
        const found = new Set<string>();
        for (const row of excelData) {
            if (!row) continue;
            for (const cell of row) {
                if (cell === null || cell === undefined) continue;
                const cellText = String(cell).trim().toUpperCase();
                if (cellText.length >= 4 && /^[A-Z]*\d{3,}$/.test(cellText)) {
                    found.add(cellText);
                }
            }
        }
        return Array.from(found).sort();
    }, [excelData]);

    const fileSuggestions = useMemo(() => {
        const typed = orderData.file.trim().toUpperCase();
        if (!typed) return [];
        return availableFileNumbers.filter(f => f.includes(typed) && f !== typed).slice(0, 8);
    }, [availableFileNumbers, orderData.file]);

    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (fileFieldWrapperRef.current && !fileFieldWrapperRef.current.contains(e.target as Node)) {
                setShowFileSuggestions(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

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

    // Ref y Pax (autocompletados por la búsqueda) quedan readonly por defecto;
    // cada uno se desbloquea de forma independiente con su propio ícono.
    const [isRefUnlocked, setIsRefUnlocked] = useState(false);
    const [isPaxUnlocked, setIsPaxUnlocked] = useState(false);
    const [isAdicionalesOpen, setIsAdicionalesOpen] = useState(false);
    const [isAddServiceOpen, setIsAddServiceOpen] = useState(false);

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
    }, [orderData.guia, canSyncSingleResponsibles]);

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
    }, [busTypeSelection, canSyncSingleResponsibles]);

    useEffect(() => {
        const prevChofer = prevChoferRef.current;
        prevChoferRef.current = choferSelection;
        if (!canSyncSingleResponsibles) return;
        if (!prevChofer || prevChofer === choferSelection) return;
        setOrderData((prev: ServiceOrderData) => ({
            ...prev,
            services: prev.services.map(s => s.chofer === prevChofer ? { ...s, chofer: choferSelection } : s),
        }));
    }, [choferSelection, canSyncSingleResponsibles]);

    const processAndStoreFile = (file: File) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const data = new Uint8Array(e.target?.result as ArrayBuffer);
                const XLSX = await import('xlsx');
                const workbook = XLSX.read(data, { type: 'array', cellDates: true, cellStyles: true });
                const sheetName = "Hoja1";
                const worksheet = workbook.Sheets[sheetName];

                if (!worksheet) {
                    throw new Error(`El archivo no contiene una hoja llamada "${sheetName}".`);
                }
                const jsonData: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, blankrows: true, defval: null });
                setExcelData(jsonData);
                setExcelGreenCells(buildLightGreenMatrix(worksheet));

                const base64 = btoa(new Uint8Array(data).reduce((res, byte) => res + String.fromCharCode(byte), ''));
                sessionStorage.setItem(SESSION_STORAGE_FILE_KEY, base64);
                sessionStorage.setItem(SESSION_STORAGE_FILENAME_KEY, file.name);
            } catch (error: any) {
                toast({ title: "Error", description: error.message || "No se pudo procesar el archivo. Límite de tamaño excedido.", variant: "destructive" });
                clearFile();
            }
        };
        reader.readAsArrayBuffer(file);
    };

    const handleClearForm = () => {
        onClearAndNew(); // This resets the main order data object in the parent
        setGenerationSummary(null);
        setIgnoredSuggestionRows(new Set());
        setBusTypeSelection('');
        setChoferSelection('');
        setNewService(initialNewServiceState);
        setFileSearchStatus("idle");
        setSelectedServices(new Set());
        setMasterDate('');
        setUnknownIdioma(null);
        toast({ title: "Formulario restablecido" });
    }

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const storedFile = sessionStorage.getItem(SESSION_STORAGE_FILE_KEY);
        const storedFileName = sessionStorage.getItem(SESSION_STORAGE_FILENAME_KEY);
        if (!storedFile || !storedFileName) return;

        (async () => {
            try {
                const byteString = atob(storedFile);
                const byteNumbers = new Array(byteString.length);
                for (let i = 0; i < byteString.length; i++) byteNumbers[i] = byteString.charCodeAt(i);
                const byteArray = new Uint8Array(byteNumbers);
                const file = new File([new Blob([byteArray])], storedFileName);
                setSelectedFile({ name: file.name });
                const XLSX = await import('xlsx');
                const workbook = XLSX.read(byteArray, { type: 'array', cellDates: true, cellStyles: true });
                const worksheet = workbook.Sheets[workbook.SheetNames[0]];
                setExcelData(XLSX.utils.sheet_to_json(worksheet, { header: 1, blankrows: true, defval: null }));
                setExcelGreenCells(buildLightGreenMatrix(worksheet));
            } catch (e) {
                clearFile();
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        async function loadRules() {
            if (!isOpen) return;
            setIsLoadingData(true);
            try {
                const fetchedRules = await getServiceOrderRules();
                setServiceOrderRules(fetchedRules);
            } catch (error) {
                toast({ title: "Error", description: "No se pudieron cargar las reglas de servicio.", variant: "destructive" });
            } finally {
                setIsLoadingData(false);
            }
        }
        loadRules();
    }, [isOpen, toast]);

    useEffect(() => {
        if (drivers.length > 0) {
            setOwnDrivers(drivers.filter(d => !d.name.startsWith('CONT ')));
            setExternalDrivers(drivers.filter(d => d.name.startsWith('CONT ')));
        }
    }, [drivers]);

    const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            setGenerationSummary(null);
            setSelectedFile({ name: file.name });
            toast({ title: "Archivo seleccionado", variant: "success" });
            processAndStoreFile(file);
        }
        if (event.target) event.target.value = "";
    };

    const clearFile = () => {
        setGenerationSummary(null);
        setIgnoredSuggestionRows(new Set());
        setSelectedFile(null); setExcelData(null); setFileSearchStatus("idle");
        setExcelGreenCells(null);
        setUnknownIdioma(null);
        searchRequestIdRef.current += 1;
        setOrderData({ ...orderData, file: '', ref: '', nPax: '', hotel: '', idioma: '', services: [] });
        if (fileInputRef.current) fileInputRef.current.value = "";
        sessionStorage.removeItem(SESSION_STORAGE_FILE_KEY);
        sessionStorage.removeItem(SESSION_STORAGE_FILENAME_KEY);
        toast({ title: "Archivo quitado" });
    };

    const handleSearchFile = async (fileNumberOverride?: string) => {
        setGenerationSummary(null);
        const fileNumberInput = fileNumberOverride ?? orderData.file;
        if (!selectedFile || !excelData || !fileNumberInput) {
            toast({ title: "Datos incompletos", description: "Seleccione un archivo e ingrese un número de file.", variant: "destructive" }); return;
        }
        setIsRefUnlocked(false);
        setIsPaxUnlocked(false);

        // Fix: Check if excelData is empty or first row is invalid
        if (excelData.length === 0 || !excelData[0]) {
            toast({ title: "Archivo inválido", description: "El archivo Excel está vacío o no contiene columnas.", variant: "destructive" }); return;
        }

        const requestId = ++searchRequestIdRef.current;
        setIsProcessingSearch(true); setFileSearchStatus("searching");
        await new Promise(resolve => setTimeout(resolve, 300));

        const result = findFileInExcelData(excelData as ExcelMatrix, fileNumberInput, hotels);

        if (!result.found && result.ambiguous) {
            setIsProcessingSearch(false);
            setFileSearchStatus("error");
            toast({
                title: "Número de file ambiguo",
                description: `Se encontraron varios files terminados en "${fileNumberInput.trim().toUpperCase()}" (${result.distinctValues.join(", ")}). Ingrese el número completo con su prefijo.`,
                variant: "destructive",
            });
            return;
        }

        if (result.found) {
            setFileSearchStatus("found");
            setFoundFileColumnIndex(result.fileColumnIndex);
            setUnknownIdioma(null);

            // Los datos principales del file se muestran de inmediato. La
            // resolución del idioma consulta el catálogo en Firestore y no debe
            // bloquear el llenado de Ref/PAX/Hotel si la red o las reglas fallan.
            setOrderData((prev: ServiceOrderData) => ({
                ...prev,
                // Si se encontró por sufijo numérico, usar el número de file real
                // del Excel (con prefijo), no los dígitos que el usuario tecleó.
                file: result.realFileNumber ?? prev.file,
                ref: result.groupName, nPax: result.pax, hotel: result.hotelName,
                idioma: '',
                services: [],
            }));

            const detectedIdioma = result.idioma;
            void resolveDetectedIdioma(detectedIdioma)
                .then((idiomaResolution) => {
                    if (searchRequestIdRef.current !== requestId) return;
                    const idiomaValue = idiomaResolution.unknown ? IDIOMA_NONE : idiomaResolution.value;
                    if (idiomaResolution.unknown && !idiomaResolution.ignored) {
                        setUnknownIdioma(detectedIdioma.trim());
                    }
                    setOrderData((prev: ServiceOrderData) => ({ ...prev, idioma: idiomaValue }));
                })
                .catch(() => {
                    if (searchRequestIdRef.current !== requestId) return;
                    // Sin catálogo disponible, el usuario elige el idioma manualmente.
                    setOrderData((prev: ServiceOrderData) => ({ ...prev, idioma: '' }));
                });

            toast({
                title: "Búsqueda completada",
                description: `Grupo: ${result.groupName}, PAX: ${result.pax}, Hotel: ${result.hotelName || 'No encontrado'}`,
                variant: "success",
                duration: 5000,
            });

        } else {
            setFileSearchStatus("not_found");
            setOrderData({ ...orderData, ref: '', nPax: '', hotel: '', idioma: '', services: [] });
            setFoundFileColumnIndex(null);
            setUnknownIdioma(null);
            toast({ title: "Búsqueda sin resultados", description: "Número de file no encontrado.", variant: "destructive" });
        }
        setIsProcessingSearch(false);
    };

    const handleSelectFileSuggestion = (fileNumber: string) => {
        setOrderData(prev => ({ ...prev, file: fileNumber }));
        setShowFileSuggestions(false);
        handleSearchFile(fileNumber);
    };

    const handleGenerateServices = () => {
        if (fileSearchStatus !== "found" || foundFileColumnIndex === null) {
            toast({ title: "Búsqueda requerida", description: "Primero busque y seleccione un file válido.", variant: "destructive" }); return;
        }

        const mainGuide = orderData.guia || '';
        const mainBus = busTypeSelection || '';
        const mainChofer = choferSelection || '';

        // Con bus/tipo TBA el chofer es opcional: esas filas quedan en "Ninguno"
        if (!mainGuide || !mainBus || (!mainChofer && !isTbaBus(mainBus))) {
            toast({ title: "Información requerida", description: "Seleccione Guía, Bus y Chofer antes de generar los servicios.", variant: "destructive", duration: 5000 }); return;
        }

        const generationResult = generateServicesFromExcelColumnWithDiagnostics(
            excelData,
            foundFileColumnIndex,
            serviceOrderRules,
            activities,
            flights,
            { headerRows: 9, hotels, greenCells: excelGreenCells ?? undefined }
        );
        const generatedServicesRaw = generationResult.services;

        const generatedServicesWithDetails = generatedServicesRaw.map(service => ({
            ...service,
            id: crypto.randomUUID(),
            guia: mainGuide,
            bus: mainBus,
            // Bus/tipo TBA (por asignar): sin chofer
            chofer: isTbaBus(mainBus) ? '' : mainChofer,
        }));

        const sortedGenerated = sortServiceItems(generatedServicesWithDetails);
        setOrderData((prev: ServiceOrderData) => ({ ...prev, services: sortedGenerated }));
        setIgnoredSuggestionRows(new Set());
        setGenerationSummary({
            generatedCount: sortedGenerated.length,
            skippedTransfers: generationResult.skippedTransfers,
            diagnostics: generationResult.diagnostics,
        });
    };

    const handleInputChange = (field: keyof ServiceOrderData, value: string) => {
        if (field === 'file') searchRequestIdRef.current += 1;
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

    const handleAddVariant = async () => {
        if (!variantToAdd || isAddingVariant) return;

        const variant = (variantToAdd.line.suggestedKeyword || variantToAdd.line.text).trim();
        if (!variant) return;

        const currentRule = serviceOrderRules.find(rule => rule.id === variantToAdd.nearMatch.rule.id);
        if (!currentRule) {
            toast({
                title: "No se encontró la regla",
                description: "Actualice la lista de reglas e intente nuevamente.",
                variant: "destructive",
            });
            return;
        }

        const existingKeywords = getRuleKeywords(currentRule);
        if (existingKeywords.some(keyword => normalizeRuleText(keyword) === normalizeRuleText(variant))) {
            toast({
                title: "La variante ya se encuentra registrada",
                description: "Esta palabra clave ya está incluida en la regla.",
                variant: "success",
            });
            setVariantToAdd(null);
            return;
        }

        const updatedRule: ServiceOrderRule = {
            ...currentRule,
            keyword: [...existingKeywords, variant].join('|'),
        };
        const updatedRules = serviceOrderRules.map(rule => rule.id === updatedRule.id ? updatedRule : rule);

        setIsAddingVariant(true);
        try {
            await saveServiceOrderRules(updatedRules);
            setServiceOrderRules(updatedRules);
            toast({
                title: "Variante registrada",
                description: "Genere nuevamente los servicios para aplicarla.",
                variant: "success",
            });
            setVariantToAdd(null);
        } catch {
            toast({
                title: "Error",
                description: "No se pudo guardar la variante. Verifique sus permisos.",
                variant: "destructive",
            });
        } finally {
            setIsAddingVariant(false);
        }
    };

    const handleAddUnknownIdioma = async () => {
        if (!unknownIdioma || isResolvingIdioma) return;
        setIsResolvingIdioma(true);
        const detectedName = unknownIdioma;
        try {
            const savedValue = await addServiceOrderIdioma(detectedName);
            setOrderData((prev: ServiceOrderData) => ({ ...prev, idioma: savedValue }));
            setUnknownIdioma(null);
            setIdiomaCatalogVersion((version) => version + 1);
            toast({
                title: "Idioma registrado",
                description: `«${detectedName}» se encuentra disponible para futuras órdenes.`,
                variant: "success",
            });
        } finally {
            setIsResolvingIdioma(false);
        }
    };

    const handleIgnoreUnknownIdioma = async () => {
        if (!unknownIdioma || isResolvingIdioma) return;
        setIsResolvingIdioma(true);
        const detectedName = unknownIdioma;
        try {
            await ignoreServiceOrderIdioma(detectedName);
            setOrderData((prev: ServiceOrderData) => ({ ...prev, idioma: IDIOMA_NONE }));
            setUnknownIdioma(null);
            toast({
                title: "Idioma no registrado",
                description: `La orden se registrará sin idioma (${IDIOMA_NONE}).`,
                variant: "success",
            });
        } finally {
            setIsResolvingIdioma(false);
        }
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

    const handleTimeInputBlur = (e: React.FocusEvent<HTMLInputElement>) => {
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
            } catch (error: any) {
                toast({ title: "No se pudo verificar el file", description: error.message || "Intente nuevamente.", variant: "destructive" });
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
            setGenerationSummary(null);
            onSave();
        } catch (error: any) {
            toast({ title: "Error", description: error.message || "No se pudo guardar la orden de servicio.", variant: "destructive" });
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
    }, [orderData.services]);


    const guideOptions = guides.map(g => ({ value: g.fullName.toUpperCase(), label: g.fullName, key: g.uid }));
    const hotelOptions = hotels.map(h => ({ value: h.name.toUpperCase(), label: h.name, key: h.id }));
    const driverOptions = (busTypeSelection === 'CONT.' ? externalDrivers : ownDrivers).map(d => ({ value: d.name.toUpperCase(), label: d.name.replace(/^CONT\\s/i, ''), key: d.id }));
    const activityOptions = activities.map(a => ({ value: a.name.toUpperCase(), label: a.name, key: a.id }));
    const isAddServiceDisabled = !newService.fecha.trim() || !newService.servicio.trim();
    // En creación manual no hay Excel: Ref y Pax siempre son editables.
    // En modo automatizado se bloquean hasta que el usuario los desbloquee con el lápiz.
    const refLocked = isAutomatedMode && !isRefUnlocked;
    const paxLocked = isAutomatedMode && !isPaxUnlocked;
    // Evita que el botón Guardar llegue a Firestore con una orden incompleta.
    const draftError = getServiceOrderDraftError(orderData);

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
    const allAvailableGuides = guides.map(g => ({ value: g.fullName.toUpperCase(), label: g.fullName, key: g.uid }));
    const allAvailableDrivers = drivers.map(d => ({ value: d.name.toUpperCase(), label: d.name, key: d.id }));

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

    const unmatchedServiceLines = generationSummary?.diagnostics.unmatchedLines.filter(line => line.kind === 'service') ?? [];
    const gapWarnings = generationSummary?.diagnostics.gapWarnings ?? [];
    const manualReviewWarnings = generationSummary?.diagnostics.manualReviewWarnings ?? [];
    const canEditRules = isCurrentUserAdmin || (currentUser?.profile?.modules || []).includes('editar-logica');
    const variantKeyword = variantToAdd ? (variantToAdd.line.suggestedKeyword || variantToAdd.line.text).trim() : '';
    const possibleMissingLines = gapWarnings.length > 0
        ? Array.from(
            new Map(
                unmatchedServiceLines
                    .filter(line => Boolean(line.nearMatch))
                    .map(line => [line.rowNumber, line])
            ).values()
        )
        : [];
    const visibleMissingLines = possibleMissingLines.filter(line => !ignoredSuggestionRows.has(line.rowNumber));
    const showGenerationPanel = Boolean(
        generationSummary && (
            visibleMissingLines.length > 0 ||
            manualReviewWarnings.length > 0 ||
            generationSummary.skippedTransfers.length > 0
        )
    );

    return (
        <Sheet open={isOpen} onOpenChange={onClose}>
            <SheetContent side="top" aria-describedby={undefined} className="w-full h-full max-h-screen flex flex-col sm:max-w-full overflow-y-auto">
                <TooltipProvider>
                <SheetHeader className="space-y-0">
                    <SheetTitle className="text-2xl font-headline text-primary">
                        {isAutomatedMode ? 'Generar orden automatizada' : 'Nueva orden de servicio'}
                    </SheetTitle>
                </SheetHeader>
                <div className="flex-grow min-h-0 overflow-y-auto mobile-padding relative -mt-2">
                    <div className="space-y-4 py-2">
                        <div className="space-y-4 p-3 sm:p-4 border rounded-lg bg-card">
                            {/* El Excel es exclusivo de la generación automatizada. La orden manual se crea desde cero. */}
                            {isAutomatedMode && (
                                <>
                                    {selectedFile ? (
                                        <div className="flex items-center gap-2 w-fit rounded-full border border-green-500/50 bg-green-50 dark:bg-emerald-950/30 px-3 py-1.5 text-sm">
                                            <span className="h-2 w-2 rounded-full bg-green-500 shrink-0" />
                                            <FileSpreadsheet className="h-3.5 w-3.5 text-green-700 dark:text-emerald-400 shrink-0" />
                                            <span className="text-green-800 dark:text-emerald-200 font-medium truncate max-w-[240px]">{selectedFile.name}</span>
                                            <button type="button" onClick={clearFile} className="text-green-600/60 hover:text-destructive transition-colors">
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    ) : (
                                        <div>
                                            <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()} className="w-fit justify-start">
                                                <Upload className="mr-2 h-4 w-4" />Seleccionar archivo .xlsx
                                            </Button>
                                        </div>
                                    )}
                                    <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept=".xlsx,.xls" />
                                </>
                            )}

                            <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 sm:grid-cols-2 lg:grid-cols-[175px_minmax(0,1fr)] lg:items-end">
                                <div ref={fileFieldWrapperRef} className="relative min-[480px]:col-span-2 sm:col-span-2 lg:col-span-1">
                                    <Label htmlFor="file">File:*</Label>
                                    <div className="flex items-center gap-1 mt-1">
                                        <Input
                                            id="file"
                                            value={orderData.file}
                                            onChange={e => {
                                                handleInputChange('file', e.target.value);
                                                setShowFileSuggestions(true);
                                            }}
                                            onFocus={() => setShowFileSuggestions(true)}
                                            className={cn("rounded-md ring-2 ring-blue-200 dark:ring-blue-500/30 shadow-[0_0_0_3px_rgba(47,111,237,0.10)]", orderData.file && "border-green-500")}
                                            autoComplete="off"
                                        />
                                        {isAutomatedMode && (
                                            <Button type="button" onClick={() => handleSearchFile()} size="icon" className="shrink-0" disabled={!selectedFile || !orderData.file || isProcessingSearch}>
                                                {isProcessingSearch ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                                            </Button>
                                        )}
                                    </div>
                                    {isAutomatedMode && showFileSuggestions && fileSuggestions.length > 0 && (
                                        <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-md">
                                            {fileSuggestions.map(f => (
                                                <button
                                                    type="button"
                                                    key={f}
                                                    onClick={() => handleSelectFileSuggestion(f)}
                                                    className="block w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground"
                                                >
                                                    {f}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="flex flex-col gap-3 transition-opacity min-[480px]:col-span-2 sm:col-span-2 lg:col-span-1 lg:grid lg:grid-cols-[minmax(0,1.6fr)_90px_minmax(0,1.2fr)_190px]" style={{ opacity: !isAutomatedMode || fileSearchStatus === "found" ? 1 : 0.45 }}>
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
                                            {isAutomatedMode && (
                                                <button
                                                    type="button"
                                                    onClick={() => setIsRefUnlocked(v => !v)}
                                                    title={isRefUnlocked ? "Bloquear edición" : "Editar manualmente"}
                                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                                >
                                                    {isRefUnlocked ? <Lock className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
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
                                            {isAutomatedMode && (
                                                <button
                                                    type="button"
                                                    onClick={() => setIsPaxUnlocked(v => !v)}
                                                    title={isPaxUnlocked ? "Bloquear edición" : "Editar manualmente"}
                                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                                >
                                                    {isPaxUnlocked ? <Lock className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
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
                                            refreshToken={idiomaCatalogVersion}
                                            tone={unknownIdioma ? 'warning' : 'valid'}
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
                                {isAutomatedMode && (() => {
                                    const pending = [
                                        fileSearchStatus !== 'found' && 'File',
                                        !orderData.guia && 'Guía',
                                        !busTypeSelection && 'Bus/tipo de chofer',
                                        // Con bus/tipo TBA el chofer es opcional: esas filas van en "Ninguno"
                                        (!isTbaBus(busTypeSelection) && !choferSelection) && 'Chofer',
                                    ].filter(Boolean);
                                    const isReady = pending.length === 0;
                                    return (
                                        <div className="col-span-full space-y-1 lg:col-span-2">
                                            <Button
                                                onClick={handleGenerateServices}
                                                disabled={!isReady}
                                                className="w-full h-10 bg-green-600 hover:bg-green-700 text-white"
                                            >
                                                <span className="flex items-center">
                                                    <CheckCircle className="mr-2 h-5 w-5" />
                                                    Generar Servicios
                                                </span>
                                            </Button>
                                            {!isReady && <p className="text-xs text-muted-foreground" role="status">Pendiente: {pending.join(', ')}.</p>}
                                        </div>
                                    );
                                })()}
                            </div>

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
                        </div>

                        {showGenerationPanel && (
                            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100" role="status">
                                <div className="flex items-start gap-2 font-semibold">
                                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                    <span>
                                        {visibleMissingLines.length > 0
                                            ? 'Servicios posiblemente omitidos'
                                            : manualReviewWarnings.length > 0
                                                ? 'Información pendiente'
                                                : 'Traslados no incluidos'}
                                    </span>
                                </div>

                                {visibleMissingLines.length > 0 && (
                                    <div className="mt-2 space-y-2">
                                        {visibleMissingLines.map((line) => (
                                            <div key={line.rowNumber} className="rounded border border-amber-200 bg-background/80 p-2 text-xs dark:border-amber-800">
                                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                                                    <CalendarDays className="h-3.5 w-3.5" />
                                                    Fecha: {line.fecha || 'sin fecha'}
                                                </div>
                                                <div className="mt-0.5 break-words" title={line.text}>
                                                    {line.text.length > 220 ? `${line.text.slice(0, 220)}…` : line.text}
                                                </div>
                                                {line.nearMatch && (
                                                    <div className="mt-1 rounded border border-sky-300 bg-sky-50 p-1 text-[11px] text-sky-900 dark:border-sky-700 dark:bg-sky-950/30 dark:text-sky-100">
                                                        Coincide con la regla <span className="font-semibold">«{line.nearMatch.keyword}»</span> (actividad: {line.nearMatch.rule.activity}). Diferencia: {line.nearMatch.difference}.
                                                    </div>
                                                )}
                                                <div className="mt-2 flex flex-wrap gap-2">
                                                    {canEditRules && line.nearMatch && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            className="h-8 bg-blue-600 text-white shadow-sm hover:bg-blue-700"
                                                            onClick={() => setVariantToAdd({ line, nearMatch: line.nearMatch! })}
                                                        >
                                                            <PlusCircle className="mr-1.5 h-3.5 w-3.5" />
                                                            Agregar variante a la regla
                                                        </Button>
                                                    )}
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        className="h-8 bg-red-600 text-white shadow-sm hover:bg-red-700"
                                                        onClick={() => setIgnoredSuggestionRows(prev => new Set(prev).add(line.rowNumber))}
                                                    >
                                                        <XCircle className="mr-1.5 h-3.5 w-3.5" />
                                                        Descartar sugerencia
                                                    </Button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {manualReviewWarnings.length > 0 && (
                                    <div className={visibleMissingLines.length > 0 ? 'mt-3' : 'mt-2'}>
                                        {visibleMissingLines.length > 0 && (
                                            <p className="text-xs font-semibold">Información pendiente:</p>
                                        )}
                                        <ul className="mt-1 ml-5 list-disc space-y-1 text-xs">
                                            {manualReviewWarnings.map((warning) => (
                                                <li key={`${warning.rowNumber}-${warning.activity}`}>
                                                    Fecha: {warning.fecha || 'sin fecha'} — {warning.message}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}

                                {generationSummary && generationSummary.skippedTransfers.length > 0 && (
                                    <div className="mt-3">
                                        {(visibleMissingLines.length > 0 || manualReviewWarnings.length > 0) && (
                                            <p className="text-xs font-semibold">Traslados no incluidos:</p>
                                        )}
                                        <ul className="mt-1 ml-5 list-disc space-y-1 text-xs">
                                            {generationSummary.skippedTransfers.map((transfer) => (
                                                <li key={`${transfer.rowNumber}-${transfer.activity}`}>
                                                    Fila {transfer.rowNumber}: {transfer.activity} {transfer.detectedFlightNumbers.length > 0 ? `(${transfer.detectedFlightNumbers.join(', ')})` : '(sin código de vuelo)'} — {transfer.reason === 'DIRECTION_MISMATCH' ? 'dirección incompatible' : transfer.reason === 'FLIGHT_NOT_IN_DATABASE' ? 'vuelo no registrado' : 'sin código de vuelo'}.
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        )}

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
                        />

                        <div className="p-3 sm:p-4 border rounded-lg bg-card">
                            <Accordion type="multiple" className="w-full">
                                <AccordionItem value="item-1">
                                    <AccordionTrigger>Observaciones Generales</AccordionTrigger>
                                    <AccordionContent>
                                        <Textarea id="observaciones" value={orderData.observations} onChange={e => handleInputChange('observations', e.target.value)} className="mt-1" rows={5} />
                                    </AccordionContent>
                                </AccordionItem>
                                <AccordionItem value="item-2">
                                    <AccordionTrigger>Nota (Pie de página)</AccordionTrigger>
                                    <AccordionContent>
                                        <Textarea id="nota" value={orderData.nota} onChange={e => handleInputChange('nota', e.target.value)} className="mt-1" rows={5} />
                                    </AccordionContent>
                                </AccordionItem>
                            </Accordion>
                        </div>
                    </div>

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
                </div>
                <div className="pt-4 border-t gap-2 flex flex-wrap justify-end items-center">
                    {draftError && !isSaving && (
                        <p className="w-full text-xs text-muted-foreground" role="status">
                            Complete la orden para guardar: {draftError}
                        </p>
                    )}
                    <Button variant="outline" onClick={handleClearForm} className="mr-auto border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive">
                        <Eraser className="mr-2 h-4 w-4" />
                        Limpiar Formulario
                    </Button>
                    {/* Split Mode Toggle */}
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <div className={cn(
                                "flex shrink-0 items-center gap-2 px-3 lg:px-4 py-2 rounded-md border border-purple-300 dark:border-purple-500/40 bg-purple-50 dark:bg-purple-950/30",
                                !splitModeStatus.canEnableSplit && "opacity-60"
                            )}>
                                <div className="flex items-center gap-2">
                                    <Split className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                                    <Label htmlFor="split-mode" className="sr-only lg:not-sr-only text-sm font-medium cursor-pointer text-purple-900 dark:text-purple-100">
                                        {splitModeStatus.willBeDivided
                                            ? `Dividida (${splitModeStatus.totalGuides}G/${splitModeStatus.totalDrivers}C${splitModeStatus.tbaSplit ? ' · TBA' : ''})`
                                            : "Orden Separada"}
                                    </Label>
                                </div>
                                <Switch
                                    id="split-mode"
                                    checked={isSplitMode}
                                    onCheckedChange={(checked) => { setIsSplitMode(checked); if (checked) setIsDuplicatedMode(false); }}
                                    disabled={!splitModeStatus.canEnableSplit || isDuplicatedMode}
                                    className="data-[state=checked]:bg-purple-600 data-[state=unchecked]:bg-purple-200 dark:data-[state=unchecked]:bg-purple-900/60"
                                />
                            </div>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs">
                            {splitModeStatus.tbaSplit ? (
                                <p>Hay servicios con bus/tipo TBA: la orden se dividirá automáticamente y se creará una orden «TBA» solo con esos servicios. Para usar este switch, deja todos los servicios con el mismo bus/tipo.</p>
                            ) : splitModeStatus.canEnableSplit ? (
                                <p>Activar para crear 2 órdenes idénticas: una para el guía y otra para el chofer. Solo disponible con 1 guía y 1 chofer.</p>
                            ) : splitModeStatus.willBeDivided ? (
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
                                "flex shrink-0 items-center gap-2 px-3 lg:px-4 py-2 rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30",
                                !canEnableDuplicate && "opacity-60"
                            )}>
                                <div className="flex items-center gap-2">
                                    <Copy className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                                    <Label htmlFor="duplicated-mode" className="sr-only lg:not-sr-only text-sm font-medium cursor-pointer text-amber-900 dark:text-amber-100">
                                        {isDuplicatedMode
                                            ? `Duplicada (${splitModeStatus.totalGuides}G/${splitModeStatus.totalDrivers}C)`
                                            : "Duplicar Órdenes"}
                                    </Label>
                                </div>
                                <Switch
                                    id="duplicated-mode"
                                    checked={isDuplicatedMode}
                                    onCheckedChange={(checked) => { setIsDuplicatedMode(checked); if (checked) setIsSplitMode(false); }}
                                    disabled={!canEnableDuplicate}
                                    className="data-[state=checked]:bg-amber-500 data-[state=unchecked]:bg-amber-200 dark:data-[state=unchecked]:bg-amber-900/60"
                                />
                            </div>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs">
                            {splitModeStatus.tbaSplit ? (
                                <p>Hay servicios con bus/tipo TBA: la orden se dividirá automáticamente y se creará una orden «TBA» solo con esos servicios, así que este modo no está disponible.</p>
                            ) : canEnableDuplicate ? (
                                isDuplicatedMode
                                    ? <p>Se crearán {splitModeStatus.totalGuides + splitModeStatus.totalDrivers} órdenes idénticas con todos los servicios: {splitModeStatus.totalGuides} para guía(s) y {splitModeStatus.totalDrivers} para chofer(es). Solo cambia el nombre del responsable.</p>
                                    : <p>Apagado: la orden se dividirá y cada responsable recibirá solo sus servicios. Actívalo para que cada guía y chofer reciba la orden completa.</p>
                            ) : (
                                <p>Agrega otro guía u otro chofer para poder duplicar la orden.</p>
                            )}
                        </TooltipContent>
                    </Tooltip>
                    <Button variant="outline" onClick={onClose} className="border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive">Cerrar</Button>
                    <Button onClick={() => void handleSaveOrder()} disabled={isSaving || isLoadingData || isCheckingDuplicate || Boolean(draftError)}>
                        <Save className="mr-2 h-4 w-4" />
                        {isCheckingDuplicate ? 'Verificando file...' : 'Guardar orden'}
                    </Button>
                </div>
                <AlertDialog open={isDuplicateOpen} onOpenChange={setIsDuplicateOpen}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Ya existe una orden con este file</AlertDialogTitle>
                            <AlertDialogDescription>
                                Se encontraron {duplicateOrders.length === 1 ? 'estos datos' : 'estas órdenes'} para el file <strong>{orderData.file}</strong>. ¿Desea crear otra orden?
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <ul className="max-h-48 space-y-2 overflow-y-auto rounded-md border bg-muted/30 p-3 text-sm">
                            {duplicateOrders.map(existingOrder => (
                                <li key={existingOrder.id} className="duplicate-order-pulse flex items-center justify-between gap-3 rounded-md border border-red-400 bg-red-50/70 px-2 py-1.5 text-red-950 dark:border-red-500/70 dark:bg-red-950/30 dark:text-red-100">
                                    <span className="font-medium">{existingOrder.orderName.replace(/_/g, ' ')}</span>
                                    <span className="shrink-0 text-muted-foreground">{format(existingOrder.createdAt, 'dd/MM/yyyy')}</span>
                                </li>
                            ))}
                        </ul>
                        {generationSummary && generationSummary.skippedTransfers.length > 0 && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">Atención: {generationSummary.skippedTransfers.length} traslados no se incluyeron. Puedes volver al resumen para revisarlos.</p>}
                        {gapWarnings.length > 0 && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">Atención: se detectaron {gapWarnings.length === 1 ? '1 inconsistencia' : `${gapWarnings.length} inconsistencias`}. Revise el resumen antes de guardar.</p>}
                        {manualReviewWarnings.length > 0 && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">Atención: {manualReviewWarnings.length === 1 ? '1 servicio se registró' : `${manualReviewWarnings.length} servicios se registraron`} sin código de vuelo. Complete la información en el resumen.</p>}
                        <AlertDialogFooter>
                            <AlertDialogCancel disabled={isSaving} className="border-red-400 text-red-600 shadow-[0_0_10px_rgba(239,68,68,0.18)] hover:bg-red-50 hover:text-red-700 dark:border-red-500/70 dark:text-red-300 dark:hover:bg-red-950/40">Cancelar</AlertDialogCancel>
                            <AlertDialogAction disabled={isSaving} onClick={(event) => { event.preventDefault(); setIsDuplicateOpen(false); void handleSaveOrder(true); }}>
                                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Crear de todas formas
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
                <AlertDialog open={unknownIdioma !== null} onOpenChange={() => { /* la decisión se toma con los botones */ }}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Idioma detectado no registrado</AlertDialogTitle>
                            <AlertDialogDescription>
                                El archivo madre contiene <strong>«{unknownIdioma}»</strong>, que no está registrado en la base de datos. ¿Desea agregarlo?
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel disabled={isResolvingIdioma} onClick={() => void handleIgnoreUnknownIdioma()}>
                                No, dejarlo sin idioma ({IDIOMA_NONE})
                            </AlertDialogCancel>
                            <AlertDialogAction
                                disabled={isResolvingIdioma}
                                onClick={(event) => {
                                    event.preventDefault();
                                    void handleAddUnknownIdioma();
                                }}
                            >
                                Sí, agregar idioma
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
                <AlertDialog open={variantToAdd !== null} onOpenChange={(open) => { if (!open && !isAddingVariant) setVariantToAdd(null); }}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Agregar variante a la regla</AlertDialogTitle>
                            <AlertDialogDescription>
                                Se agregará <strong>«{variantKeyword}»</strong> a la regla{' '}
                                <strong>«{variantToAdd?.nearMatch.rule.keyword}»</strong>.
                                La actividad se mantiene: <strong>{variantToAdd?.nearMatch.rule.activity}</strong>.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel disabled={isAddingVariant}>Cancelar</AlertDialogCancel>
                            <AlertDialogAction
                                disabled={isAddingVariant}
                                onClick={(event) => {
                                    event.preventDefault();
                                    void handleAddVariant();
                                }}
                            >
                                {isAddingVariant && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Agregar variante
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
                </TooltipProvider>
            </SheetContent>
        </Sheet>
    );
}
