## 📝 Descripción

<!-- Qué cambia y por qué. Si toca un flujo compartido, dilo explícitamente. -->

## 🎯 Motivación y contexto

<!-- Issue, bug o necesidad de negocio. -->

## 🔧 Tipo de cambio

- [ ] 🐛 Bug fix
- [ ] ✨ Nueva funcionalidad
- [ ] ⚡ Mejora
- [ ] 🔨 Refactor
- [ ] 📚 Documentación
- [ ] ⚠️ Breaking change

---

## 🧭 Flujos afectados

Marca **todos** los flujos que este PR puede alterar. Si tocas un componente compartido, marca más de uno.

- [ ] Órdenes de Servicio — **manual** ("Nueva orden")
- [ ] Órdenes de Servicio — **automatizada** ("Generar orden automatizada")
- [ ] Generador de reportes / **Cajas Chicas**
- [ ] **Liquidación de Guías**
- [ ] **Timeline**
- [ ] **Estadísticas**
- [ ] **Monitor de vuelos** / Buscador de vuelos
- [ ] **Administración / permisos**
- [ ] Solo documentación / tooling (sin impacto funcional)

### Detalle del cambio por flujo

<!-- Ej.: "Manual: se mantiene sin Excel. Automatizada: sin cambios." -->

| Flujo | Qué cambia | Cómo se verificó |
| --- | --- | --- |
|  |  |  |

---

## ✅ Tests por flujo

- [ ] Tests de **manual**: `manualOrderForm.contract.test.tsx` / `serviceOrderGeneratorSheet.manual.test.tsx` / `serviceOrderDraftValidation.test.ts`
- [ ] Tests de **automatizada**: `automatedOrderForm.contract.test.tsx` / `serviceOrderGeneratorSheet.manual.test.tsx` (modo automatizado) / `serviceOrderProcessor.test.ts`
- [ ] Tests de **cajas chicas**: `report-generator.test.ts` / `reportService.test.ts` / `ruleService.test.ts`
- [ ] Tests de **liquidación**: `guideLiquidationService.test.ts` / `guideLiquidationCriteriaService.test.ts`
- [ ] Tests de **timeline**: `orderTimeline.test.ts` / `liveTimeline.test.tsx`
- [ ] Tests de **estadísticas**: `stats*.test.ts`
- [ ] Tests de **vuelos**: `flightMonitorParsing.test.ts`
- [ ] Tests de **admin/permisos**: `appConfigService.test.ts` / `validators.test.ts`
- [ ] No aplica (solo docs/tooling)

## ✅ Verificación técnica

- [ ] `npm.cmd run typecheck` sin errores
- [ ] `npm.cmd run lint` sin errores nuevos (warnings preexistentes permitidos)
- [ ] `npm.cmd run test:unit` en verde
- [ ] `npm.cmd run build` si no hay dev server levantado
- [ ] Prueba visual en **claro y oscuro** si cambió UI
- [ ] Probado en móvil/desktop si cambió layout

## 🗄️ Datos y Firestore

- [ ] Este PR **no** toca `firestore.rules`, esquema, índices, migraciones ni scripts de datos.
- [ ] Si toca datos/Firestore, tengo **aprobación explícita** del usuario y lo describo abajo.

<!-- Cambios de datos aprobados: -->

## 📚 Documentación y versión

- [ ] `CHANGELOG.md` actualizado si cambió comportamiento visible
- [ ] Versión actualizada en `package.json` si corresponde a release
- [ ] `AGENTS.md` / `docs/FLOWS.md` actualizados si cambió un flujo o invariante

## 📸 Screenshots / evidencia (si aplica)

<!-- Antes/después, claro/oscuro, móvil/desktop. -->

## 🧪 Cómo probar

1. `git checkout <rama>`
2. `npm install`
3. `npm run dev` → http://localhost:9003
4. <!-- Pasos concretos, indicando el flujo (manual o automatizada) -->

## 🔗 Issues relacionados

<!-- Closes #123 -->

## 📌 Notas adicionales

<!-- Riesgos, rollback, dependencias, seguimiento. -->
