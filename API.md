# API de Proyecto 1900

Base: `/api`. Montos siempre en **centavos** (enteros). Fechas en ISO 8601. Errores: `{ message }` en español.
Admin: header `Authorization: Bearer <token>` de una cuenta `admin` (`POST /auth/login`).

## Tipos

```ts
type RaffleStatus = 'draft' | 'active' | 'closed' | 'drawn'

interface Winner {
  prize: string          // "Premio mayor"
  ticket: string         // número con ceros: "0427"
  buyerName: string      // enmascarado: "Juan P."
  city: string
  drawnAt: string
}

interface BankAccount { bank: string; type: string; number: string; holder: string; idNumber: string }

interface Raffle {
  id: string
  slug: string
  title: string
  subtitle: string
  prize: { name: string; description: string; images: string[] }
  ticketPrice: number    // centavos
  totalTickets: number
  soldTickets: number    // vendidos (pagados)
  soldPercent: number    // 0-100, entero
  minPerOrder: number    // nunca menos de 5 (src/config/sales.ts)
  maxPerOrder: number
  packs: number[]        // cantidades sugeridas, ej. [5, 10, 20]
  drawAt: string | null
  status: RaffleStatus
  rules: string          // bases del sorteo, texto plano con saltos de línea
  paymentMethods: { payphone: boolean; transfer: boolean }
  bankAccounts: BankAccount[]
  winners: Winner[]
}

type OrderStatus = 'pending' | 'review' | 'paid' | 'rejected' | 'expired'
// pending: boletos reservados esperando pago · review: comprobante subido, falta aprobar

interface OrderPublic {
  code: string           // "P19-7K3QX2", lo ve el comprador
  accessKey?: string     // solo al crearla: permite ver la orden y subir el comprobante
  status: OrderStatus
  method: 'payphone' | 'transfer' | 'manual'
  quantity: number
  total: number          // centavos
  raffle: { id: string; title: string; slug: string; drawAt: string | null }
  tickets: string[]      // números con ceros
  expiresAt: string | null   // hasta cuándo se guardan los boletos si no paga
  receiptUploaded: boolean
  rejectReason: string
  createdAt: string
}

interface BuyerInput { name: string; documentId: string; email: string; phone: string; city: string }
```

## Público

| Método | Ruta | Body / query | Respuesta |
|---|---|---|---|
| GET | `/raffles/current` | — | `Raffle` (el activo, o el último sorteado) · 404 si no hay |
| GET | `/raffles/:slug` | — | `Raffle` |
| POST | `/orders` | `{ raffleId, quantity, method: 'payphone'\|'transfer', buyer: BuyerInput, acceptTerms: true }` | 201 `{ order: OrderPublic, payphone?: PayphoneBox, transfer?: { bankAccounts, amount } }` |
| POST | `/orders/confirm` | `{ id, clientTransactionId }` (lo que Payphone manda a `/pago/respuesta`) | `{ order: OrderPublic }` |
| GET | `/orders/:code?key=<accessKey>` | — | `{ order: OrderPublic }` |
| POST | `/orders/:code/receipt` | multipart: `receipt` (imagen o PDF, 8 MB), `key` | `{ order: OrderPublic }` (pasa a `review`) |
| POST | `/tickets/lookup` | `{ documentId, email }` (deben coincidir los dos) | `{ orders: OrderPublic[] }` |

`PayphoneBox = { token, storeId, clientTransactionId, amount, amountWithoutTax, currency: 'USD', reference, email, phoneNumber, documentId }`

Validaciones de `buyer`: nombre 3-80; cédula ecuatoriana válida (10 dígitos, módulo 10) o RUC (13) o pasaporte (5-20 alfanumérico);
correo válido; celular 09XXXXXXXX o +593…; ciudad 2-60. `quantity` entre `minPerOrder` y `maxPerOrder` y no más de lo disponible.
Errores de campo: 400 `{ message, details: { campo: 'mensaje' } }`.

Límite de uso: `/orders` 10/min por IP, `/tickets/lookup` 5/min por IP → 429.

## Admin (`/admin/...`)

| Método | Ruta | Body / query | Respuesta |
|---|---|---|---|
| GET | `/admin/stats` | — | `{ raffle: Raffle\|null, soldTickets, revenue, pendingReview, pendingPayment, buyers, ordersToday, salesByDay: { date, tickets, revenue }[] }` |
| GET | `/admin/raffles` | — | `RaffleAdmin[]` (`Raffle` + `createdAt`, `reservedTickets`) |
| POST | `/admin/raffles` | `RaffleInput` | 201 `RaffleAdmin` |
| PUT | `/admin/raffles/:id` | `Partial<RaffleInput>` | `RaffleAdmin` (`totalTickets` no puede bajar de lo ya vendido/reservado) |
| DELETE | `/admin/raffles/:id` | — | 204 · 409 si ya tiene boletos |
| POST | `/admin/raffles/:id/images` | multipart `image` | `{ url }` (se agrega a `prize.images`) |
| DELETE | `/admin/raffles/:id/images` | `{ url }` | `RaffleAdmin` |
| GET | `/admin/raffles/:id/tickets` | `?q=&page=` | `Paginated<{ ticket, status: 'reserved'\|'sold', buyerName, orderCode }>` |
| POST | `/admin/raffles/:id/draw` | `{ prize }` | `{ winner: Winner, buyer: { name, phone, email, city } }` · solo boletos pagados, sin repetir ganador |
| GET | `/admin/orders` | `?raffle=&status=&method=&q=&page=` | `Paginated<OrderAdmin>` |
| GET | `/admin/orders/:id/receipt` | — | `{ url }` firmada, vence en 10 min |
| POST | `/admin/orders/:id/approve` | — | `OrderAdmin` (pasa a `paid`, envía correo) |
| POST | `/admin/orders/:id/reject` | `{ reason }` | `OrderAdmin` (libera los boletos) |
| POST | `/admin/orders/manual` | `{ raffleId, quantity, buyer: BuyerInput }` | 201 `OrderAdmin` (venta en efectivo, nace `paid`) |
| GET | `/admin/buyers` | `?q=&page=` | `Paginated<{ id, name, documentId, email, phone, city, orders, tickets, createdAt }>` |

`RaffleInput = { title, subtitle, prize: { name, description }, ticketPrice, totalTickets, minPerOrder, maxPerOrder, packs, drawAt, status, rules, paymentMethods, bankAccounts }`

`OrderAdmin = OrderPublic + { id, buyer: { id, name, documentId, email, phone, city }, payphone: { transactionId, authorizationCode, cardBrand, lastDigits } | null, reviewedAt }`

`Paginated<T> = { items: T[], total, page, pages }` (20 por página).

## Seguridad de los datos del comprador

- Cédula, correo y celular se guardan **cifrados** (AES-256-GCM, llave `PII_ENCRYPTION_KEY`). Para buscar se usa un
  índice ciego HMAC-SHA256 (`PII_HASH_KEY`): la base nunca tiene esos datos en claro.
- Solo el panel admin los ve descifrados. Lo público muestra el nombre enmascarado ("Juan P.").
- Los comprobantes de transferencia se suben a Cloudinary como **privados** (`type: authenticated`); el admin los
  abre con una URL firmada de 10 minutos.
- El número ganador se elige en el servidor con `crypto.randomInt` y queda registrado con fecha y prueba.
