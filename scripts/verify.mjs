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

		const cmp = await getJSON('/api/ask', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ q: 'compare nvidia and apple' })
		});
		ok(cmp.body?.command?.fn === 'COMP', 'ASK: "compare" → COMP panel');
	}

	// ── fundamentals (FA) ──
	{
		const { body } = await getJSON('/api/fundamentals?symbol=AAPL');
		const f = body?.fundamentals;
		ok(f && f.symbol === 'AAPL', 'fundamentals returns the security');
		ok(f && f.marketCap > 0 && Number.isFinite(f.trailingPE), 'fundamentals: market cap + P/E');
		ok(f && typeof f.recommendation === 'string' && f.targetMean > 0, 'fundamentals: analyst target + rec');
		ok(f && Number.isFinite(f.profitMargin), 'fundamentals: margins present');
	}

	// ── options (OMON) ──
	{
		const { body } = await getJSON('/api/options?symbol=AAPL');
		const c = body?.chain;
		ok(c && c.underlyingPrice > 0, 'options: underlying price');
		ok(c && c.expirations.length > 0, `options: ${c?.expirations?.length} expirations`);
		ok(c && c.calls.length > 0 && c.puts.length > 0, 'options: calls & puts populated');
		ok(c && c.calls.every((o) => o.strike > 0 && Number.isFinite(o.impliedVolatility)), 'options: strikes + IV');
	}

	// ── market monitor (MOV) ──
	{
		const { body } = await getJSON('/api/movers');
		const m = body?.monitor;
		ok(m && Array.isArray(m.gainers) && m.gainers.length > 0, 'movers: gainers');
		ok(m && Array.isArray(m.losers) && m.losers.length > 0, 'movers: losers');
		ok(m && Array.isArray(m.actives) && m.actives.length > 0, 'movers: most-actives');
		ok(m && m.indices.length > 0 && m.indices.every((i) => i.price > 0), 'movers: indices priced');
	}

	// ── portfolio (PORT) ──
	{
		const add = await getJSON('/api/portfolio', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ symbol: 'AAPL', qty: 10, cost: 100 })
		});
		const pos = add.body?.positions?.find((p) => p.symbol === 'AAPL');
		ok(pos && pos.qty === 10, 'portfolio: position added');
		ok(pos && Math.abs(pos.value - pos.price * 10) < 1e-3, 'portfolio: value = price × qty');
		ok(pos && Math.abs(pos.totalPL - (pos.price - 100) * 10) < 1e-3, 'portfolio: total P&L vs cost basis');
		ok(add.body?.value > 0 && Number.isFinite(add.body?.dayPL), 'portfolio: summary value + day P&L');

		// blended cost basis on a second buy
		const add2 = await getJSON('/api/portfolio', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ symbol: 'AAPL', qty: 10, cost: 200 })
		});
		const blended = add2.body?.positions?.find((p) => p.symbol === 'AAPL');
		ok(blended && blended.qty === 20 && Math.abs(blended.cost - 150) < 1e-3, 'portfolio: blended cost basis (150)');

		const del = await getJSON('/api/portfolio?symbol=AAPL', { method: 'DELETE' });
		ok(!del.body?.positions?.some((p) => p.symbol === 'AAPL'), 'portfolio: position removed');
	}

	// ── alerts (ALRT) ──
	{
		const add = await getJSON('/api/alerts', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ symbol: 'AAPL', op: 'above', price: 1 })
		});
		ok(add.body?.alerts?.some((a) => a.symbol === 'AAPL'), 'alerts: alert created');

		// AAPL is far above $1, so the "above 1" alert must fire on evaluation
		const check = await getJSON('/api/alerts');
		ok(check.body?.fired?.some((a) => a.symbol === 'AAPL'), 'alerts: threshold crossing fires');

		const id = check.body?.alerts?.find((a) => a.symbol === 'AAPL')?.id;
		const del = await getJSON(`/api/alerts?id=${id}`, { method: 'DELETE' });
		ok(!del.body?.alerts?.some((a) => a.id === id), 'alerts: alert removed');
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
