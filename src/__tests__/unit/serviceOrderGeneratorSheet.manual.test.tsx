import React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ServiceOrderGeneratorSheet } from '@/components/service-order/ServiceOrderGeneratorSheet';
import type { ServiceOrderData } from '@/lib/serviceOrderGenerator';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    currentUser: { email: 'tester@example.com' },
    isCurrentUserAdmin: true,
  }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('@/lib/serviceOrderService', () => ({
  getGuidesFromFirestore: vi.fn().mockResolvedValue([]),
  getHotelsFromFirestore: vi.fn().mockResolvedValue([]),
  getDriversFromFirestore: vi.fn().mockResolvedValue([]),
  getActivitiesFromFirestore: vi.fn().mockResolvedValue([]),
  getFlightsFromFirestore: vi.fn().mockResolvedValue([]),
  getBusesFromFirestore: vi.fn().mockResolvedValue([]),
  recordActivityTimeUsage: vi.fn(),
  getSuggestedTimeForActivity: vi.fn().mockResolvedValue(''),
}));

vi.mock('@/lib/serviceOrderRuleService', () => ({
  getServiceOrderRules: vi.fn().mockResolvedValue([]),
  saveServiceOrderRules: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/serviceOrderStorage', () => ({
  saveServiceOrderWithSplit: vi.fn().mockResolvedValue(undefined),
  saveServiceOrderInSplitMode: vi.fn().mockResolvedValue(undefined),
  saveServiceOrderDuplicated: vi.fn().mockResolvedValue(undefined),
  hasTbaSplitServices: (services: Array<{ bus?: string }>) => {
    const tba = services.filter((service) => (service.bus || '').trim().toUpperCase() === 'TBA').length;
    return tba > 0 && tba < services.length;
  },
  isTbaBus: (bus?: string) => (bus || '').trim().toUpperCase() === 'TBA',
}));

vi.mock('@/lib/serviceOrderSearch', () => ({
  findActiveRootOrdersByExactFile: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/lib/idiomaService', () => ({
  addServiceOrderIdioma: vi.fn(),
  ignoreServiceOrderIdioma: vi.fn(),
  resolveDetectedIdioma: vi.fn().mockResolvedValue({ value: '--', unknown: false, ignored: false }),
  getIdiomaOptions: vi.fn().mockResolvedValue([{ value: 'INGLÉS', label: 'Inglés' }]),
}));

import { findActiveRootOrdersByExactFile } from '@/lib/serviceOrderSearch';
import { saveServiceOrderWithSplit } from '@/lib/serviceOrderStorage';

const manualOrder: ServiceOrderData = {
  file: 'CTF123456',
  guia: 'ANA',
  ref: 'GRUPO MANUAL',
  nPax: '4',
  hotel: 'HOTEL LPB',
  idioma: 'INGLÉS',
  services: [
    {
      id: 'service-1',
      fecha: '03/11/2026',
      hora: '10:00',
      servicio: 'CITY TOUR LA PAZ',
      vuelo: '',
      guia: 'ANA',
      bus: 'CONT.',
      chofer: '',
      observaciones: '',
    },
  ],
  observations: '',
  nota: '',
};

interface HarnessProps {
  initial?: ServiceOrderData;
  automated?: boolean;
  onSave?: () => void;
}

function ManualSheetHarness({ initial = manualOrder, automated = false, onSave = vi.fn() }: HarnessProps) {
  const [orderData, setOrderData] = React.useState<ServiceOrderData>(initial);

  return (
    <ServiceOrderGeneratorSheet
      isOpen
      onClose={vi.fn()}
      onSave={onSave}
      orderData={orderData}
      setOrderData={setOrderData}
      onClearAndNew={() => setOrderData(initial)}
      isAutomatedMode={automated}
      guides={[]}
      activities={[]}
      drivers={[]}
      flights={[]}
      hotels={[]}
      buses={[]}
    />
  );
}

let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

beforeAll(() => {
  const originalError = console.error;
  consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].includes('not wrapped in act')) return;
    originalError(...args);
  });
});

afterAll(() => {
  consoleErrorSpy.mockRestore();
});

beforeEach(() => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('ServiceOrderGeneratorSheet en modo manual', () => {
  it('oculta el cargador de Excel y deja Ref y Pax editables sin archivo', () => {
    render(<ManualSheetHarness />);

    expect(screen.queryByText('Seleccionar archivo .xlsx')).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /Generar Servicios/i })).toBeNull();

    const ref = screen.getByLabelText('Ref (Grupo):') as HTMLInputElement;
    const pax = screen.getByLabelText('Nº Pax:') as HTMLInputElement;
    const file = screen.getByLabelText('File:*') as HTMLInputElement;

    expect(ref.readOnly).toBe(false);
    expect(pax.readOnly).toBe(false);
    expect(file.readOnly).toBe(false);
  });

  it('guarda una orden creada desde cero sin haber subido un Excel', async () => {
    const onSave = vi.fn();
    render(<ManualSheetHarness onSave={onSave} />);

    const saveButton = screen.getByRole('button', { name: /Guardar orden/i });
    await waitFor(() => expect((saveButton as HTMLButtonElement).disabled).toBe(false));

    fireEvent.click(saveButton);

    await waitFor(() => expect(vi.mocked(saveServiceOrderWithSplit)).toHaveBeenCalledTimes(1));
    expect(vi.mocked(saveServiceOrderWithSplit)).toHaveBeenCalledWith(manualOrder, 'tester@example.com');
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('no guarda una orden vacía ni intenta escribir en Firestore', async () => {
    render(
      <ManualSheetHarness
        initial={{
          ...manualOrder,
          file: '',
          ref: '',
          nPax: '',
          hotel: '',
          idioma: '',
          guia: '',
          services: [],
        }}
      />
    );

    const saveButton = screen.getByRole('button', { name: /Guardar orden/i });
    await waitFor(() => expect(screen.getByText(/Ingrese el número de file/i)).toBeTruthy());
    expect((saveButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(saveButton);

    expect(vi.mocked(findActiveRootOrdersByExactFile)).not.toHaveBeenCalled();
    expect(vi.mocked(saveServiceOrderWithSplit)).not.toHaveBeenCalled();
  });

  it('no guarda una orden sin servicios ni intenta escribir en Firestore', async () => {
    render(<ManualSheetHarness initial={{ ...manualOrder, services: [] }} />);

    const saveButton = screen.getByRole('button', { name: /Guardar orden/i });
    await waitFor(() => expect(screen.getByText(/al menos un servicio/i)).toBeTruthy());
    expect((saveButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(saveButton);

    expect(vi.mocked(findActiveRootOrdersByExactFile)).not.toHaveBeenCalled();
    expect(vi.mocked(saveServiceOrderWithSplit)).not.toHaveBeenCalled();
  });

  it('mantiene el cargador de Excel y el bloqueo de Ref/Pax en el modo automatizado', () => {
    render(<ManualSheetHarness automated />);

    expect(screen.getByText('Seleccionar archivo .xlsx')).toBeTruthy();
    expect((screen.getByLabelText('Ref (Grupo):') as HTMLInputElement).readOnly).toBe(true);
    expect((screen.getByLabelText('Nº Pax:') as HTMLInputElement).readOnly).toBe(true);
  });

  it('desbloquea Ref y Pax al volver del modo automatizado al manual', () => {
    const { rerender } = render(<ManualSheetHarness automated />);
    expect((screen.getByLabelText('Ref (Grupo):') as HTMLInputElement).readOnly).toBe(true);

    rerender(<ManualSheetHarness automated={false} />);

    expect((screen.getByLabelText('Ref (Grupo):') as HTMLInputElement).readOnly).toBe(false);
    expect((screen.getByLabelText('Nº Pax:') as HTMLInputElement).readOnly).toBe(false);
  });
});
