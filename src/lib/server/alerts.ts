// ── Alert evaluation ─────────────────────────────────────────────────────────
// Checks untriggered alerts against live quotes and marks any that crossed their
// threshold. Returns the alerts that just fired (the client surfaces a banner).
import { getAlerts, markAlertTriggered } from './db';
import { getQuote } from './cache';
import type { Alert } from '$lib/types';

export async function evaluateAlerts(): Promise<Alert[]> {
	const pending = getAlerts().filter((a) => a.triggered == null);
	if (pending.length === 0) return [];

	const symbols = [...new Set(pending.map((a) => a.symbol))];
	const quotes = new Map<string, number>();
	await Promise.all(
		symbols.map(async (s) => {
			try {
				quotes.set(s, (await getQuote(s)).price);
			} catch {
				/* skip symbols we can't price this cycle */
			}
		})
	);

	const fired: Alert[] = [];
	const now = Date.now();
	for (const a of pending) {
		const px = quotes.get(a.symbol);
		if (px == null) continue;
		const hit = a.op === 'above' ? px >= a.price : px <= a.price;
		if (hit) {
			markAlertTriggered(a.id, now);
			fired.push({ ...a, triggered: now });
		}
	}
	return fired;
}
