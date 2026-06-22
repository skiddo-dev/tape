<script lang="ts">
	import { FUNCTIONS } from '$lib/commands/registry';

	interface Props {
		onrun: (raw: string) => void;
	}
	let { onrun }: Props = $props();
</script>

<div class="help">
	<div class="head">
		<span class="panel-title">TAPE · COMMAND REFERENCE</span>
		<span class="faint">a free, keyless terminal — type a security and a function</span>
	</div>

	<div class="syntax">
		<div><kbd>AAPL</kbd> <kbd>GP</kbd> <kbd>GO⏎</kbd> — candlestick chart of Apple</div>
		<div><kbd>AAPL US Equity</kbd> <kbd>DES</kbd> — full Bloomberg-style syntax works too</div>
		<div><kbd>TSLA</kbd> — bare ticker opens its Description</div>
		<div><kbd>NVDA</kbd> <kbd>FA</kbd> — fundamentals · <kbd>NVDA</kbd> <kbd>OMON</kbd> — options chain</div>
		<div><kbd>MOV</kbd> — market movers · <kbd>COMP</kbd> — compare · <kbd>PORT</kbd> — portfolio · <kbd>ALRT</kbd> — alerts</div>
		<div><kbd>W</kbd> — watchlist · <kbd>N</kbd> — news · <kbd>ASK</kbd> — natural language · <kbd>/</kbd> — focus command bar</div>
	</div>

	<table class="grid fns">
		<thead>
			<tr><th>Mnemonic</th><th>Function</th><th>Description</th><th>Aliases</th><th></th></tr>
		</thead>
		<tbody>
			{#each FUNCTIONS as f (f.code)}
				<tr>
					<td class="amber code">{f.code}</td>
					<td class="lbl">{f.label}</td>
					<td class="dim desc">{f.desc}</td>
					<td class="faint">{(f.aliases ?? []).join(' ')}</td>
					<td>
						<button onclick={() => onrun(f.needsSymbol ? `AAPL ${f.code}` : f.code)}>run</button>
					</td>
				</tr>
			{/each}
		</tbody>
	</table>

	<div class="about faint">
		Data: Yahoo Finance (free, keyless). Analytics (SMA/EMA/RSI/volatility/drawdown) run in a
		hand-authored WebAssembly kernel. Quotes are cached and may be delayed. Not investment advice.
	</div>
</div>

<style>
	.help {
		height: 100%;
		overflow: auto;
		padding: 16px 20px;
	}
	.head {
		display: flex;
		gap: 14px;
		align-items: baseline;
		flex-wrap: wrap;
		margin-bottom: 16px;
	}
	.syntax {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-bottom: 20px;
		font-size: 13px;
		color: var(--text-dim);
	}
	.fns .code {
		font-weight: 600;
		text-align: left;
	}
	.fns .lbl,
	.fns .desc {
		text-align: left;
	}
	.fns td:last-child {
		text-align: right;
	}
	.about {
		margin-top: 22px;
		max-width: 680px;
		font-size: 11px;
		line-height: 1.6;
	}
</style>
