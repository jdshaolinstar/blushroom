// Context.dev: live web search, product scraping, structured answers, brand data, monitors.
import { logEvent } from './activity';
import { fetchRetry } from './net';

const BASE = 'https://api.context.dev/v1';
const KEY = process.env.EXPO_PUBLIC_CONTEXT_DEV_API_KEY || '';

export type Product = {
  id: string;
  name: string;
  price?: number;
  currency?: string;
  image?: string; // public image URL, used as a render reference
  url?: string;
  store?: string; // domain
  logo?: string;
  category?: string;
  source: 'photo' | 'link' | 'pick';
  localUri?: string; // user photo shown before upload
  watching?: boolean;
  loading?: boolean;
};

async function call(endpoint: string, label: string, body?: any, method: 'POST' | 'GET' = 'POST', query?: Record<string, string>) {
  const t0 = Date.now();
  const qs = query ? '?' + new URLSearchParams(query).toString() : '';
  let ok = false;
  let j: any = null;
  try {
    const r = await fetchRetry(
      BASE + endpoint + qs,
      {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY },
        body: method === 'POST' ? JSON.stringify(body || {}) : undefined,
      },
      endpoint === '/web/answers' ? { timeoutMs: 55000, retries: 1 } : { timeoutMs: 30000, retries: 2 },
    );
    j = await r.json().catch(() => null);
    ok = r.ok;
    if (!r.ok) throw new Error(`Context.dev ${endpoint} ${r.status}: ${JSON.stringify(j)?.slice(0, 200)}`);
    return j;
  } finally {
    logEvent({
      sponsor: 'Context.dev',
      endpoint,
      label,
      ms: Date.now() - t0,
      ok,
      credits: j?.key_metadata?.credits_consumed,
      remaining: j?.key_metadata?.credits_remaining,
    });
  }
}

export const domainOf = (u?: string) => {
  try {
    return u ? new URL(u).hostname.replace(/^www\./, '') : undefined;
  } catch {
    return undefined;
  }
};

const firstImage = (v: any): string | undefined => {
  if (!v) return undefined;
  if (typeof v === 'string') return v.startsWith('http') ? v : undefined;
  if (Array.isArray(v)) {
    for (const x of v) {
      const f = firstImage(x);
      if (f) return f;
    }
    return undefined;
  }
  return firstImage(v.url || v.src || v.secure_url || v.image);
};

const num = (v: any): number | undefined => {
  if (v == null) return undefined;
  if (typeof v === 'number') return v;
  if (typeof v === 'object') return num(v.amount ?? v.value ?? v.price ?? v.current);
  const m = String(v).replace(/,/g, '').match(/\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : undefined;
};

/** Web search. */
export async function search(query: string, numResults = 6) {
  const j = await call('/web/search', `search “${query}”`, { query, numResults, country: 'us' });
  return (j?.results || []) as { url: string; title: string; description?: string }[];
}

/** Scrape a product page into structured product data (name, price, image). */
export async function scrapeProduct(url: string, extra: Partial<Product> = {}): Promise<Product> {
  const j = await call('/web/scrape', `scrape product · ${domainOf(url)}`, {
    url,
    formats: { product: true },
    sharedParams: { dismissPopups: true },
  });
  const d = j?.product?.data || {};
  const p = d.product || d;
  const og = j?.metadata?.openGraph || {};
  const ld = Array.isArray(j?.metadata?.jsonLd) ? j.metadata.jsonLd.find((x: any) => /product/i.test(x?.['@type'])) : undefined;
  return {
    id: Math.random().toString(36).slice(2),
    source: 'link',
    ...extra,
    name: p.name || p.title || ld?.name || og.title || j?.metadata?.title || extra.name || 'Product',
    price: num(p.price ?? p.offers?.price ?? p.salePrice ?? ld?.offers?.price) ?? extra.price,
    currency: p.currency || p.price?.currency || 'USD',
    image: firstImage(p.imageUrl) || firstImage(p.images) || firstImage(p.image) || firstImage(ld?.image) || firstImage(og.image) || extra.image,
    url: j?.url || url,
    store: domainOf(j?.url || url),
  };
}

/** One structured research call: real pink products that fit the room. */
export async function findPinkPicks(roomSummary: string, ideas: string[], vibe: string, count = 4, notes?: string): Promise<Product[]> {
  const task =
    `Find ${count} real, currently for sale, PINK home furniture or decor products from well-known US online retailers ` +
    `for this room: ${roomSummary}. Style: ${vibe}. Prefer these categories: ${ideas.join(', ')}. ` +
    (notes?.trim() ? `The owner wants: ${notes.trim()}. ` : '') +
    `Each must be a different category. Return the direct product page URL (not a category page), the price in USD, and the main product image URL.`;
  const j = await call('/web/answers', 'answers · pink picks for this room', {
    mode: 'fast',
    task,
    json_format: { products: [{ name: '', category: '', price_usd: 0, store: '', product_url: '', image_url: '' }] },
  });
  const list = (j?.json_content?.products || []) as any[];
  return list
    .filter((x) => x && x.name)
    .map((x) => ({
      id: Math.random().toString(36).slice(2),
      source: 'pick' as const,
      name: x.name,
      category: x.category,
      price: num(x.price_usd),
      image: firstImage(x.image_url),
      url: x.product_url || undefined,
      store: domainOf(x.product_url) || x.store,
    }));
}

/** Upgrade a pick with live scraped data (verified price and image). */
export async function verifyProduct(p: Product): Promise<Product> {
  if (!p.url) return p;
  try {
    const s = await scrapeProduct(p.url, p);
    return { ...p, name: p.name || s.name, price: s.price ?? p.price, image: s.image || p.image, url: s.url, store: s.store };
  } catch {
    return p;
  }
}

/** Find a buyable match for something the user photographed. */
export async function findBuyable(query: string): Promise<Product | undefined> {
  const results = await search(`${query} buy online`, 6);
  const looksLikeProduct = (u: string) => /\/(p|product|products|dp|ip|itm|item|listing)\/|\/p\/|\.html|sku|pid=/i.test(u);
  const pick = results.find((r) => looksLikeProduct(r.url)) || results[0];
  if (!pick) return undefined;
  try {
    return await scrapeProduct(pick.url, { name: pick.title });
  } catch {
    return { id: Math.random().toString(36).slice(2), source: 'photo', name: pick.title, url: pick.url, store: domainOf(pick.url) };
  }
}

const logoCache: Record<string, string | undefined> = {};
/** Retailer logo from brand intelligence. */
export async function brandLogo(domain?: string) {
  if (!domain) return undefined;
  if (domain in logoCache) return logoCache[domain];
  try {
    const j = await call('/brand/retrieve', `brand · ${domain}`, { type: 'by_domain', domain });
    const logos = (j?.brand?.logos || []) as any[];
    const logo = (logos.find((l) => l.type === 'icon') || logos[0])?.url;
    logoCache[domain] = logo;
    return logo;
  } catch {
    logoCache[domain] = undefined;
    return undefined;
  }
}

/** Price-drop watch: a Context.dev monitor on the product page. */
export async function watchPrice(p: Product) {
  if (!p.url) throw new Error('No product URL');
  return call('/monitors', `monitor · price watch ${p.store}`, {
    name: `Blushroom price watch: ${p.name}`.slice(0, 200),
    mode: 'web',
    target: { type: 'page', url: p.url, instructions: 'Alert when the price of this product drops or it goes on sale.' },
    schedule: { type: 'interval', frequency: 1, unit: 'days' },
  });
}
