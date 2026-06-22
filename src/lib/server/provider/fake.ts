// ── Fake provider: deterministic, offline ────────────────────────────────────
// A seeded geometric random walk per symbol so the whole app (quote → chart →
// analytics → watchlist) is exercisable without a network. verify.mjs runs the
// terminal against this; it also makes a fully hermetic dev mode (TAPE_PROVIDER=fake).
import type { Provider } from './index';
import type {
	Bar,
	Fundamentals,
	History,
	MarketMonitor,
	Mover,
	NewsItem,
	OptionChain,
	OptionContract,
	Quote,
	SearchHit
} from '$lib/types';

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
	},

	async fundamentals(symbol: string): Promise<Fundamentals> {
		const sym = symbol.toUpperCase();
		const r = rng(hash(sym + 'fund'));
		const px = basePrice(sym);
		const shares = Math.floor(5e8 + r() * 1e10);
		const eps = +(px / (12 + r() * 28)).toFixed(2);
		return {
			symbol: sym,
			name: NAMES[sym] || `${sym} (synthetic)`,
			sector: ['Technology', 'Financials', 'Healthcare', 'Energy', 'Consumer'][hash(sym) % 5],
			industry: 'Synthetic Industry',
			employees: Math.floor(1000 + r() * 200000),
			summary: `${NAMES[sym] || sym} is a synthetic security used for offline, deterministic testing of the Tape terminal. All figures here are generated from a seeded RNG.`,
			website: 'https://example.com',
			marketCap: px * shares,
			enterpriseValue: px * shares * 1.1,
			trailingPE: +(px / eps).toFixed(2),
			forwardPE: +(px / (eps * 1.1)).toFixed(2),
			pegRatio: +(1 + r()).toFixed(2),
			priceToSales: +(2 + r() * 8).toFixed(2),
			priceToBook: +(2 + r() * 12).toFixed(2),
			beta: +(0.6 + r()).toFixed(2),
			eps,
			dividendRate: +(r() * 3).toFixed(2),
			dividendYield: +(r() * 0.03).toFixed(4),
			profitMargin: +(0.05 + r() * 0.3).toFixed(4),
			operatingMargin: +(0.08 + r() * 0.3).toFixed(4),
			returnOnEquity: +(0.1 + r() * 0.5).toFixed(4),
			returnOnAssets: +(0.05 + r() * 0.2).toFixed(4),
			revenue: Math.floor(1e9 + r() * 4e11),
			grossProfit: Math.floor(5e8 + r() * 2e11),
			ebitda: Math.floor(3e8 + r() * 1e11),
			freeCashflow: Math.floor(1e8 + r() * 8e10),
			totalCash: Math.floor(1e9 + r() * 1e11),
			totalDebt: Math.floor(r() * 1e11),
			revenueGrowth: +(r() * 0.4 - 0.05).toFixed(4),
			earningsGrowth: +(r() * 0.5 - 0.1).toFixed(4),
			targetMean: +(px * (1 + (r() - 0.4) * 0.4)).toFixed(2),
			targetHigh: +(px * 1.4).toFixed(2),
			targetLow: +(px * 0.7).toFixed(2),
			recommendation: ['strong_buy', 'buy', 'hold', 'underperform'][hash(sym + 'rec') % 4],
			numAnalysts: 5 + (hash(sym) % 40),
			sharesOutstanding: shares,
			floatShares: Math.floor(shares * 0.9),
			heldByInsiders: +(r() * 0.1).toFixed(4),
			heldByInstitutions: +(0.4 + r() * 0.5).toFixed(4),
			shortPercentFloat: +(r() * 0.08).toFixed(4),
			exDividendDate: Date.now() + 20 * 86400_000,
			earningsDate: Date.now() + 30 * 86400_000,
			asOf: Date.now()
		};
	},

	async options(symbol: string, expiration?: number): Promise<OptionChain> {
		const sym = symbol.toUpperCase();
		const under = (await this.quote(sym)).price;
		const DAY = 86400;
		const now = Math.floor(Date.now() / 1000);
		const expirations = [7, 14, 30, 60, 90, 180].map((d) => now + d * DAY);
		const exp = expiration && expirations.includes(expiration) ? expiration : expirations[0];
		const tYears = Math.max(1, (exp - now) / DAY) / 365;
		const r = rng(hash(sym + exp));
		const step = under > 200 ? 5 : under > 50 ? 2.5 : 1;
		const atm = Math.round(under / step) * step;
		const strikes: number[] = [];
		for (let k = -8; k <= 8; k++) strikes.push(+(atm + k * step).toFixed(2));

		const mk = (strike: number, call: boolean): OptionContract => {
			const intrinsic = call ? Math.max(0, under - strike) : Math.max(0, strike - under);
			const iv = 0.2 + r() * 0.6;
			const tv = under * iv * Math.sqrt(tYears) * 0.4;
			const last = +(intrinsic + tv * (0.5 + r())).toFixed(2);
			return {
				contractSymbol: `${sym}${exp}${call ? 'C' : 'P'}${strike}`,
				strike,
				lastPrice: last,
				change: +((r() - 0.5) * last * 0.1).toFixed(2),
				percentChange: +((r() - 0.5) * 10).toFixed(2),
				bid: +(last * 0.98).toFixed(2),
				ask: +(last * 1.02).toFixed(2),
				volume: Math.floor(r() * 5000),
				openInterest: Math.floor(r() * 20000),
				impliedVolatility: +iv.toFixed(4),
				inTheMoney: call ? strike < under : strike > under
			};
		};
		return {
			symbol: sym,
			underlyingPrice: under,
			expirations,
			expiration: exp,
			calls: strikes.map((s) => mk(s, true)),
			puts: strikes.map((s) => mk(s, false)),
			asOf: Date.now()
		};
	},

	async movers(): Promise<MarketMonitor> {
		const universe = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'GOOGL', 'AMZN', 'META', 'NFLX', 'SPY'];
		const quotes = await Promise.all(universe.map((s) => this.quote(s)));
		const toMover = (q: Quote): Mover => ({
			symbol: q.symbol,
			name: q.name,
			price: q.price,
			change: q.change,
			changePct: q.changePct,
			volume: q.volume
		});
		const movers = quotes.map(toMover);
		const byPct = [...movers].sort((a, b) => b.changePct - a.changePct);
		const byVol = [...movers].sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0));
		const indices = await Promise.all(['^GSPC', '^DJI', '^IXIC'].map((s) => this.quote(s)));
		return {
			indices: indices.map(toMover),
			gainers: byPct.slice(0, 5),
			losers: byPct.slice(-5).reverse(),
			actives: byVol.slice(0, 5),
			asOf: Date.now()
		};
	}
};
