import { json, error } from '@sveltejs/kit';
import { getOptions } from '$lib/server/cache';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
	if (!symbol) throw error(400, 'symbol required');
	const expRaw = url.searchParams.get('expiration');
	const expiration = expRaw ? Number(expRaw) : undefined;
	try {
		return json({ chain: await getOptions(symbol, expiration) });
	} catch (e) {
		throw error(502, e instanceof Error ? e.message : 'options failed');
	}
};
