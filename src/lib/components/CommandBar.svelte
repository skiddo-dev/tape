<script lang="ts">
	import { parseCommand } from '$lib/commands/parse';
	import { FUNCTIONS } from '$lib/commands/registry';
	import type { SearchHit } from '$lib/types';

	interface Props {
		symbol: string | null;
		onrun: (raw: string) => void;
	}
	let { symbol, onrun }: Props = $props();

	let value = $state('');
	let input: HTMLInputElement;
	let hits = $state<SearchHit[]>([]);
	let open = $state(false);
	let active = $state(-1);
	let err = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;

	export function focus() {
		input?.focus();
	}

	const preview = $derived(parseCommand(value || symbol || '', symbol));

	function onInput() {
		err = '';
		active = -1;
		const first = value.trim().split(/\s+/)[0] ?? '';
		clearTimeout(timer);
		if (first.length < 1) {
			hits = [];
			open = false;
			return;
		}
		timer = setTimeout(async () => {
			try {
				const r = await fetch(`/api/search?q=${encodeURIComponent(first)}`);
				const data = (await r.json()) as { hits: SearchHit[] };
				hits = data.hits.slice(0, 7);
				open = hits.length > 0;
			} catch {
				hits = [];
			}
		}, 140);
	}

	function submit(raw: string) {
		const parsed = parseCommand(raw, symbol);
		if (parsed.error && !parsed.fn) {
			err = parsed.error;
			return;
		}
		err = parsed.error ?? '';
		if (parsed.error && parsed.fn?.needsSymbol) {
			return;
		}
		onrun(raw);
		value = '';
		hits = [];
		open = false;
		active = -1;
	}

	function onKey(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' && open) {
			e.preventDefault();
			active = Math.min(active + 1, hits.length - 1);
		} else if (e.key === 'ArrowUp' && open) {
			e.preventDefault();
			active = Math.max(active - 1, -1);
		} else if (e.key === 'Enter') {
			e.preventDefault();
			if (active >= 0 && hits[active]) {
				submit(hits[active].symbol);
			} else {
				submit(value);
			}
		} else if (e.key === 'Escape') {
			open = false;
			value = '';
			active = -1;
		}
	}

	function pick(hit: SearchHit) {
		submit(hit.symbol);
	}
</script>

<div class="bar">
	<span class="prompt">»</span>
	<input
		bind:this={input}
		bind:value
		oninput={onInput}
		onkeydown={onKey}
		onfocus={() => (open = hits.length > 0)}
		placeholder="ticker + function — e.g.  AAPL GP   ·   try W, N, HELP, ASK"
		spellcheck="false"
		autocapitalize="characters"
		aria-label="command bar"
	/>
	<span class="hint">
		{#if err}
			<span class="down">{err}</span>
		{:else if preview.fn}
			<b class="amber">{preview.symbol ?? '—'}</b>
			<span class="dim">{preview.fn.label} ({preview.fn.code})</span>
		{:else}
			<span class="faint">GO ⏎</span>
		{/if}
	</span>

	{#if open && hits.length}
		<ul class="drop">
			{#each hits as h, i (h.symbol)}
				<li>
					<button
						class:active={i === active}
						onmousedown={(e) => {
							e.preventDefault();
							pick(h);
						}}
					>
						<span class="amber sym">{h.symbol}</span>
						<span class="nm">{h.name}</span>
						<span class="faint ex">{h.exchange} · {h.type}</span>
					</button>
				</li>
			{/each}
			<li class="legend">
				{#each FUNCTIONS.slice(0, 6) as f (f.code)}
					<span class="fkey"><b>{f.code}</b> {f.label}</span>
				{/each}
			</li>
		</ul>
	{/if}
</div>

<style>
	.bar {
		position: relative;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 5px 10px;
		background: var(--bg-input);
		border-bottom: 1px solid var(--amber-deep);
	}
	.prompt {
		color: var(--amber);
		font-weight: 700;
	}
	input {
		flex: 1;
		background: none;
		border: none;
		color: var(--amber);
		font-size: 14px;
		letter-spacing: 0.02em;
		padding: 2px 0;
	}
	input::placeholder {
		color: var(--text-faint);
		letter-spacing: 0;
	}
	input:focus {
		outline: none;
		border: none;
	}
	.hint {
		font-size: 11px;
		white-space: nowrap;
	}
	.drop {
		position: absolute;
		top: 100%;
		left: 0;
		right: 0;
		z-index: 30;
		margin: 0;
		padding: 0;
		list-style: none;
		background: var(--bg-panel);
		border: 1px solid var(--border-bright);
		border-top: none;
		box-shadow: 0 12px 30px rgba(0, 0, 0, 0.6);
	}
	.drop button {
		width: 100%;
		display: grid;
		grid-template-columns: 72px 1fr auto;
		gap: 10px;
		align-items: baseline;
		text-align: left;
		background: none;
		border: none;
		border-bottom: 1px solid var(--border);
		border-radius: 0;
		padding: 5px 12px;
	}
	.drop button:hover,
	.drop button.active {
		background: var(--bg-panel-2);
		color: inherit;
	}
	.sym {
		font-weight: 600;
	}
	.nm {
		color: var(--text);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ex {
		font-size: 10px;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 14px;
		padding: 6px 12px;
		background: var(--bg);
	}
</style>
