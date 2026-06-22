<script lang="ts">
	import { onMount } from 'svelte';
	import {
		Chart,
		LineController,
		LineElement,
		PointElement,
		LinearScale,
		CategoryScale,
		Filler,
		Tooltip,
		Legend,
		type ChartDataset
	} from 'chart.js';

	Chart.register(
		LineController,
		LineElement,
		PointElement,
		LinearScale,
		CategoryScale,
		Filler,
		Tooltip,
		Legend
	);

	interface Props {
		labels: (string | number)[];
		datasets: ChartDataset<'line'>[];
		height?: number;
		legend?: boolean;
		yMin?: number;
		yMax?: number;
	}

	let { labels, datasets, height = 320, legend = false, yMin, yMax }: Props = $props();

	let canvas: HTMLCanvasElement;
	let chart: Chart | null = null;

	// Pass plain objects to Chart.js — never $state proxies (they break it).
	const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

	function options() {
		return {
			responsive: true,
			maintainAspectRatio: false,
			animation: false as const,
			interaction: { mode: 'index' as const, intersect: false },
			plugins: {
				legend: {
					display: legend,
					labels: { color: '#8a94a0', boxWidth: 10, font: { size: 10, family: 'monospace' } }
				},
				tooltip: {
					backgroundColor: '#0d0f12',
					borderColor: '#2b3340',
					borderWidth: 1,
					titleColor: '#ffae00',
					bodyColor: '#d6dde4',
					titleFont: { family: 'monospace' },
					bodyFont: { family: 'monospace' }
				}
			},
			scales: {
				x: {
					grid: { color: '#15191e' },
					ticks: {
						color: '#5a636e',
						maxRotation: 0,
						autoSkip: true,
						maxTicksLimit: 8,
						font: { size: 10, family: 'monospace' }
					}
				},
				y: {
					position: 'right' as const,
					min: yMin,
					max: yMax,
					grid: { color: '#15191e' },
					ticks: { color: '#5a636e', font: { size: 10, family: 'monospace' } }
				}
			}
		};
	}

	onMount(() => {
		chart = new Chart(canvas, {
			type: 'line',
			data: { labels: plain(labels), datasets: plain(datasets) },
			options: options()
		});
		return () => chart?.destroy();
	});

	$effect(() => {
		// re-read reactive inputs
		const l = labels;
		const d = datasets;
		if (!chart) return;
		chart.data.labels = plain(l);
		chart.data.datasets = plain(d);
		chart.options = options();
		chart.update('none');
	});
</script>

<div style="height:{height}px; position:relative;">
	<canvas bind:this={canvas}></canvas>
</div>
