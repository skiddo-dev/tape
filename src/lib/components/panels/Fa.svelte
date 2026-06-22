<script lang="ts">
	import type { Fundamentals } from '$lib/types';
	import { price, compact } from '$lib/client/format';

	interface Props {
		symbol: string;
		ongraph?: (symbol: string) => void;
	}
	let { symbol, ongraph }: Props = $props();

	let f = $state<Fundamentals | null>(null);
	let loading = $state(true);
	let err = $state('');

	$effect(() => {
		const sym = symbol;
		loading = true;
		err = '';
		f = null;
		let alive = true;
		(async () => {
			try {
				const r = await fetch(`/api/fundamentals?symbol=${encodeURIComponent(sym)}`);
				if (!r.ok) {
					err = `No fundamentals for ${sym}`;
					return;
				}
				const data = await r.json();
				if (alive) f = data.fundamentals;
			} catch {
				if (alive) err = `Failed to load ${sym}`;
			} finally {
				if (alive) loading = false;
			}
		})();
		return () => {
			alive = false;
		};
	});

	const num = (v: number | undefined, dp = 2) =>
		v == null || !Number.isFinite(v) ? '—' : v.toFixed(dp);
	const fpct = (v: number | undefined, dp = 2) =>
		v == null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(dp)}%`;
	const money = (v: number | undefined) => (v == null ? '—' : '$' + compact(v));
	const date = (ms: number | undefined) =>
		ms == null ? '—' : new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

	const recColor = (r: string | undefined) =>
		!r ? '' : /buy/.test(r) ? 'up' : /sell|underperform/.test(r) ? 'down' : 'amber';
</script>

<div class="fa">
	{#if loading}
		<div class="status">Loading fundamentals for {symbol}…</div>
	{:else if err || !f}
		<div class="status down">{err || 'No data'}</div>
	{:else}
		<header>
			<div>
				<h1 class="amber">{f.symbol}</h1>
				<div class="name dim">{f.name}</div>
				<div class="faint cls">
					{[f.sector, f.industry].filter(Boolean).join(' · ')}
					{#if f.employees}· {compact(f.employees)} employees{/if}
				</div>
			</div>
			<button onclick={() => ongraph?.(f!.symbol)}>GP · Graph</button>
		</header>

		<div class="cols">
			<section>
				<div class="label sec">Valuation</div>
				<dl>
					<div><dt>Market Cap</dt><dd>{money(f.marketCap)}</dd></div>
					<div><dt>Enterprise Value</dt><dd>{money(f.enterpriseValue)}</dd></div>
					<div><dt>Trailing P/E</dt><dd>{num(f.trailingPE)}</dd></div>
					<div><dt>Forward P/E</dt><dd>{num(f.forwardPE)}</dd></div>
					<div><dt>PEG Ratio</dt><dd>{num(f.pegRatio)}</dd></div>
					<div><dt>Price / Sales</dt><dd>{num(f.priceToSales)}</dd></div>
					<div><dt>Price / Book</dt><dd>{num(f.priceToBook)}</dd></div>
					<div><dt>Beta</dt><dd>{num(f.beta)}</dd></div>
				</dl>
			</section>

			<section>
				<div class="label sec">Per Share & Yield</div>
				<dl>
					<div><dt>EPS (ttm)</dt><dd>{price(f.eps)}</dd></div>
					<div><dt>Dividend Rate</dt><dd>{f.dividendRate ? price(f.dividendRate) : '—'}</dd></div>
					<div><dt>Dividend Yield</dt><dd>{fpct(f.dividendYield)}</dd></div>
					<div><dt>Ex-Dividend</dt><dd>{date(f.exDividendDate)}</dd></div>
					<div><dt>Next Earnings</dt><dd>{date(f.earningsDate)}</dd></div>
				</dl>
			</section>

			<section>
				<div class="label sec">Profitability</div>
				<dl>
					<div><dt>Profit Margin</dt><dd>{fpct(f.profitMargin)}</dd></div>
					<div><dt>Operating Margin</dt><dd>{fpct(f.operatingMargin)}</dd></div>
					<div><dt>Return on Equity</dt><dd>{fpct(f.returnOnEquity)}</dd></div>
					<div><dt>Return on Assets</dt><dd>{fpct(f.returnOnAssets)}</dd></div>
					<div><dt>Revenue Growth</dt><dd class={f.revenueGrowth != null && f.revenueGrowth < 0 ? 'down' : ''}>{fpct(f.revenueGrowth)}</dd></div>
					<div><dt>Earnings Growth</dt><dd class={f.earningsGrowth != null && f.earningsGrowth < 0 ? 'down' : ''}>{fpct(f.earningsGrowth)}</dd></div>
				</dl>
			</section>

			<section>
				<div class="label sec">Financials (ttm)</div>
				<dl>
					<div><dt>Revenue</dt><dd>{money(f.revenue)}</dd></div>
					<div><dt>Gross Profit</dt><dd>{money(f.grossProfit)}</dd></div>
					<div><dt>EBITDA</dt><dd>{money(f.ebitda)}</dd></div>
					<div><dt>Free Cash Flow</dt><dd>{money(f.freeCashflow)}</dd></div>
					<div><dt>Total Cash</dt><dd>{money(f.totalCash)}</dd></div>
					<div><dt>Total Debt</dt><dd>{money(f.totalDebt)}</dd></div>
				</dl>
			</section>

			<section>
				<div class="label sec">Analyst</div>
				<dl>
					<div><dt>Recommendation</dt><dd class={recColor(f.recommendation)}>{f.recommendation?.replace('_', ' ') ?? '—'}</dd></div>
					<div><dt>Target (mean)</dt><dd>{price(f.targetMean)}</dd></div>
					<div><dt>Target High</dt><dd>{price(f.targetHigh)}</dd></div>
					<div><dt>Target Low</dt><dd>{price(f.targetLow)}</dd></div>
					<div><dt>Analysts</dt><dd>{f.numAnalysts ?? '—'}</dd></div>
				</dl>
			</section>

			<section>
				<div class="label sec">Shares & Ownership</div>
				<dl>
					<div><dt>Shares Out</dt><dd>{compact(f.sharesOutstanding)}</dd></div>
					<div><dt>Float</dt><dd>{compact(f.floatShares)}</dd></div>
					<div><dt>Insiders</dt><dd>{fpct(f.heldByInsiders)}</dd></div>
					<div><dt>Institutions</dt><dd>{fpct(f.heldByInstitutions)}</dd></div>
					<div><dt>Short % Float</dt><dd>{fpct(f.shortPercentFloat)}</dd></div>
				</dl>
			</section>
		</div>

		{#if f.summary}
			<section class="profile">
				<div class="label sec">Business</div>
				<p>{f.summary}</p>
				{#if f.website}<a href={f.website} target="_blank" rel="noopener noreferrer">{f.website}</a>{/if}
			</section>
		{/if}
	{/if}
</div>

<style>
	.fa {
		padding: 16px 20px;
		height: 100%;
		overflow: auto;
	}
	.status {
		padding: 40px;
		text-align: center;
		color: var(--text-dim);
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		border-bottom: 1px solid var(--border);
		padding-bottom: 12px;
		margin-bottom: 14px;
	}
	h1 {
		margin: 0;
		font-size: 26px;
	}
	.name {
		font-size: 14px;
		margin-top: 2px;
	}
	.cls {
		font-size: 11px;
		margin-top: 3px;
	}
	.cols {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 18px 28px;
	}
	.sec {
		margin-bottom: 6px;
		display: block;
		color: var(--amber);
	}
	dl {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	dl > div {
		display: flex;
		justify-content: space-between;
		padding: 3px 0;
		border-bottom: 1px solid var(--border);
	}
	dt {
		color: var(--text-dim);
		font-size: 12px;
	}
	dd {
		margin: 0;
		font-weight: 600;
		font-size: 12px;
	}
	.profile {
		margin-top: 18px;
		max-width: 760px;
	}
	.profile p {
		color: var(--text-dim);
		line-height: 1.6;
		font-size: 12px;
	}
</style>
