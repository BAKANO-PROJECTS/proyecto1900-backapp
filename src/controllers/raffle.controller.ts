import { Request, Response, NextFunction } from "express";
import * as raffleService from "../services/raffle.service";

/** GET /api/raffles/current */
export async function current(_req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await raffleService.getCurrent());
  } catch (error) {
    next(error);
  }
}

/** GET /api/raffles/:slug */
export async function bySlug(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await raffleService.getBySlug(String(req.params.slug)));
  } catch (error) {
    next(error);
  }
}
