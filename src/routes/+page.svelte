<script lang="ts">
	import { onMount } from 'svelte';
	import type { Quote } from '$lib/types';
	import { parseCommand } from '$lib/commands/parse';
	import { FUNCTIONS, type PanelId } from '$lib/commands/registry';
	import { clock } from '$lib/client/format';

	import Tape from '$lib/components/Tape.svelte';
	import CommandBar from '$lib/components/CommandBar.svelte';
	import Des from '$lib/components/panels/Des.svelte';
	import Graph from '$lib/components/panels/Graph.svelte';
	import Fa from '$lib/components/panels/Fa.svelte';
	import Comp from '$lib/components/panels/Comp.svelte';
	import Mov from '$lib/components/panels/Mov.svelte';
	import Omon from '$lib/components/panels/Omon.svelte';
	import Port from '$lib/components/panels/Port.svelte';
	import Alrt from '$lib/components/panels/Alrt.svelte';
	import Watch from '$lib/components/panels/Watch.svelte';
	import News from '$lib/components/panels/News.svelte';
	import Ask from '$lib/components/panels/Ask.svelte';
	import Help from '$lib/components/panels/Help.svelte';
	import type { Alert } from '$lib/types';

	let symbol = $state<string>('AAPL');
	let fnId = $state<PanelId>('DES');
	let range = $state<string>('1y');

	let tapeQuotes = $state<Quote[]>([]);
	let now = $state<number>(Date.now());
	let bar = $state<CommandBar>();
	let firedAlerts = $state<Alert[]>([]);

	// ── URL sync (native history — no SvelteKit router calls) ──────────────────
	function syncUrl() {
		if (typeof window === 'undefined') return;
		const p = new URLSearchParams();
		p.set('fn', fnId);
		if (symbol) p.set('s', symbol);
		if (fnId === 'GP') p.set('r', range);
		window.history.replaceState(null, '', `?${p.toString()}`);
	}

	function navigate(sym: string | null, fn: PanelId) {
		if (sym) symbol = sym.toUpperCase();
		fnId = fn;
		syncUrl();
	}

	function run(raw: string) {
		const parsed = parseCommand(raw, symbol);
		if (!parsed.fn) return;
		if (parsed.fn.needsSymbol && !parsed.symbol) return;
		navigate(parsed.symbol, parsed.fn.panel);
	}

	function setRange(r: string) {
		range = r;
		syncUrl();
	}

	async function loadTape() {
		try {
			const r = await fetch('/api/watchlist?quotes=1').then((x) => x.json());
			if (r.quotes?.length) tapeQuotes = r.quotes;
		} catch {
			/* ignore */
		}
	}

	async function checkAlerts() {
		try {
			const r = await fetch('/api/alerts').then((x) => x.json());
			if (r.fired?.length) firedAlerts = [...r.fired, ...firedAlerts].slice(0, 8);
		} catch {
			/* ignore */
		}
	}

	onMount(() => {
		const q = new URLSearchParams(window.location.search);
		if (q.get('s')) symbol = q.get('s')!.toUpperCase();
		const fn = q.get('fn');
		if (fn && FUNCTIONS.some((f) => f.panel === fn)) fnId = fn as PanelId;
		if (q.get('r')) range = q.get('r')!;
		syncUrl();

		loadTape();
		checkAlerts();
		const poll = setInterval(loadTape, 20000);
		const alertPoll = setInterval(checkAlerts, 30000);
		const tick = setInterval(() => (now = Date.now()), 1000);

		const onKey = (e: KeyboardEvent) => {
			const el = e.target as HTMLElement;
			const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName);
			if (e.key === '/' && !typing) {
				e.preventDefault();
				bar?.focus();
			}
		};
		window.addEventListener('keydown', onKey);
		return () => {
			clearInterval(poll);
			clearInterval(alertPoll);
			clearInterval(tick);
			window.removeEventListener('keydown', onKey);
		};
	});
</script>

<svelte:head><title>Tape · {symbol} {fnId}</title></svelte:head>

<div class="terminal">
	<header class="topbar">
		<div class="brand"><span class="logo">▚</span> TAPE</div>
		<div class="meta faint">FREE TERMINAL · YAHOO FEED · {clock(now)}</div>
	</header>

	<Tape quotes={tapeQuotes} onpick={(s) => navigate(s, 'DES')} />

	<CommandBar bind:this={bar} {symbol} onrun={run} />

	{#if firedAlerts.length}
		<div class="alertbanner">
			<span class="bell">🔔</span>
			{#each firedAlerts.slice(0, 3) as a (a.id)}
				<button class="ahit" onclick={() => navigate(a.symbol, 'DES')}>
					<b>{a.symbol}</b> {a.op === 'above' ? 'crossed above' : 'crossed below'} {a.price}
				</button>
			{/each}
			{#if firedAlerts.length > 3}<span class="more">+{firedAlerts.length - 3}</span>{/if}
			<button class="dismiss" onclick={() => (firedAlerts = [])}>dismiss</button>
		</div>
	{/if}

	<main class="panel">
		{#if fnId === 'DES'}
			<Des
				{symbol}
				ongraph={(s) => navigate(s, 'GP')}
				onwatch={async (s) => {
					await fetch('/api/watchlist', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ symbol: s })
					});
					loadTape();
				}}
			/>
		{:else if fnId === 'GP'}
			<Graph {symbol} {range} onrange={setRange} />
		{:else if fnId === 'FA'}
			<Fa {symbol} ongraph={(s) => navigate(s, 'GP')} />
		{:else if fnId === 'COMP'}
			<Comp {symbol} {range} onrange={setRange} onpick={(s) => navigate(s, 'DES')} />
		{:else if fnId === 'MOV'}
			<Mov onpick={(s) => navigate(s, 'DES')} />
		{:else if fnId === 'OMON'}
			<Omon {symbol} />
		{:else if fnId === 'PORT'}
			<Port onpick={(s) => navigate(s, 'DES')} />
		{:else if fnId === 'ALRT'}
			<Alrt {symbol} onpick={(s) => navigate(s, 'DES')} />
		{:else if fnId === 'W'}
			<Watch
				onpick={(s) => navigate(s, 'DES')}
				ongraph={(s) => navigate(s, 'GP')}
				onchange={loadTape}
			/>
		{:else if fnId === 'N'}
			<News {symbol} onpick={(s) => navigate(s, 'DES')} />
		{:else if fnId === 'ASK'}
			<Ask onrun={(s, fn) => navigate(s, fn)} />
		{:else}
			<Help onrun={run} />
		{/if}
	</main>

	<footer class="fkeys">
		{#each FUNCTIONS as f (f.code)}
			<button
				class:active={fnId === f.panel}
				onclick={() => navigate(symbol, f.panel)}
				title={f.desc}
			>
				<b>{f.code}</b> <span class="lbl">{f.label}</span>
			</button>
		{/each}
		<span class="spacer"></span>
		<span class="faint slash">press <kbd>/</kbd> to command</span>
	</footer>
</div>

<style>
	.terminal {
		display: flex;
		flex-direction: column;
		height: 100vh;
		height: 100dvh;
	}
	.topbar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 4px 12px;
		background: #050607;
		border-bottom: 1px solid var(--border);
		font-size: 11px;
	}
	.brand {
		color: var(--amber);
		font-weight: 700;
		letter-spacing: 0.18em;
		display: flex;
		gap: 7px;
		align-items: center;
	}
	.logo {
		font-size: 14px;
	}
	.panel {
		flex: 1;
		min-height: 0;
		background: var(--bg-panel);
		overflow: hidden;
	}
	.alertbanner {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 4px 12px;
		background: rgba(255, 174, 0, 0.12);
		border-bottom: 1px solid var(--amber-dim);
		font-size: 12px;
		flex-wrap: wrap;
	}
	.alertbanner .ahit {
		background: none;
		border: none;
		color: var(--text);
		padding: 0;
	}
	.alertbanner .ahit b {
		color: var(--amber);
	}
	.alertbanner .more {
		color: var(--text-dim);
	}
	.alertbanner .dismiss {
		margin-left: auto;
		font-size: 11px;
	}
	.fkeys {
		display: flex;
		align-items: stretch;
		gap: 1px;
		background: var(--border);
		border-top: 1px solid var(--border);
	}
	.fkeys button {
		border: none;
		border-radius: 0;
		background: var(--bg);
		padding: 5px 12px;
		font-size: 11px;
		display: flex;
		gap: 5px;
		align-items: baseline;
	}
	.fkeys button b {
		color: var(--amber);
	}
	.fkeys button.active {
		background: var(--amber-deep);
	}
	.fkeys button.active b,
	.fkeys button.active .lbl {
		color: var(--amber);
	}
	.fkeys .lbl {
		color: var(--text-dim);
	}
	.spacer {
		flex: 1;
		background: var(--bg);
	}
	.slash {
		background: var(--bg);
		display: flex;
		align-items: center;
		padding: 0 12px;
		font-size: 10px;
	}
	@media (max-width: 640px) {
		.fkeys .lbl {
			display: none;
		}
		.slash {
			display: none;
		}
	}
</style>
