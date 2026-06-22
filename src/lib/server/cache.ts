// ── Cached data access ───────────────────────────────────────────────────────
// Every read goes provider → SQLite cache. We serve fresh when within TTL, and
// fall back to *stale* cache if the provider errors (so a Yahoo hiccup never
// blanks the terminal — we just flag it stale, like a delayed feed).
import { env } from '$env/dynamic/private';
import { cacheGet, cacheSet } from './db';
import { getProvider } from './provider';
import type {
	Fundamentals,
	History,
	MarketMonitor,
	NewsItem,
	OptionChain,
	Quote,
	SearchHit
} from '$lib/types';

const num = (v: string | undefined, d: number) => {
	const n = Number(v);
	return Number.isFinite(n) ? n : d;
};

async function cached<T>(key: string, ttlSec: number, fetcher: () => Promise<T>): Promise<T> {
	const hit = cacheGet<T>(key, ttlSec);
	if (hit && !hit.stale) return hit.value;
	try {
		const fresh = await fetcher();
		cacheSet(key, fresh);
		return fresh;
	} catch (err) {
		if (hit) return { ...hit.value, stale: true } as T; // serve stale on failure
		throw err;
	}
}

export function getQuote(symbol: string): Promise<Quote> {
	const ttl = num(env.QUOTE_TTL, 20);
	return cached(`quote:${symbol.toUpperCase()}`, ttl, () => getProvider().quote(symbol));
}

export function getHistory(symbol: string, range: string, interval: string): Promise<History> {
	const ttl = num(env.HISTORY_TTL, 3600);
	return cached(`hist:${symbol.toUpperCase()}:${range}:${interval}`, ttl, () =>
		getProvider().history(symbol, range, interval)
	);
}

export function search(query: string): Promise<SearchHit[]> {
	return cached(`search:${query.toLowerCase()}`, 86400, () => getProvider().search(query));
}

export function getNews(symbol: string | null): Promise<NewsItem[]> {
	const ttl = num(env.NEWS_TTL, 900);
	return cached(`news:${symbol?.toUpperCase() ?? '_market'}`, ttl, () =>
		getProvider().news(symbol)
	);
}

export function getFundamentals(symbol: string): Promise<Fundamentals> {
	const ttl = num(env.FUNDAMENTALS_TTL, 21600); // 6h — these move slowly
	return cached(`fund:${symbol.toUpperCase()}`, ttl, () => getProvider().fundamentals(symbol));
}

export function getOptions(symbol: string, expiration?: number): Promise<OptionChain> {
	const ttl = num(env.OPTIONS_TTL, 120);
	return cached(`opt:${symbol.toUpperCase()}:${expiration ?? 'next'}`, ttl, () =>
		getProvider().options(symbol, expiration)
	);
}

export function getMovers(): Promise<MarketMonitor> {
	const ttl = num(env.MOVERS_TTL, 60);
	return cached('movers', ttl, () => getProvider().movers());
}
