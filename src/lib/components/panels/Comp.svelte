<script lang="ts">
	import type { History } from '$lib/types';
	import { pct, dirClass } from '$lib/client/format';
	import Chart from '../Chart.svelte';
	import type { ChartDataset } from 'chart.js';

	interface Props {
		symbol: string;
		range: string;
		onrange: (r: string) => void;
		onpick?: (symbol: string) => void;
	}
	let { symbol, range, onrange, onpick }: Props = $props();

	const RANGES = ['1mo', '3mo', '6mo', '1y', '2y', '5y', 'max'];
	const PALETTE = ['#ffae00', '#4ea6ff', '#2bd96b', '#b48cff', '#38d6d0', '#ff7a7a'];

	let symbols = $state<string[]>([]);
	let adding = $state('');
	let series = $state<{ symbol: string; closes: number[]; bars: number[] }[]>([]);
	let loading = $state(true);
	let err = $state('');

	// seed with the active symbol whenever it changes & isn't present
	$effect(() => {
		const s = symbol;
		if (s && !symbols.includes(s)) symbols = [s, ...symbols].slice(0, 6);
	});

	$effect(() => {
		const syms = symbols;
		const r = range;
		if (syms.length === 0) {
			series = [];
			loading = false;
			return;
		}
		loading = true;
		err = '';
		let alive = true;
		(async () => {
			try {
				const results = await Promise.all(
					syms.map(async (sym) => {
						const res = await fetch(
							`/api/history?symbol=${encodeURIComponent(sym)}&range=${r}&analytics=0`
						).then((x) => x.json());
						const h: History | undefined = res.history;
						return h
							? { symbol: sym, closes: h.bars.map((b) => b.c), bars: h.bars.map((b) => b.t) }
							: null;
					})
				);
				if (!alive) return;
				series = results.filter((x): x is NonNullable<typeof x> => x !== null && x.closes.length > 1);
				if (series.length === 0) err = 'No data for those symbols';
			} catch {
				if (alive) err = 'Failed to load comparison';
			} finally {
				if (alive) loading = false;
			}
		})();
		return () => {
			alive = false;
		};
	});

	const minLen = $derived(series.length ? Math.min(...series.map((s) => s.closes.length)) : 0);

	const labels = $derived.by(() => {
		if (!series.length || !minLen) return [];
		const ref = series.reduce((a, b) => (a.closes.length <= b.closes.length ? a : b));
		return ref.bars.slice(-minLen).map((t) => {
			const d = new Date(t * 1000);
			return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
		});
	});

	const datasets = $derived.by((): ChartDataset<'line'>[] =>
		series.map((s, i) => {
			const window = s.closes.slice(-minLen);
			const base = window[0] || 1;
			return {
				label: s.symbol,
				data: window.map((c) => (c / base - 1) * 100),
				borderColor: PALETTE[i % PALETTE.length],
				borderWidth: 1.5,
				pointRadius: 0,
				fill: false,
				tension: 0
			};
		})
	);

	// final relative return per symbol, for the legend table
	const returns = $derived(
		series.map((s, i) => {
			const window = s.closes.slice(-minLen);
			return { symbol: s.symbol, ret: (window.at(-1)! / window[0] - 1) * 100, color: PALETTE[i % PALETTE.length] };
		})
	);

	function add() {
		const s = adding.trim().toUpperCase();
		adding = '';
		if (s && !symbols.includes(s)) symbols = [...symbols, s].slice(0, 6);
	}
	function remove(s: string) {
		symbols = symbols.filter((x) => x !== s);
	}
</script>

<div class="comp">
	<div class="toolbar">
		<span class="panel-title">COMPARE</span>
		<div class="ranges">
			{#each RANGES as r (r)}
				<button class:active={r === range} onclick={() => onrange(r)}>{r.toUpperCase()}</button>
			{/each}
		</div>
		<form
			onsubmit={(e) => {
				e.preventDefault();
				add();
			}}
		>
			<input bind:value={adding} placeholder="add symbol…" spellcheck="false" />
			<button type="submit">+ Add</button>
		</form>
	</div>

	<div class="legend">
		{#each returns as r (r.symbol)}
			<span class="chip" style="--c:{r.color}">
				<button class="lbl" onclick={() => onpick?.(r.symbol)}>{r.symbol}</button>
				<b class={dirClass(r.ret)}>{pct(r.ret)}</b>
				<button class="x" onclick={() => remove(r.symbol)} title="remove">✕</button>
			</span>
		{/each}
	</div>

	{#if loading}
		<div class="status">Loading comparison…</div>
	{:else if err || datasets.length === 0}
		<div class="status down">{err || 'Add a symbol to compare'}</div>
	{:else}
		<div class="chartwrap">
			<Chart {labels} {datasets} height={420} legend={false} />
		</div>
		<div class="faint foot">Indexed to 0% at the start of the window · {minLen} bars</div>
	{/if}
</div>

<style>
	.comp {
		padding: 12px 16px;
		height: 100%;
		overflow: auto;
		display: flex;
		flex-direction: column;
	}
	.toolbar {
		display: flex;
		align-items: center;
		gap: 16px;
		flex-wrap: wrap;
		margin-bottom: 8px;
	}
	.ranges {
		display: flex;
		gap: 3px;
	}
	.ranges button {
		min-width: 38px;
	}
	form {
		display: flex;
		gap: 6px;
		margin-left: auto;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-bottom: 10px;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		border-left: 3px solid var(--c);
		padding: 2px 8px;
		background: var(--bg-panel-2);
		font-size: 12px;
	}
	.chip .lbl {
		background: none;
		border: none;
		color: var(--c);
		font-weight: 600;
		padding: 0;
	}
	.chip .x {
		background: none;
		border: none;
		padding: 0;
		font-size: 10px;
		color: var(--text-faint);
	}
	.status {
		padding: 60px;
		text-align: center;
		color: var(--text-dim);
	}
	.foot {
		margin-top: 8px;
		font-size: 11px;
	}
</style>
