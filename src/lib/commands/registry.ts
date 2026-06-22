// ── Function mnemonics ───────────────────────────────────────────────────────
// Bloomberg's muscle memory: a security plus a short function code. Tape mirrors
// the famous ones. Each maps to a panel the shell renders.

export type PanelId =
	| 'DES'
	| 'GP'
	| 'GIP'
	| 'FA'
	| 'COMP'
	| 'MOV'
	| 'OMON'
	| 'PORT'
	| 'ALRT'
	| 'W'
	| 'N'
	| 'ASK'
	| 'HELP';

export interface FnDef {
	code: string; // canonical mnemonic
	panel: PanelId;
	label: string;
	desc: string;
	needsSymbol: boolean;
	aliases?: string[];
}

export const FUNCTIONS: FnDef[] = [
	{
		code: 'DES',
		panel: 'DES',
		label: 'Description',
		desc: 'Security snapshot — quote, ranges, key stats',
		needsSymbol: true
	},
	{
		code: 'GP',
		panel: 'GP',
		label: 'Graph Price',
		desc: 'Historical price chart with SMA / Bollinger / RSI overlays',
		needsSymbol: true,
		aliases: ['G', 'GRAPH', 'CHART', 'GPO']
	},
	{
		code: 'GIP',
		panel: 'GP',
		label: 'Intraday',
		desc: 'Intraday price line (1-minute bars)',
		needsSymbol: true,
		aliases: ['ID']
	},
	{
		code: 'FA',
		panel: 'FA',
		label: 'Fundamentals',
		desc: 'Valuation, margins, financials, analyst targets & company profile',
		needsSymbol: true,
		aliases: ['FUND', 'KS', 'FINANCIALS']
	},
	{
		code: 'COMP',
		panel: 'COMP',
		label: 'Compare',
		desc: 'Relative-performance overlay of multiple securities',
		needsSymbol: false,
		aliases: ['COMPARE', 'REL', 'RELATIVE']
	},
	{
		code: 'MOV',
		panel: 'MOV',
		label: 'Market Monitor',
		desc: 'Indices plus top gainers, losers & most-active securities',
		needsSymbol: false,
		aliases: ['MOVERS', 'MKT', 'MARKET', 'TOPMOV']
	},
	{
		code: 'OMON',
		panel: 'OMON',
		label: 'Options',
		desc: 'Options chain — calls & puts with IV and open interest',
		needsSymbol: true,
		aliases: ['OPT', 'OPTIONS', 'OSA']
	},
	{
		code: 'PORT',
		panel: 'PORT',
		label: 'Portfolio',
		desc: 'Your positions with live P&L and allocation',
		needsSymbol: false,
		aliases: ['PORTFOLIO', 'POS', 'HOLDINGS']
	},
	{
		code: 'ALRT',
		panel: 'ALRT',
		label: 'Alerts',
		desc: 'Price alerts that fire when a threshold is crossed',
		needsSymbol: false,
		aliases: ['ALERT', 'ALERTS', 'ALT']
	},
	{
		code: 'W',
		panel: 'W',
		label: 'Watchlist',
		desc: 'Live monitor of your saved securities',
		needsSymbol: false,
		aliases: ['WATCH', 'MON', 'PORT']
	},
	{
		code: 'N',
		panel: 'N',
		label: 'News',
		desc: 'Headlines for a security (or top market news)',
		needsSymbol: false,
		aliases: ['TOP', 'NEWS', 'CN']
	},
	{
		code: 'ASK',
		panel: 'ASK',
		label: 'Ask Tape',
		desc: 'Natural-language query, resolved by the local model',
		needsSymbol: false,
		aliases: ['Q', 'NL']
	},
	{
		code: 'HELP',
		panel: 'HELP',
		label: 'Help',
		desc: 'Command reference & mnemonics',
		needsSymbol: false,
		aliases: ['H', '?', 'MENU']
	}
];

const byCode = new Map<string, FnDef>();
for (const f of FUNCTIONS) {
	byCode.set(f.code, f);
	for (const a of f.aliases ?? []) byCode.set(a, f);
}

export function lookupFn(code: string): FnDef | undefined {
	return byCode.get(code.toUpperCase());
}
