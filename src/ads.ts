/** Prices and plans for the Rubixel marketplace. The server reads these, never the page. */

export const COMMISSION_RATE = 0.05; // The platform takes 5% of each sale.

/** Turns a sale total into the platform fee and the seller payout, in dollars. */
export function feeOn(total: number): { fee: number; payout: number } {
  const fee = Math.round(total * COMMISSION_RATE * 100) / 100;
  return { fee, payout: Math.round((total - fee) * 100) / 100 };
}

export type PromotionPlan = {
  id: string;
  name: string;
  short: string;
  badge: string;
  days: number;
  price: number;
};

export const promotionPlans: PromotionPlan[] = [
  { id: "featured", name: "Featured listing", short: "Featured", badge: "Featured", days: 7, price: 2 },
  { id: "premium", name: "Premium promotion", short: "Premium", badge: "Premium", days: 14, price: 5 },
  { id: "top", name: "Top placement", short: "Top", badge: "Top ad", days: 30, price: 10 },
];

export function findPromotionPlan(id: string): PromotionPlan | undefined {
  return promotionPlans.find((plan) => plan.id === id);
}

export const freeListing = { id: "basic", name: "Basic listing", price: 0 };

export type BrandPlan = {
  id: string;
  name: string;
  days: number;
  price: number;
};

export const brandPlans: BrandPlan[] = [
  { id: "brand-banner", name: "Banner advertisement", days: 7, price: 20 },
  { id: "brand-sponsored", name: "Sponsored advertisement", days: 30, price: 40 },
  { id: "brand-premium", name: "Premium brand placement", days: 30, price: 90 },
];

export function findBrandPlan(id: string): BrandPlan | undefined {
  return brandPlans.find((plan) => plan.id === id);
}

export type SellerPlanId = "free" | "starter" | "business" | "enterprise";

export type SellerPlan = {
  id: SellerPlanId;
  name: string;
  /** Monthly price in US dollars. */
  price: number;
  /** How many product listings the plan allows. */
  listings: number;
  analytics: "basic" | "advanced";
  storeCustomization: boolean;
  verifiedBadge: boolean;
  /** Percent off paid product promotions. */
  promoDiscount: number;
  perks: string[];
};

export const sellerPlans: SellerPlan[] = [
  {
    id: "free",
    name: "Free",
    price: 0,
    listings: 3,
    analytics: "basic",
    storeCustomization: false,
    verifiedBadge: false,
    promoDiscount: 0,
    perks: ["Up to 3 product listings", "Basic sales view", "Free basic listings"],
  },
  {
    id: "starter",
    name: "Starter",
    price: 9,
    listings: 10,
    analytics: "advanced",
    storeCustomization: false,
    verifiedBadge: false,
    promoDiscount: 10,
    perks: ["Up to 10 product listings", "Advanced sales analytics", "10% off paid promotions"],
  },
  {
    id: "business",
    name: "Business",
    price: 19,
    listings: 50,
    analytics: "advanced",
    storeCustomization: true,
    verifiedBadge: true,
    promoDiscount: 15,
    perks: [
      "Up to 50 product listings",
      "Advanced sales analytics",
      "Store customization",
      "Verified seller badge",
      "15% off paid promotions",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    price: 49,
    listings: 500,
    analytics: "advanced",
    storeCustomization: true,
    verifiedBadge: true,
    promoDiscount: 20,
    perks: [
      "Up to 500 product listings",
      "Advanced sales analytics",
      "Store customization",
      "Verified seller badge",
      "Promotional tools",
      "20% off paid promotions",
    ],
  },
];

export function findSellerPlan(id: string): SellerPlan | undefined {
  return sellerPlans.find((plan) => plan.id === id);
}
