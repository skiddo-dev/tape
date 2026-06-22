import { json, error } from '@sveltejs/kit';
import { removePosition, upsertPosition } from '$lib/server/db';
import { pricePortfolio } from '$lib/server/portfolio';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	return json(await pricePortfolio());
};

export const POST: RequestHandler = async ({ request }) => {
	const { symbol, qty, cost } = (await request.json()) as {
		symbol?: string;
		qty?: number;
		cost?: number;
	};
	if (!symbol || qty == null || cost == null) throw error(400, 'symbol, qty, cost required');
	if (!Number.isFinite(qty) || !Number.isFinite(cost) || qty <= 0 || cost < 0)
		throw error(400, 'qty and cost must be positive numbers');
	upsertPosition(symbol, qty, cost);
	return json(await pricePortfolio());
};

export const DELETE: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol');
	if (!symbol) throw error(400, 'symbol required');
	removePosition(symbol);
	return json(await pricePortfolio());
};
