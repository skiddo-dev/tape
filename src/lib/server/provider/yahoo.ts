// ── Live provider: Yahoo Finance (free, keyless) ─────────────────────────────
// Endpoints used (all public, no API key, no Bloomberg login):
//   v8/finance/chart/{sym}   → OHLCV + a rich `meta` block (our snapshot quote)
//   v1/finance/search        → symbol lookup + headlines
// The v7 batch-quote endpoint now demands a crumb/cookie, so we build snapshot
// quotes from the chart `meta` instead — same data, no auth dance.
import type { Provider } from './index';
import type { Bar, History, NewsItem, Quote, SearchHit } from '$lib/types';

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
	}
};
