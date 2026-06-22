import { json, error } from '@sveltejs/kit';
import { getHistory } from '$lib/server/cache';
import { computeAnalytics } from '$lib/server/analytics';
import type { RequestHandler } from './$types';

// sensible interval per range, mirroring how a terminal picks resolution
const DEFAULT_INTERVAL: Record<string, string> = {
	'1d': '5m',
	'5d': '30m',
	'1mo': '1d',
	'3mo': '1d',
	'6mo': '1d',
	'1y': '1d',
	'2y': '1wk',
	'5y': '1wk',
	max: '1mo'
};

export const GET: RequestHandler = async ({ url }) => {
	const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
	if (!symbol) throw error(400, 'symbol required');
	const range = url.searchParams.get('range') || '1y';
	const interval = url.searchParams.get('interval') || DEFAULT_INTERVAL[range] || '1d';
	const withAnalytics = url.searchParams.get('analytics') !== '0';

	try {
		const hist = await getHistory(symbol, range, interval);
		const analytics = withAnalytics
			? await computeAnalytics(hist.bars, interval, true)
			: null;
		return json({ history: hist, analytics });
	} catch (e) {
		throw error(502, e instanceof Error ? e.message : 'history fetch failed');
	}
};
