import type { Product } from "./data";

const DEVICE_KEY = "rubixel.device";
const TIMEOUT_MS = 5000;
// Set at build time when the API lives on another host (GitHub Pages).
const API_BASE = String(import.meta.env.VITE_API_BASE ?? "").replace(/\/+$/, "");
const SESSION_KEY = "rubixel.session";

/** True when the page and the API are on different origins (GitHub Pages). */
export function isCrossOriginApi(): boolean {
  return API_BASE !== "";
}

/** The app session token for the GitHub Pages copy. Never a Freebuff token. */
export function sessionToken(): string {
  try {
    return localStorage.getItem(SESSION_KEY) ?? "";
  } catch {
    return "";
  }
}

function tellApp(): void {
  window.dispatchEvent(new Event("rubixel:auth"));
}

export function setSessionToken(token: string): void {
  try {
    localStorage.setItem(SESSION_KEY, token);
  } catch {
    // Without storage the session lasts for this page only.
  }
  tellApp();
}

export function clearSessionToken(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Nothing to clear.
  }
  tellApp();
}

/** Where the sign-in link goes. On GitHub Pages it starts on the Worker and comes back. */
export function signInHref(returnPath: string): string {
  if (!API_BASE) return `/auth/freebuff/signin?returnTo=${encodeURIComponent(returnPath)}`;
  const target = `${window.location.origin}${import.meta.env.BASE_URL}`;
  const back = `/auth/pages/link?target=${encodeURIComponent(target)}`;
  return `${API_BASE}/auth/freebuff/signin?returnTo=${encodeURIComponent(back)}`;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number };

export type SyncedState = {
  liked: Record<string, boolean>;
  saved: Record<string, boolean>;
  cart: { id: string; qty: number }[];
  views: Record<string, number>;
  following: Record<string, boolean>;
  reminders: Record<string, boolean>;
};

export type ServerOrder = {
  id: string;
  at: number;
  total: number;
  fee?: number;
  payout?: number;
  lines: { id: string; name: string; price: number; qty: number }[];
};

export type ActiveAd = {
  id: string;
  productId: string;
  plan: string;
  expiresAt: number;
};

export type BrandAd = {
  id: string;
  plan: string;
  brand: string;
  text: string;
  expiresAt: number;
};

export type MineAds = {
  promotions: ActiveAd[];
  brands: BrandAd[];
  plan: { plan: string; expiresAt: number } | null;
  payments: boolean;
};

export type CheckoutInput =
  | { kind: "promotion"; productId: string; plan: string }
  | { kind: "brand"; brand: string; text: string; plan: string }
  | { kind: "plan"; plan: string };

/** A stable id for this browser. It keeps data separate without sign-in. */
export function deviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_KEY);
    if (saved && saved.length >= 8) return saved;
    const made =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_KEY, made);
    return made;
  } catch {
    return "no-storage";
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "X-Device": deviceId(),
        ...(sessionToken() ? { Authorization: `Bearer ${sessionToken()}` } : {}),
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
    });
    if (!response.ok) return { ok: false, status: response.status };
    if (response.status === 204) return { ok: true, data: undefined as T };
    const data = (await response.json()) as T;
    return { ok: true, data };
  } catch {
    return { ok: false, status: 0 };
  } finally {
    window.clearTimeout(timer);
  }
}

const body = (value: unknown): string => JSON.stringify(value);

export const api = {
  health: () => request<{ ok: boolean; storage: boolean }>("/api/health"),
  getState: () => request<{ state: SyncedState | null }>("/api/state"),
  putState: (state: SyncedState) =>
    request<{ saved: boolean }>("/api/state", { method: "PUT", body: body({ state }) }),
  listOrders: () => request<{ orders: ServerOrder[] }>("/api/orders"),
  placeOrder: (lines: { id: string; qty: number }[]) =>
    request<{ order: ServerOrder }>("/api/orders", { method: "POST", body: body({ lines }) }),
  event: (name: string, detail?: string) =>
    request<null>("/api/events", { method: "POST", body: body({ name, detail }) }),
  listProducts: () => request<{ products: Product[] }>("/api/products"),
  saveProduct: (product: Product) =>
    request<{ product: Product }>("/api/products", { method: "POST", body: body({ product }) }),
  deleteProduct: (id: string) =>
    request<null>(`/api/products/${encodeURIComponent(id)}`, { method: "DELETE" }),
  listAds: () => request<{ promotions: ActiveAd[]; brands: BrandAd[]; payments: boolean }>("/api/ads"),
  myAds: () => request<MineAds>("/api/ads/mine"),
  startCheckout: (input: CheckoutInput) =>
    request<{ url: string; purchaseId: string }>("/api/ads/checkout", { method: "POST", body: body(input) }),
  confirmAd: (sessionId: string) =>
    request<{ status: string; kind?: string }>(`/api/ads/confirm?session_id=${encodeURIComponent(sessionId)}`),
  session: () =>
    request<{ user: { name?: string; email?: string } | null }>("/api/session"),
  exchangeCode: (code: string) =>
    request<{ token: string; user: { name?: string; email?: string } }>("/api/session", {
      method: "POST",
      body: body({ code }),
    }),
  signOut: () => request<null>("/api/session/signout", { method: "POST" }),
};
