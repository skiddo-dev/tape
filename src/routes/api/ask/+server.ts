import { json, error } from '@sveltejs/kit';
import { ask } from '$lib/server/ask';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const { q } = (await request.json()) as { q?: string };
	if (!q || !q.trim()) throw error(400, 'q required');
	return json(await ask(q.trim()));
};
