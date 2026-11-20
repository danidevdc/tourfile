import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({
  baseDirectory: import.meta.dirname,
});

const manualFlowRestrictedImportMessage =
  "El flujo manual no debe depender de Excel ni del flujo automatizado. Usa shared/ o manual/.";

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [".next/**", "node_modules/**", "functions/**", "graphify-out/**", "next-env.d.ts"],
  },
  {
    rules: {
      // TODO: baja deuda tecnica pendiente de tipar (ver auditoria 2026-08-12).
      // Bajado a warning para poder activar el build gate sin adivinar ~140 tipos de golpe.
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    // Flujo manual de ordenes: no puede importar Excel ni el motor automatizado.
    // El formulario manual vive en src/components/service-order/manual/.
    files: ["src/components/service-order/manual/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "xlsx", message: manualFlowRestrictedImportMessage },
            { name: "exceljs", message: manualFlowRestrictedImportMessage },
            { name: "@/lib/excel-utils", message: manualFlowRestrictedImportMessage },
            { name: "@/lib/excelCellStyles", message: manualFlowRestrictedImportMessage },
            { name: "@/lib/serviceOrderProcessor", message: manualFlowRestrictedImportMessage },
            { name: "@/lib/serviceOrderGeneratorHelpers", message: manualFlowRestrictedImportMessage },
          ],
          patterns: [
            {
              group: [
                "@/components/service-order/automated",
                "@/components/service-order/automated/**",
                "../automated",
                "../automated/**",
                "../../automated",
                "../../automated/**",
              ],
              message: manualFlowRestrictedImportMessage,
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
