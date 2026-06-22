// ── Function mnemonics ───────────────────────────────────────────────────────
// Bloomberg's muscle memory: a security plus a short function code. Tape mirrors
// the famous ones. Each maps to a panel the shell renders.

export type PanelId = 'DES' | 'GP' | 'GIP' | 'W' | 'N' | 'ASK' | 'HELP';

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
