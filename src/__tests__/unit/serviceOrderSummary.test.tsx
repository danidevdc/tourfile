import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CompactServiceOrderSummary as ServiceOrderSummary, type ServiceOrderSummaryProps } from '@/components/service-order/ServiceOrderSummary';
import { ServiceOrderDesktopTable } from '@/components/service-order/ServiceOrderDesktopTable';
import type { ServiceItem } from '@/lib/serviceOrderService';

const firstService: ServiceItem = {
  id: 'first', fecha: '03/11/2026', hora: '13:15', servicio: 'TRF IN',
  vuelo: 'AV 105', guia: '', bus: 'CONT.', chofer: 'NESTOR CRUZ', observaciones: 'VUELO LLEGA 13:15',
};

function props(overrides: Partial<ServiceOrderSummaryProps> = {}): ServiceOrderSummaryProps {
  return {
    services: [firstService], headerGuide: 'JHANECA ROQUE',
    activityOptions: [{ value: 'TRF IN', label: 'TRF IN' }, { value: 'CITY TOUR', label: 'CITY TOUR' }],
    guideOptions: [{ value: 'NONE', label: 'Ninguno' }, { value: 'JHANECA ROQUE', label: 'JHANECA ROQUE' }],
    busOptions: [{ value: 'NONE', label: 'Ninguno' }, { value: 'CONT.', label: 'Contratado' }],
    driverOptions: [{ value: 'NONE', label: 'Ninguno' }, { value: 'NESTOR CRUZ', label: 'NESTOR CRUZ' }],
    flights: [{ id: 'av', flightNumber: 'AV 105', time: '13:15', observations: '' }],
    selectedServices: new Set(), onSelectService: vi.fn(), onSelectAll: vi.fn(),
    onChange: vi.fn(), onTimeChange: vi.fn(), onTimeBlur: vi.fn(), onRemove: vi.fn(), ...overrides,
  };
}

// Browser APIs consumed by the real Radix/cmdk controls, absent in jsdom.
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('ServiceOrderSummary', () => {
  it('shows the Spanish date rail and forwards date and time edits without transforming time', () => {
    const callbacks = props();
    render(<ServiceOrderSummary {...callbacks} />);
    expect(screen.getByText('03/11/26')).toBeTruthy();
    expect(screen.getByText('Martes')).toBeTruthy();
    const date = screen.getByLabelText('Fecha del servicio 1') as HTMLInputElement;
    expect(date.type).toBe('date');
    expect(date.value).toBe('2026-11-03');
    fireEvent.change(date, { target: { value: '2026-12-24' } });
    expect(callbacks.onChange).toHaveBeenCalledWith(0, 'fecha', '24/12/2026');
    const time = screen.getByRole('textbox', { name: 'Hora del servicio 1' });
    fireEvent.change(time, { target: { value: '0715' } });
    fireEvent.blur(time, { target: { value: '0715' } });
    expect(callbacks.onTimeChange).toHaveBeenCalledWith(0, '0715');
    expect(callbacks.onTimeBlur).toHaveBeenCalledWith(0, '0715');
  });

  it('lets users select each service, select all, and remove a specific row', () => {
    const callbacks = props({ services: [firstService, { ...firstService, id: 'second' }], selectedServices: new Set([1]) });
    render(<ServiceOrderSummary {...callbacks} />);
    expect(screen.getByRole('checkbox', { name: 'Seleccionar servicio 2' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar servicio 1' }));
    expect(callbacks.onSelectService).toHaveBeenCalledWith(0, true);
    const all = screen.getByRole('checkbox', { name: 'Seleccionar todos los servicios' });
    expect(all.getAttribute('aria-checked')).toBe('mixed');
    fireEvent.click(all);
    expect(callbacks.onSelectAll).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar servicio 2' }));
    expect(callbacks.onRemove).toHaveBeenCalledWith(1);
  });

  it('edits an activity through the searchable real combobox and forwards the chosen value', async () => {
    const callbacks = props();
    render(<ServiceOrderSummary {...callbacks} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Servicio del servicio 1' }));
    const option = await screen.findByRole('option', { name: 'CITY TOUR' });
    fireEvent.click(option);
    expect(callbacks.onChange).toHaveBeenCalledWith(0, 'servicio', 'CITY TOUR');
  });

  it('preserves header guide fallback and maps Ninguno to empty guide, bus and driver values', async () => {
    const callbacks = props();
    render(<ServiceOrderSummary {...callbacks} />);
    expect(screen.getByRole('combobox', { name: 'Guía del servicio 1' }).textContent).toContain('JHANECA ROQUE');
    for (const [label, field] of [['Guía', 'guia'], ['Bus', 'bus'], ['Chofer', 'chofer']] as const) {
      fireEvent.click(screen.getByRole('combobox', { name: `${label} del servicio 1` }));
      fireEvent.click(await screen.findByRole('option', { name: 'Ninguno' }));
      expect(callbacks.onChange).toHaveBeenCalledWith(0, field, '');
    }
    fireEvent.change(screen.getByRole('textbox', { name: 'Observaciones del servicio 1' }), { target: { value: 'Nota nueva\nSegunda línea' } });
    expect(callbacks.onChange).toHaveBeenCalledWith(0, 'observaciones', 'Nota nueva\nSegunda línea');
  });

  it('hides selection and shows the tariff field in edit mode', () => {
    render(<ServiceOrderSummary {...props({ showSelection: false, showTarifa: true })} />);
    expect(screen.queryByRole('checkbox', { name: 'Seleccionar todos los servicios' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Seleccionar servicio 1' })).toBeNull();
    expect(screen.getByLabelText('Tarifa del servicio 1')).toBeTruthy();
  });

  it('disables guide, bus and driver when assignment is locked', () => {
    render(<ServiceOrderSummary {...props({ disableAssignment: true })} />);
    for (const label of ['Guía', 'Bus', 'Chofer']) {
      expect(screen.getByRole('combobox', { name: `${label} del servicio 1` }).getAttribute('disabled')).not.toBeNull();
    }
  });

  it('renders Fecha and Hora as separate desktop columns', () => {
    render(<ServiceOrderDesktopTable {...props()} />);
    expect(screen.getByText('Fecha')).toBeTruthy();
    expect(screen.getByText('Hora')).toBeTruthy();
    expect(screen.getByLabelText('Fecha del servicio 1')).toBeTruthy();
    expect(screen.getByLabelText('Hora del servicio 1')).toBeTruthy();
  });

  it('uses edit-mode columns on the desktop table', () => {
    render(<ServiceOrderDesktopTable {...props({ showSelection: false, showTarifa: true })} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText('Tarifa')).toBeTruthy();
    expect(screen.getByLabelText('Tarifa del servicio 1')).toBeTruthy();
  });
});
