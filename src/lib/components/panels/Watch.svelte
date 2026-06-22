<script lang="ts">
	import type { Quote } from '$lib/types';
	import { price, signed, pct, compact, dirClass } from '$lib/client/format';

	interface Props {
		onpick: (symbol: string) => void;
		ongraph: (symbol: string) => void;
		onchange?: () => void;
	}
	let { onpick, ongraph, onchange }: Props = $props();

	let quotes = $state<Quote[]>([]);
	let loading = $state(true);
	let adding = $state('');
	let ticks = $state<Record<string, 'up' | 'down'>>({});
	let prev: Record<string, number> = {};
	let poll: ReturnType<typeof setInterval> | undefined;

	async function load() {
		try {
			const r = await fetch('/api/watchlist?quotes=1').then((x) => x.json());
			const next: Quote[] = r.quotes ?? [];
			const t: Record<string, 'up' | 'down'> = {};
			for (const q of next) {
				if (prev[q.symbol] != null && q.price !== prev[q.symbol]) {
					t[q.symbol] = q.price > prev[q.symbol] ? 'up' : 'down';
				}
				prev[q.symbol] = q.price;
			}
			quotes = next;
			ticks = t;
			setTimeout(() => (ticks = {}), 650);
		} catch {
			/* keep last */
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		load();
		poll = setInterval(load, 15000);
		return () => clearInterval(poll);
	});

	async function add() {
		const sym = adding.trim().toUpperCase();
		if (!sym) return;
		adding = '';
		await fetch('/api/watchlist', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ symbol: sym })
		});
		onchange?.();
		await load();
	}

	async function remove(sym: string) {
		await fetch(`/api/watchlist?symbol=${encodeURIComponent(sym)}`, { method: 'DELETE' });
		delete prev[sym];
		quotes = quotes.filter((q) => q.symbol !== sym);
		onchange?.();
	}
</script>

<div class="watch">
	<div class="head">
		<span class="panel-title">WATCHLIST</span>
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

	{#if loading && quotes.length === 0}
		<div class="status">Loading monitor…</div>
	{:else}
		<table class="grid">
			<thead>
				<tr>
					<th>Symbol</th>
					<th>Name</th>
					<th>Last</th>
					<th>Chg</th>
					<th>%Chg</th>
					<th>Open</th>
					<th>High</th>
					<th>Low</th>
					<th>Volume</th>
					<th></th>
				</tr>
			</thead>
			<tbody>
				{#each quotes as q (q.symbol)}
					<tr
						class="selectable {ticks[q.symbol] === 'up'
							? 'tick-up'
							: ticks[q.symbol] === 'down'
								? 'tick-down'
								: ''}"
						onclick={() => onpick(q.symbol)}
					>
						<td class="amber sym">{q.symbol}</td>
						<td class="nm dim">{q.name}</td>
						<td>{price(q.price)}</td>
						<td class={dirClass(q.change)}>{signed(q.change)}</td>
						<td class={dirClass(q.changePct)}>{pct(q.changePct)}</td>
						<td>{price(q.dayOpen)}</td>
						<td>{price(q.dayHigh)}</td>
						<td>{price(q.dayLow)}</td>
						<td>{compact(q.volume)}</td>
						<td class="rowact">
							<button
								title="graph"
								onclick={(e) => {
									e.stopPropagation();
									ongraph(q.symbol);
								}}>GP</button
							>
							<button
								title="remove"
								onclick={(e) => {
									e.stopPropagation();
									remove(q.symbol);
								}}>✕</button
							>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<div class="foot faint">
			Auto-refresh 15s · click a row for DES · {quotes.length} securities
		</div>
	{/if}
</div>

<style>
	.watch {
		height: 100%;
		overflow: auto;
		padding: 12px 16px;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 10px;
	}
	.head form {
		display: flex;
		gap: 6px;
	}
	.status {
		padding: 40px;
		text-align: center;
		color: var(--text-dim);
	}
	.nm {
		max-width: 220px;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sym {
		font-weight: 600;
	}
	.rowact {
		display: flex;
		gap: 4px;
		justify-content: flex-end;
	}
	.rowact button {
		padding: 0 6px;
		font-size: 11px;
	}
	.foot {
		margin-top: 10px;
		font-size: 11px;
	}
</style>
