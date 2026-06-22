<script lang="ts">
	import type { Analytics, History } from '$lib/types';
	import { price, pct, dirClass } from '$lib/client/format';
	import Chart from '../Chart.svelte';
	import CandleChart from '../CandleChart.svelte';
	import type { ChartDataset } from 'chart.js';

	interface Props {
		symbol: string;
		range: string;
		onrange: (r: string) => void;
	}
	let { symbol, range, onrange }: Props = $props();

	const RANGES = ['1d', '5d', '1mo', '3mo', '6mo', '1y', '2y', '5y', 'max'];

	let history = $state<History | null>(null);
	let analytics = $state<Analytics | null>(null);
	let loading = $state(true);
	let err = $state('');

	let mode = $state<'candle' | 'line'>('candle');
	let showSMA = $state(true);
	let showBB = $state(false);
	let showRSI = $state(true);
	let showVol = $state(true);

	$effect(() => {
		const sym = symbol;
		const r = range;
		loading = true;
		err = '';
		let alive = true;
		(async () => {
			try {
				const res = await fetch(
					`/api/history?symbol=${encodeURIComponent(sym)}&range=${r}`
				).then((x) => x.json());
				if (!alive) return;
				if (res.history) {
					history = res.history;
					analytics = res.analytics;
				} else {
					err = res.message || `No data for ${sym}`;
				}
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

	const intraday = $derived(range === '1d' || range === '5d');
	const up = $derived((analytics?.changePct ?? 0) >= 0);
	const labels = $derived(history?.bars.map((b) => fmtLabel(b.t)) ?? []);

	function fmtLabel(t: number): string {
		const d = new Date(t * 1000);
		if (intraday)
			return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
		return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
	}

	const overlays = $derived({
		sma20: analytics?.series?.sma20,
		sma50: analytics?.series?.sma50,
		bbUpper: analytics?.series?.bbUpper,
		bbLower: analytics?.series?.bbLower
	});

	const rsiDatasets = $derived.by((): ChartDataset<'line'>[] => {
		if (!showRSI || !analytics?.series?.rsi14) return [];
		return [
			{
				label: 'RSI 14',
				data: analytics.series.rsi14,
				borderColor: '#38d6d0',
				borderWidth: 1.2,
				pointRadius: 0,
				fill: false,
				tension: 0
			}
		];
	});
</script>

<div class="gp">
	<div class="toolbar">
		<div class="ranges">
			{#each RANGES as r (r)}
				<button class:active={r === range} onclick={() => onrange(r)}>{r.toUpperCase()}</button>
			{/each}
		</div>
		<div class="overlays">
			<div class="modetoggle">
				<button class:active={mode === 'candle'} onclick={() => (mode = 'candle')}>Candle</button>
				<button class:active={mode === 'line'} onclick={() => (mode = 'line')}>Line</button>
			</div>
			<label><input type="checkbox" bind:checked={showSMA} /> SMA</label>
			<label><input type="checkbox" bind:checked={showBB} /> Bollinger</label>
			<label><input type="checkbox" bind:checked={showVol} /> Vol</label>
			<label><input type="checkbox" bind:checked={showRSI} /> RSI</label>
		</div>
	</div>

	{#if loading}
		<div class="status">Loading chart…</div>
	{:else if err || !history}
		<div class="status down">{err || 'No data'}</div>
	{:else}
		<div class="readout">
			<span class="amber sym">{symbol}</span>
			<span class="last">{price(analytics?.last)}</span>
			<span class={dirClass(analytics?.changePct)}>{pct(analytics?.changePct)} ({range})</span>
			{#if showSMA}<span class="amber lg">— SMA20</span><span class="blu lg">— SMA50</span>{/if}
			<span class="faint">{history.bars.length} bars · {history.interval}</span>
		</div>

		<CandleChart
			bars={history.bars}
			{mode}
			{overlays}
			{showSMA}
			{showBB}
			showVolume={showVol}
			{intraday}
			height={showRSI ? 320 : 400}
		/>

		{#if showRSI && rsiDatasets.length}
			<div class="rsiwrap">
				<div class="faint rsihdr">RSI (14) · 30 / 70</div>
				<Chart {labels} datasets={rsiDatasets} height={96} yMin={0} yMax={100} />
			</div>
		{/if}
	{/if}
</div>

<style>
	.gp {
		padding: 12px 16px;
		height: 100%;
		overflow: auto;
		display: flex;
		flex-direction: column;
	}
	.toolbar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		margin-bottom: 10px;
	}
	.ranges {
		display: flex;
		gap: 3px;
	}
	.ranges button {
		min-width: 38px;
	}
	.overlays {
		display: flex;
		gap: 14px;
		align-items: center;
		font-size: 11px;
		color: var(--text-dim);
	}
	.modetoggle {
		display: flex;
		gap: 2px;
	}
	.overlays label {
		display: inline-flex;
		gap: 4px;
		align-items: center;
		cursor: pointer;
	}
	.status {
		padding: 60px;
		text-align: center;
		color: var(--text-dim);
	}
	.readout {
		display: flex;
		gap: 14px;
		align-items: baseline;
		margin-bottom: 6px;
		flex-wrap: wrap;
	}
	.readout .sym {
		font-size: 16px;
		font-weight: 600;
	}
	.readout .last {
		font-size: 18px;
		font-weight: 600;
	}
	.lg {
		font-size: 11px;
	}
	.blu {
		color: var(--accent-blue);
	}
	.rsiwrap {
		margin-top: 8px;
		border-top: 1px solid var(--border);
		padding-top: 6px;
	}
	.rsihdr {
		font-size: 10px;
		margin-bottom: 2px;
	}
</style>
