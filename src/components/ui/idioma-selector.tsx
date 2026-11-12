"use client";

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';

import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { IdiomaBadge } from '@/components/ui/idioma-badge';
import { IDIOMA_NONE, getBuiltinIdiomaOptions } from '@/lib/idioma';
import {
  addServiceOrderIdioma,
  getIdiomaOptions,
  type IdiomaOption,
} from '@/lib/idiomaService';
import { cn } from '@/lib/utils';

const OTHER_VALUE = '__OTHER_IDIOMA__';

interface IdiomaSelectorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  triggerClassName?: string;
  disabled?: boolean;
  /** Cambia cuando el catálogo se modificó desde fuera (ej. se agregó un idioma). */
  refreshToken?: number;
  /** `warning` pinta el borde ámbar cuando el idioma detectado aún no se decidió. */
  tone?: 'valid' | 'warning';
  'aria-label'?: string;
}

export function IdiomaSelector({
  value,
  onChange,
  placeholder = 'Seleccionar idioma...',
  className,
  triggerClassName,
  disabled = false,
  refreshToken = 0,
  tone = 'valid',
  'aria-label': ariaLabel,
}: IdiomaSelectorProps) {
  const [idiomas, setIdiomas] = useState<IdiomaOption[]>(() => getBuiltinIdiomaOptions());
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherName, setOtherName] = useState('');
  const [isAdding, setIsAdding] = useState(false);

  useEffect(() => {
    let alive = true;
    getIdiomaOptions()
      .then((options) => {
        if (alive) setIdiomas(options);
      })
      .catch(() => {
        // Los 7 idiomas base ya están cargados como fallback.
      });
    return () => {
      alive = false;
    };
  }, [refreshToken]);

  const comboboxOptions = useMemo<ComboboxOption[]>(() => {
    return [
      ...idiomas.map((option) => ({
        value: option.value,
        label: option.label,
        key: option.value,
      })),
      { value: IDIOMA_NONE, label: '— (Sin idioma)', key: '__none__' },
      { value: OTHER_VALUE, label: 'Otro idioma…', key: '__other__' },
    ];
  }, [idiomas]);

  const handleSelect = (selected: string) => {
    if (selected === OTHER_VALUE) {
      setOtherName('');
      setOtherOpen(true);
      return;
    }
    onChange(selected === '' ? IDIOMA_NONE : selected);
  };

  const handleAddOther = async () => {
    const name = otherName.trim();
    if (!name || isAdding) return;

    setIsAdding(true);
    try {
      const saved = await addServiceOrderIdioma(name);
      const refreshed = await getIdiomaOptions();
      setIdiomas(refreshed);
      onChange(saved);
      setOtherOpen(false);
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <>
      <Combobox
        options={comboboxOptions}
        value={value}
        onSelect={handleSelect}
        placeholder={placeholder}
        className={cn('justify-between', className)}
        triggerClassName={cn(
          value && tone === 'warning' && 'border-amber-500 bg-amber-50 font-medium dark:bg-amber-950/20 dark:border-amber-600',
          value && tone === 'valid' && 'border-green-500 bg-green-50 font-medium dark:bg-emerald-950/20 dark:border-emerald-600',
          triggerClassName
        )}
        disabled={disabled}
        aria-label={ariaLabel || 'Idioma'}
        preserveCase
        listClassName="max-h-[360px]"
        renderOption={(option) => {
          if (option.value === OTHER_VALUE) {
            return <span className="font-medium text-blue-600 dark:text-blue-400">{option.label}</span>;
          }
          if (option.value === IDIOMA_NONE) {
            return (
              <span className="flex items-center gap-2">
                <IdiomaBadge value={IDIOMA_NONE} />
                <span className="text-muted-foreground">(Sin idioma)</span>
              </span>
            );
          }
          return <IdiomaBadge value={option.value} />;
        }}
        renderSelectedValue={() => <IdiomaBadge value={value} />}
      />

      <Dialog open={otherOpen} onOpenChange={(open) => !isAdding && setOtherOpen(open)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Agregar idioma</DialogTitle>
            <DialogDescription>
              Escriba el idioma tal como desea que aparezca en la orden. Quedará disponible para las próximas órdenes.
            </DialogDescription>
          </DialogHeader>

          <Input
            autoFocus
            value={otherName}
            onChange={(event) => setOtherName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleAddOther();
              }
            }}
            placeholder="Ej. Portugués"
            className="mt-1"
          />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOtherOpen(false)}
              disabled={isAdding}
            >
              Cancelar
            </Button>
            <Button type="button" onClick={() => void handleAddOther()} disabled={isAdding || !otherName.trim()}>
              {isAdding && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Agregar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
