"use client";

/**
 * SHARED — Campo File:* con búsqueda/sugerencias opcionales.
 *
 * El flujo MANUAL lo usa sin `lookup`: solo un input editable.
 * El flujo AUTOMATIZADO le pasa `lookup` para mostrar el botón de búsqueda y
 * las sugerencias de file detectadas en el Excel.
 *
 * Este archivo no lee Excel ni conoce `xlsx`; solo pinta lo que recibe.
 */

import type { RefObject } from 'react';
import { Loader2, Search } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { ServiceOrderDraft } from './useServiceOrderDraft';

export interface ServiceOrderFileLookup {
  /** Sugerencias de números de file detectadas en el Excel cargado. */
  suggestions: string[];
  showSuggestions: boolean;
  isProcessing: boolean;
  /** `false` deshabilita la búsqueda (p. ej. sin archivo cargado). */
  canSearch: boolean;
  onSearch: () => void;
  onSelectSuggestion: (fileNumber: string) => void;
  onFocus: () => void;
  wrapperRef: RefObject<HTMLDivElement>;
}

interface ServiceOrderFileFieldProps {
  draft: ServiceOrderDraft;
  lookup?: ServiceOrderFileLookup;
}

export function ServiceOrderFileField({ draft, lookup }: ServiceOrderFileFieldProps) {
  const { orderData } = draft;

  return (
    <div
      ref={lookup?.wrapperRef}
      className="relative min-[480px]:col-span-2 sm:col-span-2 lg:col-span-1"
    >
      <Label htmlFor="file">File:*</Label>
      <div className="flex items-center gap-1 mt-1">
        <Input
          id="file"
          value={orderData.file}
          onChange={e => {
            draft.handleInputChange('file', e.target.value);
            lookup?.onFocus();
          }}
          onFocus={lookup?.onFocus}
          className={cn("rounded-md ring-2 ring-[hsl(var(--flow-ring))] shadow-[0_0_0_3px_hsl(var(--flow)/0.1)]", orderData.file && "!border-[hsl(var(--flow))]")}
          autoComplete="off"
        />
        {lookup && (
          <Button
            type="button"
            onClick={lookup.onSearch}
            size="icon"
            variant="flow"
            className="shrink-0"
            aria-label="Buscar file en el Excel"
            disabled={!lookup.canSearch || lookup.isProcessing}
          >
            {lookup.isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          </Button>
        )}
      </div>
      {lookup && lookup.showSuggestions && lookup.suggestions.length > 0 && (
        <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-md border bg-popover text-popover-foreground shadow-md">
          {lookup.suggestions.map(f => (
            <button
              type="button"
              key={f}
              onClick={() => lookup.onSelectSuggestion(f)}
              className="block w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground"
            >
              {f}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
