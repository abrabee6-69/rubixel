export type Category = "Fashion" | "Beauty" | "Food" | "Digital";

export const productCategories: Category[] = ["Fashion", "Beauty", "Food", "Digital"];

export type Product = {
  id: string;
  name: string;
  price: number;
  seller: string;
  handle: string;
  category: Category;
  badge: "Ad" | "Handmade" | "Digital" | "Local";
  rating: number;
  reviews: number;
  sales: number[];
  description: string;
  points: string[];
  image?: string;
  emoji?: string;
  tint: string;
  stock: string;
};

export type Reel = {
  id: string;
  name: string;
  handle: string;
  avatar: string;
  color: string;
  image: string;
  caption: string;
  hashtags: string;
  audio: string;
  likes: number;
  comments: number;
  shares: number;
  productId?: string;
  sponsored?: boolean;
};

export type LiveSession = {
  id: string;
  title: string;
  host: string;
  handle: string;
  avatar: string;
  color: string;
  topic: string;
  image: string;
  viewers: number;
  isLive: boolean;
  start: string;
  duration?: string;
  description: string;
  lessons: string[];
  chat: { name: string; text: string }[];
  goal: number;
  raised: number;
  supporters: number;
  productId?: string;
};

export const products: Product[] = [
  {
    id: "p1",
    name: "Everyday leather tote",
    price: 68,
    seller: "Nomad Leather",
    handle: "@nomadleather",
    category: "Fashion",
    badge: "Handmade",
    rating: 4.9,
    reviews: 214,
    sales: [3, 5, 4, 7, 6, 9, 8],
    description:
      "Full-grain leather tote, cut and stitched by hand in a small workshop. Fits a laptop, a water bottle and your market haul.",
    points: ["Full-grain leather", "Ships in 2 days", "Free returns for 30 days"],
    image: "/product-bag.jpg",
    tint: "#3b2a1c",
    stock: "12 left",
  },
  {
    id: "p2",
    name: "Golden hour face serum",
    price: 34,
    seller: "Glow Lab",
    handle: "@glowlab",
    category: "Beauty",
    badge: "Ad",
    rating: 4.7,
    reviews: 890,
    sales: [12, 9, 14, 18, 15, 22, 19],
    description:
      "A light vitamin C serum made in small batches. One drop in the morning, glow by the weekend.",
    points: ["Vegan formula", "30 ml glass bottle", "Made in small batches"],
    image: "/product-serum.jpg",
    tint: "#3d2a12",
    stock: "In stock",
  },
  {
    id: "p3",
    name: "Runner low sneakers",
    price: 92,
    seller: "Sole Society",
    handle: "@solesociety",
    category: "Fashion",
    badge: "Ad",
    rating: 4.6,
    reviews: 132,
    sales: [4, 6, 5, 8, 7, 6, 11],
    description:
      "Clean low-top sneakers with a soft sole. A best seller from a shop that started with one pair and a phone camera.",
    points: ["True to size", "Free shipping", "7 colourways"],
    image: "/product-shoes.jpg",
    tint: "#402a22",
    stock: "In stock",
  },
  {
    id: "p4",
    name: "Reseller pricing sheet",
    price: 12,
    seller: "Seller School",
    handle: "@sellerschool",
    category: "Digital",
    badge: "Digital",
    rating: 4.8,
    reviews: 467,
    sales: [8, 6, 9, 11, 10, 13, 12],
    description:
      "A simple sheet that shows what to pay, what to charge and what you keep. Works for clothes, home goods and crafts.",
    points: ["Instant download", "Google Sheets and Excel", "Free updates"],
    emoji: "📊",
    tint: "linear-gradient(140deg,#2b1a4d,#6d28d9)",
    stock: "Instant download",
  },
  {
    id: "p5",
    name: "Pastry box playbook",
    price: 19,
    seller: "Amara Bakes",
    handle: "@amara.bakes",
    category: "Food",
    badge: "Digital",
    rating: 4.9,
    reviews: 302,
    sales: [2, 3, 2, 5, 4, 5, 6],
    description:
      "How Amara went from one tray of pastries to 40 boxes a week. Costs, menu, packing and the exact reel that sold out her first drop.",
    points: ["24-page guide", "Cost and price sheets", "Launch checklist"],
    emoji: "🧁",
    tint: "linear-gradient(140deg,#5a2410,#ea7a24)",
    stock: "Instant download",
  },
];

export const reels: Reel[] = [
  {
    id: "r1",
    name: "Amara Bakes",
    handle: "@amara.bakes",
    avatar: "AB",
    color: "#f97316",
    image: "/reel-bakery.jpg",
    caption:
      "Week 1 of my pastry boxes: 41 orders from one reel. I priced every box before I baked it.",
    hashtags: "#smallbusiness #baking #revenue",
    audio: "Original audio — amara.bakes",
    likes: 18400,
    comments: 412,
    shares: 921,
    productId: "p5",
  },
  {
    id: "r2",
    name: "Mia Flips",
    handle: "@mia.flips",
    avatar: "MF",
    color: "#22c55e",
    image: "/reel-thrift.jpg",
    caption:
      "Three bags from the thrift store, 2 hours of cleaning, one sold in 20 minutes. The rest is in my shop.",
    hashtags: "#reseller #thriftflip",
    audio: "Soft static — mia.flips",
    likes: 9600,
    comments: 188,
    shares: 402,
    productId: "p1",
  },
  {
    id: "r3",
    name: "Seller School",
    handle: "@sellerschool",
    avatar: "SS",
    color: "#a855f7",
    image: "/reel-teach.jpg",
    caption:
      "Free class tonight: price your product so you keep a 40% margin. No fluff, just the sheet.",
    hashtags: "#sponsored #businessclass",
    audio: "Original audio — sellerschool",
    likes: 5100,
    comments: 96,
    shares: 214,
    productId: "p4",
    sponsored: true,
  },
  {
    id: "r4",
    name: "Glow Lab",
    handle: "@glowlab",
    avatar: "GL",
    color: "#e879f9",
    image: "/product-serum.jpg",
    caption:
      "We made 200 bottles in a kitchen. Here is the label, the cost and the price that finally worked.",
    hashtags: "#beautybrand #smallbatch",
    audio: "Golden hour — glowlab",
    likes: 22700,
    comments: 634,
    shares: 1288,
    productId: "p2",
  },
  {
    id: "r5",
    name: "Sole Society",
    handle: "@solesociety",
    avatar: "SO",
    color: "#38bdf8",
    image: "/product-shoes.jpg",
    caption:
      "My first drop was 30 pairs. I filmed every unboxing and sold out in 9 days. Here is the plan.",
    hashtags: "#sneakers #firstdrop",
    audio: "Night run — solesociety",
    likes: 14300,
    comments: 271,
    shares: 508,
    productId: "p3",
  },
];

export const liveSessions: LiveSession[] = [
  {
    id: "l1",
    title: "A coffee cart on a $500 budget",
    host: "Dre Owens",
    handle: "@dre.builds",
    avatar: "DO",
    color: "#22c55e",
    topic: "Business ideas",
    image: "/reel-teach.jpg",
    viewers: 1284,
    isLive: true,
    start: "Live now",
    goal: 500,
    raised: 320,
    supporters: 41,
    productId: "p4",
    description:
      "Dre started with a used cart and 40 cups a day. He shows the gear list, the spot and the math on screen, live.",
    lessons: [
      "Find a spot with morning foot traffic",
      "Cost per cup in 3 minutes",
      "Break even in 6 weeks",
      "Price the extras that sell",
    ],
    chat: [
      { name: "Tara", text: "How much was the cart?" },
      { name: "Dre Owens", text: "$180 used. New was $900." },
      { name: "Sam", text: "Do you need a permit?" },
      { name: "Dre Owens", text: "Yes. Check your city hall first." },
      { name: "Nia", text: "This is gold. Writing it down." },
    ],
  },
  {
    id: "l2",
    title: "Turn thrift finds into a full shop",
    host: "Mia Flips",
    handle: "@mia.flips",
    avatar: "MF",
    color: "#f97316",
    topic: "Selling online",
    image: "/reel-thrift.jpg",
    viewers: 0,
    isLive: false,
    start: "Today, 6:00 PM",
    goal: 300,
    raised: 85,
    supporters: 12,
    productId: "p1",
    description: "Mia shows how she checks, cleans and photographs a find before it goes live.",
    lessons: ["What to buy and what to skip", "A 5-photo layout that sells", "Shipping without losses"],
    chat: [],
  },
  {
    id: "l3",
    title: "Price your product with confidence",
    host: "Nia Ford",
    handle: "@nia.prices",
    avatar: "NF",
    color: "#38bdf8",
    topic: "Money",
    image: "/product-serum.jpg",
    viewers: 0,
    isLive: false,
    start: "Tomorrow, 5:30 PM",
    goal: 400,
    raised: 160,
    supporters: 23,
    productId: "p4",
    description: "A simple pricing walkthrough for makers, bakers and resellers.",
    lessons: ["Cost, time and margin", "When to raise a price", "Discounts that do not hurt"],
    chat: [],
  },
  {
    id: "l4",
    title: "Bake once, sell 40 boxes",
    host: "Amara Bakes",
    handle: "@amara.bakes",
    avatar: "AB",
    color: "#e879f9",
    topic: "Business ideas",
    image: "/reel-bakery.jpg",
    viewers: 0,
    isLive: false,
    start: "Replay",
    goal: 250,
    raised: 250,
    supporters: 38,
    productId: "p5",
    duration: "32 min",
    description: "The full replay of Amara's baking class, from menu to packing.",
    lessons: ["Pick 3 products only", "Batch your bake day", "Pack so it arrives whole"],
    chat: [],
  },
];

export const commentBank = [
  { name: "tara.goes", text: "I needed the numbers, not the hype. Thank you.", time: "2h" },
  { name: "sam.makes", text: "How long did the first batch take?", time: "1h" },
  { name: "nia.builds", text: "Saving this for my market stall this weekend.", time: "58m" },
  { name: "jules", text: "The packaging is so clean. Where do you buy boxes?", time: "31m" },
  { name: "kofi.daily", text: "Started mine after your last reel. 6 orders already.", time: "12m" },
];
