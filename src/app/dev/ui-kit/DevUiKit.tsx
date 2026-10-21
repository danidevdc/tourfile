"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ServiceOrderActions } from "@/components/service-order/ServiceOrderActions";
import type { StoredServiceOrder } from "@/lib/serviceOrderStorage";

const mockOrder = {
  id: "dev-order-1",
  orderName: "CTFI110489",
  status: "creado",
  createdBy: "Dev",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  hasLiquidation: true,
  data: { file: "CTA-001" },
} as unknown as StoredServiceOrder;

const noop = () => {};

export function DevUiKit() {
  return (
    <TooltipProvider>
      <main className="min-h-screen bg-background p-6 sm:p-10 space-y-8">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold text-foreground">UI kit (solo desarrollo)</h1>
          <p className="text-sm text-muted-foreground">
            Arnés de verificación visual. No accesible en producción.
          </p>
        </header>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Acciones de orden — tabla
          </h2>
          <div
            data-testid="order-actions-table"
            className="inline-flex rounded-lg border border-border bg-card p-3"
          >
            <ServiceOrderActions
              order={mockOrder}
              size="sm"
              withTooltips
              isAdmin
              canEdit
              canDelete
              downloadingId={null}
              printingId={null}
              onPreview={noop}
              onEdit={noop}
              onDownload={noop}
              onPrint={noop}
              onViewLiquidation={noop}
              onDelete={noop}
            />
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Acciones de orden — móvil
          </h2>
          <div
            data-testid="order-actions-mobile"
            className="inline-flex rounded-lg border border-border bg-card p-3"
          >
            <ServiceOrderActions
              order={mockOrder}
              size="md"
              touchTarget
              isAdmin
              canEdit
              canDelete
              downloadingId={null}
              printingId={null}
              onPreview={noop}
              onEdit={noop}
              onDownload={noop}
              onPrint={noop}
              onViewLiquidation={noop}
              onDelete={noop}
            />
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Botón outline con color propio
          </h2>
          <Button
            variant="outline"
            data-testid="outline-danger"
            className="gap-2 border-red-200 text-red-700 hover:bg-red-500/15 dark:border-red-800 dark:text-red-400"
          >
            Ver Eliminadas
          </Button>
        </section>

        <section className="space-y-3 max-w-sm">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Campo de texto
          </h2>
          <Input data-testid="field" placeholder="Buscar por file, orden o responsable..." />
        </section>
      </main>
    </TooltipProvider>
  );
}
