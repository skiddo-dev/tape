<script lang="ts">
	import type { NewsItem } from '$lib/types';
	import { timeAgo } from '$lib/client/format';

	interface Props {
		symbol: string | null;
		onpick?: (symbol: string) => void;
	}
	let { symbol, onpick }: Props = $props();

	let items = $state<NewsItem[]>([]);
	let loading = $state(true);
	let err = $state('');

	$effect(() => {
		const sym = symbol;
		loading = true;
		err = '';
		let alive = true;
		(async () => {
			try {
				const url = sym ? `/api/news?symbol=${encodeURIComponent(sym)}` : '/api/news';
				const r = await fetch(url).then((x) => x.json());
				if (!alive) return;
				items = r.news ?? [];
				if (r.error) err = r.error;
			} catch {
				if (alive) err = 'Failed to load news';
			} finally {
				if (alive) loading = false;
			}
		})();
		return () => {
			alive = false;
		};
	});
</script>

<div class="news">
	<div class="head">
		<span class="panel-title">{symbol ? `NEWS · ${symbol}` : 'TOP NEWS'}</span>
	</div>
	{#if loading}
		<div class="status">Loading headlines…</div>
	{:else if items.length === 0}
		<div class="status">{err || 'No headlines.'}</div>
	{:else}
		<ul class="feed">
			{#each items as n, i (n.link + i)}
				<li>
					<a href={n.link} target="_blank" rel="noopener noreferrer" class="title">{n.title}</a>
					<div class="meta">
						<span class="amber">{n.publisher}</span>
						<span class="faint">· {timeAgo(n.published)}</span>
						{#each n.tickers.slice(0, 4) as t (t)}
							<button class="tick" onclick={() => onpick?.(t)}>{t}</button>
						{/each}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.news {
		height: 100%;
		overflow: auto;
		padding: 12px 16px;
	}
	.head {
		margin-bottom: 10px;
	}
	.status {
		padding: 40px;
		text-align: center;
		color: var(--text-dim);
	}
	.feed {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.feed li {
		padding: 9px 0;
		border-bottom: 1px solid var(--border);
	}
	.title {
		color: var(--text);
		font-size: 13px;
		line-height: 1.45;
	}
	.title:hover {
		color: var(--amber);
	}
	.meta {
		margin-top: 4px;
		font-size: 11px;
		display: flex;
		gap: 6px;
		align-items: center;
		flex-wrap: wrap;
	}
	.tick {
		font-size: 10px;
		padding: 0 5px;
		color: var(--accent-blue);
	}
</style>
