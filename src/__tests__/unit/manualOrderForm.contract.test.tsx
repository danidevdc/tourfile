import React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ServiceOrderGeneratorSheet } from '@/components/service-order/ServiceOrderGeneratorSheet';
import type { ServiceOrderData } from '@/lib/serviceOrderGenerator';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    currentUser: { email: 'tester@example.com', profile: { modules: [] } },
    isCurrentUserAdmin: false,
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

vi.mock('@/lib/serviceOrderRuleService', () => ({
  getServiceOrderRules: vi.fn().mockResolvedValue([]),
  saveServiceOrderRules: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/idiomaService', () => ({
  addServiceOrderIdioma: vi.fn(),
  ignoreServiceOrderIdioma: vi.fn(),
  resolveDetectedIdioma: vi.fn().mockResolvedValue({ value: '--', unknown: false, ignored: false }),
  getIdiomaOptions: vi.fn().mockResolvedValue([{ value: 'INGLÉS', label: 'Inglés' }]),
}));

const validManualOrder: ServiceOrderData = {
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

const emptyManualOrder: ServiceOrderData = {
  file: '',
  guia: '',
  ref: '',
  nPax: '',
  hotel: '',
  idioma: '',
  services: [],
  observations: '',
  nota: '',
};

interface HarnessProps {
  initial: ServiceOrderData;
}

function ManualSheetHarness({ initial }: HarnessProps) {
  const [orderData, setOrderData] = React.useState<ServiceOrderData>(initial);

  return (
    <ServiceOrderGeneratorSheet
      isOpen
      onClose={vi.fn()}
      onSave={vi.fn()}
      orderData={orderData}
      setOrderData={setOrderData}
      onClearAndNew={() => setOrderData(initial)}
      isAutomatedMode={false}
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

describe('Contrato del flujo MANUAL (ManualOrderForm)', () => {
  it('no renderiza nada de Excel: ni input file, ni uploader, ni búsqueda, ni Generar Servicios', () => {
    render(<ManualSheetHarness initial={emptyManualOrder} />);

    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByText('Subir archivo Excel')).toBeNull();
    expect(screen.queryByRole('button', { name: /Buscar file en el Excel/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Generar Servicios/i })).toBeNull();
  });

  it('mantiene Ref y Pax editables desde el inicio, sin candados', () => {
    render(<ManualSheetHarness initial={emptyManualOrder} />);

    const ref = screen.getByLabelText('Ref (Grupo):') as HTMLInputElement;
    const pax = screen.getByLabelText('Nº Pax:') as HTMLInputElement;

    expect(ref.readOnly).toBe(false);
    expect(pax.readOnly).toBe(false);
    expect(ref.disabled).toBe(false);
    expect(pax.disabled).toBe(false);
    expect(screen.queryAllByTitle('Editar manualmente')).toHaveLength(0);

    const detailsBlock = ref.closest('.flex.flex-col') as HTMLElement;
    expect(detailsBlock.style.opacity).toBe('1');
  });

  it('deshabilita Guardar con una orden vacía y lo habilita con una orden válida', async () => {
    const { unmount } = render(<ManualSheetHarness initial={emptyManualOrder} />);

    const disabledSave = screen.getByRole('button', { name: /Guardar orden/i }) as HTMLButtonElement;
    await waitFor(() => expect(disabledSave.disabled).toBe(true));
    expect(screen.getByText(/Ingrese el número de file/i)).toBeTruthy();

    unmount();
    render(<ManualSheetHarness initial={validManualOrder} />);

    const enabledSave = screen.getByRole('button', { name: /Guardar orden/i }) as HTMLButtonElement;
    await waitFor(() => expect(enabledSave.disabled).toBe(false));
    expect(screen.queryByText(/Complete la orden para guardar/i)).toBeNull();
  });

  it('muestra un mensaje de resumen sin mencionar Excel en modo manual', () => {
    render(<ManualSheetHarness initial={emptyManualOrder} />);

    expect(screen.getByText('Aún no hay servicios. Añade uno manualmente.')).toBeTruthy();
    expect(screen.queryByText(/Genera los del Excel/i)).toBeNull();
  });

  it('muestra «Agregar servicio» y la ficha de alta ya desplegada', () => {
    render(<ManualSheetHarness initial={emptyManualOrder} />);

    expect(screen.getByRole('button', { name: 'Agregar servicio' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Guías / Choferes' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Añadir$/i })).toBeTruthy();
    expect(screen.getByPlaceholderText('HH:mm')).toBeTruthy();
  });

  it('pinta el modal manual con borde celeste', () => {
    render(<ManualSheetHarness initial={emptyManualOrder} />);

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.className).toContain('border-2');
    expect(dialog.className).toContain('border-[hsl(var(--flow))]');
    // El acento verde es exclusivo del flujo automatizado.
    expect(dialog.className).not.toContain('flow-auto');
    expect(dialog.className).not.toContain('border-green-500');
  });

  it('alterna la ficha de alta y expone su estado', () => {
    render(<ManualSheetHarness initial={emptyManualOrder} />);

    const toggle = screen.getByRole('button', { name: 'Agregar servicio' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: /^Añadir$/i })).toBeTruthy();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: /^Añadir$/i })).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: /^Añadir$/i })).toBeTruthy();
  });
});
