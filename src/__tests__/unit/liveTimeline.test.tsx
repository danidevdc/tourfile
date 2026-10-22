import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { addDays, differenceInCalendarDays, format, startOfDay, subMonths } from 'date-fns';
import { es } from 'date-fns/locale';
import type { StoredServiceOrder } from '@/lib/serviceOrderStorage';

const { getServiceOrdersByMonth } = vi.hoisted(() => ({
  getServiceOrdersByMonth: vi.fn(),
}));

vi.mock('@/lib/serviceOrderStorage', () => ({ getServiceOrdersByMonth }));

import { LiveTimeline } from '@/components/LiveTimeline';

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function serviceDate(offset: number): string {
  return format(addDays(new Date(), offset), 'dd/MM/yyyy');
}

function currentMonthOrderName(file: string): string {
  return `ODS_${format(new Date(), 'dd_MMMM_yyyy', { locale: es }).toUpperCase()}_${file}`;
}

function makeOrder(id: string, file: string, ref: string, offset: number, extra: {
  guide?: string;
  driver?: string;
  secondService?: boolean;
  orderName?: string;
  pax?: string;
} = {}): StoredServiceOrder {
  const baseService = {
    id: '1',
    fecha: serviceDate(offset),
    hora: '08:00',
    servicio: 'TRANSFER',
    guia: extra.guide,
    chofer: extra.driver,
  };

  return {
    id,
    orderName: extra.orderName ?? currentMonthOrderName(file),
    createdBy: 'test@tourfile.com',
    createdAt: new Date(),
    status: 'creado',
    data: {
      guia: 'CONT. GUIA PRINCIPAL',
      file,
      ref,
      nPax: extra.pax ?? '2',
      hotel: 'HOTEL BASE',
      services: extra.secondService
        ? [baseService, { ...baseService, id: '2', hora: '14:00' }]
        : [baseService],
    },
  } as StoredServiceOrder;
}

const orders = [
  makeOrder('active', 'CTFI-ACTIVE', 'HOTEL PLAZA', 0, {
    guide: 'CONT. JOSÉ ÁLVAREZ',
    driver: 'CONT. PEDRO',
    secondService: true,
    pax: '4',
  }),
  makeOrder('upcoming', 'CTFI-UPCOMING', 'AEROPUERTO', 5, { guide: 'CONT. MARIA' }),
  makeOrder('completed', 'CTFI-OLD', 'HOTEL ANTIGUO', -5),
];

describe('LiveTimeline', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    Element.prototype.scrollTo = vi.fn() as unknown as typeof Element.prototype.scrollTo;
    getServiceOrdersByMonth.mockResolvedValue(orders);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('renders every order row and the live stats', async () => {
    render(<LiveTimeline />);

    expect(await screen.findByText('CTFI-ACTIVE')).toBeTruthy();
    expect(screen.getAllByTestId('timeline-row')).toHaveLength(3);
    expect(screen.getByText(/1 orden activa hoy/i)).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: new RegExp(`^Todas ${format(new Date(), 'MMMM', { locale: es })}`, 'i'),
      }),
    ).toBeTruthy();
    expect(getServiceOrdersByMonth).toHaveBeenCalledWith(format(new Date(), 'yyyy-MM'));
  });

  it('counts only orders from the month in the ODS name', async () => {
    const previousMonthOrder = makeOrder(
      'previous-month',
      'CTFI-PREV',
      'HOTEL ANTERIOR',
      0,
      {
        orderName: `ODS_${format(subMonths(new Date(), 1), 'dd_MMMM_yyyy', { locale: es }).toUpperCase()}_CTFI-PREV`,
      },
    );
    getServiceOrdersByMonth.mockResolvedValue([...orders, previousMonthOrder]);

    render(<LiveTimeline />);
    await screen.findByText('CTFI-ACTIVE');

    expect(screen.queryByText('CTFI-PREV')).toBeNull();
    expect(screen.getAllByTestId('timeline-row')).toHaveLength(3);
    expect(
      screen.getByRole('button', { name: /^Todas/i }).textContent,
    ).toContain('3');
  });

  it('shows the guide and driver tags together inside a service bar', async () => {
    render(<LiveTimeline />);
    await screen.findByText('CTFI-ACTIVE');

    const activeRow = screen
      .getAllByTestId('timeline-row')
      .find((row) => row.getAttribute('data-order-id') === 'active');

    expect(activeRow).toBeTruthy();
    const guideTag = within(activeRow as HTMLElement).getByText('CONT JOSÉ');
    const driverTag = within(activeRow as HTMLElement).getByText('CONT PEDRO');
    const paxBadge = within(activeRow as HTMLElement).getByText('×4');

    expect(guideTag).toBeTruthy();
    expect(driverTag).toBeTruthy();
    expect(within(activeRow as HTMLElement).getByText('4 pax')).toBeTruthy();
    expect(within(activeRow as HTMLElement).queryByText('×2')).toBeNull();
    expect(
      guideTag.compareDocumentPosition(paxBadge) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      driverTag.compareDocumentPosition(paxBadge) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const upcomingRow = screen
      .getAllByTestId('timeline-row')
      .find((row) => row.getAttribute('data-order-id') === 'upcoming');

    expect(upcomingRow).toBeTruthy();
    expect(within(upcomingRow as HTMLElement).getByText('×2')).toBeTruthy();
  });

  it('filters rows by text across file, group and responsibles', async () => {
    render(<LiveTimeline />);
    await screen.findByText('CTFI-ACTIVE');

    const search = screen.getByRole('searchbox', { name: /buscar órdenes/i });
    fireEvent.change(search, { target: { value: 'jose alvarez' } });

    await waitFor(() => expect(screen.getAllByTestId('timeline-row')).toHaveLength(1));
    expect(screen.getByTestId('timeline-row').getAttribute('data-file')).toBe('CTFI-ACTIVE');
  });

  it('filters rows by status', async () => {
    render(<LiveTimeline />);
    await screen.findByText('CTFI-ACTIVE');

    fireEvent.click(screen.getByRole('button', { name: 'Próximas' }));

    await waitFor(() => expect(screen.getAllByTestId('timeline-row')).toHaveLength(1));
    expect(screen.getByTestId('timeline-row').getAttribute('data-order-id')).toBe('upcoming');
  });

  it('moves the range with the keyboard and hides the now marker when browsing history', async () => {
    render(<LiveTimeline />);
    await screen.findByText('CTFI-ACTIVE');

    const board = screen.getByTestId('timeline-board');
    const centerBefore = screen.getByTestId('timeline-center-day').textContent;

    fireEvent.keyDown(board, { key: 'ArrowRight' });

    await waitFor(() => {
      expect(screen.getByTestId('timeline-center-day').textContent).not.toBe(centerBefore);
    });

    fireEvent.click(screen.getByTitle('Día anterior'));
    fireEvent.click(screen.getByTitle('Día anterior'));
    fireEvent.click(screen.getByTitle('Día anterior'));
    fireEvent.click(screen.getByTitle('Día anterior'));
    fireEvent.click(screen.getByTitle('Día anterior'));
    fireEvent.click(screen.getByTitle('Día anterior'));
    fireEvent.click(screen.getByTitle('Día anterior'));

    await waitFor(() => expect(screen.queryByTestId('now-marker')).toBeNull());
  });

  it('fetches the new month when browsing across a month boundary', async () => {
    render(<LiveTimeline />);
    await screen.findByText('CTFI-ACTIVE');

    const today = startOfDay(new Date());
    const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    const daysToNextMonth = differenceInCalendarDays(nextMonth, today);

    for (let index = 0; index < daysToNextMonth; index += 1) {
      fireEvent.click(screen.getByTitle('Día siguiente'));
    }

    await waitFor(() => {
      expect(getServiceOrdersByMonth).toHaveBeenLastCalledWith(format(nextMonth, 'yyyy-MM'));
    });
  });

  it('shows a helpful empty state when no order matches the filters', async () => {
    render(<LiveTimeline />);
    await screen.findByText('CTFI-ACTIVE');

    fireEvent.change(screen.getByRole('searchbox', { name: /buscar órdenes/i }), {
      target: { value: 'no-existe-xyz' },
    });

    expect(await screen.findByText(/no hay órdenes que coincidan/i)).toBeTruthy();
  });
});
