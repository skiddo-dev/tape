// ── Command-bar parser ───────────────────────────────────────────────────────
// Bloomberg syntax muscle-memory, simplified:
//
//   AAPL US Equity GP      → symbol AAPL, function GP   (asset-class words ignored)
//   AAPL DES               → symbol AAPL, function DES
//   AAPL                   → symbol AAPL, default fn (DES)
//   GP                     → function GP on the current symbol
//   W                      → watchlist (no symbol)
//   N TSLA                 → news for TSLA
//   HELP                   → help
//
// "GO" / the Enter key submits; we accept a trailing GO and ignore it. Yahoo
// symbols use '-'/'.' (BRK-B, ^GSPC, BTC-USD) so we keep those characters.

import { lookupFn, type FnDef } from './registry';

// Words Bloomberg users type for asset class — we don't need them, drop them.
const NOISE = new Set([
	'US',
	'EQUITY',
	'INDEX',
	'CURNCY',
	'CMDTY',
	'CORP',
	'GOVT',
	'MTGE',
	'GO'
]);

export interface ParsedCommand {
	symbol: string | null;
	fn: FnDef | null;
	raw: string;
	error?: string;
}

const SYMBOL_RE = /^[\^]?[A-Za-z0-9][A-Za-z0-9.\-=]{0,14}$/;

function looksLikeSymbol(tok: string): boolean {
	return SYMBOL_RE.test(tok);
}

export function parseCommand(input: string, currentSymbol: string | null): ParsedCommand {
	const raw = input.trim();
	const tokens = raw
		.split(/\s+/)
		.filter(Boolean)
		.filter((t) => !NOISE.has(t.toUpperCase()));

	if (tokens.length === 0) {
		return { symbol: currentSymbol, fn: null, raw, error: 'Empty command' };
	}

	let symbol: string | null = null;
	let fn: FnDef | null = null;

	for (const tok of tokens) {
		const asFn = lookupFn(tok);
		if (asFn && !fn) {
			fn = asFn;
			continue;
		}
		if (!symbol && looksLikeSymbol(tok)) {
			symbol = tok.toUpperCase();
			continue;
		}
	}

	// Fall back to the on-screen symbol when the function needs one.
	if (!symbol) symbol = currentSymbol;

	// Bare symbol with no function → DES (description), the natural landing panel.
	if (symbol && !fn) fn = lookupFn('DES')!;

	if (!fn) {
		return { symbol, fn: null, raw, error: `Unknown command: ${raw}` };
	}
	if (fn.needsSymbol && !symbol) {
		return { symbol: null, fn, raw, error: `${fn.code} needs a security — try "AAPL ${fn.code}"` };
	}

	return { symbol, fn, raw };
}
