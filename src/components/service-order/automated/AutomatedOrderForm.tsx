"use client";

/**
 * AUTOMATIZADO — "Generar orden automatizada".
 *
 * Único formulario que conoce Excel: carga .xlsx, busca el file, sugiere files,
 * genera servicios desde el archivo y muestra el panel de diagnóstico.
 *
 * Reglas del flujo:
 * - Ref/Pax bloqueados por defecto; se desbloquean con el lápiz.
 * - El bloque Ref/Pax/Hotel/Idioma se atenúa hasta `fileSearchStatus === "found"`.
 * - Se conserva el uploader, la búsqueda, las sugerencias, "Generar Servicios"
 *   y el panel de generación.
 * - Las líneas ANAVIN las ignora `serviceOrderProcessor` (no tocar aquí).
 *
 * PROHIBIDO: reutilizar este componente desde el flujo manual.
 */

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import {
  addServiceOrderIdioma,
  ignoreServiceOrderIdioma,
  resolveDetectedIdioma,
} from '@/lib/idiomaService';
import { IDIOMA_NONE } from '@/lib/idioma';
import { getRuleKeywords, normalizeRuleText, type NearRuleMatch } from '@/lib/serviceOrderRuleMatching';
import { getServiceOrderRules, saveServiceOrderRules, type ServiceOrderRule } from '@/lib/serviceOrderRuleService';
import {
  generateServicesFromExcelColumnWithDiagnostics,
  type ServiceGenerationDiagnostics,
  type SkippedTransfer,
  type UnmatchedServiceLine,
} from '@/lib/serviceOrderProcessor';
import { findFileInExcelData, sortServiceItems, type ExcelMatrix } from '@/lib/serviceOrderGeneratorHelpers';
import { buildLightGreenMatrix, type ExcelFillMatrix } from '@/lib/excelCellStyles';
import { isTbaBus } from '@/lib/serviceOrderStorage';
import type { FileSearchStatus } from '@/lib/report-generator';
import type { ServiceOrderData } from '@/lib/serviceOrderGenerator';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Loader2 } from 'lucide-react';

import {
  AutomatedGenerateServicesButton,
  AutomatedGenerationPanel,
  AutomatedOrderImportPanel,
} from './AutomatedOrderImportPanel';
import { ServiceOrderFormFields } from '../shared/ServiceOrderFormFields';
import { ServiceOrderFileField, type ServiceOrderFileLookup } from '../shared/ServiceOrderFileField';
import { ServiceOrderDetailsPanel } from '../shared/ServiceOrderDetailsPanel';
import { ServiceOrderServices } from '../shared/ServiceOrderServices';
import { ServiceOrderNotes } from '../shared/ServiceOrderNotes';
import { ServiceOrderFooter } from '../shared/ServiceOrderFooter';
import { useServiceOrderDraft } from '../shared/useServiceOrderDraft';
import type { ServiceOrderFormProps } from '../shared/types';

const SESSION_STORAGE_FILE_KEY = 'serviceOrderProgramFile_v2';
const SESSION_STORAGE_FILENAME_KEY = 'serviceOrderProgramFileName_v2';

export function AutomatedOrderForm({
  isOpen,
  orderData,
  setOrderData,
  onSave,
  onClose,
  onClearAndNew,
  guides,
  hotels,
  drivers,
  activities,
  flights,
  buses,
}: ServiceOrderFormProps) {
  const { currentUser, isCurrentUserAdmin } = useAuth();
  const { toast } = useToast();

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [unknownIdioma, setUnknownIdioma] = useState<string | null>(null);
  const [isResolvingIdioma, setIsResolvingIdioma] = useState(false);
  const [idiomaCatalogVersion, setIdiomaCatalogVersion] = useState(0);
  const [generationSummary, setGenerationSummary] = useState<{ generatedCount: number; skippedTransfers: SkippedTransfer[]; diagnostics: ServiceGenerationDiagnostics } | null>(null);
  const [variantToAdd, setVariantToAdd] = useState<{ line: UnmatchedServiceLine; nearMatch: NearRuleMatch } | null>(null);
  const [isAddingVariant, setIsAddingVariant] = useState(false);
  const [ignoredSuggestionRows, setIgnoredSuggestionRows] = useState<Set<number>>(new Set());
  const [serviceOrderRules, setServiceOrderRules] = useState<ServiceOrderRule[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<{ name: string } | null>(null);
  const [excelData, setExcelData] = useState<ExcelMatrix | null>(null);
  const [excelGreenCells, setExcelGreenCells] = useState<ExcelFillMatrix | null>(null);
  const [fileSearchStatus, setFileSearchStatus] = useState<FileSearchStatus>("idle");
  const [isProcessingSearch, setIsProcessingSearch] = useState(false);
  const [foundFileColumnIndex, setFoundFileColumnIndex] = useState<number | null>(null);
  const [showFileSuggestions, setShowFileSuggestions] = useState(false);
  const fileFieldWrapperRef = useRef<HTMLDivElement>(null);
  // Identifica la búsqueda de file vigente para que una resolución tardía del
  // idioma no pise los datos de una búsqueda posterior.
  const searchRequestIdRef = useRef(0);

  // Ref y Pax (autocompletados por la búsqueda) quedan readonly por defecto;
  // cada uno se desbloquea de forma independiente con su propio ícono.
  const [isRefUnlocked, setIsRefUnlocked] = useState(false);
  const [isPaxUnlocked, setIsPaxUnlocked] = useState(false);

  const draft = useServiceOrderDraft({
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
    onFileEdited: () => { searchRequestIdRef.current += 1; },
    onOrderSaved: () => setGenerationSummary(null),
    onAfterClear: () => {
      setGenerationSummary(null);
      setIgnoredSuggestionRows(new Set());
      setFileSearchStatus("idle");
      setUnknownIdioma(null);
    },
  });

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
    const typed = draft.orderData.file.trim().toUpperCase();
    if (!typed) return [];
    return availableFileNumbers.filter(f => f.includes(typed) && f !== typed).slice(0, 8);
  }, [availableFileNumbers, draft.orderData.file]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (fileFieldWrapperRef.current && !fileFieldWrapperRef.current.contains(e.target as Node)) {
        setShowFileSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const processAndStoreFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = new Uint8Array(event.target?.result as ArrayBuffer);
        const XLSX = await import('xlsx');
        const workbook = XLSX.read(data, { type: 'array', cellDates: true, cellStyles: true });
        const sheetName = "Hoja1";
        const worksheet = workbook.Sheets[sheetName];

        if (!worksheet) {
          throw new Error(`El archivo no contiene una hoja llamada "${sheetName}".`);
        }
        const jsonData: ExcelMatrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, blankrows: true, defval: null });
        setExcelData(jsonData);
        setExcelGreenCells(buildLightGreenMatrix(worksheet));

        const base64 = btoa(new Uint8Array(data).reduce((res, byte) => res + String.fromCharCode(byte), ''));
        sessionStorage.setItem(SESSION_STORAGE_FILE_KEY, base64);
        sessionStorage.setItem(SESSION_STORAGE_FILENAME_KEY, file.name);
      } catch (error: unknown) {
        toast({ title: "Error", description: error instanceof Error ? error.message : "No se pudo procesar el archivo. Límite de tamaño excedido.", variant: "destructive" });
        clearFile();
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const clearFile = () => {
    setGenerationSummary(null);
    setIgnoredSuggestionRows(new Set());
    setSelectedFile(null); setExcelData(null); setFileSearchStatus("idle");
    setExcelGreenCells(null);
    setUnknownIdioma(null);
    searchRequestIdRef.current += 1;
    setOrderData({ ...draft.orderData, file: '', ref: '', nPax: '', hotel: '', idioma: '', services: [] });
    if (fileInputRef.current) fileInputRef.current.value = "";
    sessionStorage.removeItem(SESSION_STORAGE_FILE_KEY);
    sessionStorage.removeItem(SESSION_STORAGE_FILENAME_KEY);
    toast({ title: "Archivo quitado" });
  };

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
      } catch {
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
      } catch {
        toast({ title: "Error", description: "No se pudieron cargar las reglas de servicio.", variant: "destructive" });
      } finally {
        setIsLoadingData(false);
      }
    }
    loadRules();
  }, [isOpen, toast]);

  const handleSearchFile = async (fileNumberOverride?: string) => {
    setGenerationSummary(null);
    const fileNumberInput = fileNumberOverride ?? draft.orderData.file;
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
      setOrderData({ ...draft.orderData, ref: '', nPax: '', hotel: '', idioma: '', services: [] });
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

    const mainGuide = draft.orderData.guia || '';
    const mainBus = draft.busTypeSelection || '';
    const mainChofer = draft.choferSelection || '';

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

  const canEditRules = isCurrentUserAdmin || (currentUser?.profile?.modules || []).includes('editar-logica');
  const variantKeyword = variantToAdd ? (variantToAdd.line.suggestedKeyword || variantToAdd.line.text).trim() : '';

  const pending = [
    fileSearchStatus !== 'found' && 'File',
    !draft.orderData.guia && 'Guía',
    !draft.busTypeSelection && 'Bus/tipo de chofer',
    // Con bus/tipo TBA el chofer es opcional: esas filas van en "Ninguno"
    (!isTbaBus(draft.busTypeSelection) && !draft.choferSelection) && 'Chofer',
  ].filter(Boolean) as string[];

  const fileLookup: ServiceOrderFileLookup = {
    suggestions: fileSuggestions,
    showSuggestions: showFileSuggestions,
    isProcessing: isProcessingSearch,
    canSearch: Boolean(selectedFile) && Boolean(draft.orderData.file),
    onSearch: () => void handleSearchFile(),
    onSelectSuggestion: handleSelectFileSuggestion,
    onFocus: () => setShowFileSuggestions(true),
    wrapperRef: fileFieldWrapperRef,
  };

  const saveWarnings = generationSummary
    ? {
      skippedTransfers: generationSummary.skippedTransfers.length,
      gapWarnings: generationSummary.diagnostics.gapWarnings?.length ?? 0,
      manualReviewWarnings: generationSummary.diagnostics.manualReviewWarnings?.length ?? 0,
    }
    : undefined;

  return (
    <>
      <div className="flex-grow min-h-0 overflow-y-auto mobile-padding relative -mt-2">
        <div className="space-y-4 py-2">
          <div className="space-y-4 p-3 sm:p-4 border rounded-lg bg-card">
            <ServiceOrderFormFields
              draft={draft}
              topSlot={(
                <AutomatedOrderImportPanel
                  selectedFile={selectedFile}
                  fileInputRef={fileInputRef}
                  onFileChange={handleFileChange}
                  onSelectFile={() => fileInputRef.current?.click()}
                  onClearFile={clearFile}
                />
              )}
              fileSlot={<ServiceOrderFileField draft={draft} lookup={fileLookup} />}
              actionsSlot={(
                <AutomatedGenerateServicesButton pending={pending} onGenerate={handleGenerateServices} />
              )}
              showLockControls
              refLocked={!isRefUnlocked}
              paxLocked={!isPaxUnlocked}
              onToggleRefLock={() => setIsRefUnlocked(v => !v)}
              onTogglePaxLock={() => setIsPaxUnlocked(v => !v)}
              dimDetails={fileSearchStatus !== "found"}
              idiomaRefreshToken={idiomaCatalogVersion}
              idiomaTone={unknownIdioma ? 'warning' : 'valid'}
            />
            <ServiceOrderDetailsPanel draft={draft} isAutomatedMode />
          </div>

          <AutomatedGenerationPanel
            summary={generationSummary}
            canEditRules={canEditRules}
            ignoredSuggestionRows={ignoredSuggestionRows}
            onAddVariant={(line, nearMatch) => setVariantToAdd({ line, nearMatch })}
            onDiscardRow={(rowNumber) => setIgnoredSuggestionRows(prev => new Set(prev).add(rowNumber))}
          />

          <ServiceOrderServices draft={draft} />
          <ServiceOrderNotes draft={draft} />
        </div>
      </div>

      <ServiceOrderFooter
        draft={draft}
        onClose={onClose}
        isLoadingData={isLoadingData}
        saveWarnings={saveWarnings}
      />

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
    </>
  );
}
