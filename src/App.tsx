import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  commentBank,
  liveSessions,
  productCategories,
  products,
  reels,
  type Category,
  type LiveSession,
  type Product,
  type Reel,
} from "./data";
import * as I from "./icons";
import { LogoMark } from "./Logo";
import { Splash } from "./Splash";
import { buildHash, parseHash, shareUrl, type Tab } from "./router";
import { shareLink } from "./share";
import { useOverlayA11y } from "./a11y";
import {
  api,
  clearSessionToken,
  isCrossOriginApi,
  sessionToken,
  setSessionToken,
  signInHref,
  type ActiveAd,
  type BrandAd,
  type CheckoutInput,
  type MineAds,
  type SyncedState,
} from "./api";
import {
  COMMISSION_RATE,
  brandPlans,
  feeOn,
  findBrandPlan,
  findPromotionPlan,
  findSellerPlan,
  promotionPlans,
  sellerPlans,
  type SellerPlan,
} from "./ads";

type Msg = { name: string; text: string };
type HeartBit = { id: number; left: number };
type CartLine = { id: string; qty: number };
type OrderLine = { id: string; name: string; price: number; qty: number };
type Order = { id: string; at: number; lines: OrderLine[]; total: number; fee?: number; payout?: number };
type PostInput = { name: string; price: number; category: Category; image?: string };
type ActivityItem = { id: string; text: string; time: string };
type Stored = {
  items: Product[];
  liked: Record<string, boolean>;
  saved: Record<string, boolean>;
  cart: CartLine[];
  orders: Order[];
  views: Record<string, number>;
  following: Record<string, boolean>;
  reminders: Record<string, boolean>;
  shopTagline: string;
};

const categories: ("All" | Category)[] = ["All", ...productCategories];
type Cat = (typeof categories)[number];

const categoryEmoji: Record<Category, string> = {
  Fashion: "👗",
  Beauty: "✨",
  Food: "🍰",
  Digital: "📦",
};

const categoryTint: Record<Category, string> = {
  Fashion: "linear-gradient(140deg,#3b2a1c,#a16207)",
  Beauty: "linear-gradient(140deg,#4a1230,#db2777)",
  Food: "linear-gradient(140deg,#5a2410,#ea7a24)",
  Digital: "linear-gradient(140deg,#2b1a4d,#6d28d9)",
};

const baseActivity: ActivityItem[] = [
  { id: "a1", text: "3 people liked your last reel", time: "2h" },
  { id: "a2", text: "Nia started following your shop", time: "5h" },
  { id: "a3", text: "Seller School posted a new live class", time: "1d" },
];

const STORAGE_KEY = "rubixel.v1";

function loadStore(): Stored {
  const fallback: Stored = {
    items: products,
    liked: {},
    saved: { p2: true },
    cart: [],
    orders: [],
    views: {},
    following: {},
    reminders: {},
    shopTagline: "",
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const data = JSON.parse(raw) as Partial<Stored>;
    if (!Array.isArray(data.items) || data.items.length === 0) return fallback;
    // Older saves hold the image paths from before the app moved to a subpath.
    // Take the current path for every product that ships with the app.
    const current = new Map(products.map((p) => [p.id, p]));
    const items = data.items.map((p) => {
      const fresh = current.get(p.id);
      return fresh && p.image !== fresh.image ? { ...p, image: fresh.image } : p;
    });
    return {
      items,
      liked: data.liked ?? {},
      saved: data.saved ?? {},
      cart: Array.isArray(data.cart) ? data.cart : [],
      orders: Array.isArray(data.orders) ? data.orders : [],
      views: data.views ?? {},
      following: data.following ?? {},
      reminders: data.reminders ?? {},
      shopTagline: typeof data.shopTagline === "string" ? data.shopTagline : "",
    };
  } catch {
    return fallback;
  }
}

async function fileToPhoto(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });
    const scale = Math.min(1, 900 / Math.max(img.width, img.height));
    if (scale === 1 && file.size < 220_000) return dataUrl;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } catch {
    return dataUrl;
  }
}

function formatCount(n: number) {
  if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".0", "") + "k";
  return String(n);
}

export default function App() {
  const [splash, setSplash] = useState(true);
  const [initial] = useState(loadStore);
  const [tab, setTab] = useState<Tab>("reels");
  const [items, setItems] = useState<Product[]>(initial.items);
  const [posting, setPosting] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [activitySeen, setActivitySeen] = useState(true);
  const [activity, setActivity] = useState<ActivityItem[]>(baseActivity);
  const [cart, setCart] = useState<CartLine[]>(initial.cart);
  const [orders, setOrders] = useState<Order[]>(initial.orders);
  const [views, setViews] = useState<Record<string, number>>(initial.views);
  const [reelIndex, setReelIndex] = useState(0);
  const [reelDir, setReelDir] = useState<"up" | "down">("up");
  const [liked, setLiked] = useState<Record<string, boolean>>(initial.liked);
  const [saved, setSaved] = useState<Record<string, boolean>>(initial.saved);
  const [following, setFollowing] = useState<Record<string, boolean>>(initial.following);
  const [product, setProduct] = useState<Product | null>(null);
  const [commentsFor, setCommentsFor] = useState<Reel | null>(null);
  const [live, setLive] = useState<LiveSession | null>(null);
  const [reminders, setReminders] = useState<Record<string, boolean>>(initial.reminders);
  const [toast, setToast] = useState<string | null>(null);
  const [brandOpen, setBrandOpen] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);

  const overlayOpen = !!(
    product ||
    commentsFor ||
    live ||
    shopOpen ||
    cartOpen ||
    searchOpen ||
    activityOpen ||
    posting ||
    brandOpen ||
    plansOpen
  );

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const applyingRoute = useRef(false);
  const pushTimer = useRef<number | null>(null);
  const [serverOn, setServerOn] = useState(false);
  const [authTick, setAuthTick] = useState(0);
  const [promotions, setPromotions] = useState<ActiveAd[]>([]);
  const [brandAds, setBrandAds] = useState<BrandAd[]>([]);
  const [mine, setMine] = useState<MineAds>({ promotions: [], brands: [], plan: null, payments: false });
  const [paymentsOn, setPaymentsOn] = useState(false);
  const [shopTagline, setShopTagline] = useState(initial.shopTagline ?? "");

  useOverlayA11y(overlayOpen, () => {
    if (posting) {
      setPosting(false);
      setEditing(null);
    } else if (brandOpen) setBrandOpen(false);
    else if (plansOpen) setPlansOpen(false);
    else if (activityOpen) setActivityOpen(false);
    else if (searchOpen) setSearchOpen(false);
    else if (cartOpen) setCartOpen(false);
    else if (shopOpen) setShopOpen(false);
    else if (live) setLive(null);
    else if (commentsFor) setCommentsFor(null);
    else if (product) setProduct(null);
  });

  // The address bar keeps the tab and the open item, so links can be shared.
  useEffect(() => {
    function apply() {
      const route = parseHash(window.location.hash);
      applyingRoute.current = true;
      setTab(route.tab);
      if (route.reelId) {
        const index = reels.findIndex((r) => r.id === route.reelId);
        if (index >= 0) setReelIndex(index);
      }
      setProduct((route.productId && itemsRef.current.find((p) => p.id === route.productId)) || null);
      setLive((route.liveId && liveSessions.find((s) => s.id === route.liveId)) || null);
      setCommentsFor(null);
      setShopOpen(false);
      setCartOpen(false);
      setSearchOpen(false);
      setActivityOpen(false);
      setPosting(false);
    }
    if (!window.location.hash) {
      window.history.replaceState(null, "", buildHash({ tab: "reels" }));
    }
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);

  useEffect(() => {
    if (applyingRoute.current) {
      applyingRoute.current = false;
      return;
    }
    const next = buildHash({
      tab,
      productId: product?.id,
      liveId: live?.id,
      reelId: tab === "reels" && reels[reelIndex] ? reels[reelIndex].id : undefined,
    });
    if (window.location.hash === next) return;
    // Opening an item adds a history step, so Back closes it.
    if (product || live) window.history.pushState(null, "", next);
    else window.history.replaceState(null, "", next);
  }, [tab, product, live, reelIndex]);

  useEffect(() => {
    document.title = product
      ? `${product.name} · Rubixel`
      : live
        ? `${live.title} · Rubixel`
        : tab === "market"
          ? "Market · Rubixel"
          : tab === "live"
            ? "Live classes · Rubixel"
            : tab === "profile"
              ? "Your profile · Rubixel"
              : "Rubixel — Watch, shop, learn";
  }, [tab, product, live]);

  useEffect(() => {
    void api.event("tab", tab);
  }, [tab]);

  // Signing in or out on this page asks the app to read the account data again.
  useEffect(() => {
    const bump = () => setAuthTick((n) => n + 1);
    window.addEventListener("rubixel:auth", bump);
    return () => window.removeEventListener("rubixel:auth", bump);
  }, []);

  // Read the account data when the server has it, then send changes up.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const health = await api.health();
      if (!alive || !health.ok || !health.data.storage) return;
      const remote = await api.getState();
      if (!alive) return;
      let fresh = false;
      try {
        fresh = !localStorage.getItem(STORAGE_KEY);
      } catch {
        fresh = true;
      }
      if (remote.ok && remote.data.state && fresh) applyRemote(remote.data.state);

      const remoteOrders = await api.listOrders();
      if (!alive) return;
      if (remoteOrders.ok) {
        setOrders((local) => {
          const known = new Set(local.map((o) => o.id));
          const extra = remoteOrders.data.orders.filter((o) => !known.has(o.id));
          return [...local, ...extra].sort((a, b) => b.at - a.at);
        });
      }

      const remoteProducts = await api.listProducts();
      if (!alive) return;
      if (remoteProducts.ok && remoteProducts.data.products.length > 0) {
        setItems((local) => {
          const known = new Set(local.map((p) => p.id));
          return [...local, ...remoteProducts.data.products.filter((p) => !known.has(p.id))];
        });
      }
      if (alive) setServerOn(true);
    })();
    return () => {
      alive = false;
    };
  }, [authTick]);

  async function refreshAds() {
    const [res, own] = await Promise.all([api.listAds(), api.myAds()]);
    if (res.ok) {
      setPromotions(res.data.promotions);
      setBrandAds(res.data.brands);
      setPaymentsOn(res.data.payments);
    }
    if (own.ok) {
      setMine(own.data);
      setPaymentsOn(own.data.payments);
    }
  }

  // Stripe sends the buyer back here with the result in the query string.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("ad");
    if (!result) return;
    const sessionId = params.get("session_id") ?? "";
    params.delete("ad");
    params.delete("session_id");
    const rest = params.toString();
    // Clean the address bar so a reload does not repeat the check.
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`
    );
    if (result === "cancel") {
      notify("Payment cancelled. Your ad is not active.");
      return;
    }
    if (result !== "paid") return;
    if (!sessionId) {
      setTab("profile");
      void refreshAds();
      return;
    }
    void (async () => {
      const res = await api.confirmAd(sessionId);
      await refreshAds();
      const kind = res.ok ? res.data.kind : undefined;
      if (res.ok && res.data.status === "active") {
        if (kind === "brand") {
          setTab("market");
          notify("Payment received. Your brand ad is live in Market.");
        } else if (kind === "plan") {
          setTab("profile");
          notify("Payment received. Your seller plan is on.");
        } else {
          setTab("profile");
          setShopOpen(true);
          notify("Payment received. Your promotion is live in Market.");
        }
        addActivity("Payment received for a paid placement");
      } else if (res.ok) {
        notify("Payment received. It turns on in a moment.");
      } else if (res.status === 503) {
        notify("Payment is not connected yet.");
      } else {
        notify("Could not check the payment. Try again in a moment.");
      }
    })();
  }, []);

  useEffect(() => {
    void refreshAds();
  }, [tab, authTick]);

  async function startCheckout(input: CheckoutInput): Promise<string | null> {
    const res = await api.startCheckout(input);
    if (res.ok) {
      window.location.assign(res.data.url);
      return null;
    }
    if (res.status === 503) return "Payment is not connected yet. Add Stripe keys to turn on paid placements.";
    if (res.status === 409) return "This item is already active on your account.";
    if (res.status === 404) return "Post this product on the server first. Then try again.";
    if (res.status === 400) return "Check the form and try again.";
    return "Could not start the payment. Try again.";
  }

  useEffect(() => {
    if (!serverOn) return;
    if (pushTimer.current) window.clearTimeout(pushTimer.current);
    const snapshot: SyncedState = { liked, saved, cart, views, following, reminders };
    pushTimer.current = window.setTimeout(() => {
      void api.putState(snapshot);
    }, 900);
    return () => {
      if (pushTimer.current) window.clearTimeout(pushTimer.current);
    };
  }, [serverOn, liked, saved, cart, views, following, reminders]);

  function applyRemote(state: SyncedState) {
    if (state.liked) setLiked(state.liked);
    if (state.saved) setSaved(state.saved);
    if (state.following) setFollowing(state.following);
    if (state.reminders) setReminders(state.reminders);
    if (state.views) setViews(state.views);
    if (Array.isArray(state.cart)) setCart(state.cart);
  }

  async function shareScreen(kind: "reel" | "product" | "live", id: string, title: string) {
    const url = shareUrl(
      kind === "product"
        ? { tab: "market", productId: id }
        : kind === "live"
          ? { tab: "live", liveId: id }
          : { tab: "reels", reelId: id }
    );
    const result = await shareLink({ url, title, text: "On Rubixel" });
    notify(
      result === "failed"
        ? "Could not share. Copy the link in the address bar."
        : result === "copied"
          ? "Link copied"
          : "Shared"
    );
    void api.event("share", kind);
  }

  function notify(message: string) {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  }

  useEffect(() => () => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    const data: Stored = { items, liked, saved, cart, orders, views, following, reminders, shopTagline };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Storage is full or blocked. The demo still works in this tab.
    }
  }, [items, liked, saved, cart, orders, views, following, reminders, shopTagline]);

  useEffect(() => {
    if (tab !== "reels" || overlayOpen) return;
    const t = window.setTimeout(() => {
      setReelDir("up");
      setReelIndex((i) => (i + 1) % reels.length);
    }, 9000);
    return () => window.clearTimeout(t);
  }, [tab, reelIndex, overlayOpen]);

  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [tab]);

  const reel = reels[reelIndex];
  const reelProduct = reel.productId ? items.find((p) => p.id === reel.productId) : undefined;

  function toggleLike(id: string) {
    setLiked((m) => ({ ...m, [id]: !m[id] }));
  }

  function likeReel(id: string) {
    setLiked((m) => (m[id] ? m : { ...m, [id]: true }));
  }

  function toggleSave(p: Product) {
    const next = !saved[p.id];
    setSaved((m) => ({ ...m, [p.id]: next }));
    notify(next ? "Saved to your list" : "Removed from your list");
  }

  function toggleFollow(handle: string) {
    const next = !following[handle];
    setFollowing((m) => ({ ...m, [handle]: next }));
    notify(next ? `Following ${handle}` : `Unfollowed ${handle}`);
  }

  function toggleReminder(id: string) {
    const next = !reminders[id];
    setReminders((m) => ({ ...m, [id]: next }));
    notify(next ? "Reminder set" : "Reminder removed");
  }

  function goReel(delta: number) {
    setReelDir(delta > 0 ? "up" : "down");
    setReelIndex((i) => (i + delta + reels.length) % reels.length);
  }

  function openReelById(id: string) {
    const index = reels.findIndex((r) => r.id === id);
    if (index >= 0) {
      setReelIndex(index);
      setTab("reels");
    }
  }

  const savedProducts = items.filter((p) => saved[p.id]);
  const likedReels = reels.filter((r) => liked[r.id]);
  const myProducts = items.filter((p) => p.handle === "@you.creator");
  const sellerPlan = findSellerPlan(mine.plan?.plan ?? "free") ?? sellerPlans[0];
  const cartCount = cart.reduce((n, l) => n + l.qty, 0);
  const orderCount = orders.reduce(
    (n, o) => n + o.lines.reduce((s, l) => s + l.qty, 0),
    0
  );

  function openProduct(p: Product) {
    setViews((v) => ({ ...v, [p.id]: (v[p.id] ?? 0) + 1 }));
    setProduct(p);
    void api.event("product_open", p.id);
  }

  function addToCart(p: Product) {
    setCart((lines) => {
      const found = lines.find((l) => l.id === p.id);
      return found
        ? lines.map((l) => (l.id === p.id ? { ...l, qty: l.qty + 1 } : l))
        : [...lines, { id: p.id, qty: 1 }];
    });
    notify(`${p.name} added to cart`);
  }

  function changeQty(id: string, delta: number) {
    setCart((lines) =>
      lines
        .map((l) => (l.id === id ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0)
    );
  }

  function addActivity(text: string) {
    setActivity((list) => [
      { id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, time: "now" },
      ...list,
    ]);
    setActivitySeen(false);
  }

  async function placeOrder() {
    const lines: OrderLine[] = cart
      .map((l) => {
        const p = items.find((x) => x.id === l.id);
        return p ? { id: p.id, name: p.name, price: p.price, qty: l.qty } : null;
      })
      .filter((l): l is OrderLine => l !== null);
    if (lines.length === 0) return;
    const total = Math.round(lines.reduce((sum, l) => sum + l.price * l.qty, 0) * 100) / 100;
    const sent = await api.placeOrder(cart.map((l) => ({ id: l.id, qty: l.qty })));
    const localSplit = feeOn(total);
    const order: Order = sent.ok
      ? {
          id: sent.data.order.id,
          at: sent.data.order.at,
          lines: sent.data.order.lines,
          total: sent.data.order.total,
          fee: sent.data.order.fee ?? localSplit.fee,
          payout: sent.data.order.payout ?? localSplit.payout,
        }
      : { id: `order-${Date.now()}`, at: Date.now(), lines, total, fee: localSplit.fee, payout: localSplit.payout };
    setOrders((o) => [order, ...o]);
    setCart([]);
    addActivity(
      `Order placed: ${lines.reduce((n, l) => n + l.qty, 0)} items · $${total.toFixed(2)} · fee $${(order.fee ?? 0).toFixed(2)}`
    );
    notify(sent.ok ? "Order placed and saved to your account" : "Order saved on this device");
    void api.event("order", String(total));
  }

  function deleteProduct(id: string) {
    setItems((list) => list.filter((p) => p.id !== id));
    setCart((lines) => lines.filter((l) => l.id !== id));
    void api.deleteProduct(id);
    void refreshAds();
    notify("Product removed from your shop");
  }

  function publishProduct(input: PostInput) {
    if (editing) {
      setItems((list) =>
        list.map((p) =>
          p.id === editing.id
            ? {
                ...p,
                name: input.name,
                price: input.price,
                category: input.category,
                image: input.image,
                emoji: input.image ? undefined : categoryEmoji[input.category],
                tint: categoryTint[input.category],
              }
            : p
        )
      );
      setEditing(null);
      setPosting(false);
      setShopOpen(true);
      notify("Product updated");
      const updated = itemsRef.current.find((p) => p.id === editing.id);
      if (updated) void api.saveProduct({ ...updated, image: input.image });
      return;
    }
    if (myProducts.length >= sellerPlan.listings) {
      setPosting(false);
      setShopOpen(true);
      notify(`Your ${sellerPlan.name} plan allows ${sellerPlan.listings} listings. Upgrade to add more.`);
      return;
    }
    const created: Product = {
      id: `mine-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: input.name,
      price: input.price,
      seller: "You",
      handle: "@you.creator",
      category: input.category,
      badge: "Local",
      rating: 0,
      reviews: 0,
      sales: [0, 0, 0, 0, 0, 0, 0],
      description:
        "Posted from your shop in this demo. Buyers can find it in the Market and save it for later.",
      points: ["Posted just now", `Category: ${input.category}`],
      image: input.image,
      emoji: categoryEmoji[input.category],
      tint: categoryTint[input.category],
      stock: "In stock",
    };
    setItems((list) => [created, ...list]);
    setPosting(false);
    setTab("market");
    setProduct(created);
    void api.saveProduct(created);
    addActivity(`Your product “${created.name}” is now in Market`);
    notify("Your product is live in Market");
  }

  return (
    <div className="stage">
      <div className={`app ${tab === "reels" ? "reel-mode" : ""}`}>
        <Header
          tab={tab}
          cartCount={cartCount}
          unread={!activitySeen}
          onSearch={() => setSearchOpen(true)}
          onCart={() => setCartOpen(true)}
          onActivity={() => {
            setActivityOpen(true);
            setActivitySeen(true);
          }}
        />

        <main className={`main${overlayOpen ? " locked" : ""}`} ref={mainRef}>
          {tab === "reels" && (
            <ReelsView
              reel={reel}
              dir={reelDir}
              paused={overlayOpen}
              liked={!!liked[reel.id]}
              saved={!!(reelProduct && saved[reelProduct.id])}
              following={!!following[reel.handle]}
              product={reelProduct}
              onLike={() => toggleLike(reel.id)}
              onDoubleLike={() => likeReel(reel.id)}
              onSave={() => reelProduct && toggleSave(reelProduct)}
              onFollow={() => toggleFollow(reel.handle)}
              onComments={() => setCommentsFor(reel)}
              onShare={() => void shareScreen("reel", reel.id, `${reel.handle} on Rubixel`)}
              onShop={openProduct}
              onNext={() => goReel(1)}
              onPrev={() => goReel(-1)}
            />
          )}

          {tab === "market" && (
            <Market
              items={items}
              saved={saved}
              promotions={promotions}
              brands={brandAds}
              onSave={toggleSave}
              onOpen={openProduct}
              onPost={() => {
                setEditing(null);
                setPosting(true);
              }}
              onAdvertise={() => setBrandOpen(true)}
              onNotify={notify}
            />
          )}

          {tab === "live" && (
            <LiveTab
              reminders={reminders}
              onToggleReminder={toggleReminder}
              onJoin={setLive}
              onNotify={notify}
            />
          )}

          {tab === "profile" && (
            <Profile
              savedProducts={savedProducts}
              likedReels={likedReels}
              myProductCount={myProducts.length}
              orderCount={orderCount}
              onOpenProduct={openProduct}
              onOpenReel={openReelById}
              onOpenShop={() => setShopOpen(true)}
              onOpenPlans={() => setPlansOpen(true)}
              planName={sellerPlan.name}
              onNotify={notify}
            />
          )}
        </main>

        <nav className="nav" aria-label="Main">
          <NavBtn active={tab === "reels"} label="Reels" onClick={() => setTab("reels")}>
            <I.Reels size={23} filled={tab === "reels"} />
          </NavBtn>
          <NavBtn active={tab === "market"} label="Market" onClick={() => setTab("market")}>
            <I.Bag size={23} />
          </NavBtn>
          <NavBtn active={tab === "live"} label="Live" onClick={() => setTab("live")} live>
            <I.Broadcast size={23} />
          </NavBtn>
          <NavBtn active={tab === "profile"} label="Profile" onClick={() => setTab("profile")}>
            <I.User size={23} />
          </NavBtn>
        </nav>

        {product && (
          <ProductSheet
            product={product}
            saved={!!saved[product.id]}
            following={!!following[product.handle]}
            onSave={() => toggleSave(product)}
            onFollow={() => toggleFollow(product.handle)}
            onAdd={() => addToCart(product)}
            onShare={() => void shareScreen("product", product.id, product.name)}
            activeAd={promotions.find((a) => a.productId === product.id)}
            discount={sellerPlan.promoDiscount}
            verified={product.handle === "@you.creator" && sellerPlan.verifiedBadge}
            paymentsOn={paymentsOn}
            onPromote={(planId) => startCheckout({ kind: "promotion", productId: product.id, plan: planId })}
            onClose={() => setProduct(null)}
            onNotify={notify}
          />
        )}

        {commentsFor && (
          <CommentsSheet reel={commentsFor} onClose={() => setCommentsFor(null)} />
        )}

        {live && (
          <LiveRoom
            key={live.id}
            session={live}
            following={!!following[live.handle]}
            pinned={live.productId ? items.find((p) => p.id === live.productId) : undefined}
            onFollow={() => toggleFollow(live.handle)}
            onAddToCart={addToCart}
            onDonate={(amount) => {
              addActivity(`You sent a $${amount} gift to ${live.host}`);
              notify(`You sent a $${amount} gift. Demo only.`);
            }}
            onClose={() => setLive(null)}
          />
        )}

        {shopOpen && (
          <ShopSheet
            products={myProducts}
            saved={saved}
            views={views}
            orders={orders}
            promotions={promotions}
            plan={sellerPlan}
            planExpiresAt={mine.plan?.expiresAt}
            tagline={shopTagline}
            onTagline={setShopTagline}
            onPlans={() => {
              setShopOpen(false);
              setPlansOpen(true);
            }}
            onClose={() => setShopOpen(false)}
            onAdd={() => {
              setShopOpen(false);
              setEditing(null);
              setPosting(true);
            }}
            onEdit={(p) => {
              setShopOpen(false);
              setEditing(p);
              setPosting(true);
            }}
            onOpen={(p) => {
              setShopOpen(false);
              openProduct(p);
            }}
            onDelete={deleteProduct}
          />
        )}

        {cartOpen && (
          <CartSheet
            items={items}
            cart={cart}
            onChangeQty={changeQty}
            onPlace={placeOrder}
            onClose={() => setCartOpen(false)}
          />
        )}

        {searchOpen && (
          <GlobalSearch
            items={items}
            onClose={() => setSearchOpen(false)}
            onProduct={(p) => {
              setSearchOpen(false);
              openProduct(p);
            }}
            onReel={(id) => {
              setSearchOpen(false);
              openReelById(id);
            }}
            onLive={(s) => {
              setSearchOpen(false);
              setLive(s);
            }}
          />
        )}

        {activityOpen && (
          <ActivitySheet activity={activity} onClose={() => setActivityOpen(false)} />
        )}

        {posting && (
          <PostProductSheet
            key={editing?.id ?? "new"}
            initial={editing ?? undefined}
            onClose={() => {
              setPosting(false);
              setEditing(null);
            }}
            onPublish={publishProduct}
          />
        )}

        {brandOpen && (
          <BrandAdsSheet
            paymentsOn={paymentsOn}
            onBuy={(brand, text, planId) => startCheckout({ kind: "brand", brand, text, plan: planId })}
            onClose={() => setBrandOpen(false)}
          />
        )}

        {plansOpen && (
          <PlansSheet
            current={sellerPlan}
            expiresAt={mine.plan?.expiresAt}
            paymentsOn={paymentsOn}
            onBuy={(planId) => startCheckout({ kind: "plan", plan: planId })}
            onClose={() => setPlansOpen(false)}
          />
        )}

        {toast && (
          <div className="toast" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </div>

      {splash && <Splash onDone={() => setSplash(false)} />}
    </div>
  );
}

function Header({
  tab,
  cartCount,
  unread,
  onSearch,
  onCart,
  onActivity,
}: {
  tab: Tab;
  cartCount: number;
  unread: boolean;
  onSearch: () => void;
  onCart: () => void;
  onActivity: () => void;
}) {
  return (
    <header className={`header ${tab === "reels" ? "over" : ""}`}>
      <div className="brand">
        <span className="brand-mark">
          <LogoMark size={30} />
        </span>
        <span className="brand-name">
          Rubi<span className="brand-x">x</span>el
        </span>
      </div>
      <div className="head-actions">
        <button className="icon-btn" aria-label="Search" onClick={onSearch}>
          <I.Search size={20} />
        </button>
        <button className="icon-btn" aria-label="Cart" onClick={onCart}>
          <I.Bag size={21} />
          {cartCount > 0 && <span className="icon-badge">{cartCount > 9 ? "9+" : cartCount}</span>}
        </button>
        <button className="icon-btn" aria-label="Activity" onClick={onActivity}>
          <I.Bell size={21} />
          {unread && <span className="icon-dot" />}
        </button>
      </div>
    </header>
  );
}

function NavBtn({
  active,
  label,
  onClick,
  live,
  children,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  live?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button className={`nav-btn ${active ? "on" : ""}`} onClick={onClick} aria-label={label}>
      {children}
      <span>{label}</span>
      {live && <i className="nav-live-dot" />}
    </button>
  );
}

function ReelsView(props: {
  reel: Reel;
  dir: "up" | "down";
  paused: boolean;
  liked: boolean;
  saved: boolean;
  following: boolean;
  product?: Product;
  onLike: () => void;
  onDoubleLike: () => void;
  onSave: () => void;
  onFollow: () => void;
  onComments: () => void;
  onShare: () => void;
  onShop: (p: Product) => void;
  onNext: () => void;
  onPrev: () => void;
}) {
  const { reel, product } = props;
  const touchY = useRef<number | null>(null);
  const lastTap = useRef(0);

  function handleTouchStart(e: React.TouchEvent) {
    touchY.current = e.touches[0].clientY;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (touchY.current === null) return;
    const dy = e.changedTouches[0].clientY - touchY.current;
    if (Math.abs(dy) > 55) {
      if (dy < 0) props.onNext();
      else props.onPrev();
    }
    touchY.current = null;
  }

  return (
    <section
      className={`reels ${props.dir === "up" ? "in-up" : "in-down"}`}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      key={reel.id}
    >
      <img
        className={`reel-media${props.paused ? " paused" : ""}`}
        src={reel.image}
        alt={reel.caption}
      />
      <div className="reel-shade" />

      <div className="progress">
        {reels.map((r) => (
          <span key={r.id}>
            <i
              className={`${r.id === reel.id ? "running" : ""}${
                r.id === reel.id && props.paused ? " paused" : ""
              }`}
              style={reels.findIndex((x) => x.id === r.id) < reels.findIndex((x) => x.id === reel.id) ? { transform: "scaleX(1)" } : undefined}
            />
          </span>
        ))}
      </div>

      <div className="reel-nav">
        <button className="glass-btn" aria-label="Previous reel" onClick={props.onPrev}>
          <I.ChevronUp size={20} />
        </button>
        <button className="glass-btn" aria-label="Next reel" onClick={props.onNext}>
          <I.ChevronDown size={20} />
        </button>
      </div>

      {reel.sponsored && <span className="sponsored">Sponsored</span>}

      <div className="rail">
        <button className="rail-btn" onClick={props.onLike} aria-label="Like">
          <I.Heart size={29} filled={props.liked} color={props.liked ? "#ff3d6e" : "#fff"} />
          <span>{formatCount(reel.likes + (props.liked ? 1 : 0))}</span>
        </button>
        <button className="rail-btn" onClick={props.onComments} aria-label="Comments">
          <I.Comment size={27} />
          <span>{formatCount(reel.comments)}</span>
        </button>
        <button className="rail-btn" onClick={props.onSave} aria-label="Save">
          <I.Bookmark size={26} filled={props.saved} />
          <span>Save</span>
        </button>
        <button className="rail-btn" onClick={props.onShare} aria-label="Share">
          <I.Send size={25} />
          <span>{formatCount(reel.shares)}</span>
        </button>
      </div>

      <div className="reel-info">
        <div className="reel-user">
          <span className="avatar sm" style={{ background: reel.color }}>
            {reel.avatar}
          </span>
          <span className="handle">{reel.handle}</span>
          <button className={`follow-btn ${props.following ? "on" : ""}`} onClick={props.onFollow}>
            {props.following ? "Following" : "Follow"}
          </button>
        </div>

        {product && (
          <button className="reel-product" onClick={() => props.onShop(product)}>
            <span
              className="product-thumb"
              style={{ background: product.tint }}
            >
              {product.image ? <img src={product.image} alt="" /> : <span>{product.emoji}</span>}
            </span>
            <span className="rp-text">
              <b>
                {product.emoji ? "" : ""}
                {product.name}
              </b>
              <small>${product.price} · {product.seller}</small>
            </span>
            <span className="rp-cta">
              Shop <I.ChevronRight size={14} />
            </span>
          </button>
        )}

        <p className="caption">
          {reel.caption} <b>{reel.hashtags}</b>
        </p>

        <div className="audio">
          <I.Music size={14} />
          <div className="marquee">
            <span>{reel.audio}</span>
            <span>{reel.audio}</span>
          </div>
        </div>
      </div>

      <button
        className="tap-layer"
        aria-label="Like this reel"
        onClick={() => {
          const now = Date.now();
          if (now - lastTap.current < 320) props.onDoubleLike();
          lastTap.current = now;
        }}
      />
    </section>
  );
}

function Market(props: {
  items: Product[];
  saved: Record<string, boolean>;
  promotions: ActiveAd[];
  brands: BrandAd[];
  onSave: (p: Product) => void;
  onOpen: (p: Product) => void;
  onPost: () => void;
  onAdvertise: () => void;
  onNotify: (m: string) => void;
}) {
  const [cat, setCat] = useState<Cat>("All");
  const [query, setQuery] = useState("");

  // Paid promotions push their products to the top of the list.
  // A higher plan shows first.
  const promoted = new Map(props.promotions.map((ad) => [ad.productId, ad]));
  const rank = (p: Product) => {
    const ad = promoted.get(p.id);
    return ad ? findPromotionPlan(ad.plan)?.price ?? 1 : 0;
  };
  const q = query.trim().toLowerCase();
  const list = props.items
    .filter(
      (p) =>
        (cat === "All" || p.category === cat) &&
        (q === "" ||
          p.name.toLowerCase().includes(q) ||
          p.seller.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q))
    )
    .sort((a, b) => rank(b) - rank(a));
  const paidCount = list.reduce((n, p) => n + (promoted.has(p.id) ? 1 : 0), 0);

  return (
    <div className="page">
      <div className="page-head market-head">
        <div>
          <h1>Market</h1>
          <p>Ads and products from people who build.</p>
        </div>
        <div className="market-actions">
          <button className="advertise-btn" onClick={props.onAdvertise}>
            <I.Star size={13} />
            Advertise
          </button>
          <button className="post-btn" onClick={props.onPost}>
            <I.Plus size={15} /> Post
          </button>
        </div>
      </div>

      <div className="search">
        <I.Search size={18} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search shops and products"
          aria-label="Search products"
        />
        {query && (
          <button className="clear" onClick={() => setQuery("")} aria-label="Clear search">
            <I.Close size={15} />
          </button>
        )}
      </div>

      <div className="chips">
        {categories.map((c) => (
          <button key={c} className={`chip ${cat === c ? "on" : ""}`} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>

      {cat === "All" && q === "" && (
        <>
          {props.brands.length > 0 && (
            <div className="brand-zone" aria-label="Brand ads">
              {props.brands.map((ad) => {
                const plan = findBrandPlan(ad.plan);
                const shape =
                  plan?.id === "brand-premium" ? "premium" : plan?.id === "brand-banner" ? "banner" : "sponsored";
                return (
                  <aside key={ad.id} className={`brand-ad ${shape}`}>
                    <div className="brand-copy">
                      <span className="promo-tag">{plan?.name ?? "Brand ad"}</span>
                      <b>{ad.brand}</b>
                      <p>{ad.text}</p>
                    </div>
                    <span className="brand-paid">Paid placement</span>
                  </aside>
                );
              })}
            </div>
          )}
          <div className="promo">
            <div>
              <span className="promo-tag">For sellers</span>
              <h3>Sell where people already watch.</h3>
              <p>Basic listing is free. Pay $2 to $10 for a featured spot at the top of Market. Brands can advertise here too.</p>
            </div>
            <button className="promo-btn" onClick={props.onPost}>
              Post a product
            </button>
          </div>
        </>
      )}

      <div className="market-meta">
        <span>{list.length} products</span>
        <button onClick={() => props.onNotify("Paid ads show first, then best sellers")}>Best sellers</button>
      </div>

      {paidCount > 0 && (
        <p className="ad-note">Featured, Premium and Top products are paid placements. They show first in Market.</p>
      )}

      {list.length === 0 ? (
        <div className="empty">
          <I.Search size={28} />
          <p>No product matches “{query}”.</p>
          <button onClick={() => { setQuery(""); setCat("All"); }}>Clear filters</button>
        </div>
      ) : (
        <div className="grid">
          {list.map((p) => (
            <div
              key={p.id}
              className="p-card"
              role="button"
              tabIndex={0}
              onClick={() => props.onOpen(p)}
              onKeyDown={(e) => e.key === "Enter" && props.onOpen(p)}
            >
              <div className="p-thumb" style={{ background: p.tint }}>
                {p.image ? (
                  <img src={p.image} alt={p.name} loading="lazy" decoding="async" />
                ) : (
                  <span className="p-emoji">{p.emoji}</span>
                )}
                {promoted.has(p.id) ? (
                  <span className="p-badge ad">
                    {findPromotionPlan(promoted.get(p.id)?.plan ?? "")?.badge ?? "Sponsored"}
                  </span>
                ) : (
                  <span className={`p-badge ${p.badge === "Ad" ? "ad" : ""}`}>{p.badge}</span>
                )}
                <button
                  className="p-save"
                  aria-label="Save product"
                  onClick={(e) => {
                    e.stopPropagation();
                    props.onSave(p);
                  }}
                >
                  <I.Bookmark size={17} filled={!!props.saved[p.id]} />
                </button>
              </div>
              <div className="p-meta">
                <div className="p-price">${p.price}</div>
                <div className="p-name">{p.name}</div>
                <div className="p-seller">
                  {p.seller} ·{" "}
                  {p.reviews === 0 ? (
                    <span className="new-pill">New</span>
                  ) : (
                    <>
                      <I.Star size={12} filled /> {p.rating}
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="page-pad" />
    </div>
  );
}

function LiveTab(props: {
  reminders: Record<string, boolean>;
  onToggleReminder: (id: string) => void;
  onJoin: (s: LiveSession) => void;
  onNotify: (m: string) => void;
}) {
  const liveNow = liveSessions.filter((s) => s.isLive);
  const upcoming = liveSessions.filter((s) => !s.isLive && s.start !== "Replay");
  const replays = liveSessions.filter((s) => s.start === "Replay");

  return (
    <div className="page">
      <div className="page-head">
        <h1>Live</h1>
        <p>Join a class. Learn a business idea. Ask anything.</p>
      </div>

      {liveNow.map((s) => (
        <div className="live-card" key={s.id}>
          <div className="live-card-media">
            <img src={s.image} alt={s.title} loading="lazy" decoding="async" />
            <div className="live-card-shade" />
            <span className="live-pill">
              <i className="dot-live" /> LIVE
            </span>
            <span className="live-eyes">
              <I.Eye size={14} /> {formatCount(s.viewers)}
            </span>
            <div className="live-card-title">
              <span className="topic">{s.topic}</span>
              <h2>{s.title}</h2>
              <div className="live-host-row">
                <span className="avatar xs" style={{ background: s.color }}>
                  {s.avatar}
                </span>
                <span>{s.host}</span>
                <span className="dot-sep">·</span>
                <span>{s.handle}</span>
              </div>
            </div>
          </div>
          <div className="live-card-body">
            <p>{s.description}</p>
            <button className="primary-btn" onClick={() => props.onJoin(s)}>
              <I.Broadcast size={18} /> Join live
            </button>
          </div>
        </div>
      ))}

      <div className="section-head">
        <h3>Starting soon</h3>
        <span>{upcoming.length} classes</span>
      </div>

      <div className="stack">
        {upcoming.map((s) => (
          <div className="up-card" key={s.id}>
            <img src={s.image} alt="" loading="lazy" decoding="async" />
            <div className="up-body">
              <span className="up-time">{s.start}</span>
              <b>{s.title}</b>
              <small>
                {s.host} · {s.topic}
              </small>
            </div>
            <button
              className={`remind ${props.reminders[s.id] ? "on" : ""}`}
              onClick={() => props.onToggleReminder(s.id)}
              aria-label={props.reminders[s.id] ? "Remove reminder" : "Set reminder"}
            >
              {props.reminders[s.id] ? <I.Check size={17} /> : <I.Bell size={17} />}
            </button>
          </div>
        ))}
      </div>

      <div className="section-head">
        <h3>Replays</h3>
        <span>Watch again</span>
      </div>

      <div className="stack">
        {replays.map((s) => (
          <button className="replay" key={s.id} onClick={() => props.onJoin(s)}>
            <span className="replay-thumb">
              <img src={s.image} alt="" loading="lazy" decoding="async" />
              <span className="replay-play">
                <I.Play size={26} filled />
              </span>
              <span className="replay-time">{s.duration}</span>
            </span>
            <span className="replay-text">
              <small>{s.topic}</small>
              <b>{s.title}</b>
              <span>{s.host}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="page-pad" />
    </div>
  );
}

function Profile(props: {
  savedProducts: Product[];
  likedReels: Reel[];
  myProductCount: number;
  orderCount: number;
  onOpenProduct: (p: Product) => void;
  onOpenReel: (id: string) => void;
  onOpenShop: () => void;
  onOpenPlans: () => void;
  planName: string;
  onNotify: (m: string) => void;
}) {
  const [view, setView] = useState<"saved" | "liked">("saved");

  return (
    <div className="page profile">
      <div className="profile-top">
        <span className="avatar lg" style={{ background: "linear-gradient(140deg,#ff5c8a,#a855f7)" }}>
          YOU
        </span>
        <div className="profile-stats">
          <div>
            <b>12</b>
            <span>Reels</span>
          </div>
          <div>
            <b>348</b>
            <span>Followers</span>
          </div>
          <div>
            <b>{props.orderCount}</b>
            <span>Orders</span>
          </div>
        </div>
      </div>
      <h1 className="profile-name">You</h1>
      <p className="profile-handle">@you.creator</p>
      <p className="profile-bio">Learning to build. Watching, shopping and taking notes.</p>

      <div className="profile-actions">
        <button className="soft-btn" onClick={() => props.onNotify("Profile editing opens in the full app")}>
          Edit profile
        </button>
        <button className="soft-btn" onClick={props.onOpenShop}>
          <I.Plus size={16} /> Open shop
        </button>
      </div>

      <AccountCard />

      <div className="shop-card">
        <div>
          <span className="promo-tag">Your shop</span>
          <b>
            {props.myProductCount} {props.myProductCount === 1 ? "product" : "products"}
          </b>
          <small>Sell a product or a class in the feed.</small>
        </div>
        <button className="primary-btn sm" onClick={props.onOpenShop}>
          {props.myProductCount ? "Manage" : "Start"}
        </button>
      </div>

      <div className="shop-card">
        <div>
          <span className="promo-tag">Seller plan</span>
          <b>{props.planName}</b>
          <small>Listings, analytics, ads and more.</small>
        </div>
        <button className="primary-btn sm" onClick={props.onOpenPlans}>
          Plans
        </button>
      </div>

      <div className="seg">
        <button className={view === "saved" ? "on" : ""} onClick={() => setView("saved")}>
          Saved <span>{props.savedProducts.length}</span>
        </button>
        <button className={view === "liked" ? "on" : ""} onClick={() => setView("liked")}>
          Liked <span>{props.likedReels.length}</span>
        </button>
      </div>

      {view === "saved" ? (
        props.savedProducts.length === 0 ? (
          <div className="empty">
            <I.Bookmark size={26} />
            <p>Nothing saved yet. Tap the bookmark on a product.</p>
          </div>
        ) : (
          <div className="grid">
            {props.savedProducts.map((p) => (
              <div
                key={p.id}
                className="p-card"
                role="button"
                tabIndex={0}
                onClick={() => props.onOpenProduct(p)}
                onKeyDown={(e) => e.key === "Enter" && props.onOpenProduct(p)}
              >
                <div className="p-thumb" style={{ background: p.tint }}>
                  {p.image ? (
                  <img src={p.image} alt={p.name} loading="lazy" decoding="async" />
                ) : (
                  <span className="p-emoji">{p.emoji}</span>
                )}
                </div>
                <div className="p-meta">
                  <div className="p-price">${p.price}</div>
                  <div className="p-name">{p.name}</div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : props.likedReels.length === 0 ? (
        <div className="empty">
          <I.Heart size={26} />
          <p>You have not liked a reel yet.</p>
        </div>
      ) : (
        <div className="grid">
          {props.likedReels.map((r) => (
            <button key={r.id} className="liked-tile" onClick={() => props.onOpenReel(r.id)}>
              <img src={r.image} alt="" />
              <span className="liked-cover">
                <I.Play size={24} filled />
              </span>
              <span className="liked-handle">{r.handle}</span>
            </button>
          ))}
        </div>
      )}
      <LegalLinks note="Legal pages:" />
      <div className="page-pad" />
    </div>
  );
}

/** Links to the three legal pages. They are real files, not app routes. */
function LegalLinks(props: { note?: string }) {
  const base = import.meta.env.BASE_URL;
  return (
    <p className="legal-line">
      {props.note ? `${props.note} ` : ""}
      <a href={`${base}privacy/`}>Privacy Policy</a>
      <span aria-hidden="true"> · </span>
      <a href={`${base}terms/`}>Terms of Use</a>
      <span aria-hidden="true"> · </span>
      <a href={`${base}seller-rules/`}>Seller Rules</a>
    </p>
  );
}

function AccountCard() {
  const [state, setState] = useState<"loading" | "off" | "in" | "out">("loading");
  const [label, setLabel] = useState("");
  const crossOrigin = isCrossOriginApi();

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (crossOrigin) {
        // GitHub Pages copy: the sign-in code comes back in the address bar.
        const params = new URLSearchParams(window.location.search);
        const code = params.get("auth_code");
        if (code) {
          params.delete("auth_code");
          const rest = params.toString();
          window.history.replaceState(
            null,
            "",
            `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`
          );
          const res = await api.exchangeCode(code);
          if (!alive) return;
          if (res.ok) {
            setSessionToken(res.data.token);
            setLabel(res.data.user.name || res.data.user.email || "Signed in");
            setState("in");
          } else {
            setState("out");
          }
          return;
        }
        if (!sessionToken()) {
          if (alive) setState("out");
          return;
        }
        const res = await api.session();
        if (!alive) return;
        if (res.ok) {
          if (res.data.user) {
            setLabel(res.data.user.name || res.data.user.email || "Signed in");
            setState("in");
          } else {
            clearSessionToken();
            setState("out");
          }
        } else if (res.status === 401) {
          clearSessionToken();
          setState("out");
        } else {
          setState("off");
        }
        return;
      }
      try {
        const response = await fetch("/auth/freebuff/session", { credentials: "same-origin" });
        if (!response.ok) {
          if (alive) setState("off");
          return;
        }
        const data = (await response.json()) as { user?: { name?: string; email?: string } | null };
        if (!alive) return;
        if (data.user) {
          setLabel(data.user.name || data.user.email || "Signed in");
          setState("in");
        } else {
          setState("out");
        }
      } catch {
        if (alive) setState("off");
      }
    })();
    return () => {
      alive = false;
    };
  }, [crossOrigin]);

  async function handleSignOut() {
    await api.signOut();
    clearSessionToken();
    setLabel("");
    setState("out");
    // Reload so the signed-in shop and orders leave this page.
    window.location.assign(`${window.location.pathname}#/profile`);
  }

  if (state === "loading" || state === "off") return null;

  return (
    <>
      <div className="account-card">
        {state === "in" ? (
          <>
            <div>
              <b>{label}</b>
              <small>Saved items, orders, shop and plan follow this account.</small>
            </div>
            {crossOrigin ? (
              <button type="button" className="soft-btn sm" onClick={() => void handleSignOut()}>
                Sign out
              </button>
            ) : (
              <form method="post" action="/auth/freebuff/signout">
                <button type="submit" className="soft-btn sm">
                  Sign out
                </button>
              </form>
            )}
          </>
        ) : (
          <>
            <div>
              <b>Keep your data</b>
              <small>Sign in with Freebuff to use your saved items, shop and orders on any device.</small>
            </div>
            <a className="primary-btn sm" href={signInHref("/#/profile")}>
              Sign in
            </a>
          </>
        )}
      </div>
      {state === "out" && <LegalLinks note="By signing in, you agree to the" />}
    </>
  );
}

function PostProductSheet(props: {
  initial?: Product;
  onClose: () => void;
  onPublish: (p: PostInput) => void;
}) {
  const edit = props.initial;
  const [name, setName] = useState(edit?.name ?? "");
  const [price, setPrice] = useState(edit ? String(edit.price) : "");
  const [category, setCategory] = useState<Category>(edit?.category ?? "Fashion");
  const [image, setImage] = useState<string | undefined>(edit?.image);
  const [error, setError] = useState("");

  function readPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("Photo must be 8 MB or smaller.");
      return;
    }
    setError("");
    void fileToPhoto(file)
      .then((photo) => setImage(photo))
      .catch(() => setError("Could not read that photo. Try another file."));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError("Enter a product name.");
      return;
    }
    const value = Number(price.replace(",", "."));
    if (!Number.isFinite(value) || value <= 0) {
      setError("Enter a price above 0.");
      return;
    }
    if (value > 1_000_000) {
      setError("Price must be under 1,000,000.");
      return;
    }
    props.onPublish({
      name: name.trim(),
      price: Math.round(value * 100) / 100,
      category,
      image,
    });
  }

  return (
    <div className="sheet-wrap" onClick={props.onClose}>
      <form className="sheet post-sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <div className="post-head">
          <div>
            <h2>{edit ? "Edit product" : "Post a product"}</h2>
            <p>{edit ? "Change the details and save." : "Put it in Market for buyers to find."}</p>
          </div>
          <button type="button" className="icon-btn" onClick={props.onClose} aria-label="Close">
            <I.Close size={20} />
          </button>
        </div>

        <div className="post-body">
          <label className="photo-drop">
            {image ? (
              <img src={image} alt="Product preview" />
            ) : (
              <span className="photo-empty">
                <I.Plus size={22} />
                <b>Add a photo</b>
                <small>PNG or JPG, up to 8 MB</small>
              </span>
            )}
            <input type="file" accept="image/*" onChange={readPhoto} aria-label="Product photo" />
            {image && <span className="photo-change">Change photo</span>}
          </label>

          <label className="field">
            <span>Product name</span>
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
              placeholder="Handmade candle"
              maxLength={60}
            />
          </label>

          <label className="field">
            <span>Price (USD)</span>
            <input
              value={price}
              onChange={(e) => {
                setPrice(e.target.value);
                setError("");
              }}
              placeholder="24"
              inputMode="decimal"
            />
          </label>

          <div className="field">
            <span>Category</span>
            <div className="cat-pick">
              {productCategories.map((c) => (
                <button
                  type="button"
                  key={c}
                  className={`chip ${category === c ? "on" : ""}`}
                  onClick={() => setCategory(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="form-error">{error}</p>}

          <button type="submit" className="primary-btn">
            {edit ? <I.Check size={18} /> : <I.Plus size={18} />}
            {edit ? "Save changes" : "Post to Market"}
          </button>
          <p className="fine">Demo only. Your products are saved in this browser.</p>
        </div>
      </form>
    </div>
  );
}

function SalesChart({ values }: { values: number[] }) {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const total = values.reduce((a, b) => a + b, 0);
  const max = Math.max(...values, 1);

  return (
    <div className="sales-card">
      <div className="sales-head">
        <span>Popularity · last 7 days</span>
        <b>{total} sold</b>
      </div>
      {total === 0 ? (
        <p className="sales-empty">No sales yet. The graph fills as orders come in.</p>
      ) : (
        <>
          <div
            className="chart"
            role="img"
            aria-label={`Sales for the last 7 days: ${values.join(", ")}`}
          >
            {values.map((v, i) => (
              <div className="bar" key={days[i]}>
                <div className="bar-track">
                  <i
                    className={i === values.length - 1 ? "today" : ""}
                    style={{ height: `${Math.max(5, (v / max) * 100)}%` }}
                  />
                </div>
                <span>{days[i]}</span>
              </div>
            ))}
          </div>
          <div className="sales-foot">
            <span>Best day</span>
            <span>
              {days[values.indexOf(max)]} · {max} sold
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function ProductSheet(props: {
  product: Product;
  saved: boolean;
  following: boolean;
  onSave: () => void;
  onFollow: () => void;
  onAdd: () => void;
  onShare: () => void;
  activeAd?: ActiveAd;
  discount: number;
  verified?: boolean;
  paymentsOn: boolean;
  onPromote: (planId: string) => Promise<string | null>;
  onClose: () => void;
  onNotify: (m: string) => void;
}) {
  const p = props.product;
  const [chosenId, setChosenId] = useState(promotionPlans[0].id);
  const [adBusy, setAdBusy] = useState(false);
  const [adMsg, setAdMsg] = useState("");
  const chosen = promotionPlans.find((plan) => plan.id === chosenId) ?? promotionPlans[0];
  const chosenPrice = Math.round(chosen.price * (1 - props.discount / 100) * 100) / 100;
  const activePlan = props.activeAd ? findPromotionPlan(props.activeAd.plan) : undefined;

  async function payAd() {
    if (adBusy || !props.paymentsOn) return;
    setAdBusy(true);
    setAdMsg("");
    const message = await props.onPromote(chosen.id);
    if (message) {
      setAdMsg(message);
      setAdBusy(false);
    }
  }

  return (
    <div className="sheet-wrap" onClick={props.onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-hero" style={{ background: p.tint }}>
          {p.image ? <img src={p.image} alt={p.name} /> : <span className="sheet-emoji">{p.emoji}</span>}
          <span className={`p-badge ${p.badge === "Ad" ? "ad" : ""}`}>{p.badge}</span>
          <button className="sheet-close" onClick={props.onClose} aria-label="Close">
            <I.Close size={18} />
          </button>
        </div>
        <div className="sheet-body">
          <div className="sheet-title">
            <h2>{p.name}</h2>
            <button className="save-outline" onClick={props.onSave} aria-label="Save product">
              <I.Bookmark size={20} filled={props.saved} />
            </button>
          </div>
          <div className="sheet-price">
            <b>${p.price}</b>
            {p.reviews === 0 ? (
              <span className="new-pill">New</span>
            ) : (
              <span className="rating">
                <I.Star size={13} filled /> {p.rating} ({p.reviews})
              </span>
            )}
            <span className="stock">{p.stock}</span>
          </div>

          <div className="seller-row">
            <span className="avatar sm" style={{ background: "linear-gradient(140deg,#ff5c8a,#a855f7)" }}>
              {p.seller.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <b>{p.seller}</b>
              <small>{p.handle}</small>
            </div>
            {p.handle !== "@you.creator" ? (
              <button
                className={`follow-btn ${props.following ? "on" : ""}`}
                onClick={props.onFollow}
              >
                {props.following ? "Following" : "Follow"}
              </button>
            ) : (
              props.verified && <span className="verified-pill">✓ Verified</span>
            )}
          </div>

          {p.handle === "@you.creator" && (
            <div className="ad-box">
              <div className="ad-head">
                <b>Promote this product</b>
                <span className={`ad-pill ${props.activeAd ? "" : "off"}`}>
                  {props.activeAd ? "Live" : "Basic listing"}
                </span>
              </div>
              {props.activeAd ? (
                <p className="ad-text">
                  {activePlan?.name ?? "Paid promotion"} is live until{" "}
                  {new Date(props.activeAd.expiresAt).toLocaleDateString()}. It shows first in Market.
                </p>
              ) : (
                <>
                  <p className="ad-text">
                    Basic listing is free. A paid promotion puts your product first in Market for more views.
                  </p>
                  <div className="ad-plans" role="radiogroup" aria-label="Promotion plan">
                    {promotionPlans.map((plan) => {
                      const price = Math.round(plan.price * (1 - props.discount / 100) * 100) / 100;
                      return (
                        <button
                          type="button"
                          key={plan.id}
                          role="radio"
                          aria-checked={chosen.id === plan.id}
                          className={`ad-plan ${chosen.id === plan.id ? "on" : ""}`}
                          onClick={() => setChosenId(plan.id)}
                        >
                          <b>${price}</b>
                          <span>{plan.short}</span>
                          <small>{plan.days} days</small>
                        </button>
                      );
                    })}
                  </div>
                  {props.discount > 0 && (
                    <p className="fine">Your seller plan takes {props.discount}% off.</p>
                  )}
                  <button
                    type="button"
                    className="primary-btn ad-pay"
                    disabled={adBusy || !props.paymentsOn}
                    onClick={() => void payAd()}
                  >
                    <I.Bag size={17} /> {adBusy ? "Opening payment..." : `Pay $${chosenPrice} and promote`}
                  </button>
                  <p className="fine">Payment goes to Stripe. The promotion starts only after payment succeeds.</p>
                  {!props.paymentsOn && (
                    <p className="form-error">Payment is not connected on this site yet.</p>
                  )}
                  {adMsg && <p className="form-error">{adMsg}</p>}
                </>
              )}
            </div>
          )}

          <SalesChart values={p.sales} />

          <p className="sheet-desc">{p.description}</p>
          <ul className="points">
            {p.points.map((pt) => (
              <li key={pt}>
                <I.Check size={15} /> {pt}
              </li>
            ))}
          </ul>

          <button className="primary-btn" onClick={props.onAdd}>
            <I.Bag size={18} /> Add to cart
          </button>
          <button className="soft-btn wide" onClick={props.onShare}>
            <I.Share size={16} /> Share this product
          </button>
          <button
            className="soft-btn wide"
            onClick={() => props.onNotify(`Message sent to ${p.seller}`)}
          >
            <I.Send size={16} /> Message seller
          </button>
          <p className="fine">Demo app. No payment is taken.</p>
        </div>
      </div>
    </div>
  );
}

function CommentsSheet({ reel, onClose }: { reel: Reel; onClose: () => void }) {
  const [list, setList] = useState(commentBank);
  const [text, setText] = useState("");

  function send(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setList((l) => [{ name: "you.creator", text: t, time: "now" }, ...l]);
    setText("");
  }

  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className="sheet comments" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="comments-head">
          <h2>{formatCount(reel.comments + list.length - commentBank.length)} comments</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close comments">
            <I.Close size={20} />
          </button>
        </div>
        <div className="comment-list">
          {list.map((c, i) => (
            <div className="comment" key={`${c.name}-${i}`}>
              <span className="avatar xs" style={{ background: "#3a3a48" }}>
                {c.name.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <b>{c.name}</b> {c.text}
                <small>{c.time} · Reply</small>
              </div>
              <I.Heart size={16} />
            </div>
          ))}
        </div>
        <form className="comment-bar" onSubmit={send}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Add a comment…"
            aria-label="Add a comment"
          />
          <button type="submit" disabled={!text.trim()}>
            Post
          </button>
        </form>
      </div>
    </div>
  );
}

function LiveRoom(props: {
  session: LiveSession;
  following: boolean;
  pinned?: Product;
  onFollow: () => void;
  onAddToCart: (p: Product) => void;
  onDonate: (amount: number) => void;
  onClose: () => void;
}) {
  const { session } = props;
  const pinned = props.pinned;
  const [msgs, setMsgs] = useState<Msg[]>(session.chat);
  const [text, setText] = useState("");
  const [hearts, setHearts] = useState<HeartBit[]>([]);
  const [showPlan, setShowPlan] = useState(true);
  const [tipOpen, setTipOpen] = useState(false);
  const [tipAmount, setTipAmount] = useState(5);
  const [raised, setRaised] = useState(session.raised);
  const [supporters, setSupporters] = useState(session.supporters);
  const goalPct = Math.min(100, Math.round((raised / session.goal) * 100));
  const chatRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = chatRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  function send(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setMsgs((m) => [...m, { name: "you.creator", text: t }]);
    setText("");
  }

  function heart() {
    const id = Date.now() + Math.random();
    setHearts((h) => [...h, { id, left: 12 + Math.random() * 68 }]);
    window.setTimeout(() => setHearts((h) => h.filter((x) => x.id !== id)), 1500);
  }

  function donate() {
    setMsgs((m) => [...m, { name: "you.creator", text: `sent a $${tipAmount} donation ❤` }]);
    setRaised((r) => r + tipAmount);
    setSupporters((n) => n + 1);
    setTipOpen(false);
    heart();
    heart();
    props.onDonate(tipAmount);
  }

  return (
    <div className="live-room">
      <img className="live-bg" src={session.image} alt="" />
      <div className="live-fade" />

      <div className="live-head">
        <span className="live-pill">
          <i className="dot-live" /> {session.isLive ? "LIVE" : "REPLAY"}
        </span>
        <span className="live-eyes">
          <I.Eye size={14} /> {session.isLive ? formatCount(session.viewers) : session.duration}
        </span>
        <button className="glass-btn" onClick={props.onClose} aria-label="Leave live">
          <I.Close size={19} />
        </button>
      </div>

      <div className="live-host">
        <span className="avatar sm" style={{ background: session.color }}>
          {session.avatar}
        </span>
        <div>
          <b>{session.host}</b>
          <small>{session.handle}</small>
        </div>
        <button className={`follow-btn ${props.following ? "on" : ""}`} onClick={props.onFollow}>
          {props.following ? "Following" : "Follow"}
        </button>
      </div>

      <div className="live-mid">
        <button className="tip-fab" onClick={() => setTipOpen(true)} aria-label="Send a donation">
          <I.Gift size={17} /> Support
        </button>
        <button className="heart-fab" onClick={heart} aria-label="Send a heart">
          <I.Heart size={24} filled color="#ff3d6e" />
        </button>
        {hearts.map((h) => (
          <span key={h.id} className="float-heart" style={{ left: `${h.left}%` }}>
            ❤
          </span>
        ))}
      </div>

      <div className="live-panel">
        <h2 className="live-title">{session.title}</h2>

        <div className="goal">
          <div className="goal-top">
            <span>Support goal</span>
            <b>${raised} / ${session.goal}</b>
          </div>
          <div className="goal-track">
            <i style={{ width: `${goalPct}%` }} />
          </div>
          <small>
            {supporters} supporters ·{" "}
            {goalPct >= 100 ? "Goal reached" : `$${session.goal - raised} to go`}
          </small>
        </div>

        <button className="plan-toggle" onClick={() => setShowPlan((v) => !v)}>
          Today&apos;s plan
          <I.ChevronDown size={16} className={showPlan ? "rot" : ""} />
        </button>
        {showPlan && (
          <ul className="plan">
            {session.lessons.map((l) => (
              <li key={l}>
                <I.Check size={15} /> {l}
              </li>
            ))}
          </ul>
        )}

        {pinned && (
          <div className="pin-product">
            <span className="pin-thumb" style={{ background: pinned.tint }}>
              {pinned.image ? <img src={pinned.image} alt="" /> : pinned.emoji}
            </span>
            <div className="pin-text">
              <small>Pinned for this class</small>
              <b>{pinned.name}</b>
              <span>${pinned.price}</span>
            </div>
            <button
              className="pin-add"
              onClick={() => pinned && props.onAddToCart(pinned)}
              aria-label={`Add ${pinned.name} to cart`}
            >
              <I.Plus size={14} /> Add
            </button>
          </div>
        )}

        <div className="chat" ref={chatRef}>
          {msgs.length === 0 && <p className="chat-empty">Be the first to ask a question.</p>}
          {msgs.map((m, i) => (
            <div className={`msg ${m.name === "you.creator" ? "mine" : ""}`} key={`${m.name}-${i}`}>
              <b>{m.name}</b> {m.text}
            </div>
          ))}
        </div>

        <form className="chat-bar" onSubmit={send}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ask a question…"
            aria-label="Ask a question"
          />
          <button type="button" className="heart-mini" onClick={heart} aria-label="Send a heart">
            ❤
          </button>
          <button type="submit" className="send-btn" disabled={!text.trim()} aria-label="Send">
            <I.Send size={17} />
          </button>
        </form>
      </div>

      {tipOpen && (
        <div className="tip-wrap" onClick={() => setTipOpen(false)}>
          <div className="tip-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <span className="tip-host">Support {session.host}</span>
            <h3>Send a donation</h3>
            <p>Help {session.host.split(" ")[0]} keep the classes free.</p>
            <div className="tip-amounts" role="group" aria-label="Donation amount">
              {[2, 5, 10, 25].map((a) => (
                <button
                  key={a}
                  className={`tip-amount ${tipAmount === a ? "on" : ""}`}
                  onClick={() => setTipAmount(a)}
                >
                  ${a}
                </button>
              ))}
            </div>
            <button className="primary-btn" onClick={donate}>
              <I.Gift size={18} /> Send ${tipAmount}
            </button>
            <p className="fine">Demo only. No money moves.</p>
          </div>
        </div>
      )}
    </div>
  );
}

function ActivitySheet({ activity, onClose }: { activity: ActivityItem[]; onClose: () => void }) {
  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sub-head">
          <div>
            <h2>Activity</h2>
            <p>Orders, likes and class news.</p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close activity">
            <I.Close size={20} />
          </button>
        </div>
        <div className="activity-list">
          {activity.map((a) => (
            <div className="activity-row" key={a.id}>
              <span className={`activity-dot ${a.time === "now" ? "new" : ""}`} />
              <p>{a.text}</p>
              <small>{a.time}</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function GlobalSearch(props: {
  items: Product[];
  onClose: () => void;
  onProduct: (p: Product) => void;
  onReel: (id: string) => void;
  onLive: (s: LiveSession) => void;
}) {
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();

  const productHits = query
    ? props.items
        .filter(
          (p) =>
            p.name.toLowerCase().includes(query) ||
            p.seller.toLowerCase().includes(query) ||
            p.category.toLowerCase().includes(query)
        )
        .slice(0, 4)
    : [];
  const reelHits = query
    ? reels
        .filter(
          (r) =>
            r.name.toLowerCase().includes(query) ||
            r.caption.toLowerCase().includes(query) ||
            r.hashtags.toLowerCase().includes(query)
        )
        .slice(0, 3)
    : [];
  const liveHits = query
    ? liveSessions
        .filter(
          (s) =>
            s.title.toLowerCase().includes(query) ||
            s.host.toLowerCase().includes(query) ||
            s.topic.toLowerCase().includes(query)
        )
        .slice(0, 3)
    : [];
  const none = query !== "" && productHits.length + reelHits.length + liveHits.length === 0;

  return (
    <div className="sheet-wrap" onClick={props.onClose}>
      <div className="sheet search-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sub-head">
          <div>
            <h2>Search</h2>
            <p>Products, reels and live classes.</p>
          </div>
          <button className="icon-btn" onClick={props.onClose} aria-label="Close search">
            <I.Close size={20} />
          </button>
        </div>

        <div className="search sheet-search">
          <I.Search size={18} />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Try “serum”, “thrift” or “pricing”"
            aria-label="Search all of Rubixel"
          />
          {q && (
            <button className="clear" onClick={() => setQ("")} aria-label="Clear search">
              <I.Close size={15} />
            </button>
          )}
        </div>

        {!query && <p className="search-hint">Type a word to search products, reels and live classes.</p>}
        {none && <p className="search-hint">No match for “{q}”.</p>}

        {productHits.length > 0 && (
          <div className="result-group">
            <span className="result-label">Products</span>
            {productHits.map((p) => (
              <button className="result-row" key={p.id} onClick={() => props.onProduct(p)}>
                <span className="result-thumb" style={{ background: p.tint }}>
                  {p.image ? <img src={p.image} alt="" /> : p.emoji}
                </span>
                <span className="result-text">
                  <b>{p.name}</b>
                  <small>${p.price} · {p.seller}</small>
                </span>
                <I.ChevronRight size={16} />
              </button>
            ))}
          </div>
        )}

        {reelHits.length > 0 && (
          <div className="result-group">
            <span className="result-label">Reels</span>
            {reelHits.map((r) => (
              <button className="result-row" key={r.id} onClick={() => props.onReel(r.id)}>
                <span className="result-thumb">
                  <img src={r.image} alt="" />
                </span>
                <span className="result-text">
                  <b>{r.handle}</b>
                  <small>{r.hashtags}</small>
                </span>
                <I.ChevronRight size={16} />
              </button>
            ))}
          </div>
        )}

        {liveHits.length > 0 && (
          <div className="result-group">
            <span className="result-label">Live classes</span>
            {liveHits.map((s) => (
              <button className="result-row" key={s.id} onClick={() => props.onLive(s)}>
                <span className="result-thumb">
                  <img src={s.image} alt="" loading="lazy" decoding="async" />
                </span>
                <span className="result-text">
                  <b>{s.title}</b>
                  <small>{s.host} · {s.start}</small>
                </span>
                <I.ChevronRight size={16} />
              </button>
            ))}
          </div>
        )}
        <div className="page-pad" />
      </div>
    </div>
  );
}

function CartSheet(props: {
  items: Product[];
  cart: CartLine[];
  onChangeQty: (id: string, delta: number) => void;
  onPlace: () => void;
  onClose: () => void;
}) {
  const [placed, setPlaced] = useState(false);
  const lines: { line: CartLine; product: Product }[] = [];
  for (const line of props.cart) {
    const product = props.items.find((p) => p.id === line.id);
    if (product) lines.push({ line, product });
  }
  const total = lines.reduce((sum, row) => sum + row.product.price * row.line.qty, 0);

  function place() {
    props.onPlace();
    setPlaced(true);
  }

  return (
    <div className="sheet-wrap" onClick={props.onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sub-head">
          <div>
            <h2>Cart</h2>
            <p>{lines.length} {lines.length === 1 ? "product" : "products"}</p>
          </div>
          <button className="icon-btn" onClick={props.onClose} aria-label="Close cart">
            <I.Close size={20} />
          </button>
        </div>

        {placed ? (
          <div className="order-done">
            <span className="done-ring">
              <I.Check size={26} />
            </span>
            <h3>Order placed</h3>
            <p>Your order is saved. Payment is not connected yet.</p>
            <button className="primary-btn" onClick={props.onClose}>
              Done
            </button>
          </div>
        ) : lines.length === 0 ? (
          <div className="empty">
            <I.Bag size={26} />
            <p>Your cart is empty. Add a product from Market or a live class.</p>
          </div>
        ) : (
          <>
            {lines.map((row) => (
              <div className="cart-line" key={row.product.id}>
                <span className="cart-thumb" style={{ background: row.product.tint }}>
                  {row.product.image ? <img src={row.product.image} alt="" /> : row.product.emoji}
                </span>
                <div className="cart-info">
                  <b>{row.product.name}</b>
                  <small>${row.product.price}</small>
                  <div className="qty">
                    <button onClick={() => props.onChangeQty(row.product.id, -1)} aria-label="One less">
                      −
                    </button>
                    <span>{row.line.qty}</span>
                    <button onClick={() => props.onChangeQty(row.product.id, 1)} aria-label="One more">
                      +
                    </button>
                  </div>
                </div>
                <b className="cart-sub">${(row.product.price * row.line.qty).toFixed(2)}</b>
              </div>
            ))}
            <div className="cart-sum">
              <span>Total</span>
              <b>${total.toFixed(2)}</b>
            </div>
            <div className="cart-foot">
              <button className="primary-btn" onClick={place}>
                <I.Check size={18} /> Place order
              </button>
              <p className="fine center">Rubixel takes a 5% fee from each sale. No payment is taken yet. Orders are saved to your account.</p>
            </div>
          </>
        )}
        <div className="page-pad" />
      </div>
    </div>
  );
}

function ShopSheet(props: {
  products: Product[];
  saved: Record<string, boolean>;
  views: Record<string, number>;
  orders: Order[];
  promotions: ActiveAd[];
  plan: SellerPlan;
  planExpiresAt?: number;
  tagline: string;
  onTagline: (value: string) => void;
  onPlans: () => void;
  onClose: () => void;
  onAdd: () => void;
  onEdit: (p: Product) => void;
  onOpen: (p: Product) => void;
  onDelete: (id: string) => void;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const sold = (id: string) =>
    props.orders.reduce(
      (n, o) => n + o.lines.filter((l) => l.id === id).reduce((s, l) => s + l.qty, 0),
      0
    );
  const revenue = (id: string) =>
    props.orders.reduce(
      (n, o) => n + o.lines.filter((l) => l.id === id).reduce((s, l) => s + l.price * l.qty, 0),
      0
    );
  const gross = props.products.reduce((sum, p) => sum + revenue(p.id), 0);
  const split = feeOn(gross);

  return (
    <div className="sheet-wrap" onClick={props.onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sub-head">
          <div>
            <h2>
              Your shop {props.plan.verifiedBadge && <span className="verified-pill">✓ Verified</span>}
            </h2>
            <p>
              {props.products.length} of {props.plan.listings} listings · {props.plan.name} plan
            </p>
          </div>
          <button className="icon-btn" onClick={props.onClose} aria-label="Close shop">
            <I.Close size={20} />
          </button>
        </div>

        <div className="shop-plan">
          <div>
            <b>{props.plan.name} plan</b>
            <small>
              {props.planExpiresAt
                ? `Paid until ${new Date(props.planExpiresAt).toLocaleDateString()}`
                : `Free plan · up to ${props.plan.listings} listings`}
            </small>
          </div>
          <button className="mini-btn" onClick={props.onPlans}>
            {props.plan.id === "free" ? "Upgrade" : "Change plan"}
          </button>
        </div>

        {props.plan.storeCustomization && (
          <label className="field shop-tagline">
            <span>Shop tagline</span>
            <input
              value={props.tagline}
              maxLength={80}
              onChange={(e) => props.onTagline(e.target.value)}
              placeholder="Handmade bags, made to last"
            />
          </label>
        )}

        {props.plan.analytics === "advanced" ? (
          <div className="sales-card shop-analytics">
            <div className="sales-head">
              <span>Advanced sales analytics</span>
              <b>${gross.toFixed(2)}</b>
            </div>
            <div className="analytics-row">
              <span>Gross sales</span>
              <b>${gross.toFixed(2)}</b>
            </div>
            <div className="analytics-row">
              <span>Platform fee ({Math.round(COMMISSION_RATE * 100)}%)</span>
              <b>-${split.fee.toFixed(2)}</b>
            </div>
            <div className="analytics-row net">
              <span>Your payout</span>
              <b>${split.payout.toFixed(2)}</b>
            </div>
          </div>
        ) : (
          <p className="shop-upsell">
            Advanced sales analytics, store customization and the verified badge come with Starter and up.
          </p>
        )}

        <div className="shop-list">
          {props.products.length === 0 ? (
            <div className="empty">
              <I.Bag size={26} />
              <p>No products yet. Post your first one.</p>
            </div>
          ) : (
            props.products.map((p) => {
              const ad = props.promotions.find((a) => a.productId === p.id);
              return (
              <div className="shop-item" key={p.id}>
                <button className="shop-main" onClick={() => props.onOpen(p)}>
                  <span className="shop-thumb" style={{ background: p.tint }}>
                    {p.image ? <img src={p.image} alt="" /> : p.emoji}
                  </span>
                  <span className="shop-text">
                    <b>{p.name}</b>
                    <small>${p.price} · {p.category}</small>
                    <span className="shop-stats">
                      {props.saved[p.id] ? 1 : 0} saves · {props.views[p.id] ?? 0} opens · {sold(p.id)} sold
                      {props.plan.analytics === "advanced" && ` · $${revenue(p.id).toFixed(2)} sales`}
                    </span>
                    {ad && (
                      <span className="shop-ad">
                        Promotion live until {new Date(ad.expiresAt).toLocaleDateString()}
                      </span>
                    )}
                  </span>
                </button>
                <div className="shop-actions">
                  <button className="mini-btn" onClick={() => props.onOpen(p)}>
                    {ad ? "Ad live" : "Promote"}
                  </button>
                  <button className="mini-btn" onClick={() => props.onEdit(p)}>
                    Edit
                  </button>
                  {confirmId === p.id ? (
                    <button
                      className="mini-btn danger"
                      onClick={() => {
                        props.onDelete(p.id);
                        setConfirmId(null);
                      }}
                    >
                      Delete?
                    </button>
                  ) : (
                    <button className="mini-btn" onClick={() => setConfirmId(p.id)}>
                      Delete
                    </button>
                  )}
                </div>
              </div>
              );
            })
          )}
        </div>

        <div className="shop-foot">
          <button className="primary-btn" onClick={props.onAdd}>
            <I.Plus size={18} /> Add product
          </button>
          <p className="fine center">Rubixel keeps 5% of each sale. Stats are demo numbers.</p>
          <p className="fine center">Open a product to buy a paid promotion. Paid promotions show first in Market.</p>
        </div>
        <div className="page-pad" />
      </div>
    </div>
  );
}

function BrandAdsSheet(props: {
  paymentsOn: boolean;
  onBuy: (brand: string, text: string, planId: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [planId, setPlanId] = useState(brandPlans[0].id);
  const [brand, setBrand] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const plan = brandPlans.find((b) => b.id === planId) ?? brandPlans[0];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !props.paymentsOn) return;
    if (brand.trim().length < 2) {
      setError("Enter a brand name.");
      return;
    }
    if (text.trim().length < 2) {
      setError("Enter a short line about your offer.");
      return;
    }
    setError("");
    setBusy(true);
    const message = await props.onBuy(brand.trim(), text.trim(), plan.id);
    if (message) {
      setError(message);
      setBusy(false);
    }
  }

  return (
    <div className="sheet-wrap" onClick={props.onClose}>
      <form className="sheet post-sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <div className="post-head">
          <div>
            <h2>Advertise in Market</h2>
            <p>Put your brand in front of buyers. Only paid ads can use these spots.</p>
          </div>
          <button type="button" className="icon-btn" onClick={props.onClose} aria-label="Close">
            <I.Close size={20} />
          </button>
        </div>

        <div className="post-body">
          <div className="field">
            <span>Choose a brand ad</span>
            <div className="brand-plans" role="radiogroup" aria-label="Brand ad plan">
              {brandPlans.map((b) => (
                <button
                  type="button"
                  key={b.id}
                  role="radio"
                  aria-checked={b.id === plan.id}
                  className={`brand-plan ${b.id === plan.id ? "on" : ""}`}
                  onClick={() => setPlanId(b.id)}
                >
                  <span>
                    <b>{b.name}</b>
                    <small>{b.days} days</small>
                  </span>
                  <strong>${b.price}</strong>
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span>Brand name</span>
            <input
              value={brand}
              maxLength={60}
              onChange={(e) => {
                setBrand(e.target.value);
                setError("");
              }}
              placeholder="Northwind Coffee"
            />
          </label>

          <label className="field">
            <span>Short message</span>
            <input
              value={text}
              maxLength={140}
              onChange={(e) => {
                setText(e.target.value);
                setError("");
              }}
              placeholder="Fresh roast for small shops. Free delivery this week."
            />
          </label>

          {error && <p className="form-error">{error}</p>}

          <button type="submit" className="primary-btn" disabled={busy || !props.paymentsOn}>
            <I.Bag size={18} /> {busy ? "Opening payment..." : `Pay $${plan.price} for ${plan.days} days`}
          </button>
          <p className="fine">Payment goes to Stripe. The ad starts only after payment succeeds.</p>
          {!props.paymentsOn && <p className="form-error">Payment is not connected on this site yet.</p>}
        </div>
      </form>
    </div>
  );
}

function PlansSheet(props: {
  current: SellerPlan;
  expiresAt?: number;
  paymentsOn: boolean;
  onBuy: (planId: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function buy(planId: string) {
    if (busyId || !props.paymentsOn) return;
    setBusyId(planId);
    setError("");
    const message = await props.onBuy(planId);
    if (message) {
      setError(message);
      setBusyId(null);
    }
  }

  return (
    <div className="sheet-wrap" onClick={props.onClose}>
      <div
        className="sheet post-sheet"
        role="dialog"
        aria-label="Seller plans"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-handle" />
        <div className="post-head">
          <div>
            <h2>Seller plans</h2>
            <p>Each paid plan is billed every month through Stripe.</p>
          </div>
          <button type="button" className="icon-btn" onClick={props.onClose} aria-label="Close">
            <I.Close size={20} />
          </button>
        </div>

        <div className="post-body">
          {props.expiresAt && (
            <p className="fine">
              Your current plan is paid until {new Date(props.expiresAt).toLocaleDateString()}.
            </p>
          )}
          <div className="plan-list">
            {sellerPlans.map((p) => {
              const isCurrent = p.id === props.current.id;
              return (
                <div key={p.id} className={`plan-card ${isCurrent ? "on" : ""}`}>
                  <div className="plan-top">
                    <b>{p.name}</b>
                    <span>
                      ${p.price} <small>/ month</small>
                    </span>
                  </div>
                  <ul className="plan-perks">
                    {p.perks.map((perk) => (
                      <li key={perk}>
                        <I.Check size={13} /> {perk}
                      </li>
                    ))}
                  </ul>
                  {isCurrent ? (
                    <button type="button" className="soft-btn wide" disabled>
                      Current plan
                    </button>
                  ) : p.price === 0 ? (
                    <p className="fine">The Free plan is the default. Paid plans end on their own date.</p>
                  ) : (
                    <button
                      type="button"
                      className="primary-btn"
                      disabled={!!busyId || !props.paymentsOn}
                      onClick={() => void buy(p.id)}
                    >
                      {busyId === p.id ? "Opening payment..." : `Choose ${p.name} · $${p.price}/month`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {error && <p className="form-error">{error}</p>}
          {!props.paymentsOn && <p className="form-error">Payment is not connected on this site yet.</p>}
          <p className="fine">Ads bought separately show first in Market. A plan can give you a discount on them.</p>
        </div>
      </div>
    </div>
  );
}
