export type Tab = "reels" | "market" | "live" | "profile";

export type Route = {
  tab: Tab;
  productId?: string;
  reelId?: string;
  liveId?: string;
};

const TABS: Tab[] = ["reels", "market", "live", "profile"];

export function isTab(value: string): value is Tab {
  return (TABS as string[]).includes(value);
}

/**
 * Reads a hash route. Examples:
 *   #/market            -> market tab
 *   #/market?p=p1       -> market tab with product p1 open
 *   #/reels?r=r2        -> reels tab on reel r2
 *   #/live?l=l1         -> live tab with class l1 open
 */
export function parseHash(hash: string): Route {
  const clean = hash.replace(/^#\/?/, "");
  const [path, query = ""] = clean.split("?");
  const tab = isTab(path) ? path : "reels";
  const params = new URLSearchParams(query);
  const route: Route = { tab };
  const productId = params.get("p");
  const reelId = params.get("r");
  const liveId = params.get("l");
  if (productId) route.productId = productId;
  if (reelId) route.reelId = reelId;
  if (liveId) route.liveId = liveId;
  return route;
}

export function buildHash(route: Route): string {
  const params = new URLSearchParams();
  if (route.productId) params.set("p", route.productId);
  else if (route.liveId) params.set("l", route.liveId);
  else if (route.reelId) params.set("r", route.reelId);
  const query = params.toString();
  return `#/${route.tab}${query ? `?${query}` : ""}`;
}

/** Absolute link for the current page, so a shared link opens the same screen. */
export function shareUrl(route: Route): string {
  return `${window.location.origin}${window.location.pathname}${buildHash(route)}`;
}
