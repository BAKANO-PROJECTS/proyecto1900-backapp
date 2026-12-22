import { IRaffle } from "../models/raffle.model";

/**
 * Mínimo de boletos por compra en la web (pedido del cliente, diciembre 2026).
 * Manda sobre lo guardado en cada sorteo: uno creado antes con mínimo 1 también
 * vende desde 5. Un sorteo puede pedir más, nunca menos.
 */
export const MIN_TICKETS_PER_ORDER = 5;

/** Límites con los que de verdad se vende: los usan la web y la validación de la compra. */
export function saleLimits(r: Pick<IRaffle, "minPerOrder" | "maxPerOrder" | "packs">) {
  const min = Math.max(r.minPerOrder, MIN_TICKETS_PER_ORDER);
  return { min, max: r.maxPerOrder, packs: r.packs.filter((p) => p >= min) };
}
