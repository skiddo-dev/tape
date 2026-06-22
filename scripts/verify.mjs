// End-to-end verify for Tape. Boots a dev server with the deterministic fake
// provider + a throwaway DB + the offline ASK parser, then drives every route
// over HTTP. Fully offline — no network, no Ollama, no Yahoo.
//
//   node scripts/verify.mjs
//
// Spawns: TAPE_PROVIDER=fake DATABASE_PATH=/tmp/tape-verify.db TAPE_FAKE_LLM=1
//         npm run dev -- --port 5191
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';

const PORT = Number(process.env.PORT || 5191);
const BASE = `http://localhost:${PORT}`;
let failures = 0;
const ok = (c, m) => {
	console.log(`${c ? '✓' : '✗'} ${m}`);
	if (!c) failures++;
};

for (const f of ['/tmp/tape-verify.db', '/tmp/tape-verify.db-wal', '/tmp/tape-verify.db-shm']) {
	try {
		rmSync(f);
	} catch {
		/* not there */
	}
}

const server = spawn('npm', ['run', 'dev', '--', '--port', String(PORT), '--host'], {
	env: {
		...process.env,
		TAPE_PROVIDER: 'fake',
		DATABASE_PATH: '/tmp/tape-verify.db',
		TAPE_FAKE_LLM: '1'
	},
	stdio: ['ignore', 'pipe', 'pipe']
});
server.stdout.on('data', () => {});
server.stderr.on('data', (d) => {
	const s = String(d);
	if (/error/i.test(s)) process.stderr.write(s);
});

async function waitReady(timeoutMs = 30000) {
	const start = Date.now();
	while (Date.now() - start < timeoutMs) {
		try {
			const r = await fetch(`${BASE}/api/search?q=AAPL`);
			if (r.ok) return true;
		} catch {
			/* not up yet */
		}
		await new Promise((r) => setTimeout(r, 400));
	}
	return false;
}

const getJSON = async (path, init) => {
	const r = await fetch(BASE + path, init);
	return { status: r.status, body: await r.json().catch(() => null) };
};

async function main() {
	if (!(await waitReady())) {
		console.error('✗ dev server did not become ready');
		process.exit(1);
	}

	// ── search ──
	{
		const { body } = await getJSON('/api/search?q=AAPL');
		ok(Array.isArray(body?.hits) && body.hits.some((h) => h.symbol === 'AAPL'), 'search finds AAPL');
	}

	// ── single + batch quote ──
	{
		const { body } = await getJSON('/api/quote?symbol=AAPL');
		const q = body?.quotes?.[0];
		ok(q && q.symbol === 'AAPL' && q.price > 0, 'quote AAPL has a positive price');
		ok(q && Number.isFinite(q.changePct), 'quote has a numeric %change');

		const { body: b2 } = await getJSON('/api/quote?symbols=AAPL,MSFT,NVDA');
		ok(b2?.quotes?.length === 3, 'batch quote returns 3 securities');
	}

	// ── history + WASM analytics ──
	{
		const { body } = await getJSON('/api/history?symbol=AAPL&range=1y');
		const h = body?.history;
		const a = body?.analytics;
		ok(h?.bars?.length > 50, `history returns bars (${h?.bars?.length})`);
		ok(a && Number.isFinite(a.sma50), 'analytics: SMA50 computed (WASM)');
		ok(a && a.rsi14 != null && a.rsi14 >= 0 && a.rsi14 <= 100, `analytics: RSI14 in [0,100] (${a?.rsi14?.toFixed(1)})`);
		ok(a && Number.isFinite(a.volAnnualPct), 'analytics: annualized volatility computed');
		ok(a && a.maxDrawdownPct >= 0, 'analytics: max drawdown computed');
		ok(Array.isArray(a?.series?.sma20) && a.series.sma20.length === h.bars.length, 'analytics: overlay series aligned to bars');
		// last close should equal analytics.last
		ok(Math.abs(h.bars.at(-1).c - a.last) < 1e-3, 'analytics.last matches last close');
	}

	// ── news ──
	{
		const { body } = await getJSON('/api/news?symbol=AAPL');
		ok(Array.isArray(body?.news) && body.news.length > 0, 'news returns headlines');
	}

	// ── watchlist CRUD ──
	{
		const seed = await getJSON('/api/watchlist');
		ok(seed.body?.symbols?.includes('AAPL'), 'watchlist seeded with AAPL');

		const add = await getJSON('/api/watchlist', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ symbol: 'TSLA' })
		});
		ok(add.body?.symbols?.includes('TSLA'), 'watchlist add TSLA');

		const wq = await getJSON('/api/watchlist?quotes=1');
		ok(wq.body?.quotes?.length >= 1 && wq.body.quotes.every((q) => q.price > 0), 'watchlist quotes populate');

		const del = await getJSON('/api/watchlist?symbol=TSLA', { method: 'DELETE' });
		ok(!del.body?.symbols?.includes('TSLA'), 'watchlist remove TSLA');
	}

	// ── ASK (offline parser, no model) ──
	{
		const chart = await getJSON('/api/ask', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ q: 'chart of tesla over 6 months' })
		});
		ok(chart.body?.command?.symbol === 'TSLA' && chart.body?.command?.fn === 'GP', 'ASK: "chart of tesla" → TSLA GP');
		ok(chart.body?.spec?.range === '6mo', 'ASK: parsed 6mo range');
		ok(chart.body?.source === 'offline', 'ASK: used offline parser (no cloud)');

		const quote = await getJSON('/api/ask', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ q: 'how is apple doing today?' })
		});
		ok(quote.body?.command?.symbol === 'AAPL' && quote.body?.command?.fn === 'DES', 'ASK: "how is apple" → AAPL DES');
		ok(/AAPL/.test(quote.body?.answer || ''), 'ASK: answer grounded with a real quote');
	}

	console.log(failures === 0 ? `\n✓ all checks passed` : `\n✗ ${failures} check(s) failed`);
}

main()
	.catch((e) => {
		console.error(e);
		failures++;
	})
	.finally(() => {
		server.kill('SIGTERM');
		setTimeout(() => process.exit(failures === 0 ? 0 : 1), 300);
	});
