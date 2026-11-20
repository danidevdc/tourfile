"use client";

/**
 * SHARED — Observaciones generales y nota de pie de página.
 *
 * Común a MANUAL y AUTOMATIZADO; no contiene lógica de Excel.
 */

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Textarea } from '@/components/ui/textarea';
import type { ServiceOrderDraft } from './useServiceOrderDraft';

interface ServiceOrderNotesProps {
  draft: ServiceOrderDraft;
}

export function ServiceOrderNotes({ draft }: ServiceOrderNotesProps) {
  const { orderData, handleInputChange } = draft;

  return (
    <div className="p-3 sm:p-4 border rounded-lg bg-card">
      <Accordion type="multiple" className="w-full">
        <AccordionItem value="item-1">
          <AccordionTrigger>Observaciones Generales</AccordionTrigger>
          <AccordionContent>
            <Textarea id="observaciones" value={orderData.observations} onChange={e => handleInputChange('observations', e.target.value)} className="mt-1" rows={5} />
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="item-2">
          <AccordionTrigger>Nota (Pie de página)</AccordionTrigger>
          <AccordionContent>
            <Textarea id="nota" value={orderData.nota} onChange={e => handleInputChange('nota', e.target.value)} className="mt-1" rows={5} />
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}
