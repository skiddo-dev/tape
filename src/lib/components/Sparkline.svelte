<script lang="ts">
	interface Props {
		values: number[];
		width?: number;
		height?: number;
		up?: boolean;
	}
	let { values, width = 80, height = 22, up = true }: Props = $props();

	const path = $derived.by(() => {
		const v = values.filter((n) => Number.isFinite(n));
		if (v.length < 2) return '';
		const min = Math.min(...v);
		const max = Math.max(...v);
		const span = max - min || 1;
		const step = width / (v.length - 1);
		return v
			.map((n, i) => {
				const x = i * step;
				const y = height - 2 - ((n - min) / span) * (height - 4);
				return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
			})
			.join(' ');
	});
</script>

<svg {width} {height} viewBox="0 0 {width} {height}" preserveAspectRatio="none" aria-hidden="true">
	<path d={path} fill="none" stroke={up ? 'var(--up)' : 'var(--down)'} stroke-width="1.4" />
</svg>
