<script lang="ts">
	import type { OptionChain, OptionContract } from '$lib/types';
	import { price, compact, pct, dirClass } from '$lib/client/format';

	interface Props {
		symbol: string;
	}
	let { symbol }: Props = $props();

	let chain = $state<OptionChain | null>(null);
	let expiration = $state<number | null>(null);
	let loading = $state(true);
	let err = $state('');

	// reset selected expiry when the symbol changes
	$effect(() => {
		symbol;
		expiration = null;
	});

	$effect(() => {
		const sym = symbol;
		const exp = expiration;
		loading = true;
		err = '';
		let alive = true;
		(async () => {
			try {
				const q = exp ? `&expiration=${exp}` : '';
				const r = await fetch(`/api/options?symbol=${encodeURIComponent(sym)}${q}`);
				if (!r.ok) {
					err = `No options for ${sym}`;
					return;
				}
				const data = await r.json();
				if (alive) chain = data.chain;
			} catch {
				if (alive) err = `Failed to load options for ${sym}`;
			} finally {
				if (alive) loading = false;
			}
		})();
		return () => {
			alive = false;
		};
	});

	// merge calls + puts by strike, windowed around the money
	const rows = $derived.by(() => {
		if (!chain) return [];
		const byStrikeC = new Map<number, OptionContract>();
		const byStrikeP = new Map<number, OptionContract>();
		for (const c of chain.calls) byStrikeC.set(c.strike, c);
		for (const p of chain.puts) byStrikeP.set(p.strike, p);
		const strikes = [...new Set([...byStrikeC.keys(), ...byStrikeP.keys()])].sort((a, b) => a - b);
		// window ±16 strikes around ATM
		const atmIdx = strikes.findIndex((s) => s >= chain!.underlyingPrice);
		const lo = Math.max(0, (atmIdx < 0 ? strikes.length : atmIdx) - 16);
		const hi = Math.min(strikes.length, lo + 33);
		return strikes.slice(lo, hi).map((strike) => ({
			strike,
			call: byStrikeC.get(strike),
			put: byStrikeP.get(strike)
		}));
	});

	const expLabel = (sec: number) =>
		new Date(sec * 1000).toLocaleDateString('en-US', { year: '2-digit', month: 'short', day: 'numeric' });
	const dte = (sec: number) => Math.max(0, Math.round((sec * 1000 - Date.now()) / 86400000));
	const iv = (c: OptionContract | undefined) =>
		c ? `${(c.impliedVolatility * 100).toFixed(0)}%` : '—';
	const n = (v: number | undefined) => (v == null ? '—' : price(v));
	const isATM = (strike: number) =>
		chain ? Math.abs(strike - chain.underlyingPrice) < (chain.underlyingPrice * 0.005) : false;
</script>

<div class="omon">
	<div class="head">
		<span class="panel-title">OPTIONS · {symbol}</span>
		{#if chain}
			<span class="under">underlying <b class="amber">{price(chain.underlyingPrice)}</b></span>
			<select
				value={chain.expiration}
				onchange={(e) => (expiration = Number((e.target as HTMLSelectElement).value))}
			>
				{#each chain.expirations as ex (ex)}
					<option value={ex}>{expLabel(ex)} · {dte(ex)}d</option>
				{/each}
			</select>
		{/if}
	</div>

	{#if loading && !chain}
		<div class="status">Loading options for {symbol}…</div>
	{:else if err && !chain}
		<div class="status down">{err}</div>
	{:else if chain}
		<table class="grid chain">
			<thead>
				<tr>
					<th colspan="6" class="side calls">CALLS</th>
					<th class="strikehdr">STRIKE</th>
					<th colspan="6" class="side puts">PUTS</th>
				</tr>
				<tr class="sub">
					<th>Bid</th><th>Ask</th><th>Last</th><th>Chg%</th><th>Vol</th><th>OI</th>
					<th class="strikehdr">IV</th>
					<th>Bid</th><th>Ask</th><th>Last</th><th>Chg%</th><th>Vol</th><th>OI</th>
				</tr>
			</thead>
			<tbody>
				{#each rows as r (r.strike)}
					<tr class:atm={isATM(r.strike)}>
						<td class:itm={r.call?.inTheMoney}>{n(r.call?.bid)}</td>
						<td class:itm={r.call?.inTheMoney}>{n(r.call?.ask)}</td>
						<td class:itm={r.call?.inTheMoney}>{n(r.call?.lastPrice)}</td>
						<td class={dirClass(r.call?.percentChange)}>{r.call ? pct(r.call.percentChange) : '—'}</td>
						<td>{compact(r.call?.volume)}</td>
						<td>{compact(r.call?.openInterest)}</td>
						<td class="strike">
							<b>{price(r.strike)}</b>
							<span class="ivmini faint">{iv(r.call) !== '—' ? iv(r.call) : iv(r.put)}</span>
						</td>
						<td class:itm={r.put?.inTheMoney}>{n(r.put?.bid)}</td>
						<td class:itm={r.put?.inTheMoney}>{n(r.put?.ask)}</td>
						<td class:itm={r.put?.inTheMoney}>{n(r.put?.lastPrice)}</td>
						<td class={dirClass(r.put?.percentChange)}>{r.put ? pct(r.put.percentChange) : '—'}</td>
						<td>{compact(r.put?.volume)}</td>
						<td>{compact(r.put?.openInterest)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<div class="faint foot">Shaded = in-the-money · IV column shows implied volatility · 33 strikes around the money</div>
	{/if}
</div>

<style>
	.omon {
		padding: 12px 16px;
		height: 100%;
		overflow: auto;
	}
	.head {
		display: flex;
		gap: 16px;
		align-items: center;
		margin-bottom: 12px;
		flex-wrap: wrap;
	}
	.under {
		color: var(--text-dim);
		font-size: 12px;
	}
	.status {
		padding: 40px;
		text-align: center;
		color: var(--text-dim);
	}
	.chain th.side {
		text-align: center;
		letter-spacing: 0.1em;
	}
	.chain .calls {
		color: var(--up);
	}
	.chain .puts {
		color: var(--down);
	}
	.chain .strikehdr {
		text-align: center;
		background: var(--bg-panel-2);
	}
	.chain .sub th {
		font-size: 9px;
	}
	.chain td {
		font-size: 11px;
		padding: 2px 8px;
	}
	.chain .strike {
		text-align: center;
		background: var(--bg-panel-2);
		border-left: 1px solid var(--border-bright);
		border-right: 1px solid var(--border-bright);
	}
	.chain .strike b {
		color: var(--amber);
	}
	.ivmini {
		display: block;
		font-size: 9px;
	}
	td.itm {
		background: rgba(255, 174, 0, 0.07);
	}
	tr.atm {
		background: rgba(78, 166, 255, 0.08);
	}
	tr.atm td.strike {
		background: rgba(78, 166, 255, 0.16);
	}
	.foot {
		margin-top: 8px;
		font-size: 11px;
	}
</style>
