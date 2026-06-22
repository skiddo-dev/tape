<script lang="ts">
	import type { MarketMonitor, Mover } from '$lib/types';
	import { price, signed, pct, compact, dirClass } from '$lib/client/format';

	interface Props {
		onpick: (symbol: string) => void;
	}
	let { onpick }: Props = $props();

	let m = $state<MarketMonitor | null>(null);
	let loading = $state(true);
	let err = $state('');
	let poll: ReturnType<typeof setInterval> | undefined;

	async function load() {
		try {
			const r = await fetch('/api/movers').then((x) => x.json());
			if (r.monitor) m = r.monitor;
			else err = r.error || 'No market data';
		} catch {
			err = 'Failed to load market monitor';
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		load();
		poll = setInterval(load, 30000);
		return () => clearInterval(poll);
	});
</script>

<div class="mov">
	<div class="head">
		<span class="panel-title">MARKET MONITOR</span>
		{#if m}<span class="faint">updated {new Date(m.asOf).toLocaleTimeString('en-US', { hour12: false })}</span>{/if}
	</div>

	{#if loading && !m}
		<div class="status">Loading market…</div>
	{:else if err && !m}
		<div class="status down">{err}</div>
	{:else if m}
		<div class="indices">
			{#each m.indices as i (i.symbol)}
				<button class="idx" onclick={() => onpick(i.symbol)}>
					<span class="isym amber">{i.symbol}</span>
					<span class="iname faint">{i.name}</span>
					<span class="ipx">{price(i.price)}</span>
					<span class="ichg {dirClass(i.changePct)}">{pct(i.changePct)}</span>
				</button>
			{/each}
		</div>

		<div class="boards">
			{#each [{ t: 'Top Gainers', rows: m.gainers, cls: 'up' }, { t: 'Top Losers', rows: m.losers, cls: 'down' }, { t: 'Most Active', rows: m.actives, cls: '' }] as board (board.t)}
				<section>
					<div class="label sec">{board.t}</div>
					<table class="grid">
						<thead>
							<tr><th>Sym</th><th>Last</th><th>Chg</th><th>%</th><th>Vol</th></tr>
						</thead>
						<tbody>
							{#each board.rows as q (q.symbol)}
								<tr class="selectable" onclick={() => onpick(q.symbol)}>
									<td class="amber sym">{q.symbol}</td>
									<td>{price(q.price)}</td>
									<td class={dirClass(q.change)}>{signed(q.change)}</td>
									<td class={dirClass(q.changePct)}>{pct(q.changePct)}</td>
									<td>{compact(q.volume)}</td>
								</tr>
							{/each}
							{#if board.rows.length === 0}
								<tr><td colspan="5" class="faint" style="text-align:center">—</td></tr>
							{/if}
						</tbody>
					</table>
				</section>
			{/each}
		</div>
	{/if}
</div>

<style>
	.mov {
		padding: 12px 16px;
		height: 100%;
		overflow: auto;
	}
	.head {
		display: flex;
		gap: 12px;
		align-items: baseline;
		margin-bottom: 12px;
	}
	.status {
		padding: 40px;
		text-align: center;
		color: var(--text-dim);
	}
	.indices {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 1px;
		background: var(--border);
		border: 1px solid var(--border);
		margin-bottom: 18px;
	}
	.idx {
		background: var(--bg-panel);
		border: none;
		border-radius: 0;
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 1px 8px;
		padding: 7px 11px;
		text-align: left;
		align-items: baseline;
	}
	.idx:hover {
		background: var(--bg-panel-2);
	}
	.isym {
		font-weight: 600;
	}
	.iname {
		grid-column: 1 / -1;
		font-size: 10px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		order: 3;
	}
	.ipx {
		font-size: 13px;
	}
	.ichg {
		font-size: 12px;
		text-align: right;
	}
	.boards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
		gap: 22px;
	}
	.sec {
		display: block;
		margin-bottom: 6px;
		color: var(--amber);
	}
	.sym {
		font-weight: 600;
	}
</style>
