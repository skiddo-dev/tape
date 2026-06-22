<script lang="ts">
	import type { Quote } from '$lib/types';
	import { pct, price, dirClass } from '$lib/client/format';

	interface Props {
		quotes: Quote[];
		onpick?: (symbol: string) => void;
	}
	let { quotes, onpick }: Props = $props();

	// Duplicate the list so the marquee scroll is seamless.
	const doubled = $derived([...quotes, ...quotes]);
</script>

<div class="tape" role="marquee" aria-label="ticker tape">
	<div class="track" style="--count:{quotes.length}">
		{#each doubled as q, i (q.symbol + '-' + i)}
			<button class="item" onclick={() => onpick?.(q.symbol)} tabindex={i < quotes.length ? 0 : -1}>
				<span class="sym">{q.symbol}</span>
				<span class="px">{price(q.price)}</span>
				<span class={dirClass(q.changePct)}>{pct(q.changePct)}</span>
			</button>
		{/each}
	</div>
</div>

<style>
	.tape {
		overflow: hidden;
		white-space: nowrap;
		background: #050607;
		border-bottom: 1px solid var(--border);
		height: 26px;
		display: flex;
		align-items: center;
	}
	.track {
		display: inline-flex;
		gap: 26px;
		padding-left: 26px;
		animation: scroll calc(var(--count) * 3.2s) linear infinite;
		will-change: transform;
	}
	.tape:hover .track {
		animation-play-state: paused;
	}
	.item {
		display: inline-flex;
		align-items: baseline;
		gap: 7px;
		background: none;
		border: none;
		padding: 0;
		font-size: 12px;
		cursor: pointer;
	}
	.item:hover {
		border: none;
	}
	.sym {
		color: var(--amber);
		font-weight: 600;
	}
	.px {
		color: var(--text);
	}
	@keyframes scroll {
		from {
			transform: translateX(0);
		}
		to {
			transform: translateX(-50%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.track {
			animation: none;
		}
	}
</style>
