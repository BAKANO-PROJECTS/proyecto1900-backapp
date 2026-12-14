import { Request, Response, NextFunction } from "express";

/**
 * Límite por IP en memoria.
 * shortcut: en Vercel cada instancia tiene su propio contador, así que el límite
 * real es "por instancia"; si hay abuso sostenido, mover el contador a Mongo o Upstash.
 */
export function rateLimit(max: number, windowMs: number, message: string) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const ip = String(req.headers["x-forwarded-for"] ?? req.ip ?? "").split(",")[0].trim();
    const entry = hits.get(ip);
    if (!entry || entry.reset < now) {
      hits.set(ip, { count: 1, reset: now + windowMs });
      if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
      return next();
    }
    entry.count++;
    if (entry.count > max) {
      res.setHeader("Retry-After", Math.ceil((entry.reset - now) / 1000));
      res.status(429).json({ message });
      return;
    }
    next();
  };
}
