
"use client"

import * as React from "react"
import { Check, ChevronDown } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { ScrollArea } from "./scroll-area"

export interface ComboboxOption {
    value: string;
    label: string;
    key?: string; // Add optional key property
}

interface ComboboxProps {
    options: ComboboxOption[];
    value: string;
    onSelect: (value: string) => void;
    placeholder?: string;
    notFoundMessage?: string;
    className?: string;
    triggerClassName?: string;
    disabled?: boolean;
    'aria-label'?: string;
    renderSelectedValue?: (label: string) => React.ReactNode;
    /** Permite renderizar cada opción con formato propio (ej. tags de color). */
    renderOption?: (option: ComboboxOption) => React.ReactNode;
    /** Conserva mayúsculas/minúsculas del valor seleccionado (por defecto lo pasa a MAYÚSCULAS). */
    preserveCase?: boolean;
    /** Clases extra para la lista desplazable de opciones. */
    listClassName?: string;
}


/**
 * Elimina opciones repetidas por `value` (los datos maestros pueden tener
 * nombres repetidos: p. ej. un bus "SIN BUS" además de la entrada manual).
 * Dos opciones con la misma `value` son indistinguibles al guardar, así que
 * se conserva solo la primera. Las opciones con `key` propia no se mezclan.
 */
export function dedupeComboboxOptions(options: ComboboxOption[]): ComboboxOption[] {
  const seen = new Set<string>()
  return options.filter((option) => {
    const id = option.key || option.value.trim().toUpperCase()
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

export function Combobox({ options, value, onSelect, placeholder, notFoundMessage, className, triggerClassName, disabled = false, 'aria-label': ariaLabel, renderSelectedValue, renderOption, preserveCase = false, listClassName }: ComboboxProps) {
  const [open, setOpen] = React.useState(false)

  // Si no hay una opción cuyo value coincida exactamente (ej. la lista de
  // opciones cambió, o el valor guardado difiere sutilmente por espacios/
  // caracteres), no dejar el trigger en blanco — mostrar el valor tal cual.
  const selectedLabel = options.find((option) => option.value.toUpperCase() === value.toUpperCase())?.label ?? value;

  return (
    <Popover open={open} onOpenChange={(newState) => !disabled && setOpen(newState)} modal={true}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          className={cn("w-full justify-between font-normal dark:hover:text-foreground dark:hover:bg-slate-800/90 dark:hover:border-slate-500", !value && "text-muted-foreground", className, triggerClassName)}
          disabled={disabled}
        >
          <span className="truncate">
            {value ? (renderSelectedValue ? renderSelectedValue(selectedLabel) : selectedLabel) : placeholder || "Select option..."}
          </span>
          <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent 
        className="w-full min-w-[var(--radix-popover-trigger-width)] p-0" 
        side="bottom" 
        align="start" 
        sideOffset={5}
      >
        <Command>
          <CommandInput placeholder={placeholder || "Search..."} />
          <CommandList>
            <ScrollArea 
                className={cn("max-h-[250px] overflow-y-auto", listClassName)}
                onWheel={(e) => e.stopPropagation()}
            >
              <CommandEmpty>{notFoundMessage || "No option found."}</CommandEmpty>
              <CommandGroup>
                {options.map((option, index) => (
                  <CommandItem
                    key={option.key || `${option.value}-${index}`}
                    value={option.value}
                    onSelect={(currentValue) => {
                      const nextValue = preserveCase ? currentValue : currentValue.toUpperCase()
                      onSelect(nextValue.toUpperCase() === value.toUpperCase() ? "" : nextValue)
                      setOpen(false)
                    }}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        value.toUpperCase() === option.value.toUpperCase() ? "opacity-100" : "opacity-0"
                      )}
                    />
                    {renderOption ? renderOption(option) : option.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </ScrollArea>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
