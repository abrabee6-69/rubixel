# Rubixel

Watch, shop and learn from people who build. A Vite + React app, served by a
Cloudflare Worker that also holds a small API.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 3000 |
| `npm run build` | Type check and build `dist/` |
| `npm run preview` | Serve the built app |
| `npm run sites:build` | Build the Freebuff Sites bundle in `freebuff-sites-build/` |

## Where the app runs

| Host | Address | How it deploys |
| --- | --- | --- |
| Freebuff Sites, production | https://rubixel-fihcuc.freebuff.site | `npm run sites:build`, then the Sites deploy tool |
| GitHub Pages | https://abrabee6-69.github.io/rubixel/ | Push to `main`; the workflow builds with base `/rubixel/` |

The Freebuff site runs the Worker and the API. The GitHub Pages copy serves
the same page and calls the Worker API at `https://rubixel-fihcuc.freebuff.site`
(`VITE_API_BASE` in the workflow). The Worker allows that page origin with
CORS headers. Both hosts share one account: the Worker stores all signed-in
data under `user:<sub>`, which is the same on both hosts. Guest data is kept
per browser (`X-Device`).

The image paths are relative, so one build works on both hosts. Do not add a
`sed` rewrite of the built files.

## Publish rule

The Freebuff site id is `fb9d4f49-cd29-4d2f-8e5b-58f098adeed7`. Keep it in this
file, not in `.freebuff/project-id`.

The old Rubixel site id `b7c4e3f2-9a1d-4b6c-8d5e-1f2a3b4c5d6e` now serves
Money League. Do not deploy there. The old Money League site
`4d9b2c81-6f3a-4e57-9d21-8c5b7a3e6f04` is not ours either.

A deploy from a chat other than the one that published last is refused. If
that happens, ask the user before you pass `replaceChat`. Never delete the
site to work around it.

## Data

- `localStorage` key `rubixel.v1` holds the app state. It works offline.
- `localStorage` key `rubixel.device` is the device id for the API.
- D1 holds saved state, orders, events and seller products. The Worker creates
  the tables on the first request.
- With no database or no network, the app keeps working from local storage.
- Signed-in visitors keep their data by account (`user:<sub>`). The first
  sign-in on a browser moves that browser's guest rows to the account.
- Product prices come from the server catalog, never from the cart.

## API

| Route | Method | What it does |
| --- | --- | --- |
| `/api/health` | GET | Says if storage is attached |
| `/api/state` | GET, PUT | Saved items, cart and likes for one owner |
| `/api/orders` | GET, POST | Orders, priced on the server |
| `/api/events` | POST | Small event log (tab, open, share, order) |
| `/api/products` | GET, POST | Seller products |
| `/api/products/:id` | DELETE | Remove your product and its ads |
| `/api/ads` | GET | Active paid placements and if payments are on |
| `/api/ads/mine` | GET | Your plan, promotions and brand ads |
| `/api/ads/checkout` | POST | Start a Stripe Checkout for a promotion, brand ad or plan |
| `/api/ads/confirm` | GET | Check a paid session when the buyer returns |
| `/api/ads/webhook` | POST | Stripe webhook that turns a paid ad on |
| `/api/session` | POST | Swap a one-time sign-in code for an app session token (Pages copy) |
| `/api/session` | GET | Who the app session token belongs to (Pages copy) |
| `/api/session/signout` | POST | End the app session token (Pages copy) |

`GET /auth/pages/link` is not an `/api` route. It runs after Freebuff sign-in
on the Worker origin and sends the browser back to the GitHub Pages app with a
one-time code.

## Money model

All prices live in `src/ads.ts`. The server reads them; the page cannot set a
price.

- **Sale fee:** the platform keeps 5% of each order. The server stores `fee`
  and `payout` on each order. The seller sees them in the shop analytics.
- **Basic listing:** free. Each plan sets a limit on how many products a
  seller can list (Free 3, Starter 10, Business 50, Enterprise 500).
- **Paid product promotions:** Featured $2 for 7 days, Premium $5 for 14
  days, Top placement $10 for 30 days. Paid products show first in Market,
  highest plan first, with a badge. Only the product owner can promote it.
- **Seller plans (monthly):** Free $0, Starter $9, Business $19, Enterprise
  $49. Higher plans give more listings, advanced sales analytics, store
  customization (shop tagline), a verified seller badge, a discount on
  promotions (10%, 15%, 20%) and promotional tools.
- **Brand ads:** Banner $20 for 7 days, Sponsored $40 for 30 days, Premium
  brand placement $90 for 30 days. Active brand ads show in Market.

Paid placements and plans need two Worker variables:

| Name | What it is |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe secret key (`sk_...`) |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the webhook endpoint (`whsec_...`) |

Add a webhook endpoint in the Stripe dashboard for
`https://<site>/api/ads/webhook` with the events `checkout.session.completed`,
`checkout.session.async_payment_succeeded` and `invoice.paid`. The Worker
checks the `Stripe-Signature` header. The return page also checks the session
with `/api/ads/confirm`, so a placement still turns on if the webhook is late.
A monthly renewal (`invoice.paid` with `subscription_cycle`) adds 30 days.

Without these keys, `/api/ads` reports `payments: false`, the pay buttons are
off, and checkout returns 503 `payments_not_configured`. No paid placement
turns on without a paid Stripe session.

Note: buyer checkout for orders still takes no money. The 5% fee is recorded
on the order. Real buyer charges and seller payouts need a connected payment
account (for example Stripe Connect).

## Sign-in

Sign in with Freebuff is on for the new site (`fb9d4f49-cd29-4d2f-8e5b-58f098adeed7`).
The deploy adds `FREEBUFF_CLIENT_ID`, `FREEBUFF_ISSUER` and `APP_ORIGIN`.
Without them the Worker serves everyone as a guest, so local dev still runs.
The auth routes are `/auth/freebuff/{signin,callback,signout,session}`.

- **On the Freebuff site:** the Freebuff session cookie is first-party, so
  `/auth/freebuff/session` works as usual.
- **On GitHub Pages:** the page is on another origin, so the browser does not
  send the Freebuff cookie there. The Sign in link starts at
  `/auth/freebuff/signin?returnTo=/auth/pages/link?target=...`. After sign-in,
  `/auth/pages/link` makes a one-time code (2 minutes, single use) and sends
  the browser to the Pages app as `?auth_code=...`. The app swaps the code at
  `POST /api/session` for an app session token and keeps it in local storage
  (`rubixel.session`). Every API call sends it as `Authorization: Bearer`.
  Tokens are stored hashed in the `app_sessions` table and last 30 days.
  Sign out deletes the token on the server. The Freebuff cookie stays on the
  Worker origin only, so sign out on Pages ends the Rubixel session.
- **Guest mode:** with no sign-in, data stays under `device:<id>` from the
  `X-Device` header. The first sign-in moves that browser's guest rows to the
  account (`claimGuestData`).
- Signed-in writes must come from the Worker origin or the Pages origin.

## Legal pages

Three real HTML files live in `public/`: `/privacy/`, `/terms/` and
`/seller-rules/` (with shared styles in `public/legal.css`). They are not app
routes, so a pasted link opens them directly on both hosts:

- https://abrabee6-69.github.io/rubixel/privacy
- https://abrabee6-69.github.io/rubixel/terms
- https://abrabee6-69.github.io/rubixel/seller-rules

The Profile screen and the sign-in card link to all three. The contact email
is a placeholder (`[support email to be added]`) until the owner provides one.
