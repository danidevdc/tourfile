/**
 * Utilidades de ordenamiento de servicios, independientes del flujo de Excel.
 *
 * Vive fuera de `serviceOrderGeneratorHelpers` para que el formulario MANUAL
 * pueda ordenar sus servicios sin importar (ni directa ni transitivamente)
 * módulos del motor automatizado.
 */

import { parse } from 'date-fns';
import type { ServiceItem } from '@/lib/serviceOrderService';

/**
 * Ordena por fecha (dd/MM/yyyy) y, dentro del mismo día, por hora.
 * Los servicios sin hora quedan al final del día.
 */
export function sortServiceItems(items: ServiceItem[]): ServiceItem[] {
  return [...items].sort((a, b) => {
    try {
      const dateA = a.fecha ? parse(a.fecha, 'dd/MM/yyyy', new Date()).getTime() : 0;
      const dateB = b.fecha ? parse(b.fecha, 'dd/MM/yyyy', new Date()).getTime() : 0;
      if (dateA !== dateB) return dateA - dateB;
    } catch {
      /* invalid date format, fall through to time comparison */
    }

    const hasTimeA = a.hora && a.hora.trim() !== '';
    const hasTimeB = b.hora && b.hora.trim() !== '';

    if (hasTimeA && !hasTimeB) return -1;
    if (!hasTimeA && hasTimeB) return 1;
    if (hasTimeA && hasTimeB) return a.hora.localeCompare(b.hora);
    return 0;
  });
}
