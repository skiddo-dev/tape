<script lang="ts">
	import type { Analytics, History } from '$lib/types';
	import { price, pct, dirClass } from '$lib/client/format';
	import Chart from '../Chart.svelte';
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

	let showSMA = $state(true);
	let showBB = $state(false);
	let showRSI = $state(true);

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

	function fmtLabel(t: number): string {
		const d = new Date(t * 1000);
		if (range === '1d' || range === '5d')
			return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
		return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
	}

	const labels = $derived(history?.bars.map((b) => fmtLabel(b.t)) ?? []);
	const up = $derived((analytics?.changePct ?? 0) >= 0);

	const priceDatasets = $derived.by((): ChartDataset<'line'>[] => {
		if (!history) return [];
		const ds: ChartDataset<'line'>[] = [
			{
				label: symbol,
				data: history.bars.map((b) => b.c),
				borderColor: up ? '#2bd96b' : '#ff4d4d',
				backgroundColor: up ? 'rgba(43,217,107,0.08)' : 'rgba(255,77,77,0.08)',
				borderWidth: 1.6,
				pointRadius: 0,
				fill: true,
				tension: 0
			}
		];
		if (showSMA && analytics?.series?.sma20) {
			ds.push(line('SMA 20', analytics.series.sma20, '#ffae00'));
			if (analytics.series.sma50) ds.push(line('SMA 50', analytics.series.sma50, '#4ea6ff'));
		}
		if (showBB && analytics?.series?.bbUpper) {
			ds.push(line('BB Upper', analytics.series.bbUpper, '#b48cff', [4, 3]));
			ds.push(line('BB Lower', analytics.series.bbLower ?? [], '#b48cff', [4, 3]));
		}
		return ds;
	});

	const rsiDatasets = $derived.by((): ChartDataset<'line'>[] => {
		if (!showRSI || !analytics?.series?.rsi14) return [];
		return [line('RSI 14', analytics.series.rsi14, '#38d6d0')];
	});

	function line(
		label: string,
		data: (number | null)[],
		color: string,
		dash: number[] | undefined = undefined
	): ChartDataset<'line'> {
		return {
			label,
			data,
			borderColor: color,
			borderWidth: 1.2,
			pointRadius: 0,
			fill: false,
			tension: 0,
			borderDash: dash ?? []
		};
	}
</script>

<div class="gp">
	<div class="toolbar">
		<div class="ranges">
			{#each RANGES as r (r)}
				<button class:active={r === range} onclick={() => onrange(r)}>{r.toUpperCase()}</button>
			{/each}
		</div>
		<div class="overlays">
			<label><input type="checkbox" bind:checked={showSMA} /> SMA</label>
			<label><input type="checkbox" bind:checked={showBB} /> Bollinger</label>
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
			<span class="faint">{history.bars.length} bars · {history.interval}</span>
		</div>
		<div class="chartwrap">
			<Chart {labels} datasets={priceDatasets} height={showRSI ? 300 : 380} legend={true} />
		</div>
		{#if showRSI && rsiDatasets.length}
			<div class="rsiwrap">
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
		font-size: 11px;
		color: var(--text-dim);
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
	}
	.readout .sym {
		font-size: 16px;
		font-weight: 600;
	}
	.readout .last {
		font-size: 18px;
		font-weight: 600;
	}
	.chartwrap,
	.rsiwrap {
		min-height: 0;
	}
	.rsiwrap {
		margin-top: 6px;
		border-top: 1px solid var(--border);
		padding-top: 6px;
	}
</style>
