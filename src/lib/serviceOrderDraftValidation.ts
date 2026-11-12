import type { ServiceOrderData } from './serviceOrderGenerator';

export function getServiceOrderDraftError(order: ServiceOrderData): string | null {
  if (!order.file.trim()) return 'Ingrese el número de file.';
  if (!order.idioma || !order.idioma.trim()) return 'Seleccione un idioma o "--" para dejarlo sin idioma.';
  if (!order.guia.trim()) return 'Seleccione una guía principal.';
  if (order.services.length === 0) return 'Añada o genere al menos un servicio antes de guardar.';

  const incompleteIndex = order.services.findIndex(
    (service) => !service.fecha.trim() || !service.servicio.trim()
  );
  if (incompleteIndex !== -1) {
    return `Complete la fecha y la actividad del servicio ${incompleteIndex + 1}.`;
  }

  return null;
}
