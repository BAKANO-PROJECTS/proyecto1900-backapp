import { Request, Response, NextFunction } from "express";
import * as orderService from "../services/order.service";
import * as orderPaymentService from "../services/orderPayment.service";

/** POST /api/orders */
export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await orderService.createOrder(req.body));
  } catch (error) {
    next(error);
  }
}

/** POST /api/orders/confirm — { id, clientTransactionId } de Payphone */
export async function confirm(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await orderPaymentService.confirmPayphone(req.body));
  } catch (error) {
    next(error);
  }
}

/** GET /api/orders/:code?key= */
export async function show(req: Request, res: Response, next: NextFunction) {
  try {
    const order = await orderService.getOrder(String(req.params.code), String(req.query.key ?? ""));
    res.status(200).json({ order });
  } catch (error) {
    next(error);
  }
}

/** POST /api/orders/:code/receipt — multipart: receipt, key */
export async function receipt(req: Request, res: Response, next: NextFunction) {
  try {
    const order = await orderService.uploadReceipt(String(req.params.code), String(req.body?.key ?? ""), req.file);
    res.status(200).json({ order });
  } catch (error) {
    next(error);
  }
}

/** POST /api/tickets/lookup — { documentId, email } */
export async function lookup(req: Request, res: Response, next: NextFunction) {
  try {
    res.status(200).json(await orderService.lookup(req.body));
  } catch (error) {
    next(error);
  }
}
