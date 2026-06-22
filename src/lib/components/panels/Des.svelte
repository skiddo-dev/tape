<script lang="ts">
	import type { Analytics, History, Quote } from '$lib/types';
	import { price, signed, pct, compact, dirClass } from '$lib/client/format';
	import Sparkline from '../Sparkline.svelte';

	interface Props {
		symbol: string;
		onwatch?: (symbol: string) => void;
		ongraph?: (symbol: string) => void;
	}
	let { symbol, onwatch, ongraph }: Props = $props();

	let quote = $state<Quote | null>(null);
	let analytics = $state<Analytics | null>(null);
	let history = $state<History | null>(null);
	let loading = $state(true);
	let err = $state('');

	$effect(() => {
		const sym = symbol;
		loading = true;
		err = '';
		quote = null;
		analytics = null;
		history = null;
		let alive = true;
		(async () => {
			try {
				const [qr, hr] = await Promise.all([
					fetch(`/api/quote?symbol=${encodeURIComponent(sym)}`).then((r) => r.json()),
					fetch(`/api/history?symbol=${encodeURIComponent(sym)}&range=1y`).then((r) => r.json())
				]);
				if (!alive) return;
				quote = qr.quotes?.[0] ?? null;
				history = hr.history ?? null;
				analytics = hr.analytics ?? null;
				if (!quote) err = `No data for ${sym}`;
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

	function rangePos(
		lo: number | undefined,
		hi: number | undefined,
		v: number | undefined
	): number {
		if (lo == null || hi == null || v == null || hi <= lo) return 0;
		return Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
	}

	const spark = $derived(history?.bars.map((b) => b.c) ?? []);
</script>

<div class="des">
	{#if loading}
		<div class="status">Loading {symbol}…</div>
	{:else if err || !quote}
		<div class="status down">{err || 'No data'}</div>
	{:else}
		<header>
			<div class="id">
				<h1 class="amber">{quote.symbol}</h1>
				<div class="name dim">{quote.name}</div>
				<div class="ex faint">{quote.exchange} · {quote.currency} · {quote.marketState ?? ''}</div>
			</div>
			<div class="px">
				<div class="last {dirClass(quote.change)}">{price(quote.price)}</div>
				<div class="chg {dirClass(quote.change)}">
					{signed(quote.change)} ({pct(quote.changePct)})
				</div>
				{#if quote.stale}<div class="faint">delayed feed</div>{/if}
			</div>
			<div class="sk">
				<Sparkline values={spark} width={180} height={48} up={(quote.change ?? 0) >= 0} />
				<div class="faint" style="text-align:right">1Y</div>
			</div>
		</header>

		<div class="bars">
			<div class="rngbar">
				<div class="label">Day Range</div>
				<div class="track">
					<div class="dot" style="left:{rangePos(quote.dayLow, quote.dayHigh, quote.price)}%"></div>
				</div>
				<div class="ends"><span>{price(quote.dayLow)}</span><span>{price(quote.dayHigh)}</span></div>
			</div>
			<div class="rngbar">
				<div class="label">52-Week Range</div>
				<div class="track">
					<div
						class="dot"
						style="left:{rangePos(quote.fiftyTwoLow, quote.fiftyTwoHigh, quote.price)}%"
					></div>
				</div>
				<div class="ends">
					<span>{price(quote.fiftyTwoLow)}</span><span>{price(quote.fiftyTwoHigh)}</span>
				</div>
			</div>
		</div>

		<div class="stats">
			<div><span class="label">Open</span><b>{price(quote.dayOpen)}</b></div>
			<div><span class="label">Prev Close</span><b>{price(quote.prevClose)}</b></div>
			<div><span class="label">Day High</span><b>{price(quote.dayHigh)}</b></div>
			<div><span class="label">Day Low</span><b>{price(quote.dayLow)}</b></div>
			<div><span class="label">Volume</span><b>{compact(quote.volume)}</b></div>
			<div><span class="label">52W High</span><b>{price(quote.fiftyTwoHigh)}</b></div>
			<div><span class="label">52W Low</span><b>{price(quote.fiftyTwoLow)}</b></div>
			{#if analytics}
				<div>
					<span class="label">RSI(14)</span>
					<b class={analytics.rsi14 != null && analytics.rsi14 > 70 ? 'down' : analytics.rsi14 != null && analytics.rsi14 < 30 ? 'up' : ''}>
						{analytics.rsi14 != null ? analytics.rsi14.toFixed(1) : '—'}
					</b>
				</div>
				<div><span class="label">SMA 50</span><b>{price(analytics.sma50)}</b></div>
				<div><span class="label">SMA 200</span><b>{price(analytics.sma200)}</b></div>
				<div><span class="label">Volatility (ann.)</span><b>{pct(analytics.volAnnualPct)}</b></div>
				<div><span class="label">Max Drawdown</span><b class="down">{pct(-analytics.maxDrawdownPct)}</b></div>
				<div><span class="label">1Y Change</span><b class={dirClass(analytics.changePct)}>{pct(analytics.changePct)}</b></div>
			{/if}
		</div>

		<div class="actions">
			<button onclick={() => ongraph?.(quote!.symbol)}>GP · Graph</button>
			<button onclick={() => onwatch?.(quote!.symbol)}>+ Watchlist</button>
		</div>
	{/if}
</div>

<style>
	.des {
		padding: 16px 20px;
		overflow: auto;
		height: 100%;
	}
	.status {
		padding: 40px;
		text-align: center;
		color: var(--text-dim);
	}
	header {
		display: grid;
		grid-template-columns: 1fr auto auto;
		gap: 28px;
		align-items: start;
		border-bottom: 1px solid var(--border);
		padding-bottom: 14px;
	}
	h1 {
		margin: 0;
		font-size: 30px;
		letter-spacing: 0.02em;
	}
	.name {
		font-size: 14px;
		margin-top: 2px;
	}
	.ex {
		font-size: 11px;
		margin-top: 3px;
	}
	.px {
		text-align: right;
	}
	.last {
		font-size: 30px;
		font-weight: 600;
	}
	.chg {
		font-size: 14px;
	}
	.bars {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 28px;
		margin: 18px 0;
	}
	.rngbar .label {
		margin-bottom: 6px;
		display: block;
	}
	.track {
		position: relative;
		height: 4px;
		background: var(--border-bright);
		border-radius: 2px;
	}
	.dot {
		position: absolute;
		top: -3px;
		width: 10px;
		height: 10px;
		background: var(--amber);
		border-radius: 50%;
		transform: translateX(-50%);
	}
	.ends {
		display: flex;
		justify-content: space-between;
		margin-top: 4px;
		font-size: 11px;
		color: var(--text-dim);
	}
	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
		gap: 1px;
		background: var(--border);
		border: 1px solid var(--border);
		margin-top: 4px;
	}
	.stats > div {
		background: var(--bg-panel);
		padding: 7px 11px;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.stats b {
		font-size: 14px;
		font-weight: 600;
	}
	.actions {
		display: flex;
		gap: 8px;
		margin-top: 16px;
	}
</style>
