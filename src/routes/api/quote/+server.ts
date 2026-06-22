import { json, error } from '@sveltejs/kit';
import { getQuote } from '$lib/server/cache';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const symbols = (url.searchParams.get('symbols') || url.searchParams.get('symbol') || '')
		.split(',')
		.map((s) => s.trim().toUpperCase())
		.filter(Boolean);
	if (symbols.length === 0) throw error(400, 'symbol(s) required');

	const quotes = await Promise.all(
		symbols.map((s) => getQuote(s).catch(() => null))
	);
	return json({ quotes: quotes.filter(Boolean) });
};
