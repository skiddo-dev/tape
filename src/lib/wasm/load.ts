// ── WASM kernel loader ───────────────────────────────────────────────────────
// Instantiates the hand-authored analytics module (see scripts/gen-wasm-kernels.mjs)
// against a JS-owned, growable linear memory. All math is f32 and bit-identical
// to the JS twins, so callers can trust the numbers either way.
import { KERNEL_BASE64 } from './kernel-bytes';

type WindowFn = (ptrIn: number, n: number, period: number, ptrOut: number) => void;
type ScalarFn = (ptrIn: number, n: number) => number;

interface Kernel {
	sma: WindowFn;
	ema: WindowFn;
	rsi: WindowFn;
	rollingStdev: WindowFn;
	maxDrawdown: ScalarFn;
	mem: WebAssembly.Memory;
}

const PAGE = 65536;
let _kernel: Promise<Kernel> | null = null;

function decode(b64: string): Uint8Array {
	if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
	const bin = atob(b64);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

async function init(): Promise<Kernel> {
	const mem = new WebAssembly.Memory({ initial: 4 });
	const result = (await WebAssembly.instantiate(decode(KERNEL_BASE64), {
		env: { mem }
	})) as unknown as WebAssembly.WebAssemblyInstantiatedSource;
	const ex = result.instance.exports as unknown as Record<string, WindowFn | ScalarFn>;
	return {
		sma: ex.sma as WindowFn,
		ema: ex.ema as WindowFn,
		rsi: ex.rsi as WindowFn,
		rollingStdev: ex.rollingStdev as WindowFn,
		maxDrawdown: ex.maxDrawdown as ScalarFn,
		mem
	};
}

export function getKernel(): Promise<Kernel> {
	return (_kernel ??= init());
}

/** Ensure linear memory holds at least `floats` f32 values. */
function ensure(mem: WebAssembly.Memory, floats: number): void {
	const needBytes = floats * 4;
	const have = mem.buffer.byteLength;
	if (needBytes > have) mem.grow(Math.ceil((needBytes - have) / PAGE));
}

/** Run a windowed kernel (sma/ema/rsi/rollingStdev) over a series. */
export async function windowed(
	which: 'sma' | 'ema' | 'rsi' | 'rollingStdev',
	series: ArrayLike<number>,
	period: number
): Promise<Float32Array> {
	const k = await getKernel();
	const n = series.length;
	if (n === 0) return new Float32Array(0);
	ensure(k.mem, n * 2);
	const view = new Float32Array(k.mem.buffer);
	view.set(series as ArrayLike<number>, 0);
	k[which](0, n, period, n * 4);
	return new Float32Array(k.mem.buffer, n * 4, n).slice();
}

/** Peak-to-trough drawdown of a series, as a fraction (0..1). */
export async function maxDrawdown(series: ArrayLike<number>): Promise<number> {
	const k = await getKernel();
	const n = series.length;
	if (n === 0) return 0;
	ensure(k.mem, n);
	const view = new Float32Array(k.mem.buffer);
	view.set(series as ArrayLike<number>, 0);
	return k.maxDrawdown(0, n);
}
