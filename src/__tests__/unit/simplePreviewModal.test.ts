import { afterEach, describe, expect, it } from 'vitest';
import { showSimplePreviewModal } from '@/lib/simplePreviewModal';
import type { StoredServiceOrder } from '@/lib/serviceOrderStorage';

function makeOrder(): StoredServiceOrder {
  return {
    id: 'order-1',
    orderName: 'ODS TEST',
    createdBy: 'tester',
    createdAt: new Date('2026-11-12T12:00:00Z'),
    status: 'enviado',
    data: {
      guia: 'ANA <b>GUIDE</b>',
      file: 'CTFI1',
      ref: '<script>window.__probe = 1</script>',
      nPax: '2',
      hotel: 'HOTEL <b>X</b>',
      idioma: '<img src=x onerror="window.__probe=1">',
      services: [{
        id: 's1',
        fecha: '12/11/2026',
        hora: '10:00',
        servicio: '<b>SERVICE</b>',
        vuelo: 'OB 123',
        guia: 'ANA',
        bus: 'BUS 1',
        chofer: 'DAVID',
        tarifa: '10',
        observaciones: '<img src=x onerror="window.__probe=1">',
      }],
      observations: '<script>window.__probe=1</script>',
      nota: '<img src=x onerror="window.__probe=1">',
    },
  } as unknown as StoredServiceOrder;
}

describe('showSimplePreviewModal', () => {
  afterEach(() => {
    document.getElementById('simple-preview-modal')?.remove();
    document.body.innerHTML = '';
  });

  it('escapa el idioma y los datos de la orden antes de insertarlos como HTML', () => {
    showSimplePreviewModal(makeOrder());
    const modal = document.getElementById('simple-preview-modal');
    expect(modal).toBeTruthy();
    const html = modal?.innerHTML || '';
    const lowerHtml = html.toLowerCase();

    expect(lowerHtml).not.toContain('<img');
    expect(lowerHtml).not.toContain('<script');
    expect(lowerHtml).not.toContain('<b>service</b>');
    expect(lowerHtml).toContain('&lt;img');
    expect(lowerHtml).toContain('&lt;script');
    expect(lowerHtml).toContain('&lt;b&gt;service&lt;/b&gt;');
  });
});
