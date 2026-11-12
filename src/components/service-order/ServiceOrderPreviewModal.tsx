
"use client";

import { useMemo, useEffect, useState, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import type { CSSProperties, TouchEvent } from "react";
import { parseDateDDMMYYYY } from "@/lib/formatters";
import { idiomaPlain } from "@/lib/idioma";
import { FaWhatsapp } from "react-icons/fa";

import { type StoredServiceOrder } from "@/lib/serviceOrderStorage";
import { cn } from "@/lib/utils";
import { copiarVistaPreviaAlClipboard, crearBlobVistaPrevia, previewImageWasSent } from "@/lib/copyPreview";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogClose, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, Minus, Plus, Scan, Share2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface ServiceOrderPreviewModalProps {
  order: StoredServiceOrder;
  onClose: () => void;
  onStatusUpdate?: (orderId: string) => void;
}

function PrintableView({ order, onClose, showCopyButton, onStatusUpdate }: { order: StoredServiceOrder, onClose: () => void, showCopyButton: boolean, onStatusUpdate?: (orderId: string) => void }) {
  const { data } = order;
  const captureRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const [isCopying, setIsCopying] = useState(false);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const [preparedBlob, setPreparedBlob] = useState<Blob | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fitZoom, setFitZoom] = useState(1);
  const [captureHeight, setCaptureHeight] = useState(0);
  const [previewReady, setPreviewReady] = useState(false);
  const pinchRef = useRef({ active: false, startDistance: 0, startZoom: 1 });

  const getTouchDistance = (touches: TouchEvent<HTMLDivElement>['touches']) => {
    const first = touches[0];
    const second = touches[1];
    return Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 2) return;
    pinchRef.current = {
      active: true,
      startDistance: getTouchDistance(event.touches),
      startZoom: zoom,
    };
  };

  const handleTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    if (!pinchRef.current.active || event.touches.length !== 2) return;
    event.preventDefault();
    const distanceRatio = getTouchDistance(event.touches) / pinchRef.current.startDistance;
    setZoom(Math.min(1.5, Math.max(0.2, pinchRef.current.startZoom * distanceRatio)));
  };

  const handleTouchEnd = () => {
    pinchRef.current.active = false;
  };

  const processedData = useMemo(() => {
    // Collect all unique guides from services, including the main guide
    const allGuides = new Set<string>();
    if (data.guia) {
      // If the main guide field has commas, it's likely already a list
      data.guia.split(',').forEach(g => {
        if (g.trim()) allGuides.add(g.trim());
      });
    }
    data.services?.forEach(service => {
      if (service.guia && service.guia.trim()) {
        // Puede ser una lista ("ANA, ADRIANA") en órdenes duplicadas al chofer
        service.guia.split(',').forEach(g => {
          if (g.trim()) allGuides.add(g.trim());
        });
      }
    });

    // Join the unique guides into a comma-separated string, or use a placeholder if none are found.
    const displayGuide = allGuides.size > 0 ? Array.from(allGuides).join(', ') : '—';


    const sortedServices = [...(data.services || [])].sort((a, b) => {
      try {
        const dateA = parseDateDDMMYYYY(a.fecha)?.getTime() ?? new Date().getTime();
        const dateB = parseDateDDMMYYYY(b.fecha)?.getTime() ?? new Date().getTime();
        if (dateA !== dateB) return dateA - dateB;
      } catch { }

      const hasTimeA = a.hora && a.hora.trim() !== '';
      const hasTimeB = b.hora && b.hora.trim() !== '';

      if (hasTimeA && hasTimeB) return a.hora.localeCompare(b.hora);
      if (hasTimeA) return -1;
      if (hasTimeB) return 1;
      return 0;
    });

    // Calculate total from tarifa column
    const totalTarifa = sortedServices.reduce((sum, service) => {
      const tarifa = parseFloat(service.tarifa || '0');
      return sum + (isNaN(tarifa) ? 0 : tarifa);
    }, 0);

    return { displayGuide, sortedServices, totalTarifa };
  }, [data]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const updateMobile = () => setIsMobile(mediaQuery.matches);
    updateMobile();
    mediaQuery.addEventListener('change', updateMobile);
    return () => mediaQuery.removeEventListener('change', updateMobile);
  }, []);

  useEffect(() => {
    let observer: ResizeObserver | undefined;
    let retryId: number | undefined;
    setPreviewReady(false);

    const setupMeasurement = () => {
      const captureNode = captureRef.current;
      const viewportNode = viewportRef.current;
      if (!captureNode || !viewportNode) {
        retryId = window.setTimeout(setupMeasurement, 50);
        return;
      }

      const updatePreviewSize = () => {
        setCaptureHeight(captureNode.scrollHeight);
        setPreviewReady(true);
        const nextFit = isMobile
          ? Math.min(Math.max((viewportNode.clientWidth - 8) / 1200, 0.2), 1)
          : 1;
        setFitZoom(nextFit);
        setZoom(nextFit);
      };

      updatePreviewSize();
      observer = new ResizeObserver(updatePreviewSize);
      observer.observe(captureNode);
      observer.observe(viewportNode);
    };

    setupMeasurement();
    return () => {
      if (retryId) window.clearTimeout(retryId);
      observer?.disconnect();
    };
  }, [isMobile, processedData]);

  useEffect(() => {
    const captureNode = captureRef.current;
    if (!captureNode || !showCopyButton) return;

    let cancelled = false;
    const prepareImage = async () => {
      setIsPreparingImage(true);
      setPreparedBlob(null);
      try {
        const blob = await crearBlobVistaPrevia(captureNode);
        if (!cancelled) setPreparedBlob(blob);
      } catch (error) {
        console.error('No se pudo preparar la imagen de la orden:', error);
      } finally {
        if (!cancelled) setIsPreparingImage(false);
      }
    };

    const frameId = window.requestAnimationFrame(() => void prepareImage());
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frameId);
    };
  }, [order.id, processedData, showCopyButton]);

  const handleCopy = async () => {
    if (!captureRef.current) {
      toast({
        title: "Error de Captura",
        description: "No se pudo encontrar el elemento a copiar.",
        variant: "destructive"
      });
      return;
    }
    setIsCopying(true);
    const result = await copiarVistaPreviaAlClipboard(captureRef.current, toast, preparedBlob);
    if (previewImageWasSent(result) && onStatusUpdate) {
      onStatusUpdate(order.id);
    }
    setIsCopying(false);
  };

  return (
    <>
      <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
        <DialogContent showClose={false} style={{ '--modal-height': `${Math.max(captureHeight * zoom + 96, 616)}px`, opacity: previewReady ? 1 : 0 } as CSSProperties} overlayClassName="bg-slate-950/25 dark:bg-slate-950/40" className="h-[100dvh] w-screen max-w-none max-h-[100dvh] overflow-hidden rounded-none border-0 bg-white/25 p-0 shadow-[0_24px_80px_rgba(15,23,42,0.24),inset_0_1px_0_rgba(255,255,255,0.8)] ring-1 ring-white/80 backdrop-blur-2xl backdrop-saturate-150 transition-opacity duration-150 flex flex-col gap-0 dark:bg-slate-950/25 dark:ring-white/20 md:h-[var(--modal-height)] md:max-h-[95vh] md:w-full md:max-w-[90vw] md:rounded-2xl md:border xl:max-w-[1250px]">
          <DialogHeader className="sr-only">
            <DialogTitle>Vista previa de la orden</DialogTitle>
            <DialogDescription>Vista previa de la orden de servicio con detalles completos</DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-center gap-2 border-b border-slate-200/80 bg-white/80 px-3 py-2.5 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-950/80 md:hidden">
            <Button type="button" variant="outlineIcon" size="icon" className="h-9 w-9 rounded-lg shadow-sm" aria-label="Alejar" onClick={() => setZoom(current => Math.max(0.2, current - 0.1))} disabled={zoom <= 0.2}>
              <Minus className="h-4 w-4" />
            </Button>
            <Button type="button" variant="outline" size="sm" className="min-w-32 rounded-lg border-slate-300 bg-white font-medium shadow-sm dark:border-slate-700 dark:bg-slate-900" onClick={() => setZoom(fitZoom)}>
              <Scan className="h-4 w-4" /> Ajustar {Math.round(zoom * 100)}%
            </Button>
            <Button type="button" variant="outlineIcon" size="icon" className="h-9 w-9 rounded-lg shadow-sm" aria-label="Acercar" onClick={() => setZoom(current => Math.min(1.5, current + 0.1))} disabled={zoom >= 1.5}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>

          <div ref={viewportRef} onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd} onTouchCancel={handleTouchEnd} style={{ '--preview-height': `${Math.max(captureHeight * zoom + 32, 520)}px` } as CSSProperties} className="min-h-0 flex-1 overflow-auto bg-white/20 p-1 backdrop-blur-md backdrop-saturate-150 [touch-action:pan-x_pan-y] md:flex-1 md:bg-white/15 md:p-4 md:dark:bg-white/5">
            <div className="mx-auto" style={{ width: 1200 * zoom, height: captureHeight * zoom }}>
              <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left', width: 1200 }}>
                <div ref={captureRef} className={cn(
                  "bg-white text-zinc-900 uppercase w-[1200px] rounded-xl pt-[3px] pb-[5px] px-[10px]",
                )}>
              <div className="relative">
                <div className="pt-4 pb-3 flex items-center justify-center font-bold text-2xl">
                  ORDEN DE SERVICIO
                </div>
              </div>

              <div className="border-2 border-gray-400 rounded-lg mt-1 p-4">
                <Table className="mb-4" wrapperClassName="overflow-visible">
                  <TableBody>
                    <TableRow className="hover:bg-white border-none">
                      <TableCell className="font-bold text-black text-xs pt-[5px] pb-[8px] px-[7px] h-auto w-24 align-middle whitespace-nowrap">Guía:</TableCell>
                      <TableCell colSpan={3} className="text-xs pt-[5px] pb-[8px] px-[7px] h-auto border border-gray-300 rounded-md bg-gray-50 align-middle">{processedData.displayGuide || "—"}</TableCell>
                    </TableRow>
                    <TableRow className="hover:bg-white border-none">
                      <TableCell className="font-bold text-black text-xs pt-[5px] pb-[8px] px-[7px] h-auto align-middle">File:</TableCell>
                      <TableCell className="text-xs pt-[5px] pb-[8px] px-[7px] h-auto border border-gray-300 rounded-md bg-gray-50 align-middle w-[58%]">{data.file || "—"}</TableCell>
                      <TableCell className="font-bold text-black text-xs pt-[5px] pb-[8px] px-[7px] h-auto align-middle whitespace-nowrap w-[84px]">Idioma:</TableCell>
                      <TableCell className="text-xs pt-[5px] pb-[8px] px-[7px] h-auto border border-gray-300 rounded-md bg-gray-50 align-middle w-[200px] font-semibold whitespace-nowrap tracking-[0.04em]">{idiomaPlain(data.idioma)}</TableCell>
                    </TableRow>
                    <TableRow className="hover:bg-white border-none">
                      <TableCell className="font-bold text-black text-xs pt-[5px] pb-[8px] px-[7px] h-auto align-middle">Ref:</TableCell>
                      <TableCell colSpan={3} className="text-xs pt-[5px] pb-[8px] px-[7px] h-auto border border-gray-300 rounded-md bg-gray-50 align-middle">{data.ref || "—"}</TableCell>
                    </TableRow>
                    <TableRow className="hover:bg-white border-none">
                      <TableCell className="font-bold text-black text-xs py-2 px-[7px] h-auto align-middle">Nº Pax:</TableCell>
                      <TableCell colSpan={3} className="text-xs py-2 px-[7px] h-auto border border-gray-300 rounded-md bg-gray-50 align-middle">{data.nPax || "—"}</TableCell>
                    </TableRow>
                    <TableRow className="hover:bg-white border-none">
                      <TableCell className="font-bold text-black text-xs pt-[5px] pb-[8px] px-[7px] h-auto align-middle">Hotel:</TableCell>
                      <TableCell colSpan={3} className="text-xs pt-[5px] pb-[8px] px-[7px] h-auto border border-gray-300 rounded-md bg-gray-50 align-middle">{data.hotel || "—"}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>

                <div className="mt-4">
                  <div className="rounded-lg border border-gray-300 overflow-visible">
                    <Table className="table-fixed w-full" wrapperClassName="overflow-visible">
                      <TableHeader>
                        <TableRow className="bg-gray-100 hover:bg-gray-100 h-auto whitespace-nowrap">
                          <TableHead className="text-black font-bold py-1 px-2 border-r border-gray-300 h-auto w-[86px] text-center align-middle text-[11px]">Fecha</TableHead>
                          <TableHead className="text-black font-bold py-1 px-2 border-r border-gray-300 h-auto w-[56px] text-center align-middle text-[11px]">Hora</TableHead>
                          <TableHead className="text-black font-bold py-1 px-2 border-r border-gray-300 h-auto text-left align-middle w-[250px] text-[11px]">Servicio</TableHead>
                          <TableHead className="text-black font-bold py-1 px-2 border-r border-gray-300 h-auto w-[78px] text-center align-middle text-[11px]">Vuelo</TableHead>
                          <TableHead className="text-black font-bold py-1 px-2 border-r border-gray-300 h-auto w-[90px] text-center align-middle text-[11px]">Guía</TableHead>
                          <TableHead className="text-black font-bold py-1 px-2 border-r border-gray-300 h-auto w-[70px] text-center align-middle text-[11px]">Bus</TableHead>
                          <TableHead className="text-black font-bold py-1 px-2 border-r border-gray-300 h-auto w-[85px] text-center align-middle text-[11px]">Chofer</TableHead>

                          <TableHead className="text-black font-bold py-1 px-2 h-auto text-left align-middle text-[11px]">Observaciones</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {processedData.sortedServices.length > 0 ? (
                          processedData.sortedServices.map((s, i) => {
                            const showDate = i === 0 || processedData.sortedServices[i - 1].fecha !== s.fecha;
                            const guiaCompleto = s.guia || data.guia;
                            // Primer nombre de cada guía; soporta listas ("ANA CAMACHO, ADRIANA FERNANDEZ")
                            const guiaFirstName = (guiaCompleto || '').split(',').map(g => g.trim().split(' ')[0]).filter(Boolean).join(', ');
                            const choferCompleto = s.chofer || '';
                            const choferSanitized = choferCompleto.replace(/^CONT\s/i, '');
                            const choferFirstName = choferSanitized.split(' ')[0];

                            return (
                              <TableRow key={i} className="bg-white hover:bg-white text-xs">
                                <TableCell className="p-2 border-r border-gray-200 text-center font-semibold align-middle text-xs">
                                  {showDate && s.fecha ? s.fecha : ""}
                                </TableCell>
                                <TableCell className="p-2 border-r border-gray-200 text-center align-middle text-xs">
                                  {s.hora}
                                </TableCell>
                                <TableCell className="p-2 border-r border-gray-200 text-left align-middle text-xs">
                                  {s.servicio}
                                </TableCell>
                                <TableCell className="p-2 border-r border-gray-200 text-center align-middle text-xs">
                                  {s.vuelo || "—"}
                                </TableCell>
                                <TableCell className="p-2 border-r border-gray-200 text-center align-middle text-xs">
                                  {guiaFirstName}
                                </TableCell>
                                <TableCell className="p-2 border-r border-gray-200 text-center align-middle text-xs">
                                  {s.bus}
                                </TableCell>
                                <TableCell className="p-2 border-r border-gray-200 text-center align-middle text-xs">
                                  {choferFirstName}
                                </TableCell>

                                <TableCell className="p-2 text-left align-middle text-xs whitespace-normal">
                                  {s.observaciones}
                                </TableCell>
                              </TableRow>
                            );
                          })
                        ) : (
                          <TableRow>
                            <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">No hay servicios en esta orden.</TableCell>
                          </TableRow>
                        )}

                      </TableBody>
                    </Table>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 uppercase">
                  <InfoBlock title="OBSERVACIONES:" text={data.observations} />
                  <InfoBlock title="NOTA:" text={data.nota} />
                </div>
              </div>
                </div>
              </div>
            </div>
          </div>
          <DialogFooter className="flex-shrink-0 flex-row justify-stretch gap-2 border-t border-white/55 bg-white/5 p-3 shadow-[0_-8px_24px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.55)] backdrop-blur-xl backdrop-saturate-150 dark:border-white/15 dark:bg-white/[0.03] md:justify-end md:p-4">
            {showCopyButton && (
              <Button
                type="button"
                className="flex-1 bg-green-600 text-white shadow-[0_0_12px_rgba(34,197,94,0.38)] hover:bg-green-700 hover:shadow-[0_0_16px_rgba(34,197,94,0.5)] md:flex-none"
                size="sm"
                onClick={handleCopy}
                disabled={isCopying || isPreparingImage}
              >
                {isCopying || isPreparingImage ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : isMobile ? <Share2 className="mr-2 h-4 w-4" /> : <FaWhatsapp className="mr-2 h-4 w-4" />}
                {isPreparingImage ? 'Preparando imagen...' : isMobile ? 'Compartir' : 'Copiar imagen a WhatsApp'}
              </Button>
            )}
            <DialogClose asChild>
              <Button type="button" variant="default" size="sm" className="bg-blue-600 text-white shadow-[0_0_12px_rgba(59,130,246,0.38)] hover:bg-blue-700 hover:shadow-[0_0_16px_rgba(59,130,246,0.5)]" onClick={onClose}>Cerrar</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function InfoBlock({ title, text }: { title: string; text?: string; }) {
  return (
    <div className="border border-gray-300 rounded-md p-2 bg-gray-50">
      <p className="tracking-wide mb-1 font-bold text-xs">{title}</p>
      <p className="whitespace-pre-wrap leading-5 text-xs">{text || "—"}</p>
    </div>
  );
}

export function ServiceOrderPrintPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [order, setOrder] = useState<StoredServiceOrder | null>(null);
  const [showCopyButton, setShowCopyButton] = useState(false);

  useEffect(() => {
    const orderDataString = searchParams.get('order');
    if (orderDataString) {
      try {
        const parsedOrder: StoredServiceOrder = JSON.parse(decodeURIComponent(orderDataString));
        parsedOrder.createdAt = new Date(parsedOrder.createdAt);
        if (parsedOrder.updatedAt) {
          parsedOrder.updatedAt = new Date(parsedOrder.updatedAt);
        }
        setOrder(parsedOrder);

        if (searchParams.get('copy') === 'true') {
          setShowCopyButton(true);
        }
      } catch (e) {
        console.error("Failed to parse order data from URL", e);
        router.push("/service-order");
      }
    }
  }, [searchParams, router]);


  useEffect(() => {
    if (order && !showCopyButton) {
      const timeoutId = setTimeout(() => {
        window.print();
      }, 500);
      return () => clearTimeout(timeoutId);
    }
  }, [order, showCopyButton]);

  if (!order) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
        <p className="ml-2">Cargando orden...</p>
      </div>
    );
  }

  return <PrintableView order={order} onClose={() => window.close()} showCopyButton={showCopyButton} />;
}

export default function ServiceOrderPreviewModal({ order, onClose, onStatusUpdate }: ServiceOrderPreviewModalProps) {
  if (!order?.data) {
    return (
      <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
        <DialogContent>
          <div className="flex justify-center items-center h-48">
            <Loader2 className="h-8 w-8 animate-spin" />
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return <PrintableView order={order} onClose={onClose} showCopyButton={true} onStatusUpdate={onStatusUpdate} />;
}
