// ── Analytics ────────────────────────────────────────────────────────────────
// Turn a price series into the indicators a terminal shows: moving averages,
// RSI, annualized volatility, drawdown, Bollinger bands. All heavy loops run in
// the WASM kernel (bit-identical to the JS twins).
import type { Analytics, Bar } from '$lib/types';
import { maxDrawdown, windowed } from '$lib/wasm/load';

const lastFinite = (a: Float32Array): number | null => {
	for (let i = a.length - 1; i >= 0; i--) if (Number.isFinite(a[i])) return a[i];
	return null;
};

// trading periods per year, for annualizing return volatility
function periodsPerYear(interval: string): number {
	if (interval.endsWith('m')) {
		const min = parseInt(interval) || 1;
		return (252 * 390) / min; // ~390 trading minutes/day
	}
	if (interval === '1wk') return 52;
	if (interval === '1mo') return 12;
	return 252; // daily
}

export async function computeAnalytics(
	bars: Bar[],
	interval: string,
	includeSeries = false
): Promise<Analytics> {
	const closes = Float32Array.from(bars.map((b) => b.c));
	const n = closes.length;
	const last = n ? closes[n - 1] : 0;
	const first = n ? closes[0] : 0;

	// simple returns for volatility
	const rets = new Float32Array(Math.max(0, n - 1));
	for (let i = 1; i < n; i++) rets[i - 1] = closes[i] / closes[i - 1] - 1;

	const [sma20, sma50, sma200, ema12, ema26, rsi14, std20, retStd] = await Promise.all([
		windowed('sma', closes, 20),
		windowed('sma', closes, 50),
		windowed('sma', closes, 200),
		windowed('ema', closes, 12),
		windowed('ema', closes, 26),
		windowed('rsi', closes, 14),
		windowed('rollingStdev', closes, 20),
		rets.length > 1 ? windowed('rollingStdev', rets, rets.length) : Promise.resolve(new Float32Array(0))
	]);

	const dd = await maxDrawdown(closes);

	const volRaw = lastFinite(retStd);
	const volAnnualPct = volRaw == null ? null : volRaw * Math.sqrt(periodsPerYear(interval)) * 100;

	const a: Analytics = {
		last,
		changePct: first ? ((last - first) / first) * 100 : 0,
		sma20: lastFinite(sma20),
		sma50: lastFinite(sma50),
		sma200: lastFinite(sma200),
		ema12: lastFinite(ema12),
		ema26: lastFinite(ema26),
		rsi14: lastFinite(rsi14),
		volAnnualPct,
		maxDrawdownPct: dd * 100,
		high52: n ? Math.max(...bars.map((b) => b.h)) : 0,
		low52: n ? Math.min(...bars.map((b) => b.l)) : 0
	};

	if (includeSeries) {
		const toArr = (f: Float32Array) => Array.from(f, (v) => (Number.isFinite(v) ? v : null));
		const bbUpper: (number | null)[] = [];
		const bbLower: (number | null)[] = [];
		for (let i = 0; i < n; i++) {
			const m = sma20[i];
			const s = std20[i];
			if (Number.isFinite(m) && Number.isFinite(s)) {
				bbUpper.push(m + 2 * s);
				bbLower.push(m - 2 * s);
			} else {
				bbUpper.push(null);
				bbLower.push(null);
			}
		}
		a.series = {
			sma20: toArr(sma20),
			sma50: toArr(sma50),
			bbUpper,
			bbLower,
			rsi14: toArr(rsi14)
		};
	}

	return a;
}
