// ── Ask Tape ─────────────────────────────────────────────────────────────────
// Natural language → a CONSTRAINED query spec. The local model only ever
// proposes a spec from a fixed vocabulary; Tape resolves it against real market
// data (the model never invents a number). With no model — or TAPE_FAKE_LLM=1 —
// an offline rule parser handles it, so this works fully offline. No cloud.
import { env } from '$env/dynamic/private';
import { getQuote, search } from './cache';
import type { PanelId } from '$lib/commands/registry';

export type AskAction = 'quote' | 'chart' | 'news' | 'compare';

export interface QuerySpec {
	action: AskAction;
	symbols: string[];
	range?: string;
}

export interface AskResult {
	spec: QuerySpec;
	answer: string;
	command: { symbol: string; fn: PanelId } | null;
	source: 'model' | 'offline';
}

const KNOWN: Record<string, string> = {
	apple: 'AAPL',
	microsoft: 'MSFT',
	nvidia: 'NVDA',
	tesla: 'TSLA',
	google: 'GOOGL',
	alphabet: 'GOOGL',
	amazon: 'AMZN',
	meta: 'META',
	facebook: 'META',
	netflix: 'NFLX',
	bitcoin: 'BTC-USD',
	ethereum: 'ETH-USD',
	's&p': '^GSPC',
	sp500: '^GSPC',
	spx: '^GSPC',
	nasdaq: '^IXIC',
	dow: '^DJI'
};

const RANGES: Record<string, string> = {
	day: '1d',
	today: '1d',
	week: '5d',
	month: '1mo',
	quarter: '3mo',
	'6 month': '6mo',
	'six month': '6mo',
	'half year': '6mo',
	year: '1y',
	ytd: '1y',
	'two year': '2y',
	'five year': '5y',
	'all time': 'max'
};

const ACTION_TO_FN: Record<AskAction, PanelId> = {
	quote: 'DES',
	chart: 'GP',
	news: 'N',
	compare: 'COMP'
};

// ── offline rule parser ──────────────────────────────────────────────────────
export function offlineParse(q: string): QuerySpec {
	const lower = q.toLowerCase();
	let action: AskAction = 'quote';
	if (/\b(chart|graph|plot|trend|history|candles?)\b/.test(lower)) action = 'chart';
	if (/\b(news|headlines?|story|stories|latest)\b/.test(lower)) action = 'news';
	if (/\b(compare|versus|vs\.?|against)\b/.test(lower)) action = 'compare';

	const symbols = new Set<string>();
	// named companies
	for (const [name, sym] of Object.entries(KNOWN)) {
		if (lower.includes(name)) symbols.add(sym);
	}
	// explicit tickers: $AAPL or standalone uppercase tokens
	for (const m of q.matchAll(/\$?\b([A-Z]{1,5}|\^[A-Z]+|[A-Z]{2,5}-USD)\b/g)) {
		const t = m[1].toUpperCase();
		if (!['A', 'I', 'THE', 'VS', 'OK'].includes(t)) symbols.add(t);
	}

	// Match the most specific phrase first ("6 month" before "month",
	// "half year" before "year") so substrings don't win.
	let range: string | undefined;
	for (const [k, v] of Object.entries(RANGES).sort((a, b) => b[0].length - a[0].length)) {
		if (lower.includes(k)) {
			range = v;
			break;
		}
	}

	return { action, symbols: [...symbols].slice(0, 4), range };
}

// ── model parser (Ollama, strict JSON, validated) ────────────────────────────
async function modelParse(q: string): Promise<QuerySpec | null> {
	if ((env.TAPE_FAKE_LLM || '0') === '1') return null;
	const url = env.OLLAMA_URL || 'http://127.0.0.1:11434';
	const model = env.OLLAMA_MODEL || 'llama3.1:8b';
	const sys =
		'You translate a finance question into JSON. Respond with ONLY a JSON object: ' +
		'{"action":"quote|chart|news|compare","symbols":["TICKER",...],"range":"1d|5d|1mo|3mo|6mo|1y|2y|5y|max"}. ' +
		'Use real stock tickers (Apple=AAPL, Bitcoin=BTC-USD, S&P 500=^GSPC). Omit range if unspecified. No prose.';
	const ctrl = new AbortController();
	const timer = setTimeout(() => ctrl.abort(), 12000);
	try {
		const res = await fetch(`${url}/api/generate`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			signal: ctrl.signal,
			body: JSON.stringify({
				model,
				prompt: `${sys}\n\nQuestion: ${q}\nJSON:`,
				stream: false,
				format: 'json',
				options: { temperature: 0 }
			})
		});
		clearTimeout(timer);
		if (!res.ok) return null;
		const data = (await res.json()) as { response?: string };
		return validateSpec(JSON.parse(data.response || '{}'));
	} catch {
		clearTimeout(timer);
		return null;
	}
}

function validateSpec(raw: unknown): QuerySpec | null {
	if (!raw || typeof raw !== 'object') return null;
	const o = raw as Record<string, unknown>;
	const action = String(o.action || 'quote') as AskAction;
	if (!['quote', 'chart', 'news', 'compare'].includes(action)) return null;
	const symbols = Array.isArray(o.symbols)
		? o.symbols.map((s) => String(s).toUpperCase()).filter(Boolean).slice(0, 4)
		: [];
	const ranges = ['1d', '5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', 'max'];
	const range = typeof o.range === 'string' && ranges.includes(o.range) ? o.range : undefined;
	return { action, symbols, range };
}

// ── resolve the spec against real data → a short, grounded answer ────────────
async function resolveAnswer(spec: QuerySpec): Promise<string> {
	if (spec.symbols.length === 0) return 'No security recognized in that question.';
	const fmtPct = (p: number) => `${p >= 0 ? '+' : ''}${p.toFixed(2)}%`;

	if (spec.action === 'news') {
		return `Pulling headlines for ${spec.symbols.join(', ')} — opening the News panel.`;
	}
	if (spec.action === 'chart') {
		return `Charting ${spec.symbols.join(', ')}${spec.range ? ` over ${spec.range}` : ''}.`;
	}

	// quote / compare → fetch live quotes and state the facts
	const lines: string[] = [];
	for (const sym of spec.symbols) {
		try {
			const q = await getQuote(sym);
			lines.push(
				`${q.symbol} ${q.price.toFixed(2)} ${q.currency} (${fmtPct(q.changePct)} today)` +
					(q.stale ? ' [delayed]' : '')
			);
		} catch {
			lines.push(`${sym}: no data`);
		}
	}
	return lines.join('\n');
}

export async function ask(q: string): Promise<AskResult> {
	let spec = await modelParse(q);
	const source: 'model' | 'offline' = spec ? 'model' : 'offline';
	if (!spec || spec.symbols.length === 0) {
		const off = offlineParse(q);
		// keep model's action if it had one but no symbols got parsed
		spec = spec ? { ...off, action: spec.action } : off;
	}

	// Resolve any company-name leftovers via search if still empty.
	if (spec.symbols.length === 0) {
		const guess = q.replace(/[^a-z0-9 ]/gi, ' ').trim();
		if (guess) {
			try {
				const hits = await search(guess);
				if (hits[0]) spec.symbols = [hits[0].symbol];
			} catch {
				/* offline / no provider */
			}
		}
	}

	const answer = await resolveAnswer(spec);
	const command = spec.symbols[0]
		? { symbol: spec.symbols[0], fn: ACTION_TO_FN[spec.action] }
		: null;
	return { spec, answer, command, source };
}
