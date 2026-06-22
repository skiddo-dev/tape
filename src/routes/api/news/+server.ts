import { json } from '@sveltejs/kit';
import { getNews } from '$lib/server/cache';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase() || null;
	try {
		return json({ news: await getNews(symbol) });
	} catch (e) {
		return json({ news: [], error: e instanceof Error ? e.message : 'news failed' });
	}
};
