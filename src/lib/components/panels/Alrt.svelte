<script lang="ts">
	import type { Alert } from '$lib/types';
	import { price, timeAgo } from '$lib/client/format';

	interface Props {
		symbol: string | null;
		onpick?: (symbol: string) => void;
	}
	let { symbol, onpick }: Props = $props();

	let alerts = $state<Alert[]>([]);
	let loading = $state(true);
	let sym = $state('');
	let op = $state<'above' | 'below'>('above');
	let px = $state('');
	let formErr = $state('');

	// prefill symbol from context
	$effect(() => {
		if (symbol && !sym) sym = symbol;
	});

	async function load() {
		try {
			const r = await fetch('/api/alerts?check=0').then((x) => x.json());
			alerts = r.alerts ?? [];
		} catch {
			/* keep */
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		load();
	});

	async function add() {
		formErr = '';
		const s = sym.trim().toUpperCase();
		const p = Number(px);
		if (!s || !Number.isFinite(p) || p <= 0) {
			formErr = 'Enter a symbol and a positive price';
			return;
		}
		const res = await fetch('/api/alerts', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ symbol: s, op, price: p })
		});
		if (res.ok) {
			alerts = (await res.json()).alerts;
			px = '';
		} else {
			formErr = 'Could not add alert';
		}
	}

	async function remove(id: number) {
		const res = await fetch(`/api/alerts?id=${id}`, { method: 'DELETE' });
		if (res.ok) alerts = (await res.json()).alerts;
	}

	const active = $derived(alerts.filter((a) => a.triggered == null));
	const fired = $derived(alerts.filter((a) => a.triggered != null));
</script>

<div class="alrt">
	<div class="head">
		<span class="panel-title">PRICE ALERTS</span>
		<span class="faint">checked every refresh while Tape is open</span>
	</div>

	<form
		class="addform"
		onsubmit={(e) => {
			e.preventDefault();
			add();
		}}
	>
		<input bind:value={sym} placeholder="symbol" spellcheck="false" style="width:90px" />
		<select bind:value={op}>
			<option value="above">crosses above</option>
			<option value="below">crosses below</option>
		</select>
		<input bind:value={px} placeholder="price" inputmode="decimal" style="width:90px" />
		<button type="submit">+ Set Alert</button>
		{#if formErr}<span class="down err">{formErr}</span>{/if}
	</form>

	{#if loading}
		<div class="status">Loading alerts…</div>
	{:else}
		<div class="label sec">Active ({active.length})</div>
		{#if active.length === 0}
			<div class="empty faint">No active alerts.</div>
		{:else}
			<ul class="list">
				{#each active as a (a.id)}
					<li>
						<button class="asym amber" onclick={() => onpick?.(a.symbol)}>{a.symbol}</button>
						<span class="cond">{a.op === 'above' ? '↑ above' : '↓ below'} <b>{price(a.price)}</b></span>
						<span class="faint created">set {timeAgo(a.created)}</span>
						<button class="x" onclick={() => remove(a.id)}>✕</button>
					</li>
				{/each}
			</ul>
		{/if}

		{#if fired.length}
			<div class="label sec triggered">Triggered ({fired.length})</div>
			<ul class="list">
				{#each fired as a (a.id)}
					<li class="fired">
						<button class="asym amber" onclick={() => onpick?.(a.symbol)}>{a.symbol}</button>
						<span class="cond">{a.op === 'above' ? '↑ above' : '↓ below'} <b>{price(a.price)}</b></span>
						<span class="up created">fired {a.triggered ? timeAgo(a.triggered) : ''}</span>
						<button class="x" onclick={() => remove(a.id)}>✕</button>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</div>

<style>
	.alrt {
		padding: 12px 16px;
		height: 100%;
		overflow: auto;
		max-width: 700px;
	}
	.head {
		display: flex;
		gap: 12px;
		align-items: baseline;
		margin-bottom: 14px;
		flex-wrap: wrap;
	}
	.addform {
		display: flex;
		gap: 6px;
		align-items: center;
		margin-bottom: 18px;
		flex-wrap: wrap;
	}
	.err {
		font-size: 11px;
	}
	.status,
	.empty {
		padding: 14px 0;
		color: var(--text-dim);
	}
	.sec {
		display: block;
		margin: 10px 0 6px;
		color: var(--amber);
	}
	.sec.triggered {
		color: var(--up);
		margin-top: 18px;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.list li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 7px 0;
		border-bottom: 1px solid var(--border);
	}
	.asym {
		background: none;
		border: none;
		padding: 0;
		font-weight: 600;
		width: 70px;
		text-align: left;
	}
	.cond {
		color: var(--text-dim);
		flex: 1;
	}
	.created {
		font-size: 11px;
	}
	.x {
		background: none;
		border: none;
		color: var(--text-faint);
		padding: 0 4px;
	}
	.fired {
		opacity: 0.8;
	}
</style>
