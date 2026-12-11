import { LabelData, SHEET_PRESETS, StarterTemplate } from './sheetPresets';
import { languageDef, SAFETY_ICON_MIN_HEIGHT_MM } from './labelExtras';
import type { LabelLanguage } from './labelExtras';

/**
 * Random sample generator — replaces the old FIXED demo identities
 * (one invented brand/product per template) with randomised generic
 * placeholder content.
 *
 * - Card previews use a DETERMINISTIC sample seeded by template id, so
 *   previews never jump around between renders.
 * - The hero "Surprise me" button and the Studio shuffle button draw
 *   with a fresh random seed.
 * - Pools are generic product TYPES (pickle, candle, kurta, soap, spice
 *   jar…), never a real brand. Code values stay valid: EAN-13 gets a
 *   real checksum, Code 128 gets a SKU-shaped value, QR payloads are
 *   built from the randomised fields by the existing builder.
 */

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(rand: () => number, arr: readonly T[]): T =>
  arr[Math.floor(rand() * arr.length)];

const pickInt = (rand: () => number, min: number, max: number): number =>
  min + Math.floor(rand() * (max - min + 1));

/** EAN-13: 12 random digits + a real GS1 checksum digit. */
export function randomEan13(rand: () => number): string {
  const d: number[] = Array.from({ length: 12 }, () => Math.floor(rand() * 10));
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += d[i] * (i % 2 === 0 ? 1 : 3);
  d.push((10 - (sum % 10)) % 10);
  return d.join('');
}

/** UPC-A: 11 random digits + a real UPC check digit (odd positions ×3). */
export function randomUpcA(rand: () => number): string {
  const d: number[] = Array.from({ length: 11 }, () => Math.floor(rand() * 10));
  let sum = 0;
  for (let i = 0; i < 11; i++) sum += d[i] * (i % 2 === 0 ? 3 : 1);
  d.push((10 - (sum % 10)) % 10);
  return d.join('');
}

const FIRST_NAMES = ['Priya', 'Rohan', 'Meera', 'Arjun', 'Kavya', 'Vikram', 'Anaya', 'Dev', 'Sara', 'Nikhil'] as const;
const LAST_NAMES = ['Nair', 'Das', 'Iyer', 'Rao', 'Menon', 'Shetty', 'Kulkarni', 'Joshi', 'Pillai', 'Reddy'] as const;
const CITIES = [
  { city: 'Bengaluru', pin: '560001' },
  { city: 'Mumbai', pin: '400001' },
  { city: 'Chennai', pin: '600001' },
  { city: 'Pune', pin: '411001' },
  { city: 'Hyderabad', pin: '500001' },
  { city: 'Jaipur', pin: '302001' },
] as const;

type PoolKey =
  | 'food'
  | 'honey'
  | 'snack'
  | 'cacao'
  | 'bakery'
  | 'candle'
  | 'coffee'
  | 'skincare'
  | 'apparel'
  | 'ship'
  | 'retail'
  | 'pay'
  | 'care'
  | 'agri'
  | 'apparel2'
  | 'beauty-fragrance'
  | 'beauty-skin'
  | 'craft'
  | 'digital'
  | 'food-baby'
  | 'food-bakery'
  | 'food-dairy'
  | 'food-drink'
  | 'food-fresh'
  | 'food-pantry'
  | 'food-ready'
  | 'industrial'
  | 'jewellery2'
  | 'office'
  | 'pharma-device'
  | 'pharma-meds'
  | 'pharma-supplement'
  | 'pharma-topical'
  | 'pharma-vet'
  | 'retail2'
  | 'ship2';

const TEMPLATE_POOL: Record<string, PoolKey> = {
  'fssai-pickle': 'food',
  'masala-jar': 'food',
  'cacao-ruled': 'cacao',
  'bakery-allergen': 'bakery',
  'bakery-script': 'bakery',
  'candle-care': 'candle',
  'candle-centred': 'candle',
  'coffee-origin': 'coffee',
  'botanical-soap': 'skincare',
  'serum-bottle': 'skincare',
  'round-jar-lid-60mm': 'food',
  'sku-barcode-30up': 'apparel',
  'apparel-care-tag': 'apparel',
  'meesho-sku-3x2': 'apparel',
  'warehouse-batch-sku': 'apparel',
  'fba-fnsku': 'retail',
  'retail-ean13-pos': 'retail',
  'mrp-batch-65up': 'retail',
  'boutique-price-65up': 'retail',
  'jewellery-price-65up': 'retail',
  'stamp-price': 'retail',
  'courier-awb': 'ship',
  'master-carton-2up': 'ship',
  'thermal-packing-slip': 'ship',
  'speed-post-4up': 'ship',
  'return-gst-sticker': 'ship',
  'fragile-seal': 'ship',
  'fragile-icon': 'ship',
  'unboxing-video-sticker': 'ship',
  'upi-smart-qr': 'pay',
  'google-review-wifi': 'pay',
  'wifi-qr-sticker': 'pay',
  'whatsapp-order-qr': 'pay',
  'thank-you-insert': 'care',
  'generic-mrp-price': 'retail',
  'thermal-price-2x1': 'retail',
  'upc-a-retail': 'retail',
  'snack-pack-label': 'snack',
  'honey-jar-label': 'honey',
  'apparel-hang-tag': 'apparel',
  'gift-tag': 'care',
  "biscuits-cookies": "food-bakery",
  "cakes-pastries": "food-bakery",
  "dairy-milk-curd": "food-dairy",
  "cheese-label": "food-dairy",
  "ice-cream-label": "food-dairy",
  "ready-to-eat-meals": "food-ready",
  "whole-spices": "food-pantry",
  "cooking-oil-ghee": "food-pantry",
  "jam-preserves": "food-pantry",
  "sauces-ketchup": "food-pantry",
  "instant-noodles-pasta": "food-pantry",
  "rice-pulses-grains": "food-pantry",
  "flour-atta-maida": "food-pantry",
  "tea-label": "food-drink",
  "soft-drinks-juice": "food-drink",
  "bottled-water": "food-drink",
  "energy-drinks": "food-drink",
  "beer-wine-spirits": "food-drink",
  "baby-food": "food-baby",
  "frozen-food": "food-ready",
  "meat-poultry-seafood": "food-fresh",
  "eggs-label": "food-fresh",
  "fresh-fruit-veg": "food-fresh",
  "dry-fruits-nuts": "food-pantry",
  "sweets-mithai": "food-pantry",
  "organic-food": "food-pantry",
  "vegan-food": "food-pantry",
  "gluten-free-food": "food-pantry",
  "takeaway-food": "food-ready",
  "restaurant-table": "food-ready",
  "food-combo-hamper": "food-pantry",
  "ean8-small-pack": "retail2",
  "flipkart-fsn-sku": "retail2",
  "shopify-d2c-product": "retail2",
  "private-label-product": "retail2",
  "bundle-multipack": "retail2",
  "clearance-markdown": "retail2",
  "sale-discount-sticker": "retail2",
  "shelf-edge-talker": "retail2",
  "inventory-stocktake": "retail2",
  "return-exchange-rma": "retail2",
  "warranty-serial": "retail2",
  "electronics-product": "retail2",
  "toy-product": "retail2",
  "stationery-product": "retail2",
  "footwear-box": "retail2",
  "home-appliance": "retail2",
  "mobile-accessory": "retail2",
  "book-isbn": "retail2",
  "pet-food-treats": "retail2",
  "plant-nursery-tag": "retail2",
  "weighted-variable-price": "retail2",
  "awb-air-waybill": "ship2",
  "this-side-up-handling": "ship2",
  "perishable-cold-chain": "ship2",
  "heavy-overweight": "ship2",
  "cod-cash-on-delivery": "ship2",
  "customs-international": "ship2",
  "hazmat-transport-text": "ship2",
  "warehouse-bin-rack": "ship2",
  "delivery-last-mile": "ship2",
  "courier-pouch-seal": "ship2",
  "proof-of-delivery": "ship2",
  "address-mailing": "ship2",
  "return-address-label": "ship2",
  "tracking-qr": "ship2",
  "apparel-size-label": "apparel2",
  "brand-woven-label": "apparel2",
  "fabric-composition-label": "apparel2",
  "made-in-origin-label": "apparel2",
  "kids-baby-clothing-label": "apparel2",
  "footwear-size-label": "apparel2",
  "socks-hosiery-label": "apparel2",
  "underwear-lingerie-label": "apparel2",
  "sportswear-activewear-label": "apparel2",
  "uniform-workwear-label": "apparel2",
  "handloom-handicraft-label": "apparel2",
  "linen-bedding-label": "apparel2",
  "rx-medicine": "pharma-meds",
  "otc-medicine": "pharma-meds",
  "ayurvedic-medicine": "pharma-meds",
  "homeopathic-medicine": "pharma-meds",
  "dietary-supplement": "pharma-supplement",
  "vitamin-mineral-tablets": "pharma-supplement",
  "protein-powder": "pharma-supplement",
  "skincare-cream": "beauty-skin",
  "face-wash-cleanser": "beauty-skin",
  "shampoo-hair-oil": "beauty-skin",
  "lipstick-makeup": "beauty-skin",
  "perfume-fragrance": "beauty-fragrance",
  "soap-cosmetic": "beauty-skin",
  "sunscreen": "beauty-skin",
  "baby-care": "beauty-skin",
  "first-aid-bandage": "pharma-meds",
  "medical-device-label": "pharma-device",
  "pharmacy-dispensing-label": "pharma-device",
  "lab-specimen-label": "pharma-device",
  "sanitiser-disinfectant": "pharma-topical",
  "essential-oil": "pharma-topical",
  "dental-care": "pharma-meds",
  "herbal-ayush": "pharma-meds",
  "veterinary-medicine": "pharma-vet",
  "gold-jewellery-tag": "jewellery2",
  "diamond-gemstone-tag": "jewellery2",
  "imitation-jewellery-tag": "jewellery2",
  "watch-tag": "jewellery2",
  "pearl-bead-tag": "jewellery2",
  "hallmark-huid-tag": "jewellery2",
  "jewellery-box-label": "jewellery2",
  "loose-stone-cert-label": "jewellery2",
  "bridal-set-tag": "jewellery2",
  "wax-melt": "craft",
  "incense-agarbatti": "craft",
  "home-fragrance": "craft",
  "cleaning-detergent": "craft",
  "dishwash-laundry": "craft",
  "pooja-items": "craft",
  "potted-plant-care-tag": "craft",
  "paint-diy": "craft",
  "craft-supply": "craft",
  "gift-hamper-box": "craft",
  "wedding-favour-tag": "craft",
  "party-favour-tag": "craft",
  "handmade-thank-you": "craft",
  "pantry-jar": "craft",
  "spice-jar-home": "craft",
  "water-bottle-name": "craft",
  "keychain-sticker": "craft",
  "handmade-jewellery-tag": "craft",
  "seed-packet": "agri",
  "fertiliser-npk": "agri",
  "pesticide-insecticide": "agri",
  "herbicide-fungicide": "agri",
  "biostimulant-biofertiliser": "agri",
  "animal-feed": "agri",
  "poultry-feed": "agri",
  "nursery-sapling-tag": "agri",
  "fresh-produce-crate": "agri",
  "grain-sack-mandi": "agri",
  "compost-manure": "agri",
  "vermicompost": "agri",
  "agri-equipment": "agri",
  "aquaculture-feed": "agri",
  "farmers-market": "agri",
  "ghs-hazard-label": "industrial",
  "chemical-drum-label": "industrial",
  "asset-tag": "industrial",
  "calibration-label": "industrial",
  "ppe-safety-label": "industrial",
  "voltage-warning-label": "industrial",
  "fire-extinguisher-label": "industrial",
  "equipment-rating-plate": "industrial",
  "cable-wire-label": "industrial",
  "pipe-valve-marking": "industrial",
  "lab-reagent-label": "industrial",
  "battery-label": "industrial",
  "lubricant-oil-label": "industrial",
  "industrial-paint-label": "industrial",
  "construction-material-label": "industrial",
  "qc-pass-fail-label": "industrial",
  "maintenance-service-label": "industrial",
  "lockout-tagout-label": "industrial",
  "biohazard-label": "industrial",
  "bulk-ingredient-label": "industrial",
  "address-label": "office",
  "return-address-envelope": "office",
  "file-folder-label": "office",
  "conference-name-badge": "office",
  "visitor-id-pass": "office",
  "event-ticket-pass": "office",
  "raffle-ticket": "office",
  "loyalty-stamp-card": "office",
  "library-spine-label": "office",
  "classroom-label": "office",
  "student-notebook-label": "office",
  "storage-box-label": "office",
  "table-place-card": "office",
  "wedding-envelope-seal": "office",
  "birthday-party-label": "office",
  "festive-gift-label": "office",
  "qr-menu-table-tent": "office",
  "parking-permit-label": "office",
  "lost-and-found-label": "office",
  "donation-charity-label": "office",
  "website-url-qr": "digital",
  "vcard-contact-qr": "digital",
  "menu-qr": "digital",
  "ticket-qr": "digital",
  "loyalty-membership-qr": "digital",
  "feedback-survey-qr": "digital",
  "social-qr": "digital",
  "video-qr": "digital",
  "booking-appointment-qr": "digital",
  "check-in-qr": "digital",
  "authenticity-verify-qr": "digital",
  "gs1-digital-link-qr": "digital",
  "warranty-register-qr": "digital",
  "manual-howto-qr": "digital",
  "donation-tip-qr": "digital",
  "email-sms-qr": "digital",
};

/**
 * A product entry: a plain name draws weight/body from the pool, but an
 * entry can pin its own weight/body so the three never contradict each
 * other (a spice jar must not read "Purity 92.5% · 2.4 g" jewellery copy,
 * a shirt must not read "Net: 250g"). The pool is the unit of coherence:
 * every product in a pool must fit every body line in that pool.
 */
type ProductEntry = string | { name: string; weight?: string; body?: string };

interface Pool {
  brands: readonly string[];
  products: readonly ProductEntry[];
  variants: readonly string[];
  weights: readonly string[];
  mrps: readonly string[];
  body: readonly string[];
  footer: readonly string[];
}

const POOLS: Record<PoolKey, Pool> = {
  food: {
    brands: ['Homestyle Foods Co.', 'The Pickle Pantry', 'Farmhouse Foods', 'Spice Route Co.', 'Kitchen Garden Co.', 'Daily Pantry Co.'],
    products: ['Mixed Pickle', 'Lemon Pickle', 'Mixed Vegetable Pickle', 'Garam Masala', 'Red Chilli Powder', 'Turmeric Powder', 'Tomato Pickle', 'Green Chilli Pickle'],
    variants: ['Homestyle', 'Stone-Ground', 'Cold-Pressed', 'Small Batch', 'No Preservatives', 'Farm Fresh'],
    weights: ['100g', '250g', '500g', '1 kg'],
    mrps: ['99', '149', '199', '249', '299'],
    body: [
      'Ingredients: Raw mango, mustard oil, fenugreek, fennel, turmeric, chilli, rock salt. Use a dry spoon.',
      'Ingredients: Coriander, cumin, black pepper, cardamom, cinnamon, clove. No added colour or preservatives.',
      'Ingredients: Red chillies, mustard oil, rock salt, asafoetida. Store in a cool, dry place.',
    ],
    footer: ['Store in a cool, dry place.', 'Use a dry spoon. Keep away from sunlight.', 'Refrigerate after opening.'],
  },
  honey: {
    brands: ['Wild Hive Co.', 'Forest Honey Co.', 'The Honey Shelf', 'Apiary & Co.'],
    products: ['Raw Wild Honey', 'Wild Forest Honey', 'Acacia Honey', 'Mustard Honey'],
    variants: ['100% Pure', 'Unprocessed', 'Single-Origin', 'Cold-Extracted'],
    weights: ['250g', '500g', '1 kg'],
    mrps: ['249', '349', '499'],
    body: [
      '100% pure, unprocessed honey. No added sugar, no heating above 40°C. Crystallisation is natural — warm the jar gently.',
      'Ingredients: 100% raw honey. Best before 12 months from packing. Store in a cool, dry place.',
    ],
    footer: ['100% pure · No added sugar', 'Crystallisation is natural', 'Store in a cool, dry place'],
  },
  snack: {
    brands: ['Crunch & Co.', 'The Snack Shelf', 'Roasted Daily Co.', 'Homestyle Foods Co.'],
    products: ['Roasted Snack Mix', 'Masala Peanuts', 'Roasted Chana Mix', 'Spiced Mixture'],
    variants: ['Roasted, Not Fried', 'Lightly Spiced', 'High Protein', 'No Preservatives'],
    weights: ['100g', '200g', '400g'],
    mrps: ['49', '99', '149'],
    body: [
      'Ingredients: Peanuts, chana, moong, spices, rock salt, cold-pressed oil. Roasted, not fried.',
      'Ingredients: Roasted chana, peanuts, curry leaves, green chilli, rock salt. Best within 30 days of packing.',
    ],
    footer: ['Roasted, not fried', 'Best within 30 days', 'Store in an airtight jar'],
  },
  cacao: {
    brands: ['Cacao Works Co.', 'The Chocolate Shelf', 'Bean to Bar Co.', 'Single Origin Co.'],
    products: ['Single-Origin Dark Chocolate', '70% Dark Chocolate Bar', 'Cacao Nibs', 'Drinking Chocolate'],
    variants: ['Single Origin', 'Bean to Bar', 'Stone-Ground', 'No Refined Sugar'],
    weights: ['60g', '100g', '250g'],
    mrps: ['199', '299', '449'],
    body: [
      'Ingredients: Cacao beans, cacao butter, jaggery. Single-origin beans, stone-ground in small batches.',
      'Tasting notes: dark cherry, molasses, warm spice. Store below 22°C, away from sunlight.',
    ],
    footer: ['Store below 22°C', 'Bean to bar · Small batch'],
  },
  bakery: {
    brands: ['The Bakehouse Co.', 'Golden Crust Co.', 'Daily Bread Studio', 'Oven Fresh Co.'],
    products: ['Sourdough Country Loaf', 'Rosemary Garlic Sourdough', 'Whole Wheat Loaf', 'Multigrain Bread', 'Cinnamon Roll Pack'],
    variants: ['Baked Fresh Today', 'Signature Flavour', 'Slow-Fermented 24 Hrs', 'No Preservatives'],
    weights: ['400g', '500g', '750g', '960g'],
    mrps: ['120', '180', '220', '320'],
    body: [
      'Ingredients: Wheat flour, water, salt, sourdough culture. ALLERGENS: Contains wheat (gluten).',
      'Ingredients: Unbleached wheat flour, water, sourdough starter, roasted garlic, rosemary, sea salt. Allergens: Wheat.',
      'Best within 2 days. Slice and toast — or freeze for up to 2 weeks.',
    ],
    footer: ['Contains wheat (gluten)', 'Best within 3 days', 'Baked fresh this morning'],
  },
  candle: {
    brands: ['Wick & Wax Studio', 'The Candle Loft', 'Glow & Co.', 'Handmade Light Co.'],
    products: ['Pillar Candle', 'Lavender Candle', 'Scented Candle', 'Beeswax Candle', 'Jasmine Candle'],
    variants: ['Hand-Poured', 'Small Batch', 'Clean Burning', 'Natural Wax'],
    weights: ['120g', '180g', '250g'],
    mrps: ['249', '349', '449'],
    body: [
      '• First burn: allow wax to melt to jar edge (2–3 hrs).\n• Trim wick to 1/4" before every relight.\n• Burn max 4 hours at a time.',
      'Burns clean for 20 hours. Trim the wick before every relight. Keep away from draughts.',
      '• Trim wick before each burn.\n• Never leave unattended.\n• Keep out of reach of children.',
    ],
    footer: ['Reorder · Scan to shop again', 'Hand-poured in small batches', 'Burn time 20 hours'],
  },
  coffee: {
    brands: ['Roast & Co.', 'Highland Beans Co.', 'The Coffee Shelf', 'Small Batch Roasters'],
    products: ['Ethiopia', 'Coorg Arabica', 'Chikmagalur Blend', 'Brazil Santos', 'House Blend'],
    variants: ['Dark Roast', 'Medium Roast', 'Light Roast', 'Whole Bean', 'Single Origin'],
    weights: ['250g', '500g'],
    mrps: ['399', '499', '649'],
    body: [
      'Dark Roast · Whole Bean · Harvest: Jan–Feb. Roasted in small batches, ground to order.',
      'Tasting notes: citrus, honey, cocoa. Roasted in small batches every week.',
    ],
    footer: ['Roasted this week · Net 250g', 'Store in an airtight jar'],
  },
  skincare: {
    brands: ['Petal Care Co.', 'The Skin Studio', 'Botanical Lab Co.', 'Pure & Simple Co.'],
    products: [
      { name: 'Cold-Process Lavender Soap', weight: '100g', body: 'Ingredients: Olive oil, coconut oil, shea butter, lavender essential oil, lye. Patch-test before first use.' },
      { name: 'Rosehip Face Serum', weight: '30ml', body: 'Ingredients: Rosehip oil, jojoba oil, vitamin E. Use 2–3 drops at night. External use only.' },
      { name: 'Neem & Tea Tree Soap', weight: '100g', body: 'Ingredients: Olive oil, coconut oil, neem oil, tea tree essential oil, lye. Patch-test before first use.' },
      { name: 'Vitamin C Serum', weight: '30ml', body: 'Ingredients: Vitamin C, ferulic acid, hyaluronic acid. Use 2–3 drops in the morning. External use only.' },
      { name: 'Shea Body Butter', weight: '100g', body: 'Ingredients: Shea butter, coconut oil, almond oil. Apply after shower. External use only.' },
    ],
    variants: ['For All Skin Types', 'Handmade Small Batch', 'Fragrance-Free', 'Sensitive Skin'],
    weights: ['10ml', '30ml', '100g'],
    mrps: ['249', '349', '499'],
    body: [
      'Ingredients: Olive oil, coconut oil, shea butter, lavender essential oil, lye. Patch-test before first use.',
      'Ingredients: Rosehip oil, jojoba oil, vitamin E. Patch-test before first use.',
      'Use 2–3 drops at night. Store away from sunlight. External use only.',
    ],
    footer: ['Handmade · No parabens', 'External use only', 'Patch-test before first use'],
  },
  apparel: {
    brands: ['Urban Weave Co.', 'The Linen Store', 'Everyday Apparel Co.', 'Thread & Needle Co.'],
    products: ['Cotton Shirt', 'Linen Shirt', 'Handloom Dupatta', 'Cotton Saree', 'Block-Print Kurta'],
    variants: ['100% Handloom Cotton', '100% Linen', 'Hand-Block Print', 'Pre-Washed'],
    weights: ['1 N'],
    mrps: ['499', '899', '1299', '1999', '2499'],
    body: [
      'Machine wash cold, gentle cycle. Do not bleach. Dry in shade. Warm iron.',
      'Wash separately the first time — natural dyes may bleed slightly.',
      'Wash cold, gentle cycle. Do not tumble dry.',
    ],
    footer: ['Incl. of all taxes', 'Made in India', 'Handloom · Handle with care'],
  },
  ship: {
    brands: ['Express Dispatch', 'Swift Courier Co.', 'Parcel Point'],
    products: ['Parcel Label', 'Courier Label', 'Shipping Label', 'Carton Label'],
    variants: ['Prepaid', 'Cash on Delivery', 'Fragile', 'Express'],
    weights: ['0.45 kg', '0.6 kg', '1.2 kg', '12.5 kg'],
    mrps: [''],
    body: [],
    footer: ['THIS SIDE UP · KEEP DRY', 'RECORD UNBOXING VIDEO FOR RETURNS', 'Handle with care'],
  },
  retail: {
    brands: ['The Daily Shop', 'Neighbourhood Mart', 'Corner Store Co.', 'Silver & Co.'],
    products: [
      { name: 'Roasted Almond Butter', weight: '250g', body: 'No added sugar. Stone-ground in small batches. Stir before use.' },
      { name: 'Stainless Steel Spice Jar Set', weight: '1 N', body: 'Set of 6 airtight jars with steel lids. Rust-free, food-grade steel.' },
      { name: 'Silver Studs', weight: '2.4 g', body: 'Purity 92.5% · Weight 2.4 g · Making charges as applicable.' },
      { name: 'Linen Shirt', weight: '1 N', body: '100% linen. Machine wash cold, gentle cycle. Do not bleach.' },
      { name: 'Face Serum', weight: '10ml', body: 'Use 2–3 drops at night. Store away from sunlight. External use only.' },
    ],
    variants: ['New', 'Bestseller', 'Small Batch', 'Limited Stock'],
    weights: ['250g', '1 N', '2.4 g', '10ml'],
    mrps: ['299', '899', '1299', '1899', '2499'],
    body: ['Batch: B-2411 · QC passed.'],
    footer: ['MRP incl. of all taxes', 'Made in India', 'BIS Hallmarked'],
  },
  pay: {
    brands: ['The Daily Shop', 'Corner Store Co.', 'Neighbourhood Mart'],
    products: ['Scan to Pay', 'Scan to Reorder', 'Scan to Review'],
    variants: ['UPI Accepted', 'GPay · PhonePe · Paytm', 'No App Needed'],
    weights: [''],
    mrps: ['199', '299', '499'],
    body: [
      'Scan with GPay, PhonePe, or Paytm for instant UPI checkout.',
      'Wi-Fi: Sample_Guest · Password: sample1234\nYour review helps a small business grow.',
      'One scan to pay, reorder or review — no app, no sign-up.',
    ],
    footer: ['Thank you for shopping small', 'Scan to pay · UPI accepted'],
  },
  care: {
    brands: ['The Care Studio', 'Handmade With Love Co.', 'The Daily Shop'],
    products: ['Thank-You Card', 'Care Guide', 'Gift Insert'],
    variants: ['Hand-Packed With Care', 'Made in India', 'Small Business'],
    weights: [''],
    mrps: [''],
    body: [
      'Your order was packed by hand today. Scan the code to reorder in one tap — and enjoy 10% off your next order.',
      'Care: keep in a cool, dry place. Questions? Message us — we reply within a day.',
    ],
    footer: ['10% off your next order', 'Thank you for shopping small'],
  },
  agri: {
    brands: ["GREEN ACRES SEEDS", "GREEN ACRES", "CROP GUARD", "FARM FEED CO.", "GREEN LEAF NURSERY", "FARM FRESH CO.", "EARTH & CO.", "FARM TOOLS CO.", "AQUA FEED CO.", "FARM GATE"],
    products: [
      { name: "Certified Seed Packet", body: "Germination (min) 85% \u00b7 Purity (min) 98% \u00b7 Valid upto \u2014. Store in a cool, dry place." },
      { name: "NPK Fertiliser", body: "N-P-K 10:26:26 (sample values \u2014 edit to match your pack). Apply as directed. Store away from children." },
      { name: "Insecticide Label", body: "Toxicity: RED \u2014 highly toxic \u00b7 Reg. no. on pack \u00b7 Antidote on leaflet. Read the leaflet before use." },
      { name: "Herbicide / Fungicide Label", body: "Toxicity: YELLOW \u2014 moderately toxic \u00b7 Reg. no. on pack \u00b7 Antidote on leaflet. Wear gloves and a mask." },
      { name: "Biostimulant / Biofertiliser", body: "Composition and Gazette no. on pack (text only). Apply as directed. Store in a cool, dry place." },
      { name: "Cattle Feed", body: "Balanced feed for cattle. Store in a cool, dry place. Not for human consumption." },
      { name: "Poultry Feed \u2014 Broiler", body: "Complete feed for broilers. Store dry. Use before the expiry date on the pack." },
      { name: "Nursery Sapling Tag", body: "Plant in well-drained soil. Water daily for the first month. Scan for planting tips." },
      { name: "Fresh Produce Crate Label", body: "Harvested fresh from the farm. Keep cool and use soon. Lot no. on the crate." },
      { name: "Grain Sack Label", body: "Whole grain, cleaned and graded. Store in a cool, dry place away from moisture." },
      { name: "Organic Compost", body: "100% organic matter. Mix with soil before planting. Store dry." },
      { name: "Vermicompost", body: "N-P-K 1.5:1:1 (sample values \u2014 edit to match your pack). Use a handful per pot." },
      { name: "Agri Equipment Label", body: "Read the manual before use. Wear gloves and eye protection. Keep away from children." },
      { name: "Fish / Shrimp Feed", body: "Complete feed for fish and shrimp. Store in a cool, dry place. Use before expiry." },
      { name: "Farmers Market Label", body: "Grown on our farm and picked this morning. Best eaten fresh \u2014 enjoy!" }
    ],
    variants: ["Certified", "Small Batch", "Farm Fresh"],
    weights: ["1 kg", "5 kg", "25 kg"],
    mrps: ["199", "499", "999"],
    body: ["Germination (min) 85% \u00b7 Purity (min) 98% \u00b7 Valid upto \u2014. Store in a cool, dry place.", "N-P-K 10:26:26 (sample values \u2014 edit to match your pack). Apply as directed. Store away from children.", "Toxicity: RED \u2014 highly toxic \u00b7 Reg. no. on pack \u00b7 Antidote on leaflet. Read the leaflet before use.", "Toxicity: YELLOW \u2014 moderately toxic \u00b7 Reg. no. on pack \u00b7 Antidote on leaflet. Wear gloves and a mask.", "Composition and Gazette no. on pack (text only). Apply as directed. Store in a cool, dry place.", "Balanced feed for cattle. Store in a cool, dry place. Not for human consumption.", "Complete feed for broilers. Store dry. Use before the expiry date on the pack.", "Plant in well-drained soil. Water daily for the first month. Scan for planting tips.", "Harvested fresh from the farm. Keep cool and use soon. Lot no. on the crate.", "Whole grain, cleaned and graded. Store in a cool, dry place away from moisture.", "100% organic matter. Mix with soil before planting. Store dry.", "N-P-K 1.5:1:1 (sample values \u2014 edit to match your pack). Use a handful per pot.", "Read the manual before use. Wear gloves and eye protection. Keep away from children.", "Complete feed for fish and shrimp. Store in a cool, dry place. Use before expiry.", "Grown on our farm and picked this morning. Best eaten fresh \u2014 enjoy!"],
    footer: ["Store in a cool, dry place.", "Use as directed on the pack."],
  },
  apparel2: {
    brands: ["EVERYDAY APPAREL CO.", "LOOM & THREAD", "COTTON HOUSE", "LITTLE LOOM"],
    products: [
      { name: "Men's Cotton T-Shirt", weight: "1 N", body: "100% Cotton \u00b7 Machine wash cold" },
      { name: "Cotton Blend Shirt", weight: "1 N", body: "65% Polyester \u00b7 35% Cotton \u00b7 Wash 40\u00b0" },
      { name: "Handloom Cotton Saree", weight: "1 N", body: "100% Cotton \u00b7 Hand wash separately \u00b7 Dry in shade" },
      { name: "Dry-Fit Training Tee", weight: "1 N", body: "88% Polyester \u00b7 12% Spandex \u00b7 Quick dry" },
      { name: "Baby Cotton Romper", weight: "1 N", body: "95% Cotton \u00b7 5% Elastane \u00b7 Wash 30\u00b0" },
      { name: "Cotton Bedsheet \u2014 King", weight: "1 N", body: "100% Cotton \u00b7 144 TC \u00b7 Machine wash cold" },
      { name: "Men's Running Shoes", weight: "1 pair", body: "Upper: Mesh \u00b7 Sole: EVA \u00b7 Size on pack" },
      { name: "Ankle Socks \u2014 Pack of 3", weight: "Pack of 3", body: "80% Cotton \u00b7 20% Elastane \u00b7 Wash 40\u00b0" },
      { name: "School Uniform Shirt", weight: "1 N", body: "65% Polyester \u00b7 35% Cotton \u00b7 Wash 40\u00b0" }
    ],
    variants: ["100% Cotton", "Pre-Washed", "New Season"],
    weights: ["1 N", "1 pair", "Pack of 3"],
    mrps: ["299", "499", "899", "1299"],
    body: ["100% Cotton \u00b7 Machine wash cold", "88% Polyester \u00b7 12% Spandex \u00b7 Quick dry", "65% Polyester \u00b7 35% Cotton \u00b7 Wash 40\u00b0", "100% Cotton \u00b7 144 TC \u00b7 Machine wash cold", "95% Cotton \u00b7 5% Elastane \u00b7 Wash 30\u00b0"],
    footer: ["Incl. of all taxes", "Made in India"],
  },
  'beauty-fragrance': {
    brands: ["Petal Care Co.", "The Skin Studio"],
    products: [
      { name: "Eau de Parfum", weight: "100ml", body: "Flammable \u2014 keep away from flame. For external use only." },
      { name: "Attar", weight: "10ml", body: "Flammable \u2014 keep away from flame. For external use only." },
      { name: "Deodorant Spray", weight: "150ml", body: "Flammable \u2014 do not spray on an open flame. For external use only." }
    ],
    variants: ["Long Lasting", "Unisex"],
    weights: ["10ml", "100ml", "150ml"],
    mrps: ["299", "499", "899"],
    body: ["Flammable \u2014 keep away from flame. For external use only."],
    footer: ["For external use only", "Keep away from flame"],
  },
  'beauty-skin': {
    brands: ["Petal Care Co.", "The Skin Studio", "Botanical Lab Co."],
    products: [
      { name: "Moisturising Face Cream", weight: "50g", body: "Ingredients (INCI): Aqua, Glycerin, Shea Butter, Niacinamide." },
      { name: "Gentle Face Wash", weight: "100ml", body: "Ingredients (INCI): Aqua, Glycerin, Cocamidopropyl Betaine." },
      { name: "Herbal Shampoo", weight: "200ml", body: "Ingredients (INCI): Aqua, Sodium Laureth Sulfate, Amla Extract." },
      { name: "Matte Lipstick", weight: "4g", body: "Ingredients (INCI): Ricinus Communis Seed Oil, Candelilla Wax, Iron Oxides." },
      { name: "Handmade Bathing Bar", weight: "100g", body: "Ingredients: Olive oil, coconut oil, shea butter. Patch-test before first use." },
      { name: "Sunscreen Lotion SPF 50", weight: "100ml", body: "SPF 50 PA+++. Apply 20 minutes before sun exposure. Reapply every 2 hours." },
      { name: "Baby Body Lotion", weight: "200ml", body: "Gentle for baby skin. Patch-test before first use. External use only." }
    ],
    variants: ["For All Skin Types", "Sensitive Skin", "Fragrance-Free"],
    weights: ["4g", "50g", "100g", "100ml", "200ml"],
    mrps: ["149", "249", "349", "499"],
    body: ["Ingredients (INCI): Aqua, Glycerin, Shea Butter, Niacinamide."],
    footer: ["External use only", "Patch-test before first use"],
  },
  craft: {
    brands: ["WAX & WICK CO.", "SANDALWOOD & CO.", "HOME & HEARTH", "SPARKLE HOME", "DIVINE HOME", "GREEN LEAF NURSERY", "COLOUR & CRAFT", "GIFT & CO.", "WITH LOVE", "PARTY & CO.", "HANDMADE WITH LOVE", "HOME PANTRY", "MY BOTTLE", "STICKER & CO.", "HANDMADE & CO."],
    products: [
      { name: "Hand-Poured Wax Melts", body: "Melt one cube in a warmer. Never leave a melting wax warmer unattended." },
      { name: "Incense Sticks \u2014 Agarbatti", body: "Light the tip, blow out the flame, place in a holder. Keep away from curtains and children." },
      { name: "Reed Diffuser", body: "Flip reeds weekly for a fresh scent. Keep away from open flames." },
      { name: "Floor & Surface Cleaner", body: "Dilute as directed. Keep out of reach of children." },
      { name: "Dishwash Liquid", body: "Use a few drops per wash. Rinse well. Keep away from children." },
      { name: "Pooja Essentials \u2014 Camphor", body: "For pooja use only. Light with care and keep away from children." },
      { name: "Potted Plant Care Tag", body: "Bright indirect light. Water when the top soil feels dry. Scan for the full care guide." },
      { name: "Acrylic Craft Paint", body: "Shake well before use. Dries in 30 minutes. Keep lid closed when not in use." },
      { name: "Craft Supply \u2014 Resin Kit", body: "Mix equal parts and stir well. Wear gloves. Keep away from children." },
      { name: "Gift Hamper", body: "Packed with care. Best before the earliest date on the contents inside." },
      { name: "Wedding Favour", body: "Thank you for sharing our day. A small token of our love." },
      { name: "Party Favour Tag", body: "Thanks for celebrating with us! A little treat to take home." },
      { name: "Thank-You Sticker", body: "Thank you for your order! Scan to leave a review or reorder." },
      { name: "Pantry Jar Label", body: "Store in a cool, dry place. Write the packed date and best-before date by hand." },
      { name: "Spice Jar Label", body: "Packed at home. Store away from sunlight. Best before the date written below." },
      { name: "Personalised Water Bottle", body: "Hand wash only. Do not use in the microwave or dishwasher." },
      { name: "Custom Keychain", body: "Wipe clean with a soft cloth. Keep away from sharp objects." },
      { name: "Handmade Jewellery Tag", body: "Handle with care. Keep dry and store in the pouch provided." }
    ],
    variants: ["Handmade", "Small Batch", "Made to Order"],
    weights: ["100g", "250g", "1 N"],
    mrps: ["149", "249", "499"],
    body: ["Melt one cube in a warmer. Never leave a melting wax warmer unattended.", "Light the tip, blow out the flame, place in a holder. Keep away from curtains and children.", "Flip reeds weekly for a fresh scent. Keep away from open flames.", "Dilute as directed. Keep out of reach of children.", "Use a few drops per wash. Rinse well. Keep away from children.", "For pooja use only. Light with care and keep away from children.", "Bright indirect light. Water when the top soil feels dry. Scan for the full care guide.", "Shake well before use. Dries in 30 minutes. Keep lid closed when not in use.", "Mix equal parts and stir well. Wear gloves. Keep away from children.", "Packed with care. Best before the earliest date on the contents inside.", "Thank you for sharing our day. A small token of our love.", "Thanks for celebrating with us! A little treat to take home.", "Thank you for your order! Scan to leave a review or reorder.", "Store in a cool, dry place. Write the packed date and best-before date by hand.", "Packed at home. Store away from sunlight. Best before the date written below.", "Hand wash only. Do not use in the microwave or dishwasher.", "Wipe clean with a soft cloth. Keep away from sharp objects.", "Handle with care. Keep dry and store in the pouch provided."],
    footer: ["Handmade with care.", "Thank you for shopping small."],
  },
  digital: {
    brands: ["YOUR BRAND", "YOUR NAME", "NEIGHBOURHOOD CAF\u00c9", "LIVE EVENTS", "FITNESS STUDIO", "SALON & SPA", "HOTEL & STAYS"],
    products: [
      { name: "Website QR Sticker", body: "Scan to visit our website." },
      { name: "Contact QR Sticker", body: "Scan to save this contact to your phone." },
      { name: "Menu QR Sticker", body: "Scan to see today's menu and specials." },
      { name: "Ticket QR Sticker", body: "Scan at the gate for entry. Keep your seat number handy." },
      { name: "Membership QR Sticker", body: "Scan to verify membership. Valid until the date shown." },
      { name: "Feedback QR Sticker", body: "Scan to share your feedback \u2014 it takes a minute." },
      { name: "Social QR Sticker", body: "Scan to find us on social media." },
      { name: "Video QR Sticker", body: "Scan to watch the video." },
      { name: "Booking QR Sticker", body: "Scan to book your appointment in a few taps." },
      { name: "Check-in QR Sticker", body: "Scan to check in and see your stay details." },
      { name: "Authenticity QR Sticker", body: "Scan to verify this product is genuine." },
      { name: "GS1 Digital Link QR", body: "Scan for product details, batch and expiry." },
      { name: "Warranty Registration QR", body: "Scan to register your warranty in a minute." },
      { name: "Manual QR Sticker", body: "Scan for the instruction manual and how-to guide." },
      { name: "Donation / Tip QR", body: "Scan to send a tip or donation. Thank you for your support." },
      { name: "Email / SMS QR", body: "Scan to email or message us directly." }
    ],
    variants: ["No App Needed", "Scan & Go"],
    weights: [""],
    mrps: [""],
    body: ["Scan to visit our website.", "Scan to save this contact to your phone.", "Scan to see today's menu and specials.", "Scan at the gate for entry. Keep your seat number handy.", "Scan to verify membership. Valid until the date shown.", "Scan to share your feedback \u2014 it takes a minute.", "Scan to find us on social media.", "Scan to watch the video.", "Scan to book your appointment in a few taps.", "Scan to check in and see your stay details.", "Scan to verify this product is genuine.", "Scan for product details, batch and expiry.", "Scan to register your warranty in a minute.", "Scan for the instruction manual and how-to guide.", "Scan to send a tip or donation. Thank you for your support.", "Scan to email or message us directly."],
    footer: ["Scan with your phone camera.", "No app, no sign-up."],
  },
  'food-baby': {
    brands: ["Homestyle Foods Co.", "The Pickle Pantry", "Farmhouse Foods", "Spice Route Co.", "Kitchen Garden Co.", "Daily Pantry Co."],
    products: [
      { name: "Infant Cereal", weight: "400g", body: "Age 6+ months. Prepare as directed on pack. Use a clean, dry spoon." },
      { name: "Baby Food Pouch", weight: "120g", body: "Age 6+ months. No added sugar. Use within 24 hours of opening." }
    ],
    variants: ["Age 6+ Months", "No Added Sugar"],
    weights: ["120g", "400g"],
    mrps: ["149", "199"],
    body: ["Age 6+ months. Prepare as directed on pack."],
    footer: ["Age 6+ months", "Prepare as directed on pack"],
  },
  'food-bakery': {
    brands: ["Homestyle Foods Co.", "The Pickle Pantry", "Farmhouse Foods", "Spice Route Co.", "Kitchen Garden Co.", "Daily Pantry Co."],
    products: [
      { name: "Butter Biscuits", weight: "200g", body: "Ingredients: Wheat flour, sugar, butter, milk solids. Contains wheat (gluten) and milk." },
      { name: "Chocolate Truffle Cake", weight: "500g", body: "Ingredients: Wheat flour, cocoa, sugar, butter, eggs. Contains wheat, milk and egg. Keep refrigerated." },
      { name: "Chocolate Chip Cookies", weight: "200g", body: "Ingredients: Wheat flour, chocolate chips, sugar, butter. Contains wheat (gluten) and milk." },
      { name: "Vanilla Muffins", weight: "250g", body: "Ingredients: Wheat flour, sugar, butter, eggs, vanilla. Contains wheat, milk and egg." },
      { name: "Fruit Cake", weight: "500g", body: "Ingredients: Wheat flour, mixed fruit, sugar, butter, eggs. Contains wheat, milk and egg." }
    ],
    variants: ["Baked Fresh", "Small Batch", "No Preservatives"],
    weights: ["200g", "250g", "500g"],
    mrps: ["99", "149", "199", "249"],
    body: ["Ingredients on pack. Contains wheat (gluten)."],
    footer: ["Best within 3 days", "Baked fresh today"],
  },
  'food-dairy': {
    brands: ["Homestyle Foods Co.", "The Pickle Pantry", "Farmhouse Foods", "Spice Route Co.", "Kitchen Garden Co.", "Daily Pantry Co."],
    products: [
      { name: "Fresh Curd", weight: "400g", body: "Keep refrigerated at 4\u00b0C or below. Use by the date shown." },
      { name: "Processed Cheese Block", weight: "200g", body: "Keep refrigerated at 4\u00b0C or below. Use by the date shown." },
      { name: "Vanilla Ice Cream", weight: "700ml", body: "Keep frozen at -18\u00b0C or below. Do not refreeze after thawing." },
      { name: "Fresh Paneer", weight: "200g", body: "Keep refrigerated at 4\u00b0C or below. Use within 3 days of opening." },
      { name: "Buttermilk", weight: "500ml", body: "Keep refrigerated at 4\u00b0C or below. Shake well before use." },
      { name: "Milk Powder", weight: "500g", body: "Store in a cool, dry place. Use a dry spoon." }
    ],
    variants: ["Farm Fresh", "Full Cream", "No Added Sugar"],
    weights: ["200g", "400g", "500g", "700ml"],
    mrps: ["49", "99", "149", "199"],
    body: ["Keep refrigerated at 4\u00b0C or below."],
    footer: ["Keep refrigerated", "Use by the date shown"],
  },
  'food-drink': {
    brands: ["Homestyle Foods Co.", "The Pickle Pantry", "Farmhouse Foods", "Spice Route Co.", "Kitchen Garden Co.", "Daily Pantry Co."],
    products: [
      { name: "Assam CTC Tea", weight: "250g", body: "Ingredients: Assam CTC tea. Store in an airtight jar." },
      { name: "Mango Juice Drink", weight: "1 L", body: "Shake well. Refrigerate after opening. Best before the date shown." },
      { name: "Packaged Drinking Water", weight: "1 L", body: "Best before the date shown. Store in a cool, dry place." },
      { name: "Electrolyte Sports Drink", weight: "500ml", body: "Best before the date shown. Store in a cool, dry place." },
      { name: "Craft Lager Beer", weight: "650ml", body: "Alcohol 5% ABV. Statutory warning: consumption of alcohol is injurious to health." },
      { name: "Cold Coffee", weight: "250ml", body: "Shake well. Keep refrigerated. Use within 2 days." },
      { name: "Orange Juice", weight: "1 L", body: "Shake well. Refrigerate after opening. No added sugar." }
    ],
    variants: ["No Added Sugar", "Freshly Packed", "Small Batch"],
    weights: ["250g", "500ml", "1 L", "650ml"],
    mrps: ["49", "99", "149", "199"],
    body: ["Best Before 6 months from manufacture. Store in a cool, dry place."],
    footer: ["Best before the date shown", "Shake well before use"],
  },
  'food-fresh': {
    brands: ["Homestyle Foods Co.", "The Pickle Pantry", "Farmhouse Foods", "Spice Route Co.", "Kitchen Garden Co.", "Daily Pantry Co."],
    products: [
      { name: "Fresh Chicken Curry Cut", weight: "500g", body: "Keep refrigerated at 4\u00b0C or below. Use within 2 days of packing." },
      { name: "Farm Fresh Eggs", weight: "12 pcs", body: "Best Before 21 days from packing. Keep refrigerated." },
      { name: "Alphonso Mangoes", weight: "1 kg", body: "Ripen at room temperature. Wash before eating." },
      { name: "Fresh Fish Fillet", weight: "500g", body: "Keep refrigerated at 4\u00b0C or below. Use within 2 days of packing." },
      { name: "Mixed Vegetables", weight: "500g", body: "Keep refrigerated. Wash before use." }
    ],
    variants: ["Farm Fresh", "Cut Fresh Today", "No Preservatives"],
    weights: ["500g", "1 kg", "12 pcs"],
    mrps: ["99", "149", "199"],
    body: ["Keep refrigerated at 4\u00b0C or below."],
    footer: ["Keep refrigerated", "Use within 2 days of packing"],
  },
  'food-pantry': {
    brands: ["Homestyle Foods Co.", "The Pickle Pantry", "Farmhouse Foods", "Spice Route Co.", "Kitchen Garden Co.", "Daily Pantry Co."],
    products: [
      { name: "Green Cardamom", weight: "50g", body: "Store in a cool, dry place away from sunlight." },
      { name: "Pure Cow Ghee", weight: "500ml", body: "Store in a cool, dry place. Use a dry spoon." },
      { name: "Mixed Fruit Jam", weight: "250g", body: "Ingredients: Mixed fruit, sugar, pectin. No added colour." },
      { name: "Tomato Ketchup", weight: "500g", body: "Ingredients: Tomato, sugar, vinegar, salt. Refrigerate after opening." },
      { name: "Masala Instant Noodles", weight: "280g", body: "Cook in 2 minutes. Store in a cool, dry place." },
      { name: "Basmati Rice", weight: "1 kg", body: "Store in a cool, dry place away from sunlight." },
      { name: "Whole Wheat Atta", weight: "1 kg", body: "Store in a cool, dry place. Use within 60 days of milling." },
      { name: "California Almonds", weight: "250g", body: "Store in a cool, dry place. Best within 90 days." },
      { name: "Kaju Katli", weight: "250g", body: "Best within 15 days. Store in a cool, dry place." },
      { name: "Organic Toor Dal", weight: "1 kg", body: "Store in a cool, dry place away from sunlight." },
      { name: "Almond Milk", weight: "1 L", body: "Shake well. Refrigerate after opening. Use within 3 days." },
      { name: "Gluten-Free Rice Flour", weight: "500g", body: "Gluten-free. Store in a cool, dry place." },
      { name: "Festive Dry Fruits Hamper", weight: "1 kg", body: "Store in a cool, dry place. Best within 90 days." },
      { name: "Red Chilli Powder", weight: "100g", body: "Store in a cool, dry place away from sunlight." },
      { name: "Turmeric Powder", weight: "100g", body: "Store in a cool, dry place away from sunlight." }
    ],
    variants: ["Homestyle", "Stone-Ground", "Small Batch", "No Preservatives"],
    weights: ["50g", "100g", "250g", "500g", "1 kg"],
    mrps: ["49", "99", "149", "199", "299"],
    body: ["Store in a cool, dry place away from sunlight.", "Best Before 6 months from manufacture. Batch no. on pack."],
    footer: ["Store in a cool, dry place.", "Best Before 6 months from manufacture."],
  },
  'food-ready': {
    brands: ["Homestyle Foods Co.", "The Pickle Pantry", "Farmhouse Foods", "Spice Route Co.", "Kitchen Garden Co.", "Daily Pantry Co."],
    products: [
      { name: "Vegetable Biryani", weight: "450g", body: "Heat before serving. Best before the date shown. Veg." },
      { name: "Paneer Butter Masala", weight: "300g", body: "Heat before serving. Best before the date shown. Veg." },
      { name: "Frozen Mixed Vegetables", weight: "500g", body: "Keep frozen at -18\u00b0C. Cook before eating." },
      { name: "Veg Meal Kit", weight: "500g", body: "Heat before serving. Best before the date shown." },
      { name: "Ready Curry Pack", weight: "300g", body: "Heat before serving. Best before the date shown." }
    ],
    variants: ["Ready to Eat", "Heat & Serve", "Small Batch"],
    weights: ["300g", "450g", "500g"],
    mrps: ["99", "149", "199"],
    body: ["Heat before serving. Best before the date shown."],
    footer: ["Heat before serving", "Best before the date shown"],
  },
  industrial: {
    brands: ["GENERIC CHEMICAL CO.", "BULK CHEMICAL SUPPLY", "ASSET MANAGEMENT", "CALIBRATION SERVICES", "SAFETY GEAR CO.", "ELECTRICAL SERVICES", "FIRE SAFETY SERVICES", "GENERIC MACHINERY CO.", "CABLE & WIRE CO.", "PLANT MAINTENANCE", "LAB SUPPLY CO.", "POWER CELL CO.", "LUBE & OIL CO.", "INDUSTRIAL COATINGS", "BUILD MATERIALS CO.", "QUALITY CONTROL", "MAINTENANCE SERVICES", "SAFETY LOCKOUT", "LAB SAFETY", "BULK INGREDIENTS CO."],
    products: [
      { name: "GHS Hazard Label", body: "Flammable liquid. Keep away from heat, sparks and open flame. Store in a cool, well-ventilated place." },
      { name: "Chemical Drum Label", body: "Refer to the safety data sheet before handling. Keep container tightly closed and upright." },
      { name: "Asset Tag", body: "Property of the issuing department. If found, please return to the address on record." },
      { name: "Calibration Label", body: "Calibrated on the date shown. Do not use after the due date without recalibration." },
      { name: "PPE Safety Label", body: "Wear as instructed. Inspect before each use and replace after any impact." },
      { name: "Voltage Warning Label", body: "Danger: high voltage. Only authorised personnel may open this panel." },
      { name: "Fire Extinguisher Label", body: "Pull the pin, aim at the base of the fire, squeeze the handle and sweep side to side." },
      { name: "Equipment Rating Plate", body: "Model, serial and rating as stamped by the manufacturer. Refer to the manual before servicing." },
      { name: "Cable Label", body: "Cable ID and length as marked. Check the specification before termination." },
      { name: "Pipe & Valve Marking", body: "Contents and flow direction as marked. Check the pressure rating before opening any valve." },
      { name: "Lab Reagent Label", body: "Handle with gloves and eye protection. Store as directed and check the expiry date." },
      { name: "Battery Label", body: "Do not puncture, short-circuit or expose to heat. Recycle responsibly at a collection point." },
      { name: "Lubricant Label", body: "Grade and volume as marked. Keep out of reach of children and dispose of used oil responsibly." },
      { name: "Industrial Paint Label", body: "Flammable. Use in a ventilated area and keep away from ignition sources." },
      { name: "Construction Material Label", body: "Store in a dry place. Grade, weight and batch as marked on the bag." },
      { name: "QC Pass / Fail Label", body: "Inspected and marked by the quality team. Record the batch, inspector and date." },
      { name: "Service-Due Label", body: "Last service and next due date as recorded. Do not operate past the due date." },
      { name: "Lockout-Tagout Label", body: "This equipment is locked out for maintenance. Do not remove this tag or restart the machine." },
      { name: "Biohazard Label", body: "BIOHAZARD \u00b7 Handle with care. Dispose of through the approved waste stream only." },
      { name: "Bulk Ingredient Label", body: "Bulk ingredient for commercial use. Batch, weight and expiry as marked." }
    ],
    variants: ["Standard", "Heavy Duty", "Industrial Grade"],
    weights: ["1 L", "5 L", "1 N"],
    mrps: ["299", "499", "999"],
    body: ["Flammable liquid. Keep away from heat, sparks and open flame. Store in a cool, well-ventilated place.", "Refer to the safety data sheet before handling. Keep container tightly closed and upright.", "Property of the issuing department. If found, please return to the address on record.", "Calibrated on the date shown. Do not use after the due date without recalibration.", "Wear as instructed. Inspect before each use and replace after any impact.", "Danger: high voltage. Only authorised personnel may open this panel.", "Pull the pin, aim at the base of the fire, squeeze the handle and sweep side to side.", "Model, serial and rating as stamped by the manufacturer. Refer to the manual before servicing.", "Cable ID and length as marked. Check the specification before termination.", "Contents and flow direction as marked. Check the pressure rating before opening any valve.", "Handle with gloves and eye protection. Store as directed and check the expiry date.", "Do not puncture, short-circuit or expose to heat. Recycle responsibly at a collection point.", "Grade and volume as marked. Keep out of reach of children and dispose of used oil responsibly.", "Flammable. Use in a ventilated area and keep away from ignition sources.", "Store in a dry place. Grade, weight and batch as marked on the bag.", "Inspected and marked by the quality team. Record the batch, inspector and date.", "Last service and next due date as recorded. Do not operate past the due date.", "This equipment is locked out for maintenance. Do not remove this tag or restart the machine.", "BIOHAZARD \u00b7 Handle with care. Dispose of through the approved waste stream only.", "Bulk ingredient for commercial use. Batch, weight and expiry as marked."],
    footer: ["Refer to the safety data sheet.", "Handle with care."],
  },
  jewellery2: {
    brands: ["GOLDEN HERITAGE", "PEARL & STONE", "HERITAGE JEWELS"],
    products: [
      { name: "22K Gold Ring", weight: "4.2 g", body: "Weight 4.2 g \u00b7 Purity 22K916 \u00b7 Making charges on pack" },
      { name: "Diamond Solitaire Ring", weight: "0.50 ct", body: "Carat 0.50 \u00b7 Clarity VS1 \u00b7 Cert. no. on pack" },
      { name: "Oxidised Silver Jhumkas", weight: "6.8 g", body: "Material: brass, oxidised finish \u00b7 Keep dry \u00b7 Avoid perfume" },
      { name: "Analog Wrist Watch", weight: "1 N", body: "Model on pack \u00b7 Warranty 1 year \u00b7 Water resistant" },
      { name: "Freshwater Pearl Necklace", weight: "18.5 g", body: "Freshwater pearls \u00b7 7\u20138 mm \u00b7 Keep dry \u00b7 Avoid perfume" },
      { name: "Hallmarked Gold Necklace", weight: "12.6 g", body: "BIS triangle \u00b7 Purity 22K916 \u00b7 HUID: [user to enter]" },
      { name: "Jewellery Gift Box", weight: "1 N", body: "Set contents on pack \u00b7 Handle with care" },
      { name: "Loose Diamond \u2014 Certified", weight: "0.75 ct", body: "Carat 0.75 \u00b7 Clarity VVS2 \u00b7 Cert. no. on pack" },
      { name: "Bridal Gold Set", weight: "18.4 g", body: "Set contents on pack \u00b7 Total weight 18.4 g \u00b7 HUID on each piece" }
    ],
    variants: ["BIS Hallmarked", "Certified", "Handmade"],
    weights: ["4.2 g", "0.50 ct", "6.8 g", "1 N"],
    mrps: ["499", "1499", "2999", "4999"],
    body: ["Weight 4.2 g \u00b7 Purity 22K916 \u00b7 Making charges on pack", "BIS triangle \u00b7 Purity 22K916 \u00b7 HUID: [user to enter]", "Carat 0.50 \u00b7 Clarity VS1 \u00b7 Cert. no. on pack", "Material: brass, oxidised finish \u00b7 Keep dry \u00b7 Avoid perfume", "Set contents on pack \u00b7 Total weight 18.4 g \u00b7 HUID on each piece"],
    footer: ["BIS Hallmarked", "Cert. no. on pack"],
  },
  office: {
    brands: ["POST & PARCEL", "OFFICE SUPPLY CO.", "CONFERENCE 2026", "VISITOR PASS", "LIVE EVENTS", "COMMUNITY FAIR", "NEIGHBOURHOOD CAF\u00c9", "CITY LIBRARY", "SCHOOL SUPPLY CO.", "WEDDING & EVENTS", "PARTY SUPPLY CO.", "FESTIVE GIFTS", "RESIDENTS' SOCIETY", "LOST & FOUND", "COMMUNITY CHARITY"],
    products: [
      { name: "Address Label", body: "Deliver to the address shown. Please write clearly and include the PIN or ZIP code." },
      { name: "Return Address Label", body: "Return to sender at the address shown if undeliverable." },
      { name: "File Folder Label", body: "File title, year and file number as marked. Keep in the cabinet shown." },
      { name: "Conference Name Badge", body: "Wear visibly throughout the event. Name and company as registered." },
      { name: "ID Card / Visitor Pass", body: "Please wear this pass at all times on site and return it at reception when leaving." },
      { name: "Event Ticket", body: "Present this ticket at the gate. Entry opens one hour before the show." },
      { name: "Raffle Ticket", body: "Keep this stub safe. Winners are announced on the date shown." },
      { name: "Loyalty Stamp Card", body: "Collect a stamp with every visit. Card expires on the date shown." },
      { name: "Library Book-Spine Label", body: "Call number and title as catalogued. Please return to the shelf shown." },
      { name: "Classroom Label", body: "Write the student's name, class and school clearly on the label." },
      { name: "Student Notebook Label", body: "Name, subject, class and roll number as filled in by the student." },
      { name: "Storage Box Label", body: "Contents, date and box number as marked. Store in the location shown." },
      { name: "Table Place Card", body: "Please take the seat marked for you. We are delighted you could join us." },
      { name: "Wedding Envelope Seal", body: "Two families become one. Scan the code for venue details and the RSVP." },
      { name: "Birthday Party Label", body: "Thank you for celebrating with us. A little something to take home." },
      { name: "Festive Gift Label", body: "With warm wishes for the festive season. To and from as written." },
      { name: "QR Menu Table Tent", body: "Scan the code to view today's menu and order from your table." },
      { name: "Parking Permit Label", body: "Display on the dashboard. Valid for the vehicle and period shown." },
      { name: "Lost-and-Found Label", body: "Found on the date and place shown. Contact the desk to claim it." },
      { name: "Donation Label", body: "Scan the code to donate to the cause shown. Every contribution counts." }
    ],
    variants: ["Standard", "Premium", "Custom"],
    weights: ["1 N"],
    mrps: ["", "99", "199"],
    body: ["Deliver to the address shown. Please write clearly and include the PIN or ZIP code.", "Return to sender at the address shown if undeliverable.", "File title, year and file number as marked. Keep in the cabinet shown.", "Wear visibly throughout the event. Name and company as registered.", "Please wear this pass at all times on site and return it at reception when leaving.", "Present this ticket at the gate. Entry opens one hour before the show.", "Keep this stub safe. Winners are announced on the date shown.", "Collect a stamp with every visit. Card expires on the date shown.", "Call number and title as catalogued. Please return to the shelf shown.", "Write the student's name, class and school clearly on the label.", "Name, subject, class and roll number as filled in by the student.", "Contents, date and box number as marked. Store in the location shown.", "Please take the seat marked for you. We are delighted you could join us.", "Two families become one. Scan the code for venue details and the RSVP.", "Thank you for celebrating with us. A little something to take home.", "With warm wishes for the festive season. To and from as written.", "Scan the code to view today's menu and order from your table.", "Display on the dashboard. Valid for the vehicle and period shown.", "Found on the date and place shown. Contact the desk to claim it.", "Scan the code to donate to the cause shown. Every contribution counts."],
    footer: ["Thank you.", "Please keep this pass with you."],
  },
  'pharma-device': {
    brands: ["CareWell Pharma", "MediCare Labs"],
    products: [
      { name: "Digital Thermometer", weight: "1 N", body: "Model on pack. Read the instructions before use." },
      { name: "Blood Sample Label", weight: "1 N", body: "Patient ID and sample type on pack. Handle as biohazard." },
      { name: "Dispensing Label", weight: "1 N", body: "Patient name, dose and date on pack. Take as directed." }
    ],
    variants: ["Standard", "Clinic Pack"],
    weights: ["1 N"],
    mrps: ["99", "199", "299"],
    body: ["Model on pack. Read the instructions before use."],
    footer: ["Read the instructions before use", "Handle with care"],
  },
  'pharma-meds': {
    brands: ["CareWell Pharma", "MediCare Labs", "Trust Pharma Co."],
    products: [
      { name: "Amoxicillin Capsules", weight: "10 capsules", body: "Rx \u2014 Schedule H. Take as directed by the physician. Complete the full course." },
      { name: "Paracetamol Tablets", weight: "10 tablets", body: "Take as directed by the physician. Do not exceed the stated dose." },
      { name: "Antacid Chewable Tablets", weight: "10 tablets", body: "Chew before swallowing. Take as directed by the physician." },
      { name: "Ayurvedic Herbal Tablets", weight: "60 tablets", body: "AYUSH lic. no. on pack. Take as directed on pack." },
      { name: "Homeopathic Dilution", weight: "30ml", body: "Take as directed by the physician." },
      { name: "Fluoride Toothpaste", weight: "100g", body: "Fluoride 1000 ppm. Do not swallow. Keep out of reach of children." },
      { name: "Adhesive Bandages", weight: "10 strips", body: "For minor cuts and wounds. Replace daily." }
    ],
    variants: ["Take As Directed", "As Prescribed"],
    weights: ["10 tablets", "10 capsules", "60 tablets", "30ml", "100g", "10 strips"],
    mrps: ["49", "99", "149"],
    body: ["Take as directed by the physician."],
    footer: ["Take as directed by the physician", "Keep out of reach of children"],
  },
  'pharma-supplement': {
    brands: ["CareWell Pharma", "NutriWell Co.", "Trust Pharma Co."],
    products: [
      { name: "Vitamin C Tablets", weight: "60 tablets", body: "Supplement Facts on pack. This product is not intended to diagnose, treat, cure or prevent any disease." },
      { name: "Multivitamin Tablets", weight: "30 tablets", body: "Supplement Facts on pack. This product is not intended to diagnose, treat, cure or prevent any disease." },
      { name: "Whey Protein Powder", weight: "500g", body: "Supplement Facts on pack. This product is not intended to diagnose, treat, cure or prevent any disease." }
    ],
    variants: ["Daily Dose", "60 Tablets", "30 Tablets"],
    weights: ["60 tablets", "30 tablets", "500g"],
    mrps: ["199", "299", "499"],
    body: ["Supplement Facts on pack. This product is not intended to diagnose, treat, cure or prevent any disease."],
    footer: ["Not a medicine", "Take as directed on pack"],
  },
  'pharma-topical': {
    brands: ["CareWell Pharma", "MediCare Labs"],
    products: [
      { name: "Hand Sanitiser", weight: "100ml", body: "70% v/v alcohol. Flammable \u2014 keep away from flame. For external use only." },
      { name: "Antiseptic Liquid", weight: "100ml", body: "For external use only. Keep away from flame. Keep out of reach of children." },
      { name: "Lavender Essential Oil", weight: "10ml", body: "Botanical name: Lavandula angustifolia. Dilute before skin use. Keep away from children." }
    ],
    variants: ["For External Use", "Small Batch"],
    weights: ["10ml", "100ml"],
    mrps: ["99", "149", "249"],
    body: ["For external use only. Keep away from flame."],
    footer: ["For external use only", "Keep out of reach of children"],
  },
  'pharma-vet': {
    brands: ["CareWell Pharma", "VetCare Co."],
    products: [
      { name: "Veterinary Deworming Tablets", weight: "10 tablets", body: "For animal use only. Dose as directed by the veterinarian. Keep out of reach of children." }
    ],
    variants: ["For Animal Use"],
    weights: ["10 tablets"],
    mrps: ["99", "149"],
    body: ["For animal use only. Dose as directed by the veterinarian."],
    footer: ["For animal use only", "Keep out of reach of children"],
  },
  retail2: {
    brands: ["Everyday Retail Co.", "The Daily Shop", "Corner Store Co.", "House Brand Co.", "Neighbourhood Mart"],
    products: [
      { name: "Cotton Tote Bag", weight: "1 N" },
      { name: "Ceramic Mug", weight: "1 N" },
      { name: "Stainless Steel Bottle", weight: "1 N" },
      { name: "Hardcover Notebook", weight: "1 N" },
      { name: "Braided USB-C Cable", weight: "1 N" },
      { name: "Wooden Building Blocks Set", weight: "1 N" },
      { name: "Canvas Sneakers", weight: "1 pair" },
      { name: "Electric Kettle", weight: "1 N" },
      { name: "Bluetooth Earphones", weight: "1 N" },
      { name: "Veg Biscuit Treats", weight: "200g" },
      { name: "Money Plant", weight: "1 N" },
      { name: "Sliced Cheese", weight: "200g" }
    ],
    variants: ["New", "Bestseller", "Small Batch", "Limited Stock", "Festive Sale", "Clearance"],
    weights: ["1 N", "250g", "500g", "1 pair", "200g"],
    mrps: ["149", "199", "249", "299", "399", "799", "899", "1199", "1499"],
    body: ["Batch: B-2411 \u00b7 QC passed. MRP incl. of all taxes.", "SKU and batch are printed on the pack. MRP incl. of all taxes.", "Packed in India. MRP incl. of all taxes."],
    footer: ["MRP incl. of all taxes", "Made in India", "Batch: B-2411 \u00b7 QC passed"],
  },
  ship2: {
    brands: ["Express Dispatch", "Swift Courier Co.", "Parcel Point"],
    products: [
      "Parcel Label",
      "Courier Label",
      "Shipping Label",
      "Carton Label",
      "Pouch Label"
    ],
    variants: ["Prepaid", "Cash on Delivery", "Fragile", "Express", "Heavy"],
    weights: ["0.45 kg", "0.6 kg", "1.2 kg", "12.5 kg"],
    mrps: [""],
    body: ["Handle with care. Keep dry.", "If undelivered, return to sender.", "Record an unboxing video for returns."],
    footer: ["THIS SIDE UP \u00b7 KEEP DRY", "HANDLE WITH CARE", "RECORD UNBOXING VIDEO FOR RETURNS"],
  },
};

function randomPerson(rand: () => number): { name: string; city: string; pin: string } {
  const c = pick(rand, CITIES);
  return { name: `${pick(rand, FIRST_NAMES)} ${pick(rand, LAST_NAMES)}`, city: c.city, pin: c.pin };
}

function randomSku(rand: () => number, product: string): string {
  const words = product.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean);
  const prefix = words.slice(0, 2).map((w) => w.slice(0, 3).toUpperCase()).join('-') || 'SMPL';
  return `${prefix}-${String(pickInt(rand, 100, 999))}`;
}

function randomMfgDate(rand: () => number): string {
  // A recent date in Dec 2026 (keeps Best-Before sensible).
  const day = pickInt(rand, 1, 11);
  return `2026-12-${String(day).padStart(2, '0')}`;
}

/**
 * Deterministic sample for a template (seed defaults to a hash of the
 * template id). Pass a fresh seed to re-roll — e.g. the shuffle button.
 */
export function randomSampleForTemplate(
  template: StarterTemplate,
  seed?: number,
  language?: LabelLanguage
): LabelData {
  const base = template.defaultData;
  const rand = mulberry32(seed ?? hashString(template.id));
  const pool = POOLS[TEMPLATE_POOL[template.id] ?? 'retail'];
  const brand = pick(rand, pool.brands);
  const entryRaw = pick(rand, pool.products);
  const entry: { name: string; weight?: string; body?: string } =
    typeof entryRaw === 'string' ? { name: entryRaw } : entryRaw;
  const product = entry.name;
  const variant = pick(rand, pool.variants);
  const size = pick(rand, ['S', 'M', 'L', 'XL']);
  const weight = entry.weight ?? pick(rand, pool.weights);
  const mrp = pick(rand, pool.mrps);
  const batch = `B-${pickInt(rand, 1000, 9999)}`;
  const fssai = `21524${String(pickInt(rand, 100000000, 999999999))}`;

  const data: LabelData = {
    ...base,
    brandName: brand,
    title: product,
    subtitle: variant,
    bodyText: entry.body ?? (pool.body.length > 0 ? pick(rand, pool.body) : base.bodyText),
    netWeight: weight,
    mrp,
    mfgDate: randomMfgDate(rand),
    fssaiNumber: base.dietaryMark !== 'none' || base.fssaiNumber ? fssai : '',
    footerNote: pick(rand, pool.footer),
  };

  // Size-aware titles for apparel (keeps "Kurta (M)"-style titles).
  if (TEMPLATE_POOL[template.id] === 'apparel') {
    data.title = `${product} (${size})`;
  }

  // Stat: ruled-grid cacao % and stamp sizes re-roll within their range.
  if (base.layoutStyle === 'ruled-grid' && base.statValue) {
    data.statValue = `${pick(rand, [70, 75, 85, 89, 95])}%`;
  }
  if (base.layoutStyle === 'stamp' && base.statValue && /^\d+$/.test(base.statValue)) {
    data.statValue = String(pickInt(rand, 4, 10)).padStart(2, '0');
  }

  // Code value, valid for its type.
  if (base.codeType === 'ean13') {
    data.codeValue = randomEan13(rand);
  } else if (base.codeType === 'upc-a') {
    data.codeValue = randomUpcA(rand);
  } else if (base.codeType === 'code128') {
    data.codeValue = randomSku(rand, product);
    if (/batch/i.test(template.id)) data.codeValue = `${batch}-${data.codeValue}`;
  } else if (base.codeType === 'qr-upi') {
    data.codeValue = `sample${pickInt(rand, 10, 99)}@okhdfcbank`;
    data.upiPayeeName = brand;
    data.upiAmount = mrp;
  } else if (base.codeType === 'qr-whatsapp') {
    data.codeValue = `91${pickInt(rand, 7000000000, 9999999999)}`;
    data.whatsappMessage = `Hi! I would like to order ${product}.`;
  } else if (base.codeType === 'qr-url') {
    data.codeValue = `https://sample.shop/${product.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  } else if (base.codeType === 'qr-wifi') {
    data.wifiSsid = pick(rand, ['Sample_Guest', 'Shop_WiFi', 'Guest_WiFi']);
    data.wifiPassword = 'sample1234';
    data.wifiAuth = 'WPA';
  }

  // Pay / QR templates: the title + body must match the CODE, not a random
  // pool draw — a Wi-Fi sticker titled "Scan to Review" with UPI checkout
  // copy is nonsense. The code type decides the copy.
  if (TEMPLATE_POOL[template.id] === 'pay') {
    if (base.codeType === 'qr-wifi') {
      data.title = 'Scan for Wi-Fi';
      data.subtitle = 'No password typing';
      data.bodyText = `Wi-Fi: ${data.wifiSsid ?? 'Sample_Guest'} · Password: ${data.wifiPassword ?? 'sample1234'}\nConnect in one scan — no typing, no typos.`;
    } else if (base.codeType === 'qr-upi') {
      data.title = 'Scan to Pay';
      data.subtitle = 'UPI Accepted';
      data.bodyText = 'Scan with GPay, PhonePe, or Paytm for instant UPI checkout.';
    } else if (base.codeType === 'qr-url') {
      data.title = 'Scan to Review';
      data.subtitle = 'Your review helps a small business grow';
      data.bodyText = 'One scan to leave a review — no app, no sign-up.';
    } else if (base.codeType === 'qr-whatsapp') {
      data.title = 'Scan to Order';
      data.subtitle = 'Order on WhatsApp';
      data.bodyText = 'Scan to chat with us on WhatsApp and place your order.';
    }
  }

  // Apparel care picker: keep the template's text symbols (never glyphs).
  // Honey / snack keep their own body text — the generic food pool is
  // pickle/spice ingredients, which would be wrong on a honey jar.
  if (template.id === 'honey-jar-label' || template.id === 'snack-pack-label') {
    data.bodyText = base.bodyText;
  }

  // Compliance-critical body text (Rx red-box, HUID repeat, GHS,
  // pesticide toxicity, supplement facts, statutory warnings):
  // the template's own bodyText must survive the random sampler.
  const PRESERVE_BODY_IDS = new Set(["ayurvedic-medicine", "beer-wine-spirits", "bridal-set-tag", "dietary-supplement", "hallmark-huid-tag", "herbal-ayush", "herbicide-fungicide", "pesticide-insecticide", "protein-powder", "rx-medicine", "vitamin-mineral-tablets"]);
  if (PRESERVE_BODY_IDS.has(template.id)) data.bodyText = base.bodyText;

  // Shipping labels: random recipient + addresses.
  if (TEMPLATE_POOL[template.id] === 'ship') {
    const to = randomPerson(rand);
    const from = randomPerson(rand);
    if (/courier-awb|thermal-packing-slip/.test(template.id)) {
      data.title = `SHIP TO: ${to.name}`;
      data.subtitle = `${pickInt(rand, 10, 999)} Sample Street, ${to.city} ${to.pin}`;
      data.bodyText = `ITEM: 1 x ${product} · ${randomSku(rand, product)}\nRTO RETURN: Plot ${pickInt(rand, 1, 40)}, Sample Hub, ${from.city} ${from.pin}`;
    } else if (/speed-post/.test(template.id)) {
      data.title = `TO: ${to.name}`;
      data.subtitle = `${pickInt(rand, 10, 999)} Sample Street, ${to.city} ${to.pin} · 98${pickInt(rand, 100000000, 999999999)}`;
      data.bodyText = `FROM: ${brand}, Plot ${pickInt(rand, 1, 40)}, Sample Hub, ${from.city} ${from.pin}\nWeight: ${weight} · Prepaid`;
      data.codeValue = `EE${pickInt(rand, 100000000, 999999999)}IN`;
    } else if (/return-gst/.test(template.id)) {
      data.title = `RETURN TO: ${brand}`;
      data.subtitle = `Plot ${pickInt(rand, 1, 40)}, Sample Hub, ${from.city} ${from.pin}`;
      data.bodyText = `GSTIN: 22AAAAA0000A1Z5 · RTO for Order #${pickInt(rand, 1000, 9999)}\nIf undelivered, return to sender.`;
      data.codeValue = `RTO-${pickInt(rand, 1000, 9999)}-SMPL`;
    } else if (/master-carton/.test(template.id)) {
      data.title = `MASTER CARTON 1 OF ${pickInt(rand, 1, 4)}`;
      data.subtitle = `${product} · Sizes S–XL · ${pickInt(rand, 24, 96)} pcs`;
      data.bodyText = `Contents: ${pickInt(rand, 24, 96)} × ${product} · Batch ${batch} · QC passed.`;
      data.codeValue = `CTN-${batch}-01`;
    } else if (/fragile/.test(template.id)) {
      data.title = 'FRAGILE — HANDLE WITH CARE';
      data.subtitle = `Order #${pickInt(rand, 1000, 9999)} · 1 × ${product}`;
      data.bodyText = `Ref number: RTO-${pickInt(rand, 1000, 9999)}-SMPL · Lot: ${batch}\nDelivery instruction: Leave with receptionist.`;
      data.codeValue = '';
    } else if (/unboxing/.test(template.id)) {
      data.title = 'STOP! Record a 360° Unboxing Video';
      data.subtitle = 'Before opening this parcel';
      data.bodyText = 'Record the parcel from all sides before opening. No video = no return / replacement claim.';
    }
  }

  // Marketplace shipping labels (ship2): keep the structured
  // title/body the template ships with (AWB, COD, RTO, customs) and
  // randomise only the placeholder tokens inside them.
  if (TEMPLATE_POOL[template.id] === 'ship2') {
    const person = randomPerson(rand);
    const awb = String(pickInt(rand, 1000000000, 9999999999));
    const swap = (s: string): string =>
      s
        .replace(/Sample Customer/g, person.name)
        .replace(/AWB0000000001/g, awb)
        .replace(/SEAL-884120/g, `SEAL-${pickInt(rand, 100000, 999999)}`)
        .replace(/Order #4821/g, `Order #${pickInt(rand, 1000, 9999)}`)
        .replace(/\u20b9899/g, `\u20b9${mrp || '899'}`);
    data.title = swap(base.title);
    data.subtitle = swap(base.subtitle);
    data.bodyText = swap(base.bodyText);
    if (base.codeType === 'code128') data.codeValue = awb;
    if (template.id === 'address-mailing') data.title = person.name;
    if (template.id === 'return-address-label') data.title = `From: ${brand}`;
    if (template.id === 'proof-of-delivery') data.title = 'PROOF OF DELIVERY';
  }

  // Serial number for batch-flavoured templates.
  if (/batch|sku|fnsku/i.test(template.id)) {
    data.serialNumber = `#${String(pickInt(rand, 1, 9999)).padStart(4, '0')}`;
  }

  // Language samples: when the label language is not English, title /
  // subtitle / body come from the seeded generic text for that language
  // (labelExtras LANGUAGES — generic words only, no brand copy).
  const lang = language || base.language || 'en';
  if (lang !== 'en') {
    const def = languageDef(lang);
    if (def.samples.length > 0) {
      const ls = pick(rand, def.samples);
      data.title = ls.title;
      data.subtitle = ls.subtitle;
      data.bodyText = ls.body;
      data.language = lang;
    }
  }

  // Safety icons: seeded picks per category, only on labels >= 38 mm tall.
  const presetForIcons = SHEET_PRESETS.find((s) => s.id === template.sheetId);
  if (presetForIcons && presetForIcons.labelHeightMm >= SAFETY_ICON_MIN_HEIGHT_MM) {
    const poolKey = TEMPLATE_POOL[template.id] ?? 'retail';
    let candidates: string[] = [];
    if (poolKey.startsWith('food')) candidates = ['veg', 'handmade', 'plant', 'allergen'];
    else if (poolKey.startsWith('craft') || poolKey.startsWith('home') || poolKey === 'candle')
      candidates = ['handmade', 'flame-safe', 'cruelty-free', 'plant'];
    else if (poolKey.startsWith('beauty') || poolKey.startsWith('pharma'))
      candidates = ['cruelty-free', 'plant', 'handmade', 'recycle'];
    else if (poolKey.startsWith('apparel')) candidates = ['hand-wash', 'no-bleach', 'dry-flat', 'recycle'];
    else if (poolKey.startsWith('farm')) candidates = ['plant', 'handmade', 'recycle'];
    if (candidates.length > 0) {
      const shuffled = [...candidates].sort(() => rand() - 0.5);
      data.safetyIcons = shuffled.slice(0, 1 + Math.floor(rand() * 3));
    }
  }

  return data;
}

/** Hero "Surprise me": a fresh random brand / product / MRP triple from the
 * FOOD pool only — the hero preview is a food label, so a candle or shirt
 * product there would read wrong. */
export function randomHeroSample(): { brand: string; title: string; mrp: string } {
  const rand = mulberry32((Math.random() * 0xffffffff) >>> 0);
  const pool = POOLS.food;
  return {
    brand: pick(rand, pool.brands),
    title: pick(rand, pool.products.map((p) => (typeof p === 'string' ? p : p.name))),
    mrp: pick(rand, pool.mrps),
  };
}

/**
 * Hero 1-tap sample chips — seeded per load (fresh random seed each call),
 * drawn from the food / retail / craft pools. Never fixed names: every chip
 * is a random generic triple from the seeded engine.
 */
/**
 * Distinct flavours for Mix & Match: up to `n` {title, subtitle} pairs
 * from the random sampler. Some templates pin their title (e.g. the
 * unboxing-video sticker always says "STOP! Record a 360° Unboxing
 * Video"), so the sampler alone can return a single distinct title and
 * Mix & Match silently did nothing (applyMix needs ≥ 2). When the
 * sampler runs dry, top up from the template's pool products so the
 * mix always has 2–6 flavours to spread across the sheet.
 */
export function mixFlavoursForTemplate(
  template: StarterTemplate,
  n = 6
): { title: string; subtitle: string }[] {
  const rand = (Math.random() * 0xffffffff) >>> 0;
  const seen = new Set<string>();
  const flavours: { title: string; subtitle: string }[] = [];
  let guard = 0;
  while (flavours.length < n && guard++ < 40) {
    const s = randomSampleForTemplate(template, rand + guard);
    const key = s.title;
    if (seen.has(key)) continue;
    seen.add(key);
    flavours.push({ title: s.title, subtitle: s.subtitle });
  }
  if (flavours.length < 2) {
    const pool = POOLS[TEMPLATE_POOL[template.id] ?? 'retail'];
    const rng = mulberry32(rand);
    const products = pool.products.map((p) => (typeof p === 'string' ? p : p.name));
    for (const name of products) {
      if (flavours.length >= n) break;
      if (seen.has(name)) continue;
      seen.add(name);
      flavours.push({ title: name, subtitle: pick(rng, pool.variants) || '' });
    }
  }
  return flavours.slice(0, n);
}

export function randomSampleChips(n = 4): { brand: string; title: string; mrp: string }[] {
  const rand = mulberry32((Math.random() * 0xffffffff) >>> 0);
  const poolKeys = ['food', 'food-bakery', 'retail', 'craft'] as const;
  const out: { brand: string; title: string; mrp: string }[] = [];
  const seen = new Set<string>();
  let guard = 0;
  while (out.length < n && guard++ < 40) {
    const key = poolKeys[Math.floor(rand() * poolKeys.length)] as keyof typeof POOLS;
    const pool = POOLS[key] || POOLS.food;
    const brand = pick(rand, pool.brands);
    const product = pick(rand, pool.products.map((p) => (typeof p === 'string' ? p : p.name)));
    const mrp = pick(rand, pool.mrps);
    const label = `${brand} · ${product}`;
    if (seen.has(label)) continue;
    seen.add(label);
    out.push({ brand, title: product, mrp });
  }
  return out;
}
