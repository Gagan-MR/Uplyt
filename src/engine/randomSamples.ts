import { LabelData, StarterTemplate } from './sheetPresets';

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
  | 'care';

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
  seed?: number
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
  if (base.layoutStyle === 'stamp' && base.statValue) {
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

  // Serial number for batch-flavoured templates.
  if (/batch|sku|fnsku/i.test(template.id)) {
    data.serialNumber = `#${String(pickInt(rand, 1, 9999)).padStart(4, '0')}`;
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
