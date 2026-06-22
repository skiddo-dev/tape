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

/** Company fundamentals (Yahoo quoteSummary). All optional — sources vary. */
export interface Fundamentals {
	symbol: string;
	name: string;
	sector?: string;
	industry?: string;
	employees?: number;
	summary?: string;
	website?: string;
	// valuation
	marketCap?: number;
	enterpriseValue?: number;
	trailingPE?: number;
	forwardPE?: number;
	pegRatio?: number;
	priceToSales?: number;
	priceToBook?: number;
	beta?: number;
	// per share
	eps?: number;
	dividendRate?: number;
	dividendYield?: number; // fraction (0.005 = 0.5%)
	// profitability / financials
	profitMargin?: number; // fraction
	operatingMargin?: number;
	returnOnEquity?: number;
	returnOnAssets?: number;
	revenue?: number;
	grossProfit?: number;
	ebitda?: number;
	freeCashflow?: number;
	totalCash?: number;
	totalDebt?: number;
	revenueGrowth?: number;
	earningsGrowth?: number;
	// analyst
	targetMean?: number;
	targetHigh?: number;
	targetLow?: number;
	recommendation?: string;
	numAnalysts?: number;
	// stats
	sharesOutstanding?: number;
	floatShares?: number;
	heldByInsiders?: number;
	heldByInstitutions?: number;
	shortPercentFloat?: number;
	// events
	exDividendDate?: number; // epoch ms
	earningsDate?: number; // epoch ms
	asOf: number;
}

export interface OptionContract {
	contractSymbol: string;
	strike: number;
	lastPrice: number;
	change: number;
	percentChange: number;
	bid: number;
	ask: number;
	volume: number;
	openInterest: number;
	impliedVolatility: number; // fraction
	inTheMoney: boolean;
}

export interface OptionChain {
	symbol: string;
	underlyingPrice: number;
	expirations: number[]; // epoch seconds
	expiration: number; // selected, epoch seconds
	calls: OptionContract[];
	puts: OptionContract[];
	asOf: number;
}

export interface Mover {
	symbol: string;
	name: string;
	price: number;
	change: number;
	changePct: number;
	volume?: number;
}

export interface MarketMonitor {
	indices: Mover[];
	gainers: Mover[];
	losers: Mover[];
	actives: Mover[];
	asOf: number;
}

/** A held position (portfolio). */
export interface Position {
	symbol: string;
	qty: number;
	cost: number; // average cost per share
	added: number;
}

/** A position priced with the live quote. */
export interface PricedPosition extends Position {
	name: string;
	price: number;
	changePct: number;
	value: number;
	dayPL: number;
	totalPL: number;
	totalPLPct: number;
	weight: number; // fraction of portfolio value
}

export interface PortfolioSummary {
	positions: PricedPosition[];
	value: number;
	dayPL: number;
	totalPL: number;
	totalCost: number;
	asOf: number;
}

export interface Alert {
	id: number;
	symbol: string;
	op: 'above' | 'below';
	price: number;
	created: number;
	triggered: number | null; // epoch ms when it fired, else null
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
