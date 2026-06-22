// ── Provider abstraction ─────────────────────────────────────────────────────
// Tape reads market data through one small interface. "yahoo" is the live,
// keyless default; "fake" is deterministic + offline (used by verify.mjs and as
// a hermetic dev mode). Switch with TAPE_PROVIDER.
import { env } from '$env/dynamic/private';
import type { History, NewsItem, Quote, SearchHit } from '$lib/types';
import { yahooProvider } from './yahoo';
import { fakeProvider } from './fake';

export interface Provider {
	name: string;
	quote(symbol: string): Promise<Quote>;
	history(symbol: string, range: string, interval: string): Promise<History>;
	search(query: string): Promise<SearchHit[]>;
	news(symbol: string | null): Promise<NewsItem[]>;
}

export function getProvider(): Provider {
	return (env.TAPE_PROVIDER || 'yahoo').toLowerCase() === 'fake'
		? fakeProvider
		: yahooProvider;
}
