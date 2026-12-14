import { Request, Response, NextFunction } from "express";
import { CustomError } from "../errors/customError.error";
import * as raffleService from "../services/raffle.service";
import * as orderAdminService from "../services/orderAdmin.service";
import * as reportService from "../services/adminReport.service";
import * as drawService from "../services/draw.service";
import { uploadBuffer } from "../services/cloudinary.service";

type Handler = (req: Request) => Promise<unknown>;

/** Envuelve un handler: responde su resultado o pasa el error al globalErrorHandler. */
function handle(fn: Handler, status = 200) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await fn(req);
      if (result === undefined) res.status(204).end();
      else res.status(status).json(result);
    } catch (error) {
      next(error);
    }
  };
}

const id = (req: Request) => String(req.params.id);

export const stats = handle(() => reportService.stats());

export const listRaffles = handle(() => raffleService.listAdmin());
export const createRaffle = handle((req) => raffleService.create(req.body), 201);
export const updateRaffle = handle((req) => raffleService.update(id(req), req.body));
export const removeRaffle = handle(async (req) => {
  await raffleService.remove(id(req));
});
export const addImage = handle(async (req) => {
  await raffleService.findRaffleOr404(id(req));
  if (!req.file?.mimetype.startsWith("image/")) throw new CustomError("Sube una imagen", 400);
  const { url } = await uploadBuffer(req.file.buffer, "proyecto1900/premios");
  return raffleService.addImage(id(req), url);
});
export const removeImage = handle((req) => raffleService.removeImage(id(req), String(req.body?.url ?? "")));
export const listTickets = handle((req) => reportService.listTickets(id(req), req.query));
export const draw = handle((req) => drawService.draw(id(req), req.body?.prize));

export const listOrders = handle((req) => orderAdminService.list(req.query));
export const receiptUrl = handle((req) => orderAdminService.receiptUrl(id(req)));
export const approveOrder = handle((req) => orderAdminService.approve(id(req)));
export const rejectOrder = handle((req) => orderAdminService.reject(id(req), req.body?.reason));
export const manualOrder = handle((req) => orderAdminService.manual(req.body), 201);

export const listBuyers = handle((req) => reportService.listBuyers(req.query));
