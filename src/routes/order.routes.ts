import { Router } from "express";
import * as orderController from "../controllers/order.controller";
import { rateLimit } from "../middlewares/rateLimit.middleware";
import { receiptUpload } from "../middlewares/upload.middleware";

const router = Router();

const createLimit = rateLimit(10, 60_000, "Demasiados intentos. Espera un minuto e intenta de nuevo.");
const readLimit = rateLimit(60, 60_000, "Demasiadas consultas. Espera un minuto.");

router.post("/", createLimit, orderController.create);
router.post("/confirm", readLimit, orderController.confirm);
router.get("/:code", readLimit, orderController.show);
router.post("/:code/receipt", createLimit, receiptUpload.single("receipt"), orderController.receipt);

export default router;
