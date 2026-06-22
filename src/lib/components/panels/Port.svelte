<script lang="ts">
	import type { PortfolioSummary } from '$lib/types';
	import { price, signed, pct, compact, dirClass } from '$lib/client/format';

	interface Props {
		onpick: (symbol: string) => void;
	}
	let { onpick }: Props = $props();

	let p = $state<PortfolioSummary | null>(null);
	let loading = $state(true);
	let sym = $state('');
	let qty = $state('');
	let cost = $state('');
	let formErr = $state('');
	let poll: ReturnType<typeof setInterval> | undefined;

	async function load() {
		try {
			p = await fetch('/api/portfolio').then((x) => x.json());
		} catch {
			/* keep last */
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		load();
		poll = setInterval(load, 20000);
		return () => clearInterval(poll);
	});

	async function add() {
		formErr = '';
		const s = sym.trim().toUpperCase();
		const q = Number(qty);
		const c = Number(cost);
		if (!s || !Number.isFinite(q) || q <= 0 || !Number.isFinite(c) || c < 0) {
			formErr = 'Enter a symbol, positive quantity, and cost';
			return;
		}
		const res = await fetch('/api/portfolio', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ symbol: s, qty: q, cost: c })
		});
		if (res.ok) {
			p = await res.json();
			sym = qty = cost = '';
		} else {
			formErr = 'Could not add position';
		}
	}

	async function remove(s: string) {
		const res = await fetch(`/api/portfolio?symbol=${encodeURIComponent(s)}`, { method: 'DELETE' });
		if (res.ok) p = await res.json();
	}

	const money = (v: number) => '$' + price(v);
</script>

<div class="port">
	<div class="head">
		<span class="panel-title">PORTFOLIO</span>
	</div>

	{#if loading && !p}
		<div class="status">Loading portfolio…</div>
	{:else if p}
		<div class="summary">
			<div class="card">
				<span class="label">Total Value</span>
				<b class="big">{money(p.value)}</b>
			</div>
			<div class="card">
				<span class="label">Day P&L</span>
				<b class="big {dirClass(p.dayPL)}">{p.dayPL >= 0 ? '+' : '−'}${price(Math.abs(p.dayPL))}</b>
			</div>
			<div class="card">
				<span class="label">Total P&L</span>
				<b class="big {dirClass(p.totalPL)}">
					{p.totalPL >= 0 ? '+' : '−'}${price(Math.abs(p.totalPL))}
					<span class="sub">({pct(p.totalCost ? (p.totalPL / p.totalCost) * 100 : 0)})</span>
				</b>
			</div>
			<div class="card">
				<span class="label">Cost Basis</span>
				<b class="big">{money(p.totalCost)}</b>
			</div>
		</div>

		<form
			class="addform"
			onsubmit={(e) => {
				e.preventDefault();
				add();
			}}
		>
			<input bind:value={sym} placeholder="symbol" spellcheck="false" style="width:90px" />
			<input bind:value={qty} placeholder="shares" inputmode="decimal" style="width:80px" />
			<input bind:value={cost} placeholder="cost/share" inputmode="decimal" style="width:100px" />
			<button type="submit">+ Add Position</button>
			{#if formErr}<span class="down err">{formErr}</span>{/if}
		</form>

		{#if p.positions.length === 0}
			<div class="status">No positions yet — add one above to track live P&L.</div>
		{:else}
			<table class="grid">
				<thead>
					<tr>
						<th>Symbol</th><th>Qty</th><th>Cost</th><th>Last</th><th>%Day</th>
						<th>Value</th><th>Day P&L</th><th>Total P&L</th><th>Weight</th><th></th>
					</tr>
				</thead>
				<tbody>
					{#each p.positions as pos (pos.symbol)}
						<tr class="selectable" onclick={() => onpick(pos.symbol)}>
							<td class="amber sym">{pos.symbol}</td>
							<td>{pos.qty}</td>
							<td>{price(pos.cost)}</td>
							<td>{price(pos.price)}</td>
							<td class={dirClass(pos.changePct)}>{pct(pos.changePct)}</td>
							<td>{money(pos.value)}</td>
							<td class={dirClass(pos.dayPL)}>{signed(pos.dayPL)}</td>
							<td class={dirClass(pos.totalPL)}>{signed(pos.totalPL)} ({pct(pos.totalPLPct)})</td>
							<td class="weightcell">
								<div class="wbar"><div class="wfill" style="width:{(pos.weight * 100).toFixed(0)}%"></div></div>
								<span class="wlabel">{(pos.weight * 100).toFixed(0)}%</span>
							</td>
							<td>
								<button
									onclick={(e) => {
										e.stopPropagation();
										remove(pos.symbol);
									}}>✕</button
								>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
		<div class="faint foot">Auto-refresh 20s · cost basis blends on repeat buys · click a row for DES</div>
	{/if}
</div>

<style>
	.port {
		padding: 12px 16px;
		height: 100%;
		overflow: auto;
	}
	.head {
		margin-bottom: 12px;
	}
	.status {
		padding: 30px;
		text-align: center;
		color: var(--text-dim);
	}
	.summary {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
		gap: 1px;
		background: var(--border);
		border: 1px solid var(--border);
		margin-bottom: 14px;
	}
	.card {
		background: var(--bg-panel);
		padding: 9px 13px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.big {
		font-size: 18px;
		font-weight: 600;
	}
	.big .sub {
		font-size: 12px;
		font-weight: 400;
	}
	.addform {
		display: flex;
		gap: 6px;
		align-items: center;
		margin-bottom: 14px;
		flex-wrap: wrap;
	}
	.err {
		font-size: 11px;
	}
	.sym {
		font-weight: 600;
	}
	.weightcell {
		display: flex;
		align-items: center;
		gap: 6px;
		justify-content: flex-end;
	}
	.wbar {
		width: 50px;
		height: 5px;
		background: var(--border-bright);
		border-radius: 2px;
		overflow: hidden;
	}
	.wfill {
		height: 100%;
		background: var(--amber);
	}
	.wlabel {
		font-size: 10px;
		color: var(--text-dim);
		width: 30px;
	}
	.foot {
		margin-top: 10px;
		font-size: 11px;
	}
</style>
