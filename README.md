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
CORS headers. Sign in with Freebuff is off for now, so both hosts run as a
guest. Guest data is kept per browser (`X-Device`).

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

Sign in with Freebuff is off on the new site. When it is turned on, the
site adds `FREEBUFF_CLIENT_ID`, `FREEBUFF_ISSUER` and `APP_ORIGIN`. Without
them the Worker serves everyone as a guest, so local dev and GitHub Pages
still run. The routes are `/auth/freebuff/{signin,callback,signout,session}`.
The GitHub Pages copy calls the API on another origin, so sign-in needs the
same host as the page (use the Freebuff site for sign-in).
