// ── Shared domain types for Tape ─────────────────────────────────────────────

/** A point-in-time snapshot quote for one security. */
export interface Quote {
	symbol: string;
	name: string;
	exchange: string;
	currency: string;
	price: number;
	prevClose: number;
	change: number;
	changePct: number;
	dayOpen: number;
	dayHigh: number;
	dayLow: number;
	volume: number;
	marketCap?: number;
	fiftyTwoHigh?: number;
	fiftyTwoLow?: number;
	marketState?: string; // PRE | REGULAR | POST | CLOSED
	asOf: number; // epoch ms
	stale?: boolean; // served from cache past its TTL
}

/** One OHLCV bar. `t` is epoch seconds (bar open). */
export interface Bar {
	t: number;
	o: number;
	h: number;
	l: number;
	c: number;
	v: number;
}

export interface History {
	symbol: string;
	range: string;
	interval: string;
	bars: Bar[];
	asOf: number;
}

export interface SearchHit {
	symbol: string;
	name: string;
	exchange: string;
	type: string; // EQUITY | ETF | INDEX | CRYPTOCURRENCY | CURRENCY | FUTURE
}

export interface NewsItem {
	title: string;
	publisher: string;
	link: string;
	published: number; // epoch ms
	tickers: string[];
}

/** Computed analytics for a price series (from the WASM kernel). */
export interface Analytics {
	last: number;
	changePct: number;
	sma20: number | null;
	sma50: number | null;
	sma200: number | null;
	ema12: number | null;
	ema26: number | null;
	rsi14: number | null;
	volAnnualPct: number | null; // annualized stdev of daily returns, %
	maxDrawdownPct: number; // peak-to-trough, %
	high52: number;
	low52: number;
	series?: {
		// optional overlay arrays aligned to the bar index
		sma20?: (number | null)[];
		sma50?: (number | null)[];
		bbUpper?: (number | null)[];
		bbLower?: (number | null)[];
		rsi14?: (number | null)[];
	};
}
