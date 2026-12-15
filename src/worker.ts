import { createFreebuffAuth, isSameOriginRequest, type FreebuffAuth } from "@freebuff/auth";
import { products, type Product } from "./data";
import { COMMISSION_RATE, findBrandPlan, findPromotionPlan, findSellerPlan } from "./ads";

/* Minimal Cloudflare binding types, so the app needs no extra packages. */
type D1Run = { results?: unknown[]; meta?: { changes?: number } };
type D1Statement = {
  bind: (...values: unknown[]) => D1Statement;
  first: <T = unknown>() => Promise<T | null>;
  all: <T = unknown>() => Promise<{ results?: T[] }>;
  run: () => Promise<D1Run>;
};
type D1Database = {
  prepare: (sql: string) => D1Statement;
  batch: (statements: D1Statement[]) => Promise<unknown>;
};

type Env = {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  DB?: D1Database;
  /** Public values, added by the site when sign-in is on. */
  FREEBUFF_CLIENT_ID?: string;
  FREEBUFF_ISSUER?: string;
  APP_ORIGIN?: string;
  /** Stripe keys turn on paid product ads. */
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
};

type OrderLine = { id: string; name: string; price: number; qty: number };

const MAX_STATE_BYTES = 32 * 1024;
// A product can hold a small photo, already scaled down in the browser.
const MAX_PRODUCT_BYTES = 400 * 1024;
const MAX_LINES = 40;
const MAX_QTY = 99;
const MAX_BODY_BYTES = 64 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });

const noContent = (): Response => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

function deviceOf(request: Request): string | null {
  const value = request.headers.get("X-Device") ?? "";
  return /^[A-Za-z0-9_-]{8,64}$/.test(value) ? value : null;
}

type Owner = { key: string; device: string | null; signedIn: boolean };

function bearerToken(request: Request): string | null {
  const value = request.headers.get("Authorization") ?? "";
  const match = value.match(/^Bearer (bs_[A-Za-z0-9_-]{20,120})$/);
  return match ? match[1] : null;
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

type AppSessionRow = { owner: string; name: string | null; email: string | null };

/** Looks up the app session token that the GitHub Pages copy sends. */
async function bearerRow(request: Request, env: Env): Promise<AppSessionRow | null> {
  const token = bearerToken(request);
  const db = env.DB;
  if (!token || !db) return null;
  const hash = await sha256Hex(token);
  const row = await db
    .prepare("SELECT owner, name, email FROM app_sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(hash, Date.now())
    .first<AppSessionRow>();
  return row ?? null;
}

/**
 * Signed-in visitors own their data by account. Everyone else owns it
 * by this browser, so the app still works without sign-in.
 */
async function ownerOf(request: Request, env: Env, auth: FreebuffAuth | null): Promise<Owner> {
  const device = deviceOf(request);
  // GitHub Pages sends an app session token, because its origin has no Freebuff cookie.
  const appRow = await bearerRow(request, env).catch(() => null);
  if (appRow?.owner) return { key: appRow.owner, device, signedIn: true };
  if (auth) {
    try {
      const user = await auth.getUser(request);
      if (user?.sub) return { key: `user:${user.sub}`, device, signedIn: true };
    } catch {
      // A broken session falls back to the device.
    }
  }
  return { key: device ? `device:${device}` : "", device, signedIn: false };
}

async function readText(request: Request, limit = MAX_BODY_BYTES): Promise<string | null> {
  const length = Number(request.headers.get("Content-Length") ?? "0");
  if (length > limit) return null;
  try {
    const text = await request.text();
    return text.length > limit ? null : text;
  } catch {
    return null;
  }
}

async function readJson<T>(request: Request): Promise<T | null> {
  const text = await readText(request);
  if (text === null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Checks the Stripe-Signature header over the raw webhook body. */
async function verifyStripeSignature(payload: string, header: string, secret: string): Promise<boolean> {
  const parts = header.split(",").map((part) => part.trim().split("="));
  const stamp = parts.find((part) => part[0] === "t")?.[1];
  const signatures = parts.filter((part) => part[0] === "v1" && part[1]).map((part) => part[1]);
  if (!stamp || signatures.length === 0) return false;
  const seconds = Number(stamp);
  if (!Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300) return false;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${stamp}.${payload}`)));
    const expected = Array.from(mac)
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return signatures.some((sig) => timingSafeEqual(sig, expected));
  } catch {
    return false;
  }
}

/** Turns a paid pending purchase on. It stays on for the days of its plan. */
async function activatePurchase(env: Env, purchaseId: string): Promise<boolean> {
  const db = env.DB;
  if (!db) return false;
  const row = await db.prepare("SELECT days, status FROM purchases WHERE id = ?").bind(purchaseId).first<{ days: number; status: string }>();
  if (!row) return false;
  if (row.status === "active") return true;
  const now = Date.now();
  const days = Math.max(1, Math.min(365, Math.round(Number(row.days) || 1)));
  await db
    .prepare("UPDATE purchases SET status = 'active', paid_at = ?, expires_at = ? WHERE id = ? AND status = 'pending'")
    .bind(now, now + days * DAY_MS, purchaseId)
    .run();
  return true;
}

/** Adds more days to a running monthly plan, for a paid renewal. */
async function extendPurchase(env: Env, purchaseId: string, days: number): Promise<void> {
  const db = env.DB;
  if (!db) return;
  const row = await db
    .prepare("SELECT status, expires_at FROM purchases WHERE id = ?")
    .bind(purchaseId)
    .first<{ status: string; expires_at: number | null }>();
  if (!row) return;
  const now = Date.now();
  const base = row.status === "active" && row.expires_at && row.expires_at > now ? row.expires_at : now;
  await db
    .prepare("UPDATE purchases SET status = 'active', paid_at = COALESCE(paid_at, ?), expires_at = ? WHERE id = ?")
    .bind(now, base + days * DAY_MS, purchaseId)
    .run();
}

/** The seller plan that is on now, or null for the free plan. */
async function activeSellerPlan(env: Env, ownerKey: string): Promise<string | null> {
  const db = env.DB;
  if (!db) return null;
  const row = await db
    .prepare(
      "SELECT plan FROM purchases WHERE kind = 'plan' AND device = ? AND status = 'active' AND expires_at > ? ORDER BY paid_at DESC, created_at DESC LIMIT 1"
    )
    .bind(ownerKey, Date.now())
    .first<{ plan: string }>();
  return row?.plan ?? null;
}

let migrated: Promise<void> | null = null;

function prepare(env: Env): Promise<void> {
  const db = env.DB;
  if (!db) return Promise.reject(new Error("no database"));
  if (!migrated) {
    migrated = (async () => {
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS state (
             device TEXT PRIMARY KEY,
             data TEXT NOT NULL,
             updated_at INTEGER NOT NULL
           )`
        )
        .run();
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS orders (
             id TEXT PRIMARY KEY,
             device TEXT NOT NULL,
             at INTEGER NOT NULL,
             total REAL NOT NULL,
             fee REAL NOT NULL DEFAULT 0,
             payout REAL NOT NULL DEFAULT 0,
             lines TEXT NOT NULL
           )`
        )
        .run();
      // Older databases already have the orders table. Add the fee columns once.
      for (const sql of [
        "ALTER TABLE orders ADD COLUMN fee REAL NOT NULL DEFAULT 0",
        "ALTER TABLE orders ADD COLUMN payout REAL NOT NULL DEFAULT 0",
      ]) {
        try {
          await db.prepare(sql).run();
        } catch {
          // The column is already there.
        }
      }
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS events (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             name TEXT NOT NULL,
             detail TEXT,
             device TEXT,
             at INTEGER NOT NULL
           )`
        )
        .run();
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS products (
             id TEXT PRIMARY KEY,
             device TEXT NOT NULL,
             data TEXT NOT NULL,
             created_at INTEGER NOT NULL
           )`
        )
        .run();
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS purchases (
             id TEXT PRIMARY KEY,
             device TEXT NOT NULL,
             kind TEXT NOT NULL,
             ref_id TEXT NOT NULL,
             plan TEXT NOT NULL,
             label TEXT NOT NULL,
             detail TEXT,
             days INTEGER NOT NULL,
             amount INTEGER NOT NULL,
             recurring INTEGER NOT NULL DEFAULT 0,
             status TEXT NOT NULL,
             created_at INTEGER NOT NULL,
             paid_at INTEGER,
             expires_at INTEGER,
             session_id TEXT,
             sub_ref TEXT
           )`
        )
        .run();
      await db.prepare(`CREATE INDEX IF NOT EXISTS orders_device ON orders (device, at DESC)`).run();
      await db.prepare(`CREATE INDEX IF NOT EXISTS purchases_kind ON purchases (kind, status, expires_at)`).run();
      await db.prepare(`CREATE INDEX IF NOT EXISTS purchases_device ON purchases (device, created_at DESC)`).run();
      await db.prepare(`CREATE INDEX IF NOT EXISTS purchases_sub ON purchases (sub_ref)`).run();
      // One-time codes and app sessions for the GitHub Pages copy.
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS login_codes (
             code_hash TEXT PRIMARY KEY,
             owner TEXT NOT NULL,
             name TEXT,
             email TEXT,
             created_at INTEGER NOT NULL,
             expires_at INTEGER NOT NULL
           )`
        )
        .run();
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS app_sessions (
             token_hash TEXT PRIMARY KEY,
             owner TEXT NOT NULL,
             name TEXT,
             email TEXT,
             created_at INTEGER NOT NULL,
             expires_at INTEGER NOT NULL
           )`
        )
        .run();
    })().catch((error) => {
      migrated = null;
      throw error;
    });
  }
  return migrated;
}

function catalogProduct(id: string): Product | undefined {
  return products.find((p) => p.id === id);
}

function cleanState(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  const source = value as Record<string, unknown>;
  const flags = (input: unknown) => {
    const out: Record<string, boolean> = {};
    if (input && typeof input === "object") {
      for (const [key, on] of Object.entries(input as Record<string, unknown>)) {
        if (on === true && key.length < 60) out[key] = true;
      }
    }
    return out;
  };
  const counts = (input: unknown) => {
    const out: Record<string, number> = {};
    if (input && typeof input === "object") {
      for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
        if (typeof value === "number" && Number.isFinite(value) && value >= 0 && key.length < 60) {
          out[key] = Math.min(Math.round(value), 1_000_000);
        }
      }
    }
    return out;
  };
  const cart = Array.isArray(source.cart)
    ? source.cart
        .filter(
          (line): line is { id: string; qty: number } =>
            !!line &&
            typeof line === "object" &&
            typeof (line as { id?: unknown }).id === "string" &&
            typeof (line as { qty?: unknown }).qty === "number"
        )
        .slice(0, MAX_LINES)
        .map((line) => ({ id: line.id.slice(0, 60), qty: Math.max(1, Math.min(MAX_QTY, Math.round(line.qty))) }))
    : [];
  return {
    liked: flags(source.liked),
    saved: flags(source.saved),
    cart,
    views: counts(source.views),
    following: flags(source.following),
    reminders: flags(source.reminders),
  };
}

async function priceOrder(env: Env, lines: { id: string; qty: number }[]): Promise<OrderLine[]> {
  const db = env.DB;
  const priced: OrderLine[] = [];
  for (const line of lines.slice(0, MAX_LINES)) {
    const local = catalogProduct(line.id);
    if (local) {
      priced.push({ id: local.id, name: local.name, price: local.price, qty: line.qty });
      continue;
    }
    if (!db) continue;
    const row = await db.prepare("SELECT data FROM products WHERE id = ?").bind(line.id).first<{ data: string }>();
    if (row?.data) {
      try {
        const product = JSON.parse(row.data) as Product;
        if (typeof product?.price === "number" && product.price > 0) {
          priced.push({
            id: product.id,
            name: String(product.name ?? "Product").slice(0, 80),
            price: product.price,
            qty: line.qty,
          });
        }
      } catch {
        // A broken row is skipped, not fatal.
      }
    }
  }
  return priced;
}

async function handleApi(request: Request, env: Env, url: URL, auth: FreebuffAuth | null): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method.toUpperCase();

  if (path === "/api/health") {
    let storage = false;
    if (env.DB) {
      try {
        await prepare(env);
        storage = true;
      } catch {
        storage = false;
      }
    }
    return json({ ok: true, storage });
  }

  if (!env.DB) return json({ error: "storage_unavailable" }, 503);

  let ready = true;
  try {
    await prepare(env);
  } catch {
    ready = false;
  }
  if (!ready) return json({ error: "storage_unavailable" }, 503);

  // One-time code from /auth/pages/link turns into an app session token.
  if (path === "/api/session" && method === "POST") {
    const body = await readJson<{ code?: unknown }>(request);
    const code = typeof body?.code === "string" ? body.code : "";
    if (!/^[A-Za-z0-9_-]{20,120}$/.test(code)) return json({ error: "bad_code" }, 400);
    const now = Date.now();
    const hash = await sha256Hex(code);
    const row = await env.DB.prepare(
      "SELECT owner, name, email FROM login_codes WHERE code_hash = ? AND expires_at > ?"
    )
      .bind(hash, now)
      .first<AppSessionRow>();
    if (!row) return json({ error: "bad_code" }, 400);
    const used = await env.DB.prepare("DELETE FROM login_codes WHERE code_hash = ?").bind(hash).run();
    if ((used.meta?.changes ?? 0) !== 1) return json({ error: "bad_code" }, 400);
    const token = `bs_${randomToken()}`;
    const tokenHash = await sha256Hex(token);
    await env.DB.prepare("DELETE FROM app_sessions WHERE expires_at <= ?").bind(now).run();
    await env.DB.prepare("DELETE FROM login_codes WHERE expires_at <= ?").bind(now).run();
    await env.DB.prepare(
      "INSERT INTO app_sessions (token_hash, owner, name, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)"
    )
      .bind(tokenHash, row.owner, row.name, row.email, now, now + 30 * DAY_MS)
      .run();
    return json(
      { token, user: { name: row.name ?? undefined, email: row.email ?? undefined } },
      201
    );
  }

  if (path === "/api/session" && method === "GET") {
    const row = await bearerRow(request, env);
    if (!row) return json({ error: "not_signed_in" }, 401);
    return json({ user: { name: row.name ?? undefined, email: row.email ?? undefined } });
  }

  if (path === "/api/session/signout" && method === "POST") {
    const token = bearerToken(request);
    if (token) {
      await env.DB.prepare("DELETE FROM app_sessions WHERE token_hash = ?")
        .bind(await sha256Hex(token))
        .run();
    }
    return noContent();
  }

  if (path === "/api/events" && method === "POST") {
    const body = await readJson<{ name?: unknown; detail?: unknown }>(request);
    const name = typeof body?.name === "string" ? body.name.trim().slice(0, 48) : "";
    if (!name) return json({ error: "bad_event" }, 400);
    const detail = typeof body?.detail === "string" ? body.detail.slice(0, 200) : null;
    await env.DB.prepare("INSERT INTO events (name, detail, device, at) VALUES (?, ?, ?, ?)")
      .bind(name, detail, deviceOf(request), Date.now())
      .run();
    return noContent();
  }

  // Stripe calls this route itself, so it has no device header.
  if (path === "/api/ads/webhook" && method === "POST") {
    const secret = env.STRIPE_WEBHOOK_SECRET;
    if (!secret) return json({ error: "payments_not_configured" }, 503);
    const payload = await readText(request, MAX_BODY_BYTES);
    if (payload === null) return json({ error: "bad_payload" }, 400);
    const signature = request.headers.get("Stripe-Signature") ?? "";
    if (!(await verifyStripeSignature(payload, signature, secret))) return json({ error: "bad_signature" }, 400);
    let event: {
      type?: string;
      data?: {
        object?: {
          metadata?: { ad_id?: string };
          client_reference_id?: string;
          subscription?: string | { id?: string };
          billing_reason?: string;
        };
      };
    };
    try {
      event = JSON.parse(payload) as typeof event;
    } catch {
      return json({ error: "bad_payload" }, 400);
    }
    const object = event.data?.object;
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const purchaseId = object?.metadata?.ad_id || object?.client_reference_id;
      if (purchaseId) await activatePurchase(env, purchaseId);
    } else if (event.type === "invoice.paid") {
      // Only a monthly renewal adds days. The first invoice comes with signup.
      const sub = typeof object?.subscription === "string" ? object.subscription : object?.subscription?.id;
      if (sub && object?.billing_reason === "subscription_cycle") {
        const row = await env.DB.prepare("SELECT id FROM purchases WHERE sub_ref = ? AND kind = 'plan' LIMIT 1")
          .bind(sub)
          .first<{ id: string }>();
        if (row) await extendPurchase(env, row.id, 30);
      }
    }
    return json({ received: true });
  }

  // Active paid placements are public: they decide what shows first in Market.
  if (path === "/api/ads" && method === "GET") {
    const now = Date.now();
    const promoRows = await env.DB.prepare(
      "SELECT id, ref_id, plan, expires_at FROM purchases WHERE kind = 'promotion' AND status = 'active' AND expires_at > ? ORDER BY amount DESC, expires_at DESC LIMIT 100"
    )
      .bind(now)
      .all<{ id: string; ref_id: string; plan: string; expires_at: number }>();
    const brandRows = await env.DB.prepare(
      "SELECT id, plan, label, detail, expires_at FROM purchases WHERE kind = 'brand' AND status = 'active' AND expires_at > ? ORDER BY amount DESC, expires_at DESC LIMIT 30"
    )
      .bind(now)
      .all<{ id: string; plan: string; label: string; detail: string | null; expires_at: number }>();
    return json({
      promotions: (promoRows.results ?? []).map((row) => ({
        id: row.id,
        productId: row.ref_id,
        plan: row.plan,
        expiresAt: row.expires_at,
      })),
      brands: (brandRows.results ?? []).map((row) => ({
        id: row.id,
        plan: row.plan,
        brand: row.label,
        text: row.detail ?? "",
        expiresAt: row.expires_at,
      })),
      payments: !!env.STRIPE_SECRET_KEY,
    });
  }

  if (path === "/api/products" && method === "GET") {
    const rows = await env.DB.prepare("SELECT data FROM products ORDER BY created_at DESC LIMIT 200").all<{ data: string }>();
    const list: Product[] = [];
    for (const row of rows.results ?? []) {
      try {
        const product = JSON.parse(row.data) as Product;
        if (product && typeof product.id === "string") list.push(product);
      } catch {
        // Skip a broken row.
      }
    }
    return json({ products: list });
  }

  const owner = await ownerOf(request, env, auth);
  if (!owner.key) return json({ error: "missing_device" }, 400);

  // Signed-in writes must come from the site itself.
  if (owner.signedIn && env.APP_ORIGIN && method !== "GET") {
    const sameSite =
      isSameOriginRequest(request, env.APP_ORIGIN) || isSameOriginRequest(request, PAGE_ORIGIN);
    if (!sameSite) return json({ error: "bad_origin" }, 403);
  }

  if (path === "/api/state" && method === "GET") {
    const read = () =>
      env.DB!.prepare("SELECT data, updated_at FROM state WHERE device = ?")
        .bind(owner.key)
        .first<{ data: string; updated_at: number }>();
    let row = await read();
    if (!row && owner.signedIn && owner.device) {
      // First sign-in on this browser: move the guest data to the account.
      await claimGuestData(env, owner);
      row = await read();
    }
    if (!row) return json({ state: null, updatedAt: 0 });
    try {
      return json({ state: JSON.parse(row.data), updatedAt: row.updated_at });
    } catch {
      return json({ state: null, updatedAt: 0 });
    }
  }

  if (path === "/api/state" && method === "PUT") {
    const body = await readJson<{ state?: unknown }>(request);
    const state = cleanState(body?.state);
    if (!state) return json({ error: "bad_state" }, 400);
    const data = JSON.stringify(state);
    if (data.length > MAX_STATE_BYTES) return json({ error: "state_too_large" }, 413);
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO state (device, data, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(device) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
    )
      .bind(owner.key, data, now)
      .run();
    return json({ saved: true });
  }

  if (path === "/api/ads/mine" && method === "GET") {
    const now = Date.now();
    const rows = await env.DB.prepare(
      "SELECT kind, ref_id, plan, label, detail, expires_at FROM purchases WHERE device = ? AND status = 'active' AND expires_at > ? ORDER BY paid_at DESC, created_at DESC LIMIT 100"
    )
      .bind(owner.key, now)
      .all<{ kind: string; ref_id: string; plan: string; label: string; detail: string | null; expires_at: number }>();
    const promotions: { productId: string; plan: string; expiresAt: number }[] = [];
    const brands: { plan: string; brand: string; text: string; expiresAt: number }[] = [];
    let plan: { plan: string; expiresAt: number } | null = null;
    for (const row of rows.results ?? []) {
      if (row.kind === "promotion") {
        promotions.push({ productId: row.ref_id, plan: row.plan, expiresAt: row.expires_at });
      } else if (row.kind === "brand") {
        brands.push({ plan: row.plan, brand: row.label, text: row.detail ?? "", expiresAt: row.expires_at });
      } else if (row.kind === "plan" && !plan) {
        plan = { plan: row.plan, expiresAt: row.expires_at };
      }
    }
    return json({
      promotions: promotions.map((row, index) => ({ id: `mine-${index}`, ...row })),
      brands: brands.map((row, index) => ({ id: `mine-brand-${index}`, ...row })),
      plan,
      payments: !!env.STRIPE_SECRET_KEY,
    });
  }

  // One checkout for three things: a product promotion, a brand ad, or a seller plan.
  if (path === "/api/ads/checkout" && method === "POST") {
    const secret = env.STRIPE_SECRET_KEY;
    if (!secret) return json({ error: "payments_not_configured" }, 503);
    const body = await readJson<Record<string, unknown>>(request);
    const kind = typeof body?.kind === "string" ? body.kind : "promotion";
    const now = Date.now();
    const currentPlan = await activeSellerPlan(env, owner.key);
    let refId = "";
    let planId = "";
    let label = "";
    let detail: string | null = null;
    let days = 0;
    let amount = 0;
    let recurring = 0;
    let itemName = "";

    if (kind === "promotion") {
      const productId = typeof body?.productId === "string" ? body.productId.slice(0, 60) : "";
      const plan = typeof body?.plan === "string" ? findPromotionPlan(body.plan) : undefined;
      if (!productId || !plan) return json({ error: "bad_ad" }, 400);
      // A seller can promote only a product in their own shop.
      const owned = await env.DB.prepare("SELECT data FROM products WHERE id = ? AND device = ?")
        .bind(productId, owner.key)
        .first<{ data: string }>();
      if (!owned) return json({ error: "product_not_found" }, 404);
      let productName = "Your product";
      try {
        const parsed = JSON.parse(owned.data) as { name?: unknown };
        if (typeof parsed.name === "string" && parsed.name.trim()) productName = parsed.name.trim().slice(0, 60);
      } catch {
        // Keep the generic name.
      }
      const running = await env.DB.prepare(
        "SELECT id FROM purchases WHERE kind = 'promotion' AND ref_id = ? AND device = ? AND status = 'active' AND expires_at > ?"
      )
        .bind(productId, owner.key, now)
        .first<{ id: string }>();
      if (running) return json({ error: "already_promoted" }, 409);
      const discount = currentPlan ? findSellerPlan(currentPlan)?.promoDiscount ?? 0 : 0;
      refId = productId;
      planId = plan.id;
      label = productName;
      detail = plan.name;
      days = plan.days;
      amount = Math.max(50, Math.round(plan.price * 100 * (1 - discount / 100)));
      itemName = `Rubixel ${plan.name}: ${productName} (${plan.days} days)`;
    } else if (kind === "brand") {
      const plan = typeof body?.plan === "string" ? findBrandPlan(body.plan) : undefined;
      const brand = typeof body?.brand === "string" ? body.brand.trim().slice(0, 60) : "";
      const text = typeof body?.text === "string" ? body.text.trim().slice(0, 140) : "";
      if (!plan || brand.length < 2 || text.length < 2) return json({ error: "bad_brand" }, 400);
      refId = `brand-${crypto.randomUUID()}`;
      planId = plan.id;
      label = brand;
      detail = text;
      days = plan.days;
      amount = plan.price * 100;
      itemName = `Rubixel ${plan.name}: ${brand} (${plan.days} days)`;
    } else if (kind === "plan") {
      const plan = typeof body?.plan === "string" ? findSellerPlan(body.plan) : undefined;
      if (!plan || plan.id === "free" || plan.price <= 0) return json({ error: "bad_plan" }, 400);
      const running = await env.DB.prepare(
        "SELECT id FROM purchases WHERE kind = 'plan' AND ref_id = ? AND device = ? AND status = 'active' AND expires_at > ?"
      )
        .bind(plan.id, owner.key, now)
        .first<{ id: string }>();
      if (running) return json({ error: "already_on_plan" }, 409);
      refId = plan.id;
      planId = plan.id;
      label = `${plan.name} plan`;
      detail = "Monthly seller plan";
      days = 30;
      amount = plan.price * 100;
      recurring = 1;
      itemName = `Rubixel ${plan.name} seller plan (monthly)`;
    } else {
      return json({ error: "bad_ad" }, 400);
    }

    const purchaseId = `pur-${crypto.randomUUID()}`;
    await env.DB.prepare(
      "INSERT INTO purchases (id, device, kind, ref_id, plan, label, detail, days, amount, recurring, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)"
    )
      .bind(purchaseId, owner.key, kind, refId, planId, label, detail, days, amount, recurring, now)
      .run();

    const origin = (env.APP_ORIGIN || url.origin).replace(/\/+$/, "");
    const form = new URLSearchParams({
      mode: recurring ? "subscription" : "payment",
      success_url: `${origin}/?ad=paid&session_id={CHECKOUT_SESSION_ID}#/profile`,
      cancel_url: `${origin}/?ad=cancel#/profile`,
      client_reference_id: purchaseId,
      "metadata[ad_id]": purchaseId,
      "metadata[kind]": kind,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": String(amount),
      "line_items[0][price_data][product_data][name]": itemName,
    });
    if (recurring) form.set("line_items[0][price_data][recurring][interval]", "month");
    let session: { id?: string; url?: string; subscription?: string | { id?: string } };
    try {
      const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": purchaseId,
        },
        body: form.toString(),
      });
      if (!response.ok) throw new Error(`stripe_${response.status}`);
      session = (await response.json()) as typeof session;
    } catch {
      await env.DB.prepare("DELETE FROM purchases WHERE id = ?").bind(purchaseId).run();
      return json({ error: "stripe_error" }, 502);
    }
    if (!session.id || !session.url) {
      await env.DB.prepare("DELETE FROM purchases WHERE id = ?").bind(purchaseId).run();
      return json({ error: "stripe_error" }, 502);
    }
    const sub = session.subscription;
    const subRef = typeof sub === "string" ? sub : typeof sub?.id === "string" ? sub.id : null;
    await env.DB.prepare("UPDATE purchases SET session_id = ?, sub_ref = ? WHERE id = ?")
      .bind(session.id, subRef, purchaseId)
      .run();
    return json({ url: session.url, purchaseId }, 201);
  }

  // Backup for a webhook that arrives late: check the session on return.
  if (path === "/api/ads/confirm" && method === "GET") {
    const secret = env.STRIPE_SECRET_KEY;
    if (!secret) return json({ error: "payments_not_configured" }, 503);
    const sessionId = url.searchParams.get("session_id") ?? "";
    if (!/^cs_[A-Za-z0-9_]{8,200}$/.test(sessionId)) return json({ error: "bad_session" }, 400);
    try {
      const response = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
        headers: { Authorization: `Bearer ${secret}` },
      });
      if (!response.ok) return json({ error: "stripe_error" }, 502);
      const session = (await response.json()) as { payment_status?: string; metadata?: { ad_id?: string } };
      const purchaseId = session.metadata?.ad_id ?? "";
      if (!purchaseId) return json({ error: "bad_session" }, 400);
      const row = await env.DB.prepare("SELECT id, kind FROM purchases WHERE id = ? AND device = ?")
        .bind(purchaseId, owner.key)
        .first<{ id: string; kind: string }>();
      if (!row) return json({ error: "not_found" }, 404);
      if (session.payment_status !== "paid") return json({ status: "pending", kind: row.kind });
      await activatePurchase(env, purchaseId);
      return json({ status: "active", kind: row.kind });
    } catch {
      return json({ error: "stripe_error" }, 502);
    }
  }

  if (path === "/api/orders" && method === "GET") {
    const rows = await env.DB.prepare("SELECT id, at, total, fee, payout, lines FROM orders WHERE device = ? ORDER BY at DESC LIMIT 50")
      .bind(owner.key)
      .all<{ id: string; at: number; total: number; fee: number; payout: number; lines: string }>();
    const orders = (rows.results ?? []).map((row) => {
      let lines: OrderLine[] = [];
      try {
        lines = JSON.parse(row.lines) as OrderLine[];
      } catch {
        lines = [];
      }
      return { id: row.id, at: row.at, total: row.total, fee: row.fee, payout: row.payout, lines };
    });
    return json({ orders });
  }

  if (path === "/api/orders" && method === "POST") {
    const body = await readJson<{ lines?: unknown }>(request);
    const raw = Array.isArray(body?.lines) ? body.lines : [];
    const wanted = raw
      .filter(
        (line): line is { id: string; qty: number } =>
          !!line &&
          typeof line === "object" &&
          typeof (line as { id?: unknown }).id === "string" &&
          typeof (line as { qty?: unknown }).qty === "number"
      )
      .map((line) => ({ id: line.id.slice(0, 60), qty: Math.max(1, Math.min(MAX_QTY, Math.round(line.qty))) }));
    if (wanted.length === 0) return json({ error: "empty_cart" }, 400);
    const lines = await priceOrder(env, wanted);
    if (lines.length === 0) return json({ error: "no_valid_items" }, 400);
    const total = Math.round(lines.reduce((sum, line) => sum + line.price * line.qty, 0) * 100) / 100;
    // The platform keeps 5% of each sale. The seller keeps the rest.
    const fee = Math.round(total * COMMISSION_RATE * 100) / 100;
    const payout = Math.round((total - fee) * 100) / 100;
    const order = {
      id: `order-${crypto.randomUUID()}`,
      at: Date.now(),
      total,
      fee,
      payout,
      lines,
    };
    await env.DB.prepare("INSERT INTO orders (id, device, at, total, fee, payout, lines) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(order.id, owner.key, order.at, order.total, order.fee, order.payout, JSON.stringify(order.lines))
      .run();
    return json({ order }, 201);
  }

  if (path === "/api/products" && method === "POST") {
    const body = await readJson<{ product?: Product }>(request);
    const input = body?.product;
    if (!input || typeof input.name !== "string" || !input.name.trim()) return json({ error: "bad_product" }, 400);
    const price = Number(input.price);
    if (!Number.isFinite(price) || price <= 0 || price > 1_000_000) return json({ error: "bad_price" }, 400);
    const product: Product = {
      ...input,
      id: typeof input.id === "string" && input.id ? input.id.slice(0, 60) : `mine-${crypto.randomUUID()}`,
      name: input.name.trim().slice(0, 60),
      price: Math.round(price * 100) / 100,
      seller: "You",
      handle: "@you.creator",
      badge: "Handmade",
      sales: Array.isArray(input.sales) ? input.sales.slice(0, 7).map((n) => Number(n) || 0) : [0, 0, 0, 0, 0, 0, 0],
      points: Array.isArray(input.points) ? input.points.slice(0, 6).map((p) => String(p).slice(0, 120)) : [],
      description: String(input.description ?? "").slice(0, 500),
      stock: String(input.stock ?? "In stock").slice(0, 40),
    };
    const data = JSON.stringify(product);
    if (data.length > MAX_PRODUCT_BYTES) return json({ error: "product_too_large" }, 413);
    // New products must fit the seller plan. Edits to an old product still work.
    const existing = await env.DB.prepare("SELECT id FROM products WHERE id = ? AND device = ?")
      .bind(product.id, owner.key)
      .first<{ id: string }>();
    if (!existing) {
      const plan = findSellerPlan((await activeSellerPlan(env, owner.key)) ?? "free");
      const limit = plan?.listings ?? 3;
      const countRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM products WHERE device = ?")
        .bind(owner.key)
        .first<{ n: number }>();
      const count = Number(countRow?.n ?? 0);
      if (count >= limit) return json({ error: "product_limit", limit }, 409);
    }
    await env.DB.prepare(
      `INSERT INTO products (id, device, data, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET data = excluded.data
       WHERE products.device = excluded.device`
    )
      .bind(product.id, owner.key, data, Date.now())
      .run();
    return json({ product }, 201);
  }

  const deleteMatch = path.match(/^\/api\/products\/([^/]+)$/);
  if (deleteMatch && method === "DELETE") {
    const id = decodeURIComponent(deleteMatch[1]).slice(0, 60);
    await env.DB.prepare("DELETE FROM products WHERE id = ? AND device = ?").bind(id, owner.key).run();
    await env.DB.prepare("DELETE FROM purchases WHERE kind = 'promotion' AND ref_id = ? AND device = ?")
      .bind(id, owner.key)
      .run();
    return noContent();
  }

  return json({ error: "not_found" }, 404);
}

// The GitHub Pages copy of the page calls this Worker from another origin.
const PAGE_ORIGIN = "https://abrabee6-69.github.io";
const PAGE_APP_URL = "https://abrabee6-69.github.io/rubixel/";

/**
 * The GitHub Pages copy has no Freebuff cookie, because the cookie is for this
 * origin only. After Freebuff sign-in here, make a one-time code and send the
 * browser back to the Pages app. The app swaps the code for its own session
 * token. Keys stay `user:<sub>`, so both copies share one account.
 */
async function handlePagesLink(request: Request, env: Env, url: URL, auth: FreebuffAuth | null): Promise<Response> {
  const asked = url.searchParams.get("target") ?? PAGE_APP_URL;
  const target = asked.startsWith(PAGE_APP_URL) ? asked : PAGE_APP_URL;
  const send = (location: string) =>
    new Response(null, { status: 303, headers: { Location: location, "Cache-Control": "private, no-store" } });
  let user = null;
  if (auth) {
    try {
      user = await auth.getUser(request);
    } catch {
      user = null;
    }
  }
  if (!user) {
    // Not signed in yet: run the normal Freebuff sign-in, then come back here.
    const back = `/auth/pages/link?target=${encodeURIComponent(target)}`;
    return send(`/auth/freebuff/signin?returnTo=${encodeURIComponent(back)}`);
  }
  if (!env.DB) return send(`${target}#/profile`);
  await prepare(env);
  const now = Date.now();
  const code = randomToken();
  const hash = await sha256Hex(code);
  await env.DB.prepare("DELETE FROM login_codes WHERE expires_at <= ?").bind(now).run();
  await env.DB.prepare(
    "INSERT INTO login_codes (code_hash, owner, name, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)"
  )
    .bind(
      hash,
      `user:${user.sub}`,
      typeof user.name === "string" ? user.name.slice(0, 200) : null,
      typeof user.email === "string" ? user.email.slice(0, 320) : null,
      now,
      now + 2 * 60 * 1000
    )
    .run();
  return send(`${target}?auth_code=${encodeURIComponent(code)}#/profile`);
}

function corsOrigin(request: Request, env: Env): string | null {
  const origin = request.headers.get("Origin");
  if (!origin) return null;
  const allowed = new Set([PAGE_ORIGIN]);
  if (env.APP_ORIGIN) {
    try {
      allowed.add(new URL(env.APP_ORIGIN).origin);
    } catch {
      // Keep the Pages origin only.
    }
  }
  return allowed.has(origin) ? origin : null;
}

function withCors(request: Request, env: Env, response: Response): Response {
  const origin = corsOrigin(request, env);
  if (!origin) return response;
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Vary", "Origin");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function handle(request: Request, env: Env, auth: FreebuffAuth | null): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname.startsWith("/api/")) {
    if (request.method.toUpperCase() === "OPTIONS") {
      const headers: Record<string, string> = {
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, X-Device, Authorization",
        "Access-Control-Max-Age": "86400",
      };
      const origin = corsOrigin(request, env);
      if (origin) {
        headers["Access-Control-Allow-Origin"] = origin;
        headers["Vary"] = "Origin";
      }
      return new Response(null, { status: 204, headers });
    }
    try {
      return withCors(request, env, await handleApi(request, env, url, auth));
    } catch {
      return withCors(request, env, json({ error: "server_error" }, 500));
    }
  }

  if (url.pathname === "/auth/pages/link") {
    try {
      return await handlePagesLink(request, env, url, auth);
    } catch {
      return new Response(null, {
        status: 303,
        headers: { Location: `${PAGE_APP_URL}#/profile`, "Cache-Control": "private, no-store" },
      });
    }
  }

  if (!env.ASSETS) return json({ error: "assets_unavailable" }, 500);
  return env.ASSETS.fetch(request);
}

/** Moves this browser's guest rows to the signed-in account, once. */
async function claimGuestData(env: Env, owner: Owner): Promise<void> {
  if (!env.DB || !owner.device) return;
  const guest = `device:${owner.device}`;
  if (guest === owner.key) return;
  await env.DB.batch([
    env.DB.prepare("UPDATE OR IGNORE orders SET device = ? WHERE device = ?").bind(owner.key, guest),
    env.DB.prepare("UPDATE OR IGNORE products SET device = ? WHERE device = ?").bind(owner.key, guest),
    env.DB.prepare("UPDATE OR IGNORE purchases SET device = ? WHERE device = ?").bind(owner.key, guest),
    env.DB.prepare(
      "INSERT OR IGNORE INTO state (device, data, updated_at) SELECT ?, data, updated_at FROM state WHERE device = ?"
    ).bind(owner.key, guest),
  ]);
}

let authCache: { key: string; run: (request: Request, env: Env) => Promise<Response> } | null = null;

/**
 * Sign-in is on only when the site gives us its public values.
 * Without them every route falls back to guest mode.
 */
function runFor(env: Env): (request: Request, env: Env) => Promise<Response> {
  const clientId = env.FREEBUFF_CLIENT_ID;
  const baseUrl = env.APP_ORIGIN;
  if (!clientId || !baseUrl) return (request, inner) => handle(request, inner, null);
  const key = `${clientId}|${baseUrl}|${env.FREEBUFF_ISSUER ?? ""}`;
  if (!authCache || authCache.key !== key) {
    try {
      const auth = createFreebuffAuth({ clientId, baseUrl, issuer: env.FREEBUFF_ISSUER });
      authCache = {
        key,
        run: auth.wrap((request: Request, inner: Env) => handle(request, inner, auth)),
      };
    } catch {
      return (request, inner) => handle(request, inner, null);
    }
  }
  return authCache.run;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await runFor(env)(request, env);
    } catch {
      // A sign-in problem must never break the page.
      return handle(request, env, null);
    }
  },
};
