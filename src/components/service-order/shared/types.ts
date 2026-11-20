/**
 * SHARED — Contratos de los dos flujos de creación de órdenes.
 *
 * `ManualOrderForm` y `AutomatedOrderForm` reciben exactamente estos datos.
 * El router `ServiceOrderGeneratorSheet` decide cuál montar según
 * `isAutomatedMode`; ninguno de los dos debe leer `isAutomatedMode` para
 * esconder Excel (el flujo ya está separado por componente).
 */

import type { Dispatch, SetStateAction } from 'react';
import type { ServiceOrderData } from '@/lib/serviceOrderGenerator';
import type {
  Activity,
  Bus,
  Driver,
  Hotel,
  PredefinedFlight,
  ServiceOrderGuide,
} from '@/lib/serviceOrderService';

export interface ServiceOrderMasterData {
  guides: ServiceOrderGuide[];
  hotels: Hotel[];
  drivers: Driver[];
  activities: Activity[];
  flights: PredefinedFlight[];
  buses: Bus[];
}

export interface ServiceOrderFormProps extends ServiceOrderMasterData {
  isOpen: boolean;
  orderData: ServiceOrderData;
  setOrderData: Dispatch<SetStateAction<ServiceOrderData>>;
  onSave: () => void;
  onClose: () => void;
  onClearAndNew: () => void;
}

export interface ServiceOrderGeneratorSheetProps extends ServiceOrderFormProps {
  isAutomatedMode: boolean;
}
