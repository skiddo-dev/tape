<script lang="ts">
	import type { PanelId } from '$lib/commands/registry';

	interface Props {
		onrun: (symbol: string, fn: PanelId) => void;
	}
	let { onrun }: Props = $props();

	interface Turn {
		q: string;
		answer: string;
		command: { symbol: string; fn: PanelId } | null;
		source: string;
	}

	let q = $state('');
	let busy = $state(false);
	let turns = $state<Turn[]>([]);

	const SAMPLES = [
		'how is apple doing today?',
		'chart of tesla over 6 months',
		'compare nvidia and microsoft',
		'latest news on bitcoin'
	];

	async function send(text: string) {
		const question = text.trim();
		if (!question || busy) return;
		busy = true;
		q = '';
		try {
			const r = await fetch('/api/ask', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ q: question })
			}).then((x) => x.json());
			turns = [
				{ q: question, answer: r.answer ?? '—', command: r.command ?? null, source: r.source ?? '' },
				...turns
			];
		} catch {
			turns = [{ q: question, answer: 'Request failed.', command: null, source: '' }, ...turns];
		} finally {
			busy = false;
		}
	}
</script>

<div class="ask">
	<div class="head">
		<span class="panel-title">ASK TAPE</span>
		<span class="faint">natural language → resolved against live data (local model, no cloud)</span>
	</div>

	<form
		onsubmit={(e) => {
			e.preventDefault();
			send(q);
		}}
	>
		<input bind:value={q} placeholder="ask about a security…" spellcheck="false" />
		<button type="submit" disabled={busy}>{busy ? '…' : 'Ask'}</button>
	</form>

	{#if turns.length === 0}
		<div class="samples">
			{#each SAMPLES as s (s)}
				<button onclick={() => send(s)}>{s}</button>
			{/each}
		</div>
	{/if}

	<div class="thread">
		{#each turns as t, i (i)}
			<div class="turn">
				<div class="q">» {t.q}</div>
				<pre class="a">{t.answer}</pre>
				<div class="row">
					{#if t.command}
						<button class="go" onclick={() => onrun(t.command!.symbol, t.command!.fn)}>
							Open {t.command.symbol} · {t.command.fn}
						</button>
					{/if}
					<span class="faint src">{t.source === 'model' ? 'local model' : 'offline parser'}</span>
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	.ask {
		height: 100%;
		overflow: auto;
		padding: 14px 18px;
		max-width: 820px;
	}
	.head {
		display: flex;
		gap: 12px;
		align-items: baseline;
		flex-wrap: wrap;
		margin-bottom: 12px;
	}
	form {
		display: flex;
		gap: 8px;
	}
	form input {
		flex: 1;
	}
	.samples {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 14px;
	}
	.samples button {
		font-size: 12px;
	}
	.thread {
		margin-top: 18px;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.turn {
		border-left: 2px solid var(--amber-deep);
		padding-left: 12px;
	}
	.q {
		color: var(--amber);
		font-size: 13px;
	}
	.a {
		margin: 6px 0;
		font-family: var(--font-mono);
		font-size: 13px;
		color: var(--text);
		white-space: pre-wrap;
	}
	.row {
		display: flex;
		gap: 10px;
		align-items: center;
	}
	.go {
		color: #000;
		background: var(--amber);
		border-color: var(--amber);
	}
	.src {
		font-size: 10px;
	}
</style>
