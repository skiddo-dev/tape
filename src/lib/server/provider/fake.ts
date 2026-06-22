// ── Fake provider: deterministic, offline ────────────────────────────────────
// A seeded geometric random walk per symbol so the whole app (quote → chart →
// analytics → watchlist) is exercisable without a network. verify.mjs runs the
// terminal against this; it also makes a fully hermetic dev mode (TAPE_PROVIDER=fake).
import type { Provider } from './index';
import type { Bar, History, NewsItem, Quote, SearchHit } from '$lib/types';

function hash(s: string): number {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

// mulberry32 — small deterministic PRNG
function rng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const NAMES: Record<string, string> = {
	AAPL: 'Apple Inc.',
	MSFT: 'Microsoft Corporation',
	NVDA: 'NVIDIA Corporation',
	SPY: 'SPDR S&P 500 ETF Trust',
	'BTC-USD': 'Bitcoin USD',
	'^GSPC': 'S&P 500',
	TSLA: 'Tesla, Inc.',
	GOOGL: 'Alphabet Inc.'
};

const DAY = 86400;

/** Build `count` daily bars ending today, as a seeded walk anchored to `base`. */
function walk(symbol: string, count: number, base: number, stepSec: number): Bar[] {
	const r = rng(hash(symbol));
	const vol = 0.012 + (hash(symbol + 'v') % 100) / 5000; // 1.2%–3.2% daily
	const drift = ((hash(symbol + 'd') % 21) - 8) / 10000; // small +/- drift
	let price = base;
	const bars: Bar[] = [];
	const now = Math.floor(Date.now() / 1000);
	const start = now - count * stepSec;
	for (let i = 0; i < count; i++) {
		const shock = (r() - 0.5) * 2 * vol;
		const o = price;
		price = Math.max(0.01, price * (1 + drift + shock));
		const c = price;
		const hi = Math.max(o, c) * (1 + r() * vol * 0.5);
		const lo = Math.min(o, c) * (1 - r() * vol * 0.5);
		const v = Math.floor(1e6 + r() * 5e7);
		bars.push({ t: start + i * stepSec, o, h: hi, l: lo, c, v });
	}
	return bars;
}

function basePrice(symbol: string): number {
	if (symbol === 'BTC-USD') return 60000 + (hash(symbol) % 20000);
	if (symbol.startsWith('^')) return 4000 + (hash(symbol) % 2000);
	return 40 + (hash(symbol) % 400);
}

function rangeToBars(range: string, interval: string): { count: number; stepSec: number } {
	const step = interval.endsWith('m')
		? parseInt(interval) * 60
		: interval === '1wk'
			? DAY * 7
			: interval === '1mo'
				? DAY * 30
				: DAY;
	const days: Record<string, number> = {
		'1d': 1,
		'5d': 5,
		'1mo': 30,
		'3mo': 92,
		'6mo': 183,
		'1y': 365,
		'2y': 730,
		'5y': 1825,
		max: 3650
	};
	const span = (days[range] ?? 365) * DAY;
	return { count: Math.max(2, Math.min(2000, Math.floor(span / step))), stepSec: step };
}

export const fakeProvider: Provider = {
	name: 'fake',

	async quote(symbol: string): Promise<Quote> {
		const sym = symbol.toUpperCase();
		const bars = walk(sym, 252, basePrice(sym), DAY);
		const last = bars.at(-1)!;
		const prev = bars.at(-2)!;
		const closes = bars.map((b) => b.c);
		return {
			symbol: sym,
			name: NAMES[sym] || `${sym} (synthetic)`,
			exchange: sym.endsWith('-USD') ? 'CCC' : 'NMS (synthetic)',
			currency: 'USD',
			price: last.c,
			prevClose: prev.c,
			change: last.c - prev.c,
			changePct: ((last.c - prev.c) / prev.c) * 100,
			dayOpen: last.o,
			dayHigh: last.h,
			dayLow: last.l,
			volume: last.v,
			fiftyTwoHigh: Math.max(...closes),
			fiftyTwoLow: Math.min(...closes),
			marketState: 'REGULAR',
			asOf: Date.now()
		};
	},

	async history(symbol: string, range: string, interval: string): Promise<History> {
		const sym = symbol.toUpperCase();
		const { count, stepSec } = rangeToBars(range, interval);
		return {
			symbol: sym,
			range,
			interval,
			bars: walk(sym, count, basePrice(sym), stepSec),
			asOf: Date.now()
		};
	},

	async search(query: string): Promise<SearchHit[]> {
		const q = query.toUpperCase();
		const known = Object.keys(NAMES);
		const hits = known
			.filter((s) => s.includes(q) || NAMES[s].toUpperCase().includes(q))
			.map((s) => ({
				symbol: s,
				name: NAMES[s],
				exchange: 'SYNTH',
				type: s.endsWith('-USD') ? 'CRYPTOCURRENCY' : s.startsWith('^') ? 'INDEX' : 'EQUITY'
			}));
		// Always surface the literal query as a tradeable symbol too.
		if (!hits.some((h) => h.symbol === q) && /^[A-Z0-9.\-^=]+$/.test(q)) {
			hits.unshift({ symbol: q, name: `${q} (synthetic)`, exchange: 'SYNTH', type: 'EQUITY' });
		}
		return hits;
	},

	async news(symbol: string | null): Promise<NewsItem[]> {
		const sym = symbol?.toUpperCase() || 'MARKET';
		const r = rng(hash(sym + 'news'));
		const heads = [
			`${sym} extends move as volume picks up`,
			`Analysts revisit ${sym} estimates ahead of the print`,
			`${sym} options activity skews bullish into expiry`,
			`What the latest tape says about ${sym}`,
			`${sym}: levels traders are watching this week`
		];
		const now = Date.now();
		return heads.map((title, i) => ({
			title,
			publisher: ['Tape Wire', 'Synthetic Press', 'Mock Markets'][i % 3],
			link: '#',
			published: now - Math.floor(r() * 36) * 3600_000,
			tickers: symbol ? [sym] : []
		}));
	}
};
