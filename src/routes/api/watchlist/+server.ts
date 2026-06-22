import { json, error } from '@sveltejs/kit';
import { addToWatchlist, getWatchlist, removeFromWatchlist } from '$lib/server/db';
import { getQuote } from '$lib/server/cache';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const withQuotes = url.searchParams.get('quotes') === '1';
	const symbols = getWatchlist();
	if (!withQuotes) return json({ symbols });
	const quotes = await Promise.all(symbols.map((s) => getQuote(s).catch(() => null)));
	return json({ symbols, quotes: quotes.filter(Boolean) });
};

export const POST: RequestHandler = async ({ request }) => {
	const { symbol } = (await request.json()) as { symbol?: string };
	if (!symbol) throw error(400, 'symbol required');
	addToWatchlist(symbol);
	return json({ symbols: getWatchlist() });
};

export const DELETE: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol');
	if (!symbol) throw error(400, 'symbol required');
	removeFromWatchlist(symbol);
	return json({ symbols: getWatchlist() });
};
