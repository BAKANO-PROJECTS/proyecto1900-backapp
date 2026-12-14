import { Router } from "express";
import * as adminController from "../controllers/admin.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { adminMiddleware } from "../middlewares/admin.middleware";
import { uploadMiddleware } from "../middlewares/upload.middleware";

const router = Router();

router.use(authMiddleware, adminMiddleware);

router.get("/stats", adminController.stats);

router.get("/raffles", adminController.listRaffles);
router.post("/raffles", adminController.createRaffle);
router.put("/raffles/:id", adminController.updateRaffle);
router.delete("/raffles/:id", adminController.removeRaffle);
router.post("/raffles/:id/images", uploadMiddleware.single("image"), adminController.addImage);
router.delete("/raffles/:id/images", adminController.removeImage);
router.get("/raffles/:id/tickets", adminController.listTickets);
router.post("/raffles/:id/draw", adminController.draw);

router.get("/orders", adminController.listOrders);
router.post("/orders/manual", adminController.manualOrder);
router.get("/orders/:id/receipt", adminController.receiptUrl);
router.post("/orders/:id/approve", adminController.approveOrder);
router.post("/orders/:id/reject", adminController.rejectOrder);

router.get("/buyers", adminController.listBuyers);

export default router;
