import React from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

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

vi.mock('@/lib/excelCellStyles', () => ({
  buildLightGreenMatrix: vi.fn().mockReturnValue([]),
}));

vi.mock('@/lib/serviceOrderProcessor', () => ({
  generateServicesFromExcelColumnWithDiagnostics: vi.fn().mockReturnValue({
    services: [],
    skippedTransfers: [],
    diagnostics: { unmatchedLines: [], gapWarnings: [], manualReviewWarnings: [] },
  }),
}));

const emptyAutomatedOrder: ServiceOrderData = {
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

function AutomatedSheetHarness() {
  const [orderData, setOrderData] = React.useState<ServiceOrderData>(emptyAutomatedOrder);

  return (
    <ServiceOrderGeneratorSheet
      isOpen
      onClose={vi.fn()}
      onSave={vi.fn()}
      orderData={orderData}
      setOrderData={setOrderData}
      onClearAndNew={() => setOrderData(emptyAutomatedOrder)}
      isAutomatedMode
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

describe('Contrato del flujo AUTOMATIZADO (AutomatedOrderForm)', () => {
  it('conserva uploader .xlsx, búsqueda de file y botón Generar Servicios', () => {
    render(<AutomatedSheetHarness />);

    expect(screen.getByText('Subir archivo Excel')).toBeTruthy();
    expect(document.querySelector('input[type="file"]')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Buscar file en el Excel/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Generar Servicios/i })).toBeTruthy();
  });

  it('bloquea Ref y Pax por defecto mostrando el lápiz de desbloqueo', () => {
    render(<AutomatedSheetHarness />);

    const ref = screen.getByLabelText('Ref (Grupo):') as HTMLInputElement;
    const pax = screen.getByLabelText('Nº Pax:') as HTMLInputElement;

    expect(ref.readOnly).toBe(true);
    expect(pax.readOnly).toBe(true);
    // Bloqueados de verdad (no solo atenuados) hasta que la búsqueda encuentre el file.
    expect(ref.disabled).toBe(true);
    expect(pax.disabled).toBe(true);
    expect(screen.getAllByTitle('Editar manualmente')).toHaveLength(2);
  });

  it('atenúa el bloque Ref/Pax/Hotel/Idioma hasta encontrar el file', () => {
    render(<AutomatedSheetHarness />);

    const detailsBlock = screen.getByLabelText('Ref (Grupo):').closest('.flex.flex-col') as HTMLElement;
    expect(detailsBlock.style.opacity).toBe('0.45');
  });

  it('deshabilita Guardar con una orden vacía', async () => {
    render(<AutomatedSheetHarness />);

    const saveButton = screen.getByRole('button', { name: /Guardar orden/i }) as HTMLButtonElement;
    await waitFor(() => expect(saveButton.disabled).toBe(true));
    expect(screen.getByText(/Ingrese el número de file/i)).toBeTruthy();
  });

  it('conserva la ficha de alta plegada y sin botones de texto', () => {
    render(<AutomatedSheetHarness />);

    expect(screen.queryByRole('button', { name: 'Agregar servicio' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guías / Choferes' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Añadir$/i })).toBeNull();

    const guidesToggle = screen.getByRole('button', { name: 'Guías / Choferes adicionales' });
    const addToggle = screen.getByRole('button', { name: 'Añadir servicio adicional' });
    expect(guidesToggle.getAttribute('aria-expanded')).toBe('false');
    expect(addToggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('pinta el modal automatizado con el verde del botón y su acento de flujo', () => {
    render(<AutomatedSheetHarness />);

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.className).toContain('border-2');
    expect(dialog.className).toContain('border-green-500');
    expect(dialog.className).toContain('dark:border-green-400');
    // El acento verde (halo del file, botón buscar, tabla) se activa por esta clase.
    expect(dialog.className).toContain('flow-auto');
    expect(dialog.className).not.toContain('border-sky-400');
  });
});
