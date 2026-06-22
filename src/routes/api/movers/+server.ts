import { json } from '@sveltejs/kit';
import { getMovers } from '$lib/server/cache';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	try {
		return json({ monitor: await getMovers() });
	} catch (e) {
		return json({ monitor: null, error: e instanceof Error ? e.message : 'movers failed' });
	}
};
