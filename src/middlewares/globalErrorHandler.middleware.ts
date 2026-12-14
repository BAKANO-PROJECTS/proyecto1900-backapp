import { Request, Response, NextFunction } from "express";
import { ErrorHandler } from "../errors/errorHandler.error";
import { env } from "../config/env";

export function globalErrorHandler(error: any, _req: Request, res: Response, _next: NextFunction) {
  const handler = new ErrorHandler(env.SLACK_ERROR_WEBHOOK);

  // Índice único de Mongo: es un 409 del cliente, no un 500 nuestro.
  if (error?.code === 11000) {
    const duplicatedField = Object.keys(error.keyValue || {})[0] || "campo";
    // Sin eco del valor: podría ser un índice ciego o un dato personal.
    res.status(409).json({ message: `Ya existe un registro con ese ${duplicatedField}` });
    return;
  }

  if (error?.message === "Not allowed by CORS") {
    res.status(403).json({ message: "Origen no permitido por CORS" });
    return;
  }

  if (error?.name === "MulterError") {
    const message = error.code === "LIMIT_FILE_SIZE" ? "El archivo pesa más de lo permitido" : "Archivo no válido";
    res.status(400).json({ message });
    return;
  }

  // Mongoose: un id mal formado es un 404, no un 500.
  if (error?.name === "CastError") {
    res.status(404).json({ message: "No encontrado" });
    return;
  }

  const status = error.status || error.statusCode || 500;
  const message = error.message || "Internal Server Error";

  handler.handleHttpError(res, message, status, error);
}
