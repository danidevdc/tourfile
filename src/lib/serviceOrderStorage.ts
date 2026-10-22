

"use client";

import { db } from '@/lib/firebase';
import {
    collection,
    doc,
    addDoc,
    getDocs,
    getDoc,
    setDoc,
    updateDoc,
    deleteDoc,
    serverTimestamp,
    Timestamp,
    query,
    orderBy,
    writeBatch,
    where,
    limit,
    startAfter,
    getCountFromServer,
    QueryDocumentSnapshot,
} from 'firebase/firestore';
import { type ServiceOrderData } from './serviceOrderGenerator';
import { formatOrderName, parseDateDDMMYYYY } from './formatters';
import { childNameFrom, getBaseName } from './serviceOrderFamily';
import { getOrderMonthKey } from './orderMonth';
import { logger } from './logger';

// --- Caching Configuration for Search/Timeline ---
const SEARCH_CACHE_KEY = 'tourfile_orders_cache';
const SEARCH_SYNC_KEY = 'tourfile_orders_last_sync';

// --- Month-scoped Timeline Cache ---
// The timeline only needs the orders whose ODS name belongs to the visible
// month. Each month keeps its own cache + delta cursor in sessionStorage.
const MONTH_CACHE_PREFIX = 'tourfile_orders_month_';
const MONTH_SYNC_PREFIX = 'tourfile_orders_month_sync_';

// One-time migration marker for orders created before `orderMonthKey` existed.
const ORDER_MONTH_BACKFILL_DOC = 'orderMonthBackfill';
const ORDER_MONTH_BACKFILL_STORAGE_KEY = 'tourfile_order_month_backfill_v1';

// Lock mechanism to prevent duplicate saves from concurrent edits
const saveLocks = new Set<string>();

/**
 * Clear the search cache - useful after significant changes or to force a full refresh.
 */
export function clearServiceOrdersSearchCache() {
    if (typeof window !== 'undefined') {
        sessionStorage.removeItem(SEARCH_CACHE_KEY);
        sessionStorage.removeItem(SEARCH_SYNC_KEY);
        logger.debug('🗑️ Cache de búsqueda de órdenes eliminado.');
    }
}

export type OrderStatus = 'creado' | 'editado' | 'enviado' | 'eliminado' | 'excel' | 'cancelado' | 'impreso';

export interface StoredServiceOrder {
    id: string;
    orderName: string;
    /**
     * Month encoded in `orderName` (`YYYY-MM`). Stored as a top-level field so
     * the timeline can query one month at a time instead of downloading the
     * whole catalog. `null` means the name had no recognizable month.
     */
    orderMonthKey?: string | null;
    createdBy: string;
    createdAt: Date;
    updatedAt?: Date;
    data: ServiceOrderData & {
        isSplitParent?: boolean;
        isSplitSeparated?: boolean;
        isSplitDuplicated?: boolean;
        responsible?: { guia?: string; chofer?: string };
        splitKey?: string;
        /**
         * Responsables que recibieron copia en modo "Duplicar Órdenes" (principal +
         * adicionales declarados en la UI). Se guarda en el padre para poder volver a
         * mostrarlos (y quitarlos) al editar, ya que los adicionales no siempre existen
         * en los servicios. `null` cuando la orden no está duplicada.
         */
        splitResponsibles?: { guides?: string[]; drivers?: string[] } | null;
    };
    status: OrderStatus;
    deletedBy?: string;
    splitFrom?: string;
    hasLiquidation?: boolean;
}


function getFirstDateFromServices(services: ServiceOrderData['services']): Date {
    if (!services || services.length === 0) {
        return new Date();
    }
    const sortedServices = [...services].sort((a, b) => {
        try {
            const dateA = parseDateDDMMYYYY(a.fecha)?.getTime() ?? new Date().getTime();
            const dateB = parseDateDDMMYYYY(b.fecha)?.getTime() ?? new Date().getTime();
            if (dateA !== dateB) return dateA - dateB;
        } catch { }
        return a.hora.localeCompare(b.hora);
    });
    try {
        const firstServiceDate = sortedServices[0].fecha;
        const parsed = parseDateDDMMYYYY(firstServiceDate);
        return parsed || new Date();
    } catch (e) {
        logger.error("Could not parse date from service, falling back to today.", e);
        return new Date();
    }
}

/**
 * OPTIMIZACIÓN: Extrae todos los responsables únicos de una orden (guías y choferes)
 * Esto permite búsqueda eficiente por responsable con array-contains
 */
function extractAllResponsibles(orderData: ServiceOrderData): string[] {
    const responsibles = new Set<string>();
    
    // Agregar guía principal
    if (orderData.guia && orderData.guia.trim() && orderData.guia.toUpperCase() !== 'NONE') {
        responsibles.add(orderData.guia.trim().toUpperCase());
    }
    
    // Agregar guías y choferes de servicios
    if (orderData.services && Array.isArray(orderData.services)) {
        orderData.services.forEach(service => {
            if (service.guia && service.guia.trim() && service.guia.toUpperCase() !== 'NONE') {
                responsibles.add(service.guia.trim().toUpperCase());
            }
            if (service.chofer && service.chofer.trim() && service.chofer.toUpperCase() !== 'NONE') {
                responsibles.add(service.chofer.trim().toUpperCase());
            }
        });
    }
    
    return Array.from(responsibles).sort();
}

/**
 * Resolve la lista única de guías y choferes que deben recibir una copia de la
 * orden en modo "Duplicar Órdenes".
 * Combina los responsables declarados en la UI (principal + adicionales) con los
 * que aparecen en los servicios, para que nadie se quede sin su orden.
 */
function resolveResponsibles(
    orderData: ServiceOrderData,
    declared?: { guides?: string[]; drivers?: string[] }
): { guides: string[]; drivers: string[] } {
    const guides = new Set<string>();
    const drivers = new Set<string>();

    const addGuide = (guide?: string | null) => {
        const value = (guide || '').trim();
        if (!value) return;
        const upper = value.toUpperCase();
        if (upper === 'NONE' || upper === 'SIN GUIA PRINCIPAL') return;
        guides.add(value);
    };

    const addDriver = (driver?: string | null, bus?: string) => {
        const value = (driver || '').trim();
        if (!value || value.toUpperCase() === 'NONE') return;
        if ((bus || '').toUpperCase() === 'SIN BUS') return;
        drivers.add(value);
    };

    addGuide(orderData.guia);
    orderData.services?.forEach(service => {
        addGuide(service.guia);
        addDriver(service.chofer, service.bus);
    });

    declared?.guides?.forEach(addGuide);
    declared?.drivers?.forEach(driver => addDriver(driver));

    return { guides: Array.from(guides).sort(), drivers: Array.from(drivers).sort() };
}

export async function saveServiceOrder(orderData: ServiceOrderData, createdByEmail: string, orderName?: string, splitFromId?: string): Promise<string> {
    if (!db) throw new Error("Firestore not initialized.");

    const finalOrderName = orderName || formatOrderName(getFirstDateFromServices(orderData.services), orderData.file);

    const newOrderPayload: any = {
        orderName: finalOrderName,
        orderMonthKey: getOrderMonthKey(finalOrderName),
        createdBy: createdByEmail,
        data: orderData,
        status: 'creado',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        allResponsibles: extractAllResponsibles(orderData), // OPTIMIZACIÓN: Para búsqueda rápida
    };

    if (splitFromId) {
        newOrderPayload.splitFrom = splitFromId;
    }


    const docRef = await addDoc(collection(db, 'serviceOrders'), newOrderPayload);

    return docRef.id;
}

/** Valor de bus/tipo que marca un servicio como "por asignar" (TBA). */
export const TBA_BUS_TYPE = 'TBA';

/** ¿Este bus/tipo es TBA (por asignar)? */
export const isTbaBus = (bus?: string): boolean =>
    (bus || '').trim().toUpperCase() === TBA_BUS_TYPE;

/** ¿Este servicio tiene bus/tipo TBA? */
export const isTbaService = (service: { bus?: string }): boolean => isTbaBus(service.bus);

/**
 * ¿Hay servicios con bus/tipo TBA mezclados con el resto?
 * Solo se divide por TBA cuando hay "TBA" y también servicios sin TBA:
 * si TODOS son TBA no hay nada que separar.
 */
export const hasTbaSplitServices = (services: Array<{ bus?: string }> = []): boolean => {
    const tbaCount = services.filter(isTbaService).length;
    return tbaCount > 0 && tbaCount < services.length;
};

/** Nombre de la copia que agrupa los servicios TBA (mismo formato que el resto de copias). */
const tbaChildName = (parentBaseName: string) => childNameFrom(parentBaseName, null, TBA_BUS_TYPE);

/**
 * Crea la copia con los servicios TBA de una orden padre.
 * El campo `guia` de esa copia queda con las guías de esos servicios.
 */
function addTbaChildOrder(
    batch: ReturnType<typeof writeBatch>,
    parentBaseName: string,
    parentId: string,
    orderData: ServiceOrderData,
    tbaServices: ServiceOrderData['services'],
    meta: { createdBy: string; createdAt?: unknown }
) {
    if (tbaServices.length === 0) return;

    const guidesList = tbaServices
        .map(s => (s.guia || orderData.guia)?.trim())
        .filter((g): g is string => Boolean(g));
    const guidesString = Array.from(new Set(guidesList)).join(', ') || orderData.guia || '';

    const childDataPayload = {
        ...orderData,
        services: tbaServices,
        guia: guidesString,
        isSplitSeparated: false,
        isSplitDuplicated: false,
    } as ServiceOrderData;
    const childOrderName = tbaChildName(parentBaseName);

    batch.set(doc(collection(db!, 'serviceOrders')), {
        data: childDataPayload,
        orderName: childOrderName,
        orderMonthKey: getOrderMonthKey(childOrderName),
        allResponsibles: extractAllResponsibles(childDataPayload),
        splitFrom: parentId,
        createdBy: meta.createdBy,
        createdAt: meta.createdAt ?? serverTimestamp(),
        status: 'creado',
        updatedAt: serverTimestamp(),
    });
}

/**
 * Saves a service order in "Split Mode" - creates identical orders for both guide and driver.
 * This is only used when exactly 1 guide and 1 driver are assigned and split mode is enabled.
 */
export async function saveServiceOrderInSplitMode(orderData: ServiceOrderData, createdByEmail: string): Promise<void> {
    if (!db) throw new Error("Firestore not initialized.");

    // Con servicios TBA mezclados manda la división automática (crea la orden TBA).
    if (hasTbaSplitServices(orderData.services)) {
        await saveServiceOrderWithSplit(orderData, createdByEmail);
        return;
    }

    const batch = writeBatch(db);
    const parentBaseName = formatOrderName(getFirstDateFromServices(orderData.services), orderData.file);
    const orderMonthKey = getOrderMonthKey(parentBaseName);

    // Create parent order marked as split
    const parentRef = doc(collection(db, 'serviceOrders'));
    const parentId = parentRef.id;

    batch.set(parentRef, {
        orderName: parentBaseName,
        orderMonthKey,
        createdBy: createdByEmail,
        data: { ...orderData, isSplitParent: true, isSplitSeparated: true },
        status: 'creado',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        allResponsibles: extractAllResponsibles(orderData),
    });

    // Create child order for the guide (with all services)
    const guideChildName = childNameFrom(parentBaseName, orderData.guia, null);
    const guideChildRef = doc(collection(db, 'serviceOrders'));
    batch.set(guideChildRef, {
        data: { ...orderData, isSplitSeparated: true },
        orderName: guideChildName,
        orderMonthKey,
        splitFrom: parentId,
        createdBy: createdByEmail,
        createdAt: serverTimestamp(),
        status: 'creado',
        updatedAt: serverTimestamp(),
        allResponsibles: extractAllResponsibles(orderData),
    });

    // Create child order for the driver (with all services)
    // Get the unique driver from services
    const uniqueDriver = orderData.services.find(s => s.chofer)?.chofer || '';
    const driverChildName = childNameFrom(parentBaseName, null, uniqueDriver);
    const driverChildRef = doc(collection(db, 'serviceOrders'));
    batch.set(driverChildRef, {
        data: { ...orderData, isSplitSeparated: true },
        orderName: driverChildName,
        orderMonthKey,
        splitFrom: parentId,
        createdBy: createdByEmail,
        createdAt: serverTimestamp(),
        status: 'creado',
        updatedAt: serverTimestamp(),
        allResponsibles: extractAllResponsibles(orderData),
    });

    await batch.commit();
}

/**
 * Guarda una orden creando una copia IDÉNTICA por cada guía y cada chofer
 * asignado (switch ámbar "Duplicar Órdenes").
 *
 * A diferencia de la división automática, cada hija conserva TODOS los servicios;
 * lo único que cambia es el responsable:
 *  - hijas de guía: `guia` = ese guía
 *  - hijas de chofer: `guia` = todos los guías unidos por coma
 *
 * @param responsibles Responsables declarados en la UI (principal + adicionales).
 */
export async function saveServiceOrderDuplicated(
    orderData: ServiceOrderData,
    createdByEmail: string,
    responsibles?: { guides?: string[]; drivers?: string[] }
): Promise<void> {
    if (!db) throw new Error("Firestore not initialized.");

    // Con servicios TBA mezclados manda la división automática (crea la orden TBA).
    if (hasTbaSplitServices(orderData.services)) {
        await saveServiceOrderWithSplit(orderData, createdByEmail);
        return;
    }

    const { guides, drivers } = resolveResponsibles(orderData, responsibles);

    // Sin responsibles no hay nada que duplicar: guardado normal.
    if (guides.length === 0 && drivers.length === 0) {
        await saveServiceOrderWithSplit(orderData, createdByEmail);
        return;
    }

    const batch = writeBatch(db);
    const parentBaseName = formatOrderName(getFirstDateFromServices(orderData.services), orderData.file);
    const orderMonthKey = getOrderMonthKey(parentBaseName);
    const guidesString = guides.join(', ');

    // Padre marcado como familia duplicada
    const parentRef = doc(collection(db, 'serviceOrders'));
    const parentId = parentRef.id;
    batch.set(parentRef, {
        orderName: parentBaseName,
        orderMonthKey,
        createdBy: createdByEmail,
        data: { ...orderData, isSplitParent: true, isSplitSeparated: true, isSplitDuplicated: true, splitResponsibles: { guides, drivers } },
        status: 'creado',
        isRoot: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        allResponsibles: extractAllResponsibles(orderData),
    });

    // Una copia completa por cada guía (los servicios quedan a nombre de ese guía)
    for (const guide of guides) {
        const guideServices = orderData.services.map(service => ({ ...service, guia: guide }));
        const childDataPayload = { ...orderData, services: guideServices, guia: guide, isSplitParent: false, isSplitSeparated: true, isSplitDuplicated: true };
        batch.set(doc(collection(db, 'serviceOrders')), {
            data: childDataPayload,
            orderName: childNameFrom(parentBaseName, guide, null),
            orderMonthKey,
            allResponsibles: extractAllResponsibles(childDataPayload),
            splitFrom: parentId,
            createdBy: createdByEmail,
            createdAt: serverTimestamp(),
            status: 'creado',
            updatedAt: serverTimestamp(),
        });
    }

    // Una copia completa por cada chofer (encabezado y filas con todos los guías)
    for (const driver of drivers) {
        const driverServices = orderData.services.map(service => ({ ...service, guia: guidesString }));
        const childDataPayload = { ...orderData, services: driverServices, guia: guidesString, isSplitParent: false, isSplitSeparated: true, isSplitDuplicated: true };
        batch.set(doc(collection(db, 'serviceOrders')), {
            data: childDataPayload,
            orderName: childNameFrom(parentBaseName, null, driver),
            orderMonthKey,
            allResponsibles: extractAllResponsibles(orderData),
            splitFrom: parentId,
            createdBy: createdByEmail,
            createdAt: serverTimestamp(),
            status: 'creado',
            updatedAt: serverTimestamp(),
        });
    }

    await batch.commit();
}

/**
 * Saves a new service order and automatically splits it if multiple guides/drivers are assigned.
 * This mimics the behavior of saveEditedServiceOrder but for new orders.
 */
export async function saveServiceOrderWithSplit(orderData: ServiceOrderData, createdByEmail: string, forceSplitMode: boolean = false): Promise<void> {
    if (!db) throw new Error("Firestore not initialized.");

    const batch = writeBatch(db);
    const parentBaseName = formatOrderName(getFirstDateFromServices(orderData.services), orderData.file);
    const orderMonthKey = getOrderMonthKey(parentBaseName);

    // Analyze service distribution
    const guideServiceMap = new Map<string, any[]>();
    const driverServiceMap = new Map<string, any[]>();

    const mainGuide = orderData.guia || "SIN GUIA PRINCIPAL";

    // Servicios con bus/tipo TBA: van a su propia copia (no al grupo de choferes)
    const tbaServices = orderData.services.filter(isTbaService);

    orderData.services.forEach(service => {
        const guideKey = service.guia || mainGuide;
        if (guideKey && guideKey !== "SIN GUIA PRINCIPAL") {
            if (!guideServiceMap.has(guideKey)) guideServiceMap.set(guideKey, []);
            guideServiceMap.get(guideKey)!.push(service);
        }

        if (isTbaService(service)) return; // se separan en la copia TBA

        if (service.chofer && service.chofer !== 'NONE' && service.bus?.toUpperCase() !== 'SIN BUS') {
            if (!driverServiceMap.has(service.chofer)) driverServiceMap.set(service.chofer, []);
            driverServiceMap.get(service.chofer)!.push(service);
        }
    });

    const needsSplit = guideServiceMap.size > 1 || driverServiceMap.size > 1 || hasTbaSplitServices(orderData.services);

    if (!needsSplit) {
        // No split needed, create a single order
        const newOrderPayload: any = {
            orderName: parentBaseName,
            orderMonthKey,
            createdBy: createdByEmail,
            data: orderData,
            status: 'creado',
            isRoot: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            allResponsibles: extractAllResponsibles(orderData),
        };
        const docRef = doc(collection(db, 'serviceOrders'));
        batch.set(docRef, newOrderPayload);
    } else {
        // Split needed: create parent + children
        const parentRef = doc(collection(db, 'serviceOrders'));
        const parentId = parentRef.id;

        // Create parent order marked as split and root
        batch.set(parentRef, {
            orderName: parentBaseName,
            orderMonthKey,
            createdBy: createdByEmail,
            data: { ...orderData, isSplitParent: true },
            status: 'creado',
            isRoot: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            allResponsibles: extractAllResponsibles(orderData),
        });

        // Create child orders for each guide
        for (const [guide, services] of guideServiceMap.entries()) {
            const childDataPayload: ServiceOrderData = { ...orderData, services, guia: guide };
            const childName = childNameFrom(parentBaseName, guide, null);
            const childRef = doc(collection(db, 'serviceOrders'));
            batch.set(childRef, {
                data: childDataPayload,
                orderName: childName,
                orderMonthKey,
                allResponsibles: extractAllResponsibles(childDataPayload),
                splitFrom: parentId,
                createdBy: createdByEmail,
                createdAt: serverTimestamp(),
                status: 'creado',
                updatedAt: serverTimestamp()
            });
        }

        // Create child orders for each driver
        for (const [driver, services] of driverServiceMap.entries()) {
            // Collect all unique guides working with this driver
            const guidesList = services
                .map(s => (s.guia || orderData.guia)?.trim())
                .filter(Boolean);
            const guidesForDriver = Array.from(new Set(guidesList));
            const guidesString = guidesForDriver.join(', ');

            const childDataPayload: ServiceOrderData = { ...orderData, services, guia: guidesString };
            const childName = childNameFrom(parentBaseName, null, driver);
            const childRef = doc(collection(db, 'serviceOrders'));
            batch.set(childRef, {
                data: childDataPayload,
                orderName: childName,
                orderMonthKey,
                allResponsibles: extractAllResponsibles(childDataPayload),
                splitFrom: parentId,
                createdBy: createdByEmail,
                createdAt: serverTimestamp(),
                status: 'creado',
                updatedAt: serverTimestamp()
            });
        }

        // Copia con los servicios de bus/tipo TBA (por asignar)
        addTbaChildOrder(batch, parentBaseName, parentId, orderData, tbaServices, { createdBy: createdByEmail });
    }

    await batch.commit();
}

export interface SaveEditedOrderOptions {
    /** Switch morado "Orden Separada" (1 guía + 1 chofer): 2 copias idénticas. */
    splitSeparated?: boolean;
    /** Switch ámbar "Duplicar Órdenes": una copia idéntica por cada responsable. */
    duplicated?: boolean;
    /** Responsibles declarados en la UI (principal + adicionales). */
    responsibles?: { guides?: string[]; drivers?: string[] };
}

export async function saveEditedServiceOrder(
    originalOrder: StoredServiceOrder,
    updatedData: ServiceOrderData,
    userEmail: string,
    options?: SaveEditedOrderOptions
): Promise<void> {
    if (!db) throw new Error("Firestore not initialized.");

    // --- PROTECTION: Prevent concurrent saves of the same order ---
    const lockKey = `edit-${originalOrder.id}`;
    if (saveLocks.has(lockKey)) {
        logger.warn(`⚠️ Guardado duplicado bloqueado para orden ${originalOrder.orderName}`);
        throw new Error("Esta orden ya se está guardando. Por favor espera unos segundos.");
    }

    saveLocks.add(lockKey);
    try {
        await _performSaveEditedServiceOrder(originalOrder, updatedData, userEmail, options);
    } finally {
        saveLocks.delete(lockKey);
    }
}

async function _performSaveEditedServiceOrder(
    originalOrder: StoredServiceOrder,
    updatedData: ServiceOrderData,
    userEmail: string,
    options?: SaveEditedOrderOptions
): Promise<void> {
    const splitSeparated = options?.splitSeparated;
    const responsibles = options?.responsibles;
    if (!db) throw new Error("Firestore not initialized.");

    // --- NEW LOGIC: Check if we are editing a child or a parent ---
    const isEditingChild = !!originalOrder.splitFrom;
    const originalMonthKey = originalOrder.orderMonthKey ?? getOrderMonthKey(originalOrder.orderName);

    if (isEditingChild) {
        // --- CASE 1: Editing a child order ---
        // Simply update this one document. Do not affect parent or siblings.
        const childRef = doc(db, 'serviceOrders', originalOrder.id);
        await updateDoc(childRef, {
            data: updatedData,
            orderMonthKey: originalMonthKey,
            allResponsibles: extractAllResponsibles(updatedData),
            status: 'editado',
            updatedAt: serverTimestamp()
        });

    } else {
        // --- CASE 2: Editing a parent order ---
        // This will trigger the full re-split logic.
        const batch = writeBatch(db);
        const parentId = originalOrder.id;
        const parentRef = doc(db, 'serviceOrders', parentId);
        const parentBaseName = getBaseName(originalOrder.orderName);

        // --- Delete all existing children before creating new ones ---
        const existingChildren = await getChildrenByParentId(parentId);
        existingChildren.forEach(child => {
            const childRef = doc(db!, 'serviceOrders', child.id);
            batch.delete(childRef); // Permanently delete old children
        });

        const guideServiceMap = new Map<string, any[]>();
        const driverServiceMap = new Map<string, any[]>();

        const mainGuide = updatedData.guia || "SIN GUIA PRINCIPAL";

        // Servicios con bus/tipo TBA: van a su propia copia (no al grupo de choferes)
        const tbaServices = updatedData.services.filter(isTbaService);

        updatedData.services.forEach(service => {
            const guideKey = service.guia || mainGuide;
            if (guideKey && guideKey !== "SIN GUIA PRINCIPAL") {
                if (!guideServiceMap.has(guideKey)) guideServiceMap.set(guideKey, []);
                guideServiceMap.get(guideKey)!.push(service);
            }

            if (isTbaService(service)) return; // se separan en la copia TBA

            if (service.chofer && service.chofer !== 'NONE' && service.bus?.toUpperCase() !== 'SIN BUS') {
                if (!driverServiceMap.has(service.chofer)) driverServiceMap.set(service.chofer, []);
                driverServiceMap.get(service.chofer)!.push(service);
            }
        });

        const needsSplit = guideServiceMap.size > 1 || driverServiceMap.size > 1 || hasTbaSplitServices(updatedData.services);
        const wasSplitSeparated = originalOrder.data.isSplitSeparated === true;
        // Switch ámbar "Duplicar Órdenes": una copia idéntica por cada responsable.
        // Con servicios TBA mezclados manda la división automática (crea la orden TBA).
        const shouldDuplicate = options?.duplicated === true && !hasTbaSplitServices(updatedData.services);
        // Si hay servicios TBA mezclados, manda la división automática (crea la orden TBA).
        const shouldSplitSeparated = !shouldDuplicate
            && !hasTbaSplitServices(updatedData.services)
            && (splitSeparated ?? wasSplitSeparated)
            && guideServiceMap.size === 1
            && driverServiceMap.size === 1;

        if (shouldDuplicate) {
            // --- Duplicar Órdenes: cada responsable recibe TODOS los servicios ---
            const { guides, drivers } = resolveResponsibles(updatedData, responsibles);

            if (guides.length === 0 && drivers.length === 0) {
                // Sin responsibles que duplicar: la orden queda como una sola.
                batch.update(parentRef, {
                    data: { ...updatedData, isSplitParent: false, isSplitSeparated: false, isSplitDuplicated: false, splitResponsibles: null },
                    orderMonthKey: originalMonthKey,
                    allResponsibles: extractAllResponsibles(updatedData),
                    status: 'editado',
                    updatedAt: serverTimestamp()
                });
            } else {
                const guidesString = guides.join(', ');

                // Una copia completa por cada guía (los servicios quedan a nombre de ese guía)
                for (const guide of guides) {
                    const guideServices = updatedData.services.map(service => ({ ...service, guia: guide }));
                    const guideChildData = { ...updatedData, services: guideServices, guia: guide, isSplitParent: false, isSplitSeparated: true, isSplitDuplicated: true };
                    batch.set(doc(collection(db, 'serviceOrders')), {
                        data: guideChildData,
                        orderName: childNameFrom(parentBaseName, guide, null),
                        orderMonthKey: originalMonthKey,
                        allResponsibles: extractAllResponsibles(guideChildData),
                        splitFrom: parentId,
                        createdBy: originalOrder.createdBy,
                        createdAt: Timestamp.fromDate(originalOrder.createdAt),
                        status: 'creado',
                        updatedAt: serverTimestamp()
                    });
                }

                // Una copia completa por cada chofer (encabezado y filas con todos los guías)
                for (const driver of drivers) {
                    const driverServices = updatedData.services.map(service => ({ ...service, guia: guidesString }));
                    const driverChildData = { ...updatedData, services: driverServices, guia: guidesString, isSplitParent: false, isSplitSeparated: true, isSplitDuplicated: true };
                    batch.set(doc(collection(db, 'serviceOrders')), {
                        data: driverChildData,
                        orderName: childNameFrom(parentBaseName, null, driver),
                        orderMonthKey: originalMonthKey,
                        allResponsibles: extractAllResponsibles(updatedData),
                        splitFrom: parentId,
                        createdBy: originalOrder.createdBy,
                        createdAt: Timestamp.fromDate(originalOrder.createdAt),
                        status: 'creado',
                        updatedAt: serverTimestamp()
                    });
                }

                const parentData = { ...updatedData, isSplitParent: true, isSplitSeparated: true, isSplitDuplicated: true, splitResponsibles: { guides, drivers } };
                batch.update(parentRef, {
                    data: parentData,
                    orderMonthKey: originalMonthKey,
                    allResponsibles: extractAllResponsibles(parentData),
                    status: 'editado',
                    updatedAt: serverTimestamp()
                });
            }
        } else if (!needsSplit && !shouldSplitSeparated) {
            // If no split is needed, just update the main order and ensure it's not marked as a split parent.
            batch.update(parentRef, {
                data: { ...updatedData, isSplitParent: false, isSplitSeparated: false, isSplitDuplicated: false, splitResponsibles: null }, // Explicitly set flags to false
                orderMonthKey: originalMonthKey,
                allResponsibles: extractAllResponsibles(updatedData),
                status: 'editado',
                updatedAt: serverTimestamp()
            });
        } else if (shouldSplitSeparated) {
            // Special case: was split separated and still has 1 guide + 1 driver
            // Recreate as split separated (2 identical child orders)
            const guide = Array.from(guideServiceMap.keys())[0];
            const driver = Array.from(driverServiceMap.keys())[0];

            // Create child order for the guide (with all services)
            const guideChildName = childNameFrom(parentBaseName, guide, null);
            const guideChildRef = doc(collection(db, 'serviceOrders'));
            const guideChildData = { ...updatedData, isSplitSeparated: true, isSplitDuplicated: false };
            batch.set(guideChildRef, {
                data: guideChildData,
                orderName: guideChildName,
                orderMonthKey: originalMonthKey,
                allResponsibles: extractAllResponsibles(guideChildData),
                splitFrom: parentId,
                createdBy: originalOrder.createdBy,
                createdAt: Timestamp.fromDate(originalOrder.createdAt),
                status: 'creado',
                updatedAt: serverTimestamp()
            });

            // Create child order for the driver (with all services)
            const driverChildName = childNameFrom(parentBaseName, null, driver);
            const driverChildRef = doc(collection(db, 'serviceOrders'));
            const driverChildData = { ...updatedData, isSplitSeparated: true, isSplitDuplicated: false };
            batch.set(driverChildRef, {
                data: driverChildData,
                orderName: driverChildName,
                orderMonthKey: originalMonthKey,
                allResponsibles: extractAllResponsibles(driverChildData),
                splitFrom: parentId,
                createdBy: originalOrder.createdBy,
                createdAt: Timestamp.fromDate(originalOrder.createdAt),
                status: 'creado',
                updatedAt: serverTimestamp()
            });

            // Update the parent order to mark it as split separated
            const parentData = { ...updatedData, isSplitParent: true, isSplitSeparated: true, isSplitDuplicated: false, splitResponsibles: null };
            batch.update(parentRef, {
                data: parentData,
                orderMonthKey: originalMonthKey,
                allResponsibles: extractAllResponsibles(parentData),
                status: 'editado',
                updatedAt: serverTimestamp()
            });
        } else {
            // Standard divided split: Create new children for guides and drivers
            // Create new children for guides
            for (const [guide, services] of guideServiceMap.entries()) {
                const childDataPayload: ServiceOrderData = { ...updatedData, services, guia: guide, isSplitDuplicated: false } as ServiceOrderData;
                const childName = childNameFrom(parentBaseName, guide, null);
                const newDocRef = doc(collection(db, 'serviceOrders'));
                batch.set(newDocRef, {
                    data: childDataPayload,
                    orderName: childName,
                    orderMonthKey: originalMonthKey,
                    allResponsibles: extractAllResponsibles(childDataPayload),
                    splitFrom: parentId,
                    createdBy: originalOrder.createdBy,
                    createdAt: Timestamp.fromDate(originalOrder.createdAt), // Carry over original creation data
                    status: 'creado',
                    updatedAt: serverTimestamp()
                });
            }

            // Create new children for drivers
            for (const [driver, services] of driverServiceMap.entries()) {
                const guidesList = services
                    .map(s => (s.guia || updatedData.guia)?.trim())
                    .filter(Boolean);
                const guidesForDriver = Array.from(new Set(guidesList));
                const guidesString = guidesForDriver.join(', ');

                const childDataPayload: ServiceOrderData = { ...updatedData, services, guia: guidesString, isSplitDuplicated: false } as ServiceOrderData;
                const childName = childNameFrom(parentBaseName, null, driver);
                const newDocRef = doc(collection(db, 'serviceOrders'));
                batch.set(newDocRef, {
                    data: childDataPayload,
                    orderName: childName,
                    orderMonthKey: originalMonthKey,
                    allResponsibles: extractAllResponsibles(childDataPayload),
                    splitFrom: parentId,
                    createdBy: originalOrder.createdBy,
                    createdAt: Timestamp.fromDate(originalOrder.createdAt), // Carry over original creation data
                    status: 'creado',
                    updatedAt: serverTimestamp()
                });
            }

            // Copia con los servicios de bus/tipo TBA (por asignar)
            addTbaChildOrder(batch, parentBaseName, parentId, updatedData, tbaServices, {
                createdBy: originalOrder.createdBy,
                createdAt: Timestamp.fromDate(originalOrder.createdAt)
            });

            // Update the parent order to mark it as a split parent (but not split separated)
            const parentData = { ...updatedData, isSplitParent: true, isSplitSeparated: false, isSplitDuplicated: false, splitResponsibles: null };
            batch.update(parentRef, {
                data: parentData, // Set the flag on the parent's data
                orderMonthKey: originalMonthKey,
                allResponsibles: extractAllResponsibles(parentData),
                status: 'editado',
                updatedAt: serverTimestamp()
            });
        }

        await batch.commit();
    }
}


export async function updateServiceOrder(orderId: string, status: OrderStatus): Promise<void> {
    if (!db) throw new Error("Firestore not initialized.");
    const orderRef = doc(db, 'serviceOrders', orderId);
    await updateDoc(orderRef, {
        status: status,
        updatedAt: serverTimestamp()
    });
}

/**
 * Marks all service orders matching the given IDs with hasLiquidation=true.
 * Called after saving a liquidation so the flag is embedded in the order document.
 */
export async function markOrdersWithLiquidation(orderIds: string[]): Promise<void> {
    if (!db) throw new Error("Firestore not initialized.");
    const batch = writeBatch(db);
    for (const id of orderIds) {
        batch.update(doc(db, 'serviceOrders', id), { hasLiquidation: true });
    }
    await batch.commit();
    clearServiceOrdersSearchCache();
}

/**
 * Clears hasLiquidation flag from service orders when all liquidations for a file are deleted.
 * Only unmarks if no remaining liquidations reference those order IDs.
 */
export async function unmarkOrdersWithLiquidation(orderIds: string[]): Promise<void> {
    if (!db) throw new Error("Firestore not initialized.");
    const batch = writeBatch(db);
    for (const id of orderIds) {
        batch.update(doc(db, 'serviceOrders', id), { hasLiquidation: false });
    }
    await batch.commit();
    clearServiceOrdersSearchCache();
}

type OrderDocumentData = Record<string, unknown> & {
    createdAt?: Timestamp | Date | number | string;
    updatedAt?: Timestamp | Date | number | string;
    status?: StoredServiceOrder['status'];
};

function mapOrderDocument(docSnap: { id: string; data: () => OrderDocumentData }): StoredServiceOrder {
    const data = docSnap.data();
    const createdAt = data.createdAt instanceof Timestamp
        ? data.createdAt.toDate()
        : data.createdAt
            ? new Date(data.createdAt)
            : new Date();
    const updatedAt = data.updatedAt instanceof Timestamp
        ? data.updatedAt.toDate()
        : data.updatedAt
            ? new Date(data.updatedAt)
            : undefined;

    return {
        ...data,
        id: docSnap.id,
        createdAt,
        updatedAt,
        status: data.status || 'creado',
    } as StoredServiceOrder;
}

function sortOrdersByCreatedAtDesc(a: StoredServiceOrder, b: StoredServiceOrder): number {
    return b.createdAt.getTime() - a.createdAt.getTime();
}

function serializeOrderForCache(order: StoredServiceOrder): Record<string, unknown> {
    return {
        ...order,
        createdAt: order.createdAt.getTime(),
        updatedAt: order.updatedAt ? order.updatedAt.getTime() : undefined,
    };
}

function deserializeOrderFromCache(raw: Record<string, unknown>): StoredServiceOrder {
    const createdAt = typeof raw.createdAt === 'number' || typeof raw.createdAt === 'string'
        ? new Date(raw.createdAt)
        : new Date();
    const updatedAt = typeof raw.updatedAt === 'number' || typeof raw.updatedAt === 'string'
        ? new Date(raw.updatedAt)
        : undefined;

    return {
        ...raw,
        createdAt,
        updatedAt,
    } as StoredServiceOrder;
}

function readOrderMonthBackfillFlag(): boolean {
    try {
        return typeof window !== 'undefined'
            && localStorage.getItem(ORDER_MONTH_BACKFILL_STORAGE_KEY) === '1';
    } catch {
        return false;
    }
}

function writeOrderMonthBackfillFlag(): void {
    try {
        if (typeof window !== 'undefined') {
            localStorage.setItem(ORDER_MONTH_BACKFILL_STORAGE_KEY, '1');
        }
    } catch {
        // Storage can be unavailable in private mode; the Firestore marker still works.
    }
}

function readMonthCache(monthKey: string): { orders: StoredServiceOrder[]; lastSync: number } | null {
    if (typeof window === 'undefined') return null;

    try {
        const raw = sessionStorage.getItem(`${MONTH_CACHE_PREFIX}${monthKey}`);
        const rawSync = sessionStorage.getItem(`${MONTH_SYNC_PREFIX}${monthKey}`);
        if (raw === null || rawSync === null) return null;

        const parsed = JSON.parse(raw);
        const lastSync = Number.parseInt(rawSync, 10);
        if (!Array.isArray(parsed) || !Number.isFinite(lastSync) || lastSync <= 0) return null;

        return {
            orders: parsed.map(deserializeOrderFromCache),
            lastSync,
        };
    } catch (error) {
        logger.warn('No se pudo leer el cache mensual de órdenes.', error);
        return null;
    }
}

function writeMonthCache(
    monthKey: string,
    orders: StoredServiceOrder[],
    syncedAt: number = Date.now(),
): void {
    if (typeof window === 'undefined') return;

    try {
        sessionStorage.setItem(
            `${MONTH_CACHE_PREFIX}${monthKey}`,
            JSON.stringify(orders.map(serializeOrderForCache)),
        );
        sessionStorage.setItem(`${MONTH_SYNC_PREFIX}${monthKey}`, syncedAt.toString());
    } catch (error) {
        logger.warn('No se pudo guardar el cache mensual de órdenes.', error);
    }
}

function filterOrdersByMonth(orders: StoredServiceOrder[], monthKey: string): StoredServiceOrder[] {
    return orders
        .filter((order) => (order.orderMonthKey ?? getOrderMonthKey(order.orderName)) === monthKey)
        .sort(sortOrdersByCreatedAtDesc);
}

let orderMonthBackfillPromise: Promise<StoredServiceOrder[]> | null = null;
let orderMonthBackfillDone = false;

async function isOrderMonthBackfillComplete(): Promise<boolean> {
    if (readOrderMonthBackfillFlag()) return true;
    if (!db) return false;

    try {
        const snapshot = await getDoc(doc(db, 'appConfig', ORDER_MONTH_BACKFILL_DOC));
        const completed = snapshot.exists() && snapshot.data()?.completed === true;
        if (completed) writeOrderMonthBackfillFlag();
        return completed;
    } catch (error) {
        logger.warn('No se pudo leer el marcador de migración de orderMonthKey.', error);
        return false;
    }
}

async function markOrderMonthBackfillComplete(total: number, updated: number): Promise<void> {
    // Mark the browser first so a missing/unavailable marker document does not
    // force the same full download again in this browser.
    writeOrderMonthBackfillFlag();
    if (!db) return;

    try {
        await setDoc(doc(db, 'appConfig', ORDER_MONTH_BACKFILL_DOC), {
            completed: true,
            completedAt: serverTimestamp(),
            total,
            updated,
            version: 1,
        }, { merge: true });
    } catch (error) {
        logger.warn('No se pudo guardar el marcador global de orderMonthKey.', error);
    }
}

/**
 * Writes `orderMonthKey` on existing orders that were created before the
 * field existed. Only updates that one field, so it works with the minimal
 * Firestore rule that allows authenticated users to backfill this metadata.
 */
export async function backfillOrderMonthKeys(orders: StoredServiceOrder[]): Promise<number> {
    if (!db) return 0;

    const pending = orders.filter((order) => order.orderMonthKey === undefined);
    let updated = 0;

    for (let index = 0; index < pending.length; index += 450) {
        const batch = writeBatch(db);
        pending.slice(index, index + 450).forEach((order) => {
            batch.update(doc(db!, 'serviceOrders', order.id), {
                orderMonthKey: getOrderMonthKey(order.orderName),
            });
            updated += 1;
        });
        await batch.commit();
    }

    return updated;
}

/**
 * Ensures legacy orders have `orderMonthKey`.
 *
 * Returns the full catalog only when it had to perform the one-time migration;
 * callers can use that result for the first render and avoid a second query.
 */
async function ensureOrderMonthBackfill(): Promise<StoredServiceOrder[] | null> {
    if (orderMonthBackfillDone) return null;
    if (await isOrderMonthBackfillComplete()) {
        orderMonthBackfillDone = true;
        return null;
    }
    if (orderMonthBackfillPromise) return orderMonthBackfillPromise;

    const promise = (async () => {
        const orders = await getAllServiceOrders();
        const updated = await backfillOrderMonthKeys(orders);
        await markOrderMonthBackfillComplete(orders.length, updated);
        orderMonthBackfillDone = true;
        logger.debug(`🏷️ orderMonthKey migrado en ${updated} órdenes (${orders.length} revisadas).`);
        return orders;
    })();

    orderMonthBackfillPromise = promise;
    try {
        return await promise;
    } finally {
        orderMonthBackfillPromise = null;
    }
}

async function fetchOrdersByMonthKey(monthKey: string): Promise<StoredServiceOrder[]> {
    if (!db) throw new Error("Firestore not initialized.");

    const q = query(
        collection(db, 'serviceOrders'),
        where('orderMonthKey', '==', monthKey),
        limit(3000),
    );
    const snapshot = await getDocs(q);
    const billedReads = Math.max(1, snapshot.size);

    logger.debug(`📅 Timeline ${monthKey}: ${snapshot.size} órdenes descargadas (~${billedReads} reads).`);
    return snapshot.docs.map(mapOrderDocument).sort(sortOrdersByCreatedAtDesc);
}

async function syncOrdersByMonth(
    monthKey: string,
    cachedOrders: StoredServiceOrder[],
    lastSyncTimestamp: number,
): Promise<StoredServiceOrder[]> {
    if (!db) throw new Error("Firestore not initialized.");

    // The same delta strategy as getAllServiceOrders: zero reads when nothing
    // changed, and only the changed documents when there is activity.
    const q = query(
        collection(db, 'serviceOrders'),
        where('updatedAt', '>', Timestamp.fromMillis(lastSyncTimestamp - 5000)),
        orderBy('updatedAt', 'desc'),
    );
    const snapshot = await getDocs(q);

    if (snapshot.empty) {
        // Firestore still bills the query minimum (1 read), but no order
        // documents are downloaded and the month cache stays intact.
        logger.debug(`✅ Timeline ${monthKey} al día. Sin órdenes nuevas (solo mínimo de consulta).`);
        return cachedOrders;
    }

    const merged = new Map(cachedOrders.map((order) => [order.id, order]));

    snapshot.docs.forEach((docSnap) => {
        const order = mapOrderDocument(docSnap);
        const effectiveMonth = order.orderMonthKey ?? getOrderMonthKey(order.orderName);

        if (effectiveMonth === monthKey) {
            merged.set(order.id, { ...order, orderMonthKey: effectiveMonth });
        } else {
            // The order was deleted, moved to another month or changed its name.
            merged.delete(order.id);
        }
    });

    const updatedOrders = Array.from(merged.values()).sort(sortOrdersByCreatedAtDesc);
    const billedReads = Math.max(1, snapshot.size);
    logger.debug(`📅 Timeline ${monthKey}: ${snapshot.size} cambios sincronizados (~${billedReads} reads).`);
    writeMonthCache(monthKey, updatedOrders);
    return updatedOrders;
}

/**
 * Loads only the orders whose ODS name belongs to `monthKey` (`YYYY-MM`).
 *
 * First call per month downloads that month (not the whole catalog). Later
 * calls reuse the session cache and only query documents changed since the
 * previous sync, so idle refreshes only pay Firestore's query minimum (1 read)
 * instead of downloading every order again.
 */
export async function getServiceOrdersByMonth(monthKey: string): Promise<StoredServiceOrder[]> {
    if (!db) throw new Error("Firestore not initialized.");

    // Use the time before the first read as the delta cursor. If an order is
    // created while the first download/backfill is running, the next refresh
    // still sees it instead of skipping it until the next full load.
    const syncStartedAt = Date.now();
    const cached = readMonthCache(monthKey);
    if (cached) {
        try {
            return await syncOrdersByMonth(monthKey, cached.orders, cached.lastSync);
        } catch (error) {
            logger.error(`Error sincronizando el mes ${monthKey}; se usa el cache local.`, error);
            return cached.orders;
        }
    }

    let backfillOrders: StoredServiceOrder[] | null = null;
    try {
        backfillOrders = await ensureOrderMonthBackfill();
    } catch (error) {
        logger.error('No se pudo migrar orderMonthKey; se usará la carga completa como respaldo.', error);
        backfillOrders = await getAllServiceOrders();
    }

    if (backfillOrders) {
        const monthOrders = filterOrdersByMonth(backfillOrders, monthKey);
        writeMonthCache(monthKey, monthOrders, syncStartedAt);
        return monthOrders;
    }

    try {
        const monthOrders = await fetchOrdersByMonthKey(monthKey);
        writeMonthCache(monthKey, monthOrders, syncStartedAt);
        return monthOrders;
    } catch (error) {
        logger.error(`Error cargando las órdenes del mes ${monthKey}; se usará la carga completa como respaldo.`, error);
        const allOrders = await getAllServiceOrders();
        const monthOrders = filterOrdersByMonth(allOrders, monthKey);
        writeMonthCache(monthKey, monthOrders, syncStartedAt);
        return monthOrders;
    }
}

/**
 * Fetches all service orders using a Delta Sync strategy.
 * It only downloads documents that have changed since the last sync in the current session.
 * Greatly reduces reads for search and timeline views.
 */
export async function getAllServiceOrders(): Promise<StoredServiceOrder[]> {
    if (!db) throw new Error("Firestore not initialized.");

    // 1. Try to load from Session Storage
    let cachedOrders: any[] = [];
    let lastSyncTimestamp = 0;

    if (typeof window !== 'undefined') {
        const storedOrders = sessionStorage.getItem(SEARCH_CACHE_KEY);
        const storedSync = sessionStorage.getItem(SEARCH_SYNC_KEY);
        if (storedOrders) cachedOrders = JSON.parse(storedOrders);
        if (storedSync) lastSyncTimestamp = parseInt(storedSync, 10);
    }

    const ordersRef = collection(db, 'serviceOrders');
    let q;

    if (lastSyncTimestamp > 0) {
        // Incrementally fetch only what changed
        // We look for updates since (lastSync - 5 seconds) to handle clock skews and overlapping updates
        q = query(
            ordersRef,
            where('updatedAt', '>', Timestamp.fromMillis(lastSyncTimestamp - 5000)),
            orderBy('updatedAt', 'desc')
        );
        logger.debug(`🔍 Iniciando sincronización incremental del buscador (Desde: ${new Date(lastSyncTimestamp).toLocaleTimeString()})...`);
    } else {
        // First download of the session
        q = query(ordersRef, orderBy('createdAt', 'desc'), limit(3000));
        logger.debug('📊 Descargando catálogo completo de órdenes por primera vez en esta sesión...');
    }

    try {
        const snapshot = await getDocs(q);

        if (!snapshot.empty) {
            logger.debug(`📊 Sincronizados ${snapshot.size} cambios/registros desde Firebase (${snapshot.size} reads)`);

            const newDeltas = snapshot.docs.map(docSnap => {
                const data = docSnap.data();
                return {
                    ...data,
                    id: docSnap.id,
                    // Store as milliseconds for JSON compatibility
                    createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : (data.createdAt || Date.now()),
                    updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : (data.updatedAt || Date.now())
                };
            });

            // Merge deltas with existing cache
            const mergedMap = new Map();
            cachedOrders.forEach(o => mergedMap.set(o.id, o));
            newDeltas.forEach(o => mergedMap.set(o.id, o));

            const finalOrders = Array.from(mergedMap.values());

            // Save back to sessionStorage
            if (typeof window !== 'undefined') {
                sessionStorage.setItem(SEARCH_CACHE_KEY, JSON.stringify(finalOrders));
                sessionStorage.setItem(SEARCH_SYNC_KEY, Date.now().toString());
            }

            cachedOrders = finalOrders;
        } else {
            logger.debug('✅ Buscador al día. 0 lecturas adicionales.');
        }

        // Return processed orders (convert flat JSON back to Date objects)
        return cachedOrders.map(o => ({
            ...o,
            createdAt: new Date(o.createdAt),
            updatedAt: o.updatedAt ? new Date(o.updatedAt) : undefined,
            status: o.status || 'creado'
        } as StoredServiceOrder)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    } catch (error) {
        logger.error("Error in Delta Sync fetching:", error);
        // Fallback to cache if exists, otherwise empty
        return cachedOrders.map(o => ({
            ...o,
            createdAt: new Date(o.createdAt),
            updatedAt: o.updatedAt ? new Date(o.updatedAt) : undefined,
        } as StoredServiceOrder));
    }
}

export async function getRecentServiceOrders(maxOrders = 20): Promise<StoredServiceOrder[]> {
    if (!db) throw new Error("Firestore not initialized.");

    const ordersRef = collection(db, 'serviceOrders');
    const q = query(ordersRef, orderBy('createdAt', 'desc'), limit(maxOrders));
    const snapshot = await getDocs(q);

    return snapshot.docs.map(docSnap => {
        const data = docSnap.data();
        return {
            id: docSnap.id,
            ...data,
            createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date(),
            updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : undefined,
            status: data.status || 'creado',
        } as StoredServiceOrder;
    });
}

// Trae ordenes por fecha de creacion (sin filtro de fecha de servicio en la query,
// Firestore no tiene un campo de fecha de servicio indexado). El filtro por
// fecha de servicio real (hoy/manana/pasado manana) se hace en el cliente,
// en flight-monitor, para no requerir un indice compuesto ni migrar el esquema.
export async function getUpcomingFlightServiceOrders(maxOrders = 80): Promise<StoredServiceOrder[]> {
    return getRecentServiceOrders(maxOrders);
}

export async function getTotalServiceOrdersCount(options: { since?: Date } = {}): Promise<number> {
    if (!db) throw new Error("Firestore not initialized.");
    const ordersRef = collection(db, 'serviceOrders');

    // 1. Get count of documents specifically marked as roots
    const rootQuery = options.since
        ? query(
            ordersRef,
            where('isRoot', '==', true),
            where('createdAt', '>=', Timestamp.fromDate(options.since)),
            orderBy('createdAt', 'desc')
        )
        : query(ordersRef, where('isRoot', '==', true));
    const rootSnapshot = await getCountFromServer(rootQuery);
    const rootCount = rootSnapshot.data().count;

    if (options.since) {
        logger.debug(`📊 getTotalServiceOrdersCount() - Counted ${rootCount} recent root orders.`);
        return rootCount;
    }

    // 2. Get total document count for context
    const totalSnapshot = await getCountFromServer(ordersRef);
    const totalCount = totalSnapshot.data().count;

    // Fallback: If rootCount is suspiciously low compared to totalCount, 
    // it's likely old data hasn't been migrated.
    // We assume roughly 1/3 of docs are roots (parent + 2 children avg)
    // If roots < 5% of total, we use totalCount/2 as a safe estimate for UI
    if (rootCount < totalCount * 0.05 && totalCount > 10) {
        logger.warn(`⚠️ Low root count (${rootCount}/${totalCount}). UI might be using estimated pagination.`);
        return Math.ceil(totalCount / 2.5); // Heuristic until migration
    }

    logger.debug(`📊 getTotalServiceOrdersCount() - Counted ${rootCount} root orders.`);
    return rootCount;
}

/**
 * One-time migration to tag all existing non-child orders as roots.
 * This fixes the pagination count for old data.
 */
export async function runMigrateRoots(): Promise<number> {
    if (!db) throw new Error("Firestore not initialized.");
    const ordersRef = collection(db, 'serviceOrders');
    const q = query(ordersRef, orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);

    let migratedCount = 0;
    const batch = writeBatch(db);

    snapshot.docs.forEach(docSnap => {
        const data = docSnap.data();
        // If it's not a child (no splitFrom) and doesn't have isRoot yet
        if (!data.splitFrom && !data.isRoot) {
            batch.update(docSnap.ref, { isRoot: true });
            migratedCount++;
        }
    });

    if (migratedCount > 0) {
        await batch.commit();
    }

    return migratedCount;
}

export async function getServiceOrdersPaginated(
    pageSize: number = 10,
    lastVisible: QueryDocumentSnapshot | null = null,
    excludeDeleted: boolean = true,
    options: { since?: Date } = {}
): Promise<{ orders: StoredServiceOrder[], lastDoc: QueryDocumentSnapshot | null }> {
    if (!db) throw new Error("Firestore not initialized.");

    const ordersRef = collection(db, 'serviceOrders');
    const parents: StoredServiceOrder[] = [];
    let currentCursor = lastVisible;
    let currentLastDoc: QueryDocumentSnapshot | null = null;

    // Strategy: Keep fetching batches of parent orders (isRoot=true) until we have pageSize parents
    // This handles cases where some orders don't have isRoot field yet
    while (parents.length < pageSize) {
        let q = options.since
            ? query(
                ordersRef,
                where('isRoot', '==', true),
                where('createdAt', '>=', Timestamp.fromDate(options.since)),
                orderBy('createdAt', 'desc'),
                limit(pageSize * 3) // Load extra to ensure we get enough after filtering
            )
            : query(
                ordersRef,
                where('isRoot', '==', true),
                orderBy('createdAt', 'desc'),
                limit(pageSize * 3) // Load extra to ensure we get enough after filtering
            );

        if (currentCursor) {
            q = query(q, startAfter(currentCursor));
        }

        const snapshot = await getDocs(q);
        
        if (snapshot.empty) {
            // No more documents
            break;
        }

        // Process this batch
        snapshot.docs.forEach(docSnap => {
            if (parents.length < pageSize) {
                const data = docSnap.data();
                const orderStatus = data.status || 'creado';
                
                // Si excludeDeleted=true, saltar órdenes eliminadas/canceladas
                if (excludeDeleted && (orderStatus === 'eliminado' || orderStatus === 'cancelado')) {
                    return; // Skip esta orden
                }
                
                const createdAt = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date();
                const updatedAt = data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : undefined;

                parents.push({
                    id: docSnap.id,
                    ...data,
                    createdAt,
                    updatedAt,
                    status: orderStatus
                } as StoredServiceOrder);
            }
        });

        currentLastDoc = snapshot.docs[snapshot.docs.length - 1];
        
        // If we have enough parents, use the last parent as cursor
        if (parents.length >= pageSize) {
            const lastParentIndex = snapshot.docs.findIndex(doc => doc.id === parents[parents.length - 1].id);
            if (lastParentIndex >= 0) {
                currentLastDoc = snapshot.docs[lastParentIndex];
            }
            break;
        }

        currentCursor = currentLastDoc;
    }

    logger.debug(`📊 getServiceOrdersPaginated - Found ${parents.length} parents with isRoot (excludeDeleted: ${excludeDeleted})`);

    if (parents.length === 0) {
        return { orders: [], lastDoc: null };
    }

    // Now fetch ALL children for these parents
    const parentIds = parents.map(p => p.id);
    const allChildren: StoredServiceOrder[] = [];

    if (parentIds.length > 0) {
        // Firestore 'in' queries support up to 10 items, so batch if needed
        for (let i = 0; i < parentIds.length; i += 10) {
            const batchIds = parentIds.slice(i, i + 10);
            const childrenQ = query(ordersRef, where('splitFrom', 'in', batchIds));
            const childrenSnap = await getDocs(childrenQ);
            logger.debug(`📊 getServiceOrdersPaginated - Read ${childrenSnap.size} children for batch ${i / 10 + 1}`);

            childrenSnap.forEach(docSnap => {
                const data = docSnap.data();
                const createdAt = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date();
                const updatedAt = data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : undefined;

                allChildren.push({
                    id: docSnap.id,
                    ...data,
                    createdAt,
                    updatedAt,
                    status: data.status || 'creado'
                } as StoredServiceOrder);
            });
        }
    }

    return {
        orders: [...parents, ...allChildren],
        lastDoc: currentLastDoc
    };
}

/**
 * Get paginated deleted orders (only for admin)
 * Fetches only orders with status='eliminado'
 */
export async function getDeletedOrdersPaginated(
    pageSize: number = 10,
    lastVisible: QueryDocumentSnapshot | null = null
): Promise<{ orders: StoredServiceOrder[], lastDoc: QueryDocumentSnapshot | null }> {
    if (!db) throw new Error("Firestore not initialized.");

    const ordersRef = collection(db, 'serviceOrders');
    const parents: StoredServiceOrder[] = [];
    let currentCursor = lastVisible;
    let currentLastDoc: QueryDocumentSnapshot | null = null;

    // Fetch only deleted parent orders
    while (parents.length < pageSize) {
        let q = query(
            ordersRef,
            where('isRoot', '==', true),
            where('status', '==', 'eliminado'),
            orderBy('createdAt', 'desc'),
            limit(pageSize * 2)
        );

        if (currentCursor) {
            q = query(q, startAfter(currentCursor));
        }

        const snapshot = await getDocs(q);
        
        if (snapshot.empty) {
            break;
        }

        snapshot.docs.forEach(docSnap => {
            if (parents.length < pageSize) {
                const data = docSnap.data();
                const createdAt = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date();
                const updatedAt = data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : undefined;

                parents.push({
                    id: docSnap.id,
                    ...data,
                    createdAt,
                    updatedAt,
                    status: data.status || 'creado'
                } as StoredServiceOrder);
            }
        });

        currentLastDoc = snapshot.docs[snapshot.docs.length - 1];
        
        if (parents.length >= pageSize) {
            const lastParentIndex = snapshot.docs.findIndex(doc => doc.id === parents[parents.length - 1].id);
            if (lastParentIndex >= 0) {
                currentLastDoc = snapshot.docs[lastParentIndex];
            }
            break;
        }

        currentCursor = currentLastDoc;
    }

    logger.debug(`📊 getDeletedOrdersPaginated - Found ${parents.length} deleted parents`);

    if (parents.length === 0) {
        return { orders: [], lastDoc: null };
    }

    // Fetch children for these deleted parents
    const parentIds = parents.map(p => p.id);
    const allChildren: StoredServiceOrder[] = [];

    if (parentIds.length > 0) {
        for (let i = 0; i < parentIds.length; i += 10) {
            const batchIds = parentIds.slice(i, i + 10);
            const childrenQ = query(ordersRef, where('splitFrom', 'in', batchIds));
            const childrenSnap = await getDocs(childrenQ);

            childrenSnap.forEach(docSnap => {
                const data = docSnap.data();
                const createdAt = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date();
                const updatedAt = data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : undefined;

                allChildren.push({
                    id: docSnap.id,
                    ...data,
                    createdAt,
                    updatedAt,
                    status: data.status || 'creado'
                } as StoredServiceOrder);
            });
        }
    }

    return {
        orders: [...parents, ...allChildren],
        lastDoc: currentLastDoc
    };
}

export async function getServiceOrderById(orderId: string): Promise<StoredServiceOrder | null> {
    if (!db) throw new Error("Firestore not initialized.");
    const orderRef = doc(db, 'serviceOrders', orderId);
    const docSnap = await getDoc(orderRef);

    if (!docSnap.exists()) return null;

    const data = docSnap.data();
    return {
        id: docSnap.id,
        ...data,
        createdAt: (data.createdAt as Timestamp).toDate(),
        updatedAt: data.updatedAt ? (data.updatedAt as Timestamp).toDate() : undefined,
    } as StoredServiceOrder;
}


export async function getChildrenByParentId(parentId: string): Promise<StoredServiceOrder[]> {
    if (!db) throw new Error("Firestore not initialized.");

    const ordersRef = collection(db, 'serviceOrders');
    const q = query(ordersRef, where('splitFrom', '==', parentId));
    const snapshot = await getDocs(q);

    if (snapshot.empty) return [];

    return snapshot.docs.map(doc => {
        const data = doc.data();
        return {
            id: doc.id,
            ...data,
            createdAt: (data.createdAt as Timestamp).toDate(),
            updatedAt: data.updatedAt ? (data.updatedAt as Timestamp).toDate() : undefined,
        } as StoredServiceOrder;
    });
}


export async function deleteServiceOrder(orderId: string, deletedByEmail: string): Promise<void> {
    if (!db) throw new Error("Firestore not initialized.");
    const orderRef = doc(db, 'serviceOrders', orderId);
    await updateDoc(orderRef, {
        status: 'eliminado',
        deletedBy: deletedByEmail,
        updatedAt: serverTimestamp()
    });
}

export async function deleteBulkServiceOrders(orderIds: string[], deletedByEmail: string): Promise<void> {
    if (!db) throw new Error("Firestore not initialized.");
    const batch = writeBatch(db);
    orderIds.forEach(id => {
        const orderRef = doc(db!, 'serviceOrders', id);
        batch.update(orderRef, {
            status: 'eliminado',
            deletedBy: deletedByEmail,
            updatedAt: serverTimestamp()
        });
    });
    await batch.commit();
}


export async function softCancelServiceOrder(orderId: string): Promise<void> {
    if (!db) throw new Error("Firestore not initialized.");
    const orderRef = doc(db!, 'serviceOrders', orderId);
    await updateDoc(orderRef, {
        status: 'cancelado',
        updatedAt: serverTimestamp()
    });
}


export async function recoverServiceOrder(orderId: string): Promise<void> {
    if (!db) throw new Error("Firestore not initialized.");
    const orderRef = doc(db!, 'serviceOrders', orderId);
    await updateDoc(orderRef, {
        status: 'editado',
        deletedBy: '',
        updatedAt: serverTimestamp()
    });
}
