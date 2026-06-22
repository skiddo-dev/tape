// ── Live provider: Yahoo Finance (free, keyless) ─────────────────────────────
// Endpoints used (all public, no API key, no Bloomberg login):
//   v8/finance/chart/{sym}   → OHLCV + a rich `meta` block (our snapshot quote)
//   v1/finance/search        → symbol lookup + headlines
// The v7 batch-quote endpoint now demands a crumb/cookie, so we build snapshot
// quotes from the chart `meta` instead — same data, no auth dance.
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

const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';

async function yfetch(path: string, timeoutMs = 7000): Promise<unknown> {
	let lastErr: unknown;
	for (const host of HOSTS) {
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(), timeoutMs);
		try {
			const res = await fetch(host + path, {
				headers: { 'User-Agent': UA, Accept: 'application/json' },
				signal: ctrl.signal
			});
			clearTimeout(timer);
			if (!res.ok) {
				lastErr = new Error(`Yahoo ${res.status} for ${path}`);
				continue;
			}
			return await res.json();
		} catch (e) {
			clearTimeout(timer);
			lastErr = e;
		}
	}
	throw lastErr ?? new Error('Yahoo fetch failed');
}

// ── crumb/cookie auth (needed for quoteSummary + options) ────────────────────
let auth: { cookie: string; crumb: string; ts: number } | null = null;

async function getAuth(force = false): Promise<{ cookie: string; crumb: string }> {
	if (!force && auth && Date.now() - auth.ts < 25 * 60 * 1000) return auth;
	// 1. obtain a session cookie (the 404 body is fine — we only want Set-Cookie)
	let cookie = '';
	for (const host of ['https://fc.yahoo.com', 'https://finance.yahoo.com']) {
		try {
			const r = await fetch(host, { headers: { 'User-Agent': UA }, redirect: 'manual' });
			const sc = (r.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
			cookie = sc.map((c) => c.split(';')[0]).join('; ');
			if (cookie) break;
		} catch {
			/* try next host */
		}
	}
	// 2. exchange it for a crumb
	const r2 = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
		headers: { 'User-Agent': UA, Cookie: cookie }
	});
	const crumb = (await r2.text()).trim();
	auth = { cookie, crumb, ts: Date.now() };
	return auth;
}

/** Authenticated GET — appends the crumb and replays the cookie; retries once. */
async function yfetchAuth(pathNoCrumb: string, timeoutMs = 9000): Promise<unknown> {
	for (let attempt = 0; attempt < 2; attempt++) {
		const { cookie, crumb } = await getAuth(attempt === 1);
		const sep = pathNoCrumb.includes('?') ? '&' : '?';
		const url = `${pathNoCrumb}${sep}crumb=${encodeURIComponent(crumb)}`;
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(), timeoutMs);
		try {
			const res = await fetch('https://query1.finance.yahoo.com' + url, {
				headers: { 'User-Agent': UA, Cookie: cookie, Accept: 'application/json' },
				signal: ctrl.signal
			});
			clearTimeout(timer);
			if (res.status === 401 || res.status === 403) {
				auth = null;
				continue; // stale crumb → refresh and retry
			}
			if (!res.ok) throw new Error(`Yahoo ${res.status}`);
			return await res.json();
		} catch (e) {
			clearTimeout(timer);
			if (attempt === 1) throw e;
			auth = null;
		}
	}
	throw new Error('Yahoo auth fetch failed');
}

// quoteSummary values come wrapped as { raw, fmt }; pull the number.
const raw = (v: unknown): number | undefined => {
	if (v && typeof v === 'object' && 'raw' in v) {
		const n = (v as { raw: unknown }).raw;
		return typeof n === 'number' ? n : undefined;
	}
	return typeof v === 'number' ? v : undefined;
};
const rawMs = (v: unknown): number | undefined => {
	const s = raw(v);
	return s == null ? undefined : s * 1000;
};

interface ChartMeta {
	currency?: string;
	symbol?: string;
	exchangeName?: string;
	fullExchangeName?: string;
	instrumentType?: string;
	regularMarketPrice?: number;
	previousClose?: number;
	chartPreviousClose?: number;
	regularMarketDayHigh?: number;
	regularMarketDayLow?: number;
	regularMarketVolume?: number;
	fiftyTwoWeekHigh?: number;
	fiftyTwoWeekLow?: number;
	longName?: string;
	shortName?: string;
	marketState?: string;
	regularMarketTime?: number;
}

interface ChartResult {
	meta: ChartMeta;
	timestamp?: number[];
	indicators?: {
		quote?: {
			open?: (number | null)[];
			high?: (number | null)[];
			low?: (number | null)[];
			close?: (number | null)[];
			volume?: (number | null)[];
		}[];
	};
}

async function fetchChart(symbol: string, range: string, interval: string): Promise<ChartResult> {
	const data = (await yfetch(
		`/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false`
	)) as { chart?: { result?: ChartResult[]; error?: { description?: string } } };
	const err = data?.chart?.error;
	if (err) throw new Error(err.description || `No data for ${symbol}`);
	const result = data?.chart?.result?.[0];
	if (!result) throw new Error(`No data for ${symbol}`);
	return result;
}

function barsFrom(result: ChartResult): Bar[] {
	const ts = result.timestamp ?? [];
	const q = result.indicators?.quote?.[0] ?? {};
	const out: Bar[] = [];
	for (let i = 0; i < ts.length; i++) {
		const c = q.close?.[i];
		if (c == null) continue; // gaps / holidays
		out.push({
			t: ts[i],
			o: q.open?.[i] ?? c,
			h: q.high?.[i] ?? c,
			l: q.low?.[i] ?? c,
			c,
			v: q.volume?.[i] ?? 0
		});
	}
	return out;
}

export const yahooProvider: Provider = {
	name: 'yahoo',

	async quote(symbol: string): Promise<Quote> {
		const result = await fetchChart(symbol, '5d', '1d');
		const m = result.meta;
		const bars = barsFrom(result);
		const last = bars.at(-1);
		const price = m.regularMarketPrice ?? last?.c ?? 0;
		const prevClose = m.previousClose ?? m.chartPreviousClose ?? bars.at(-2)?.c ?? price;
		return {
			symbol: (m.symbol ?? symbol).toUpperCase(),
			name: m.longName || m.shortName || m.symbol || symbol,
			exchange: m.fullExchangeName || m.exchangeName || '',
			currency: m.currency || 'USD',
			price,
			prevClose,
			change: price - prevClose,
			changePct: prevClose ? ((price - prevClose) / prevClose) * 100 : 0,
			dayOpen: last?.o ?? price,
			dayHigh: m.regularMarketDayHigh ?? last?.h ?? price,
			dayLow: m.regularMarketDayLow ?? last?.l ?? price,
			volume: m.regularMarketVolume ?? last?.v ?? 0,
			fiftyTwoHigh: m.fiftyTwoWeekHigh,
			fiftyTwoLow: m.fiftyTwoWeekLow,
			marketState: m.marketState,
			asOf: (m.regularMarketTime ? m.regularMarketTime * 1000 : Date.now())
		};
	},

	async history(symbol: string, range: string, interval: string): Promise<History> {
		const result = await fetchChart(symbol, range, interval);
		return {
			symbol: (result.meta.symbol ?? symbol).toUpperCase(),
			range,
			interval,
			bars: barsFrom(result),
			asOf: Date.now()
		};
	},

	async search(query: string): Promise<SearchHit[]> {
		const data = (await yfetch(
			`/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=10&newsCount=0&enableFuzzyQuery=false`
		)) as { quotes?: Record<string, unknown>[] };
		return (data.quotes ?? [])
			.filter((q) => q.symbol)
			.map((q) => ({
				symbol: String(q.symbol).toUpperCase(),
				name: String(q.longname || q.shortname || q.symbol),
				exchange: String(q.exchDisp || q.exchange || ''),
				type: String(q.quoteType || q.typeDisp || '')
			}));
	},

	async news(symbol: string | null): Promise<NewsItem[]> {
		const q = symbol || 'stock market';
		const data = (await yfetch(
			`/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=15`
		)) as { news?: Record<string, unknown>[] };
		return (data.news ?? []).map((n) => ({
			title: String(n.title ?? ''),
			publisher: String(n.publisher ?? ''),
			link: String(n.link ?? ''),
			published: n.providerPublishTime ? Number(n.providerPublishTime) * 1000 : Date.now(),
			tickers: Array.isArray(n.relatedTickers) ? (n.relatedTickers as string[]) : []
		}));
	},

	async fundamentals(symbol: string): Promise<Fundamentals> {
		const modules =
			'price,summaryDetail,defaultKeyStatistics,financialData,summaryProfile,calendarEvents';
		const data = (await yfetchAuth(
			`/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${modules}`
		)) as { quoteSummary?: { result?: Record<string, Record<string, unknown>>[] } };
		const r = data?.quoteSummary?.result?.[0];
		if (!r) throw new Error(`No fundamentals for ${symbol}`);
		const price = r.price ?? {};
		const sd = r.summaryDetail ?? {};
		const ks = r.defaultKeyStatistics ?? {};
		const fd = r.financialData ?? {};
		const pr = r.summaryProfile ?? {};
		const cal = r.calendarEvents ?? {};
		const earnings = (cal.earnings as { earningsDate?: unknown[] } | undefined)?.earningsDate?.[0];

		return {
			symbol: String(price.symbol ?? symbol).toUpperCase(),
			name: String(price.longName ?? price.shortName ?? symbol),
			sector: pr.sector ? String(pr.sector) : undefined,
			industry: pr.industry ? String(pr.industry) : undefined,
			employees: raw(pr.fullTimeEmployees),
			summary: pr.longBusinessSummary ? String(pr.longBusinessSummary) : undefined,
			website: pr.website ? String(pr.website) : undefined,
			marketCap: raw(price.marketCap) ?? raw(sd.marketCap),
			enterpriseValue: raw(ks.enterpriseValue),
			trailingPE: raw(sd.trailingPE),
			forwardPE: raw(sd.forwardPE) ?? raw(ks.forwardPE),
			pegRatio: raw(ks.pegRatio),
			priceToSales: raw(sd.priceToSalesTrailing12Months),
			priceToBook: raw(ks.priceToBook),
			beta: raw(sd.beta) ?? raw(ks.beta),
			eps: raw(ks.trailingEps),
			dividendRate: raw(sd.dividendRate),
			dividendYield: raw(sd.dividendYield),
			profitMargin: raw(fd.profitMargins) ?? raw(ks.profitMargins),
			operatingMargin: raw(fd.operatingMargins),
			returnOnEquity: raw(fd.returnOnEquity),
			returnOnAssets: raw(fd.returnOnAssets),
			revenue: raw(fd.totalRevenue),
			grossProfit: raw(fd.grossProfits),
			ebitda: raw(fd.ebitda),
			freeCashflow: raw(fd.freeCashflow),
			totalCash: raw(fd.totalCash),
			totalDebt: raw(fd.totalDebt),
			revenueGrowth: raw(fd.revenueGrowth),
			earningsGrowth: raw(fd.earningsGrowth),
			targetMean: raw(fd.targetMeanPrice),
			targetHigh: raw(fd.targetHighPrice),
			targetLow: raw(fd.targetLowPrice),
			recommendation: fd.recommendationKey ? String(fd.recommendationKey) : undefined,
			numAnalysts: raw(fd.numberOfAnalystOpinions),
			sharesOutstanding: raw(ks.sharesOutstanding),
			floatShares: raw(ks.floatShares),
			heldByInsiders: raw(ks.heldPercentInsiders),
			heldByInstitutions: raw(ks.heldPercentInstitutions),
			shortPercentFloat: raw(ks.shortPercentOfFloat),
			exDividendDate: rawMs(sd.exDividendDate),
			earningsDate: rawMs(earnings),
			asOf: Date.now()
		};
	},

	async options(symbol: string, expiration?: number): Promise<OptionChain> {
		const q = expiration ? `?date=${expiration}` : '';
		const data = (await yfetchAuth(
			`/v7/finance/options/${encodeURIComponent(symbol)}${q}`
		)) as {
			optionChain?: {
				result?: {
					expirationDates?: number[];
					quote?: { regularMarketPrice?: number };
					options?: { expirationDate?: number; calls?: unknown[]; puts?: unknown[] }[];
				}[];
			};
		};
		const r = data?.optionChain?.result?.[0];
		if (!r) throw new Error(`No options for ${symbol}`);
		const o = r.options?.[0] ?? {};
		const map = (c: Record<string, unknown>): OptionContract => ({
			contractSymbol: String(c.contractSymbol ?? ''),
			strike: raw(c.strike) ?? 0,
			lastPrice: raw(c.lastPrice) ?? 0,
			change: raw(c.change) ?? 0,
			percentChange: raw(c.percentChange) ?? 0,
			bid: raw(c.bid) ?? 0,
			ask: raw(c.ask) ?? 0,
			volume: raw(c.volume) ?? 0,
			openInterest: raw(c.openInterest) ?? 0,
			impliedVolatility: raw(c.impliedVolatility) ?? 0,
			inTheMoney: Boolean(c.inTheMoney)
		});
		return {
			symbol: symbol.toUpperCase(),
			underlyingPrice: r.quote?.regularMarketPrice ?? 0,
			expirations: r.expirationDates ?? [],
			expiration: o.expirationDate ?? r.expirationDates?.[0] ?? 0,
			calls: (o.calls ?? []).map((c) => map(c as Record<string, unknown>)),
			puts: (o.puts ?? []).map((c) => map(c as Record<string, unknown>)),
			asOf: Date.now()
		};
	},

	async movers(): Promise<MarketMonitor> {
		const screen = async (scrId: string): Promise<Mover[]> => {
			try {
				const data = (await yfetchAuth(
					`/v1/finance/screener/predefined/saved?count=12&scrIds=${scrId}`
				)) as { finance?: { result?: { quotes?: Record<string, unknown>[] }[] } };
				const quotes = data?.finance?.result?.[0]?.quotes ?? [];
				return quotes.map(toMover);
			} catch {
				return [];
			}
		};
		const [gainers, losers, actives, indices] = await Promise.all([
			screen('day_gainers'),
			screen('day_losers'),
			screen('most_actives'),
			indexQuotes()
		]);
		return { indices, gainers, losers, actives, asOf: Date.now() };
	}
};

const INDEX_SYMBOLS = ['^GSPC', '^DJI', '^IXIC', '^RUT', '^VIX', '^TNX'];

function toMover(q: Record<string, unknown>): Mover {
	return {
		symbol: String(q.symbol ?? '').toUpperCase(),
		name: String(q.shortName ?? q.longName ?? q.symbol ?? ''),
		price: Number(q.regularMarketPrice) || 0,
		change: Number(q.regularMarketChange) || 0,
		changePct: Number(q.regularMarketChangePercent) || 0,
		volume: Number(q.regularMarketVolume) || undefined
	};
}

// Indices via per-symbol chart meta (batch quote needs a crumb / is flaky).
async function indexQuotes(): Promise<Mover[]> {
	const out = await Promise.all(
		INDEX_SYMBOLS.map(async (sym) => {
			try {
				const q = await yahooProvider.quote(sym);
				return {
					symbol: q.symbol,
					name: q.name,
					price: q.price,
					change: q.change,
					changePct: q.changePct
				};
			} catch {
				return null;
			}
		})
	);
	return out.filter((m): m is Mover => m !== null);
}
