"use client";

import * as React from "react";
import {
  Eye,
  FileSpreadsheet,
  FilePenLine,
  Loader2,
  Printer,
  Receipt,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { StoredServiceOrder } from "@/lib/serviceOrderStorage";

type ActionKey = "preview" | "edit" | "liquidation" | "download" | "print" | "delete";

/**
 * Color semántico de cada acción. Los tints usan alpha para que funcionen
 * igual en tema claro y oscuro, y nunca modifican el color del icono.
 */
const TONES: Record<ActionKey, string> = {
  preview: "text-primary border-primary/50 hover:bg-primary/10",
  edit: "text-indigo-600 dark:text-indigo-400 border-indigo-600/50 hover:bg-indigo-500/15",
  liquidation: "text-cyan-600 dark:text-cyan-400 border-cyan-500/50 hover:bg-cyan-500/15",
  download: "text-green-600 dark:text-green-400 border-green-600/50 hover:bg-green-500/15",
  print: "text-red-600 dark:text-red-400 border-red-600/50 hover:bg-red-500/15",
  delete: "text-destructive border-destructive/50 hover:bg-destructive/10",
};

const SIZES = {
  sm: { button: "h-9 w-9", icon: "h-4 w-4" },
  md: { button: "h-10 w-10", icon: "h-5 w-5" },
} as const;

export interface ServiceOrderActionsProps {
  order: StoredServiceOrder;
  size?: keyof typeof SIZES;
  /** Acciones secundarias sin color semántico (filas hijas en móvil). */
  subtle?: boolean;
  /** Fuerza un área táctil mínima de 44×44 px (solo móvil). */
  touchTarget?: boolean;
  /** Tooltips en lugar del atributo title (tabla de escritorio). */
  withTooltips?: boolean;
  isAdmin: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canAccessLiquidation?: boolean;
  downloadingId?: string | null;
  printingId?: string | null;
  onPreview: (order: StoredServiceOrder) => void;
  onEdit: (order: StoredServiceOrder) => void;
  onDownload: (order: StoredServiceOrder) => void;
  onPrint: (order: StoredServiceOrder) => void;
  onDelete: (order: StoredServiceOrder) => void;
  onViewLiquidation?: (fileNumber: string) => void;
  className?: string;
}

interface ActionIconProps {
  action: ActionKey;
  label: string;
  iconClass: string;
  buttonClass: string;
  tone?: string;
  withTooltips: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function ActionIcon({
  action,
  label,
  iconClass,
  buttonClass,
  tone,
  withTooltips,
  disabled,
  onClick,
  children,
}: ActionIconProps) {
  const button = (
    <Button
      variant="outlineIcon"
      size="icon"
      aria-label={label}
      title={withTooltips ? undefined : label}
      data-action={action}
      onClick={onClick}
      disabled={disabled}
      className={cn(buttonClass, "shrink-0", tone)}
    >
      {React.isValidElement(children)
        ? React.cloneElement(children as React.ReactElement<{ className?: string }>, {
            className: cn(iconClass, (children.props as { className?: string }).className),
          })
        : children}
    </Button>
  );

  if (!withTooltips) return button;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function ServiceOrderActions({
  order,
  size = "sm",
  subtle = false,
  touchTarget = false,
  withTooltips = false,
  isAdmin,
  canEdit,
  canDelete,
  canAccessLiquidation = true,
  downloadingId,
  printingId,
  onPreview,
  onEdit,
  onDownload,
  onPrint,
  onDelete,
  onViewLiquidation,
  className,
}: ServiceOrderActionsProps) {
  const buttonClass = cn(SIZES[size].button, touchTarget && "touch-target");
  const iconClass = SIZES[size].icon;
  const isDeleted = order.status === "eliminado" || order.status === "cancelado";
  const showLiquidation =
    canAccessLiquidation && order.hasLiquidation && !!order.data?.file;
  const toneFor = (action: ActionKey) =>
    subtle && (action === "preview" || action === "edit" || action === "download")
      ? undefined
      : TONES[action];

  return (
    <div
      className={cn(
        "flex flex-nowrap items-center gap-1 whitespace-nowrap",
        className
      )}
    >
      <ActionIcon
        action="preview"
        label="Vista previa"
        iconClass={iconClass}
        buttonClass={buttonClass}
        tone={toneFor("preview")}
        withTooltips={withTooltips}
        onClick={() => onPreview(order)}
      >
        <Eye />
      </ActionIcon>

      <ActionIcon
        action="edit"
        label="Editar"
        iconClass={iconClass}
        buttonClass={buttonClass}
        tone={toneFor("edit")}
        withTooltips={withTooltips}
        disabled={!canEdit || isDeleted}
        onClick={() => onEdit(order)}
      >
        <FilePenLine />
      </ActionIcon>

      {showLiquidation && (
        <ActionIcon
          action="liquidation"
          label="Ver liquidación"
          iconClass={iconClass}
          buttonClass={buttonClass}
          tone={toneFor("liquidation")}
          withTooltips={withTooltips}
          onClick={() => onViewLiquidation?.(order.data.file!)}
        >
          <Receipt />
        </ActionIcon>
      )}

      <ActionIcon
        action="download"
        label="Descargar Excel"
        iconClass={iconClass}
        buttonClass={buttonClass}
        tone={toneFor("download")}
        withTooltips={withTooltips}
        disabled={downloadingId === order.id || isDeleted}
        onClick={() => onDownload(order)}
      >
        {downloadingId === order.id ? (
          <Loader2 className="animate-spin" />
        ) : (
          <FileSpreadsheet />
        )}
      </ActionIcon>

      {isAdmin && (
        <ActionIcon
          action="print"
          label="Imprimir PDF"
          iconClass={iconClass}
          buttonClass={buttonClass}
          tone={toneFor("print")}
          withTooltips={withTooltips}
          disabled={printingId === order.id || isDeleted}
          onClick={() => onPrint(order)}
        >
          {printingId === order.id ? (
            <Loader2 className="animate-spin" />
          ) : (
            <Printer />
          )}
        </ActionIcon>
      )}

      {!isDeleted && (
        <ActionIcon
          action="delete"
          label="Eliminar"
          iconClass={iconClass}
          buttonClass={buttonClass}
          tone={toneFor("delete")}
          withTooltips={withTooltips}
          disabled={!canDelete}
          onClick={() => onDelete(order)}
        >
          <Trash2 />
        </ActionIcon>
      )}
    </div>
  );
}
