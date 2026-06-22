import { json } from '@sveltejs/kit';
import { search } from '$lib/server/cache';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const q = (url.searchParams.get('q') || '').trim();
	if (q.length < 1) return json({ hits: [] });
	try {
		return json({ hits: await search(q) });
	} catch {
		return json({ hits: [] });
	}
};
