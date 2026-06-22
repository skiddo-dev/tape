// ── Portfolio valuation ──────────────────────────────────────────────────────
// Joins persisted positions with live quotes into P&L. Cost basis is the user's;
// everything else is computed from the live price.
import { getPositions } from './db';
import { getQuote } from './cache';
import type { PortfolioSummary, PricedPosition } from '$lib/types';

export async function pricePortfolio(): Promise<PortfolioSummary> {
	const positions = getPositions();
	const quotes = await Promise.all(
		positions.map((p) => getQuote(p.symbol).catch(() => null))
	);

	const priced: PricedPosition[] = positions.map((p, i) => {
		const q = quotes[i];
		const price = q?.price ?? p.cost;
		const changePct = q?.changePct ?? 0;
		const prevClose = q?.prevClose ?? price;
		const value = price * p.qty;
		const dayPL = (price - prevClose) * p.qty;
		const totalPL = (price - p.cost) * p.qty;
		const totalPLPct = p.cost ? ((price - p.cost) / p.cost) * 100 : 0;
		return {
			...p,
			name: q?.name ?? p.symbol,
			price,
			changePct,
			value,
			dayPL,
			totalPL,
			totalPLPct,
			weight: 0
		};
	});

	const value = priced.reduce((s, p) => s + p.value, 0);
	for (const p of priced) p.weight = value ? p.value / value : 0;

	return {
		positions: priced.sort((a, b) => b.value - a.value),
		value,
		dayPL: priced.reduce((s, p) => s + p.dayPL, 0),
		totalPL: priced.reduce((s, p) => s + p.totalPL, 0),
		totalCost: priced.reduce((s, p) => s + p.cost * p.qty, 0),
		asOf: Date.now()
	};
}
