# «Agregar servicio» visible en Nueva orden + borde por flujo — Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** En «Nueva orden», mostrar la ficha de alta de servicios desplegada con un botón de texto «Agregar servicio», y pintar el modal de creación con borde celeste (manual) o verde (automatizada).

**Architecture:** El panel compartido `ServiceOrderDetailsPanel` ya recibe `isAutomatedMode`; con esa prop cambia solo la presentación (texto vs ícono). El estado inicial de la ficha se controla con un parámetro opcional nuevo del hook compartido, que solo el manual activa. El borde se aplica en el `SheetContent` del router según el modo. No se duplica ningún componente ni se toca Firestore.

**Tech Stack:** Next.js 15, React 18, Tailwind, Radix, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-20-agregar-servicio-visible-design.md`

## Global Constraints

- Flujo manual: sin Excel ni imports de `automated/`; ESLint lo bloquea.
- Flujo automatizado: **sin cambios de comportamiento** (ícono «+», ficha plegada, tooltip).
- Textos exactos: «Agregar servicio», «Guías / Choferes», «Añadir» (sin cambios).
- Colores: manual `border-sky-400` / `dark:border-sky-500`; automatizada `border-emerald-500` / `dark:border-emerald-400`; borde 2 px.
- Este directorio **no es un repo git**: no hay pasos de commit.
- Versión propuesta: 3.7.4 (patch). No se cambia `package.json` sin pedido de release.

## Review Focus

1. La automatizada no debe ganar el botón de texto ni abrir la ficha por defecto.
2. Tras «Añadir» en manual, la ficha debe seguir abierta y conservar la fecha (comportamiento actual).
3. El borde debe verse en claro y oscuro sin tapar el botón de cerrar.
4. El botón «Agregar servicio» debe tener nombre accesible (texto visible, no solo tooltip).
5. Los tests existentes de ambos flujos deben seguir verdes.

---

### Task 1: Botones con texto y ficha abierta por defecto (solo manual)

**Files:**
- Modify: `src/components/service-order/shared/useServiceOrderDraft.ts:57-90,117`
- Modify: `src/components/service-order/manual/ManualOrderForm.tsx:41-52`
- Modify: `src/components/service-order/shared/ServiceOrderDetailsPanel.tsx:52-82`
- Test: `src/__tests__/unit/manualOrderForm.contract.test.tsx`
- Test: `src/__tests__/unit/automatedOrderForm.contract.test.tsx`

**Interfaces:**
- Consumes: `isAutomatedMode` (ya existe en `ServiceOrderDetailsPanelProps`).
- Produces: `useServiceOrderDraft` acepta `initialAddServiceOpen?: boolean` (default `false`); no cambia ningún otro nombre.

- [ ] **Step 1: Escribir los tests que fallan**

En `manualOrderForm.contract.test.tsx`, dentro del `describe` del flujo manual:

```tsx
it('muestra «Agregar servicio» y la ficha de alta ya desplegada', () => {
  render(<ManualSheetHarness initial={emptyManualOrder} />);

  expect(screen.getByRole('button', { name: 'Agregar servicio' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Guías / Choferes' })).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Añadir$/i })).toBeTruthy();
  expect(screen.getByPlaceholderText('HH:mm')).toBeTruthy();
});
```

En `automatedOrderForm.contract.test.tsx`, dentro del `describe` del flujo automatizado:

```tsx
it('conserva la ficha de alta plegada y sin botones de texto', () => {
  render(<AutomatedSheetHarness />);

  expect(screen.queryByRole('button', { name: 'Agregar servicio' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Guías / Choferes' })).toBeNull();
  expect(screen.queryByRole('button', { name: /^Añadir$/i })).toBeNull();
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npx vitest run src/__tests__/unit/manualOrderForm.contract.test.tsx src/__tests__/unit/automatedOrderForm.contract.test.tsx`
Expected: FAIL — no existe «Agregar servicio» y en manual no existe el botón «Añadir» al abrir.

- [ ] **Step 3: Implementar**

En `useServiceOrderDraft.ts`:

```ts
/** Abre la ficha de alta de servicios al montar (solo flujo manual). */
initialAddServiceOpen?: boolean;
```

Añadirlo al destructuring con default `false` y usarlo en el estado:

```ts
const [isAddServiceOpen, setIsAddServiceOpen] = useState(initialAddServiceOpen);
```

En `ManualOrderForm.tsx`, pasar `initialAddServiceOpen: true` dentro de `useServiceOrderDraft({ ... })`.

En `ServiceOrderDetailsPanel.tsx`, para ambos botones:

- `size={isAutomatedMode ? 'icon' : 'default'}`;
- en manual, ícono con `mr-2` y texto visible (`Guías / Choferes`, `Agregar servicio`); en automatizado, solo ícono como hoy;
- conservar los `Tooltip` y el `onClick` de plegar/desplegar.

- [ ] **Step 4: Correr los tests y verificar que pasan**

Run: `npx vitest run src/__tests__/unit/manualOrderForm.contract.test.tsx src/__tests__/unit/automatedOrderForm.contract.test.tsx`
Expected: PASS.

---

### Task 2: Borde celeste (manual) / verde (automatizada)

**Files:**
- Modify: `src/components/service-order/ServiceOrderGeneratorSheet.tsx:56`
- Test: `src/__tests__/unit/manualOrderForm.contract.test.tsx`
- Test: `src/__tests__/unit/automatedOrderForm.contract.test.tsx`

**Interfaces:**
- Consumes: `isAutomatedMode` (prop existente del router).
- Produces: ninguna API nueva.

- [ ] **Step 1: Escribir los tests que fallan**

En `manualOrderForm.contract.test.tsx`:

```tsx
it('pinta el modal manual con borde celeste', () => {
  render(<ManualSheetHarness initial={emptyManualOrder} />);

  const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
  expect(dialog.className).toContain('border-sky-400');
});
```

En `automatedOrderForm.contract.test.tsx`:

```tsx
it('pinta el modal automatizado con borde verde', () => {
  render(<AutomatedSheetHarness />);

  const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
  expect(dialog.className).toContain('border-emerald-500');
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npx vitest run src/__tests__/unit/manualOrderForm.contract.test.tsx src/__tests__/unit/automatedOrderForm.contract.test.tsx`
Expected: FAIL — el `SheetContent` no tiene esas clases.

- [ ] **Step 3: Implementar**

En `ServiceOrderGeneratorSheet.tsx`, importar `cn` y cambiar el `className` del `SheetContent` a:

```tsx
className={cn(
  'w-full h-full max-h-screen flex flex-col sm:max-w-full overflow-y-auto border-2',
  isAutomatedMode
    ? 'border-emerald-500 dark:border-emerald-400'
    : 'border-sky-400 dark:border-sky-500'
)}
```

`border-2` va después de la variante `border-b` para que `tailwind-merge` gane en los cuatro lados.

- [ ] **Step 4: Correr los tests y verificar que pasan**

Run: `npx vitest run src/__tests__/unit/manualOrderForm.contract.test.tsx src/__tests__/unit/automatedOrderForm.contract.test.tsx`
Expected: PASS.

---

### Task 3: Documentación, changelog y verificación completa

**Files:**
- Modify: `CHANGELOG.md` (sección `[Unreleased]`)
- Modify: `docs/FLOWS.md` (tabla «Manual vs Automatizada»)
- Modify: `docs/superpowers/specs/2026-11-20-agregar-servicio-visible-design.md` (estado: aprobado)

- [ ] **Step 1: Actualizar `CHANGELOG.md`**

Bajo `[Unreleased]`, agregar:

```markdown
### Órdenes de servicio

- «Nueva orden» muestra la ficha de alta de servicios desplegada y un botón «Agregar servicio» con texto; el modal manual lleva borde celeste y el automatizado borde verde para distinguirlos de un vistazo.
```

- [ ] **Step 2: Actualizar `docs/FLOWS.md`**

En la tabla «Manual vs Automatizada», agregar la fila:

```markdown
| **Color del modal** | Borde celeste (`sky-400`) | Borde verde (`emerald-500`) |
```

- [ ] **Step 3: Verificación completa**

Run: `npm.cmd run typecheck` → sin errores.
Run: `npm.cmd run lint` → sin errores nuevos.
Run: `npm.cmd run test:unit` → todo en verde.

- [ ] **Step 4: Evidencia visual del después**

Con el dev server en `http://localhost:9003`:

1. Abrir «Nueva orden» y capturar claro/oscuro → `test-results/after/manual-light.png`, `manual-dark.png`.
2. Abrir «Generar Orden Automatizada» y capturar claro/oscuro → `test-results/after/automated-light.png`, `automated-dark.png`.
3. Confirmar en las capturas: botón «Agregar servicio», ficha abierta, borde celeste; automatizada con ícono «+», ficha plegada y borde verde.
