import { json, error } from '@sveltejs/kit';
import { getFundamentals } from '$lib/server/cache';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
	if (!symbol) throw error(400, 'symbol required');
	try {
		return json({ fundamentals: await getFundamentals(symbol) });
	} catch (e) {
		throw error(502, e instanceof Error ? e.message : 'fundamentals failed');
	}
};
