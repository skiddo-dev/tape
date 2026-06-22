<script lang="ts">
	import type { Bar } from '$lib/types';
	import { price as fmtPrice, compact, pct } from '$lib/client/format';

	interface Overlays {
		sma20?: (number | null)[];
		sma50?: (number | null)[];
		bbUpper?: (number | null)[];
		bbLower?: (number | null)[];
	}

	interface Props {
		bars: Bar[];
		mode?: 'candle' | 'line';
		overlays?: Overlays;
		showVolume?: boolean;
		showSMA?: boolean;
		showBB?: boolean;
		intraday?: boolean;
		height?: number;
	}

	let {
		bars,
		mode = 'candle',
		overlays = {},
		showVolume = true,
		showSMA = true,
		showBB = false,
		intraday = false,
		height = 360
	}: Props = $props();

	let w = $state(800);
	let hover = $state<number | null>(null);

	const PAD_R = 56;
	const PAD_B = 18;
	const PAD_T = 8;

	const geo = $derived.by(() => {
		const n = bars.length;
		const volH = showVolume ? Math.min(70, height * 0.22) : 0;
		const gap = showVolume ? 8 : 0;
		const priceH = height - PAD_T - PAD_B - volH - gap;
		const plotW = Math.max(10, w - PAD_R);

		// price extent (candles use highs/lows; include visible overlays)
		let lo = Infinity;
		let hi = -Infinity;
		for (const b of bars) {
			if (mode === 'candle') {
				if (b.l < lo) lo = b.l;
				if (b.h > hi) hi = b.h;
			} else {
				if (b.c < lo) lo = b.c;
				if (b.c > hi) hi = b.c;
			}
		}
		const consider = (arr: (number | null)[] | undefined) => {
			if (!arr) return;
			for (const v of arr) {
				if (v == null || !Number.isFinite(v)) continue;
				if (v < lo) lo = v;
				if (v > hi) hi = v;
			}
		};
		if (showSMA) {
			consider(overlays.sma20);
			consider(overlays.sma50);
		}
		if (showBB) {
			consider(overlays.bbUpper);
			consider(overlays.bbLower);
		}
		if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
			lo = 0;
			hi = 1;
		}
		const padv = (hi - lo) * 0.06 || 1;
		lo -= padv;
		hi += padv;

		let maxVol = 0;
		for (const b of bars) if (b.v > maxVol) maxVol = b.v;

		const x = (i: number) => (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
		const y = (p: number) => PAD_T + (1 - (p - lo) / (hi - lo)) * priceH;
		const cw = n > 0 ? Math.max(1, (plotW / n) * 0.66) : 1;
		const volTop = PAD_T + priceH + gap;
		const vy = (v: number) => (maxVol ? (v / maxVol) * volH : 0);

		return { n, plotW, priceH, volH, gap, lo, hi, x, y, cw, maxVol, volTop, vy };
	});

	function segPath(arr: (number | null)[] | undefined): string {
		if (!arr) return '';
		const { x, y } = geo;
		let d = '';
		let pen = false;
		for (let i = 0; i < arr.length; i++) {
			const v = arr[i];
			if (v == null || !Number.isFinite(v)) {
				pen = false;
				continue;
			}
			d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
			pen = true;
		}
		return d;
	}

	const linePath = $derived.by(() => {
		const { x, y } = geo;
		return bars.map((b, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(b.c).toFixed(1)}`).join(' ');
	});

	const yTicks = $derived.by(() => {
		const { lo, hi, y } = geo;
		const ticks = [];
		for (let i = 0; i <= 4; i++) {
			const p = lo + ((hi - lo) * i) / 4;
			ticks.push({ p, y: y(p) });
		}
		return ticks;
	});

	const xTicks = $derived.by(() => {
		const { n, x } = geo;
		if (n === 0) return [];
		const count = Math.min(6, n);
		const out = [];
		for (let i = 0; i < count; i++) {
			const idx = Math.round((i / (count - 1 || 1)) * (n - 1));
			out.push({ idx, x: x(idx), label: fmtT(bars[idx].t) });
		}
		return out;
	});

	function fmtT(t: number): string {
		const d = new Date(t * 1000);
		return intraday
			? d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
			: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
	}

	function onMove(e: PointerEvent) {
		const rect = (e.currentTarget as SVGElement).getBoundingClientRect();
		const px = ((e.clientX - rect.left) / rect.width) * w;
		const { n, plotW } = geo;
		if (n === 0 || px < 0 || px > plotW) {
			hover = null;
			return;
		}
		hover = Math.max(0, Math.min(n - 1, Math.round((px / plotW) * (n - 1))));
	}

	const hb = $derived(hover != null ? bars[hover] : null);
	const up = (b: Bar) => b.c >= b.o;
</script>

<div class="chart" bind:clientWidth={w}>
	<svg
		viewBox="0 0 {w} {height}"
		width={w}
		{height}
		role="img"
		aria-label="price chart"
		onpointermove={onMove}
		onpointerleave={() => (hover = null)}
	>
		<!-- y grid + labels -->
		{#each yTicks as t (t.p)}
			<line x1="0" y1={t.y} x2={geo.plotW} y2={t.y} class="grid" />
			<text x={geo.plotW + 5} y={t.y + 3} class="axis">{fmtPrice(t.p)}</text>
		{/each}
		<!-- x labels -->
		{#each xTicks as t (t.idx)}
			<text x={t.x} y={height - 5} class="axis xax" text-anchor="middle">{t.label}</text>
		{/each}

		<!-- volume -->
		{#if showVolume}
			{#each bars as b, i (b.t)}
				<rect
					x={geo.x(i) - geo.cw / 2}
					y={geo.volTop + geo.volH - geo.vy(b.v)}
					width={geo.cw}
					height={Math.max(0.5, geo.vy(b.v))}
					class={up(b) ? 'vol-up' : 'vol-down'}
				/>
			{/each}
		{/if}

		<!-- Bollinger band fill -->
		{#if showBB && overlays.bbUpper && overlays.bbLower}
			<path d={segPath(overlays.bbUpper)} class="bb" />
			<path d={segPath(overlays.bbLower)} class="bb" />
		{/if}

		<!-- price -->
		{#if mode === 'candle'}
			{#each bars as b, i (b.t)}
				<line
					x1={geo.x(i)}
					y1={geo.y(b.h)}
					x2={geo.x(i)}
					y2={geo.y(b.l)}
					class={up(b) ? 'wick-up' : 'wick-down'}
				/>
				<rect
					x={geo.x(i) - geo.cw / 2}
					y={geo.y(Math.max(b.o, b.c))}
					width={geo.cw}
					height={Math.max(1, Math.abs(geo.y(b.o) - geo.y(b.c)))}
					class={up(b) ? 'body-up' : 'body-down'}
				/>
			{/each}
		{:else}
			<path d={linePath} class="line" />
		{/if}

		<!-- overlays -->
		{#if showSMA}
			<path d={segPath(overlays.sma20)} class="sma20" />
			<path d={segPath(overlays.sma50)} class="sma50" />
		{/if}

		<!-- crosshair -->
		{#if hover != null && hb}
			<line x1={geo.x(hover)} y1={PAD_T} x2={geo.x(hover)} y2={geo.volTop + geo.volH} class="cross" />
			<circle cx={geo.x(hover)} cy={geo.y(hb.c)} r="2.5" class="dot" />
		{/if}
	</svg>

	{#if hb}
		<div class="readout" class:right={hover != null && geo.x(hover) > geo.plotW / 2}>
			<span class="t">{fmtT(hb.t)}</span>
			<span class="ohlc">
				O <b>{fmtPrice(hb.o)}</b>
				H <b>{fmtPrice(hb.h)}</b>
				L <b>{fmtPrice(hb.l)}</b>
				C <b class={up(hb) ? 'up' : 'down'}>{fmtPrice(hb.c)}</b>
			</span>
			<span class="chg {up(hb) ? 'up' : 'down'}">{pct(((hb.c - hb.o) / hb.o) * 100)}</span>
			<span class="vol faint">Vol {compact(hb.v)}</span>
		</div>
	{/if}
</div>

<style>
	.chart {
		position: relative;
		width: 100%;
	}
	svg {
		display: block;
		touch-action: none;
	}
	.grid {
		stroke: #15191e;
		stroke-width: 1;
	}
	.axis {
		fill: #5a636e;
		font-size: 10px;
		font-family: var(--font-mono);
	}
	.body-up,
	.wick-up {
		fill: var(--up);
		stroke: var(--up);
	}
	.body-down,
	.wick-down {
		fill: var(--down);
		stroke: var(--down);
	}
	.wick-up,
	.wick-down {
		stroke-width: 1;
	}
	.vol-up {
		fill: rgba(43, 217, 107, 0.35);
	}
	.vol-down {
		fill: rgba(255, 77, 77, 0.35);
	}
	.line {
		fill: none;
		stroke: var(--amber);
		stroke-width: 1.5;
	}
	.sma20 {
		fill: none;
		stroke: var(--amber);
		stroke-width: 1.1;
		opacity: 0.9;
	}
	.sma50 {
		fill: none;
		stroke: var(--accent-blue);
		stroke-width: 1.1;
		opacity: 0.9;
	}
	.bb {
		fill: none;
		stroke: var(--accent-purple);
		stroke-width: 1;
		stroke-dasharray: 3 3;
		opacity: 0.6;
	}
	.cross {
		stroke: var(--text-faint);
		stroke-width: 1;
		stroke-dasharray: 2 2;
	}
	.dot {
		fill: var(--amber);
	}
	.readout {
		position: absolute;
		top: 6px;
		left: 6px;
		display: flex;
		gap: 12px;
		align-items: baseline;
		background: rgba(7, 8, 9, 0.85);
		border: 1px solid var(--border);
		padding: 3px 9px;
		font-size: 11px;
		pointer-events: none;
		white-space: nowrap;
	}
	.readout.right {
		left: auto;
		right: 62px;
	}
	.readout .t {
		color: var(--amber);
	}
	.readout .ohlc {
		color: var(--text-dim);
	}
	.readout b {
		color: var(--text);
		font-weight: 600;
	}
</style>
