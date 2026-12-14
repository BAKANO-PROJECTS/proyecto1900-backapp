import { Response } from "express";
import axios from "axios";

export class ErrorHandler {
  private slackWebhookUrl: string;

  constructor(slackWebhookUrl: string) {
    this.slackWebhookUrl = slackWebhookUrl;
  }

  handleHttpError(res: Response, message: string, status: number, error: any) {
    console.error(`[${status}] ${message}`, status >= 500 ? error.stack || error : "");

    if (this.slackWebhookUrl && status >= 500) {
      this.notifySlack(message, status, error).catch(() => {});
    }

    // Un 5xx nunca muestra el detalle interno al cliente; los 4xx sí llevan el
    // error de cada campo para pintarlo en el formulario.
    if (status >= 500 && error?.name !== "CustomError") {
      res.status(status).json({ message: "Tuvimos un problema interno. Intenta de nuevo en un momento." });
      return;
    }
    res.status(status).json(error.details ? { message, details: error.details } : { message });
  }

  private async notifySlack(message: string, status: number, error: any) {
    await axios.post(this.slackWebhookUrl, {
      text: `:rotating_light: *Error ${status}*\n>${message}\n\`\`\`${JSON.stringify(error.details || error.stack || "", null, 2)}\`\`\``,
    });
  }
}
