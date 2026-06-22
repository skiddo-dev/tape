import { json, error } from '@sveltejs/kit';
import { addAlert, getAlerts, removeAlert } from '$lib/server/db';
import { evaluateAlerts } from '$lib/server/alerts';
import type { RequestHandler } from './$types';

// GET also evaluates: returns the full list plus any that fired this cycle.
export const GET: RequestHandler = async ({ url }) => {
	const fired = url.searchParams.get('check') === '0' ? [] : await evaluateAlerts();
	return json({ alerts: getAlerts(), fired });
};

export const POST: RequestHandler = async ({ request }) => {
	const { symbol, op, price } = (await request.json()) as {
		symbol?: string;
		op?: string;
		price?: number;
	};
	if (!symbol || (op !== 'above' && op !== 'below') || price == null || !Number.isFinite(price))
		throw error(400, 'symbol, op (above|below), price required');
	addAlert(symbol, op, price);
	return json({ alerts: getAlerts() });
};

export const DELETE: RequestHandler = async ({ url }) => {
	const id = Number(url.searchParams.get('id'));
	if (!Number.isFinite(id)) throw error(400, 'id required');
	removeAlert(id);
	return json({ alerts: getAlerts() });
};
