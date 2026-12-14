# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- **Dev server:** `npm run dev` (ts-node-dev con auto-restart, puerto 8100)
- **Build:** `npm run build` (tsc → `dist/`)
- **Start prod:** `npm run start`
- **Format:** `npm run format` (Prettier)
- **Seed admin:** `npm run seed:admin`
- **No hay linter ni tests, pero todo se prueba:** `npm run build` sin errores, el servidor arrancado y cada
  endpoint que tocaste llamado con `curl` (caso feliz, error de validación, sin token y con token), además de
  `/api/health` con `"db":"connected"`. Nunca se reporta "listo" sin haberlo visto responder.

## Reglas duras

- **Ningún archivo pasa de 300 líneas** (`.ts`, `.js`). Si llega, se refactoriza en el mismo cambio: lógica de
  negocio a `services/`, validaciones a helpers, rutas por recurso. Este chequeo debe salir vacío:
  `find src api -type f \( -name '*.ts' -o -name '*.js' \) | xargs wc -l | awk '$1>300 && $2!="total"'`

## Tech Stack

- Express 5 + TypeScript (CommonJS, target ES2024)
- MongoDB via Mongoose (`DB_URI`)
- JWT Bearer (`JWT_SECRET`, 30 días)
- Resend para correo (opcional: sin key no envía)
- Vercel: `api/index.ts` es la función; `vercel.json` reescribe todo a `/api`

## Architecture

### Request Flow

`Express app → CORS → JSON parser (50mb) → /api router → handlers → globalErrorHandler`

### Layered Structure

- **Routes** (`src/routes/`) — definen endpoints, aplican `authMiddleware`, delegan al controller
- **Controllers** (`src/controllers/`) — parsean req, llaman al service, responden. Sin lógica de negocio.
- **Services** (`src/services/`) — lógica de negocio y APIs externas. Lanzan `CustomError`.
- **Models** (`src/models/`) — schemas Mongoose

### Key Patterns

- **Env:** solo `src/config/env.ts` lee `process.env`. No lo leas en otro archivo.
- **El `.env` de este backapp es la fuente de verdad** del `DB_URI` y de todas las credenciales, en local y en
  producción. No inventes ni cambies el `DB_URI`. A Vercel se suben desde este `.env` (con la skill
  constructor-web-bakano: `scripts/subir-env-vercel.sh .`) y luego `vercel --prod --yes`; verifica que
  `/api/health` responda `"db":"connected"`.
- **Errores:** `throw new CustomError("Mensaje en español", 404)`; `globalErrorHandler` responde `{ message }` y avisa a Slack en 5xx.
- **Auth:** `authMiddleware` verifica el Bearer y deja `req.user` (`AuthRequest`). Gates de rol van después (`adminMiddleware`).
- **Respuestas:** cuerpo desnudo (`res.json(item)`), paginación `{ items, total, page, pages }`, login `{ token, user }`.
- **Mongo serverless:** `dbConnect()` cachea la promesa; nunca `process.exit` en Vercel.

## Convenciones

- Comillas dobles, punto y coma, 2 espacios. Prettier lo aplica.
- Exports nombrados. La única excepción son los routers (`export default router`).
- Archivos camelCase + sufijo con punto: `product.controller.ts`, `product.routes.ts`, `product.service.ts`, `product.model.ts`, `auth.middleware.ts`.
- Controllers se importan como namespace: `import * as productController from "../controllers/product.controller"`.
- Identificadores genéricos en inglés; dominio, comentarios, mensajes y commits en español.
- Comentarios explican el porqué, no el qué.
