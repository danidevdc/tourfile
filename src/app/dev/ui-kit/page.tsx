import { notFound } from "next/navigation";

import { DevUiKit } from "./DevUiKit";

/**
 * Arnés visual para desarrollo. Permite renderizar las acciones de una orden
 * con datos falsos y comprobar hover/contraste en ambos temas sin necesidad
 * de autenticarse. En producción devuelve 404.
 */
export default function DevUiKitPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return <DevUiKit />;
}
