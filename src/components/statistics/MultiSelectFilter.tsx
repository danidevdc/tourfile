"use client";

import { useMemo, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { FilterOption } from '@/lib/statistics/types';

interface MultiSelectFilterProps {
  label: string;
  icon: React.ReactNode;
  options: FilterOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  searchPlaceholder?: string;
}

export function MultiSelectFilter({
  label,
  icon,
  options,
  selected,
  onChange,
  placeholder,
  searchPlaceholder,
}: MultiSelectFilterProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedOptions = useMemo(
    () => options.filter((option) => selectedSet.has(option.value)),
    [options, selectedSet],
  );
  const filteredOptions = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('es');
    if (!term) return options;
    return options.filter((option) => (
      option.label.toLocaleLowerCase('es').includes(term)
      || option.value.toLocaleLowerCase('es').includes(term)
    ));
  }, [options, search]);

  const triggerLabel = selectedOptions.length === 0
    ? placeholder
    : selectedOptions.length === 1
      ? selectedOptions[0].label
      : `${selectedOptions.length} seleccionados`;
  const allSelected = options.length > 0 && options.every((option) => selectedSet.has(option.value));

  const toggle = (value: string) => {
    onChange(
      selectedSet.has(value)
        ? selected.filter((item) => item !== value)
        : [...selected, value],
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn(
            'h-10 w-full min-w-0 justify-between gap-2 rounded-lg border-field-border bg-background px-3 text-left text-sm font-normal',
            selectedOptions.length > 0 && 'border-primary/50 bg-primary/5',
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn('shrink-0 text-muted-foreground', selectedOptions.length > 0 && 'text-primary')}>
              {icon}
            </span>
            <span className="truncate">{triggerLabel}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {selectedOptions.length > 0 && (
              <Badge variant="secondary" className="h-5 min-w-5 justify-center px-1 font-mono text-[10px]">
                {selectedOptions.length}
              </Badge>
            )}
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(calc(100vw-2rem),22rem)] p-0"
      >
        <div className="border-b px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Filtrar por {label.toLocaleLowerCase('es')}</p>
            <button
              type="button"
              onClick={() => onChange(allSelected ? [] : options.map((option) => option.value))}
              className="text-[11px] font-medium text-primary hover:underline"
            >
              {allSelected ? 'Limpiar' : 'Seleccionar todo'}
            </button>
          </div>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={searchPlaceholder ?? 'Buscar...'}
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="max-h-64 overflow-y-auto p-1">
          {filteredOptions.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
              Sin resultados.
            </p>
          ) : (
            filteredOptions.map((option) => {
              const checked = selectedSet.has(option.value);
              return (
                <div
                  key={option.value}
                  role="button"
                  tabIndex={0}
                  onClick={() => toggle(option.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      toggle(option.value);
                    }
                  }}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    checked && 'bg-primary/5',
                  )}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggle(option.value)}
                    onClick={(event) => event.stopPropagation()}
                    aria-label={option.label}
                  />
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                    {option.count}
                  </span>
                  {checked && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t px-3 py-2">
          <span className="text-[11px] text-muted-foreground">
            {options.length} opciones
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => onChange([])}
            disabled={selected.length === 0}
          >
            Limpiar
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
