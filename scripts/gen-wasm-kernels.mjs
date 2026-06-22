#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// gen-wasm-kernels.mjs — hand-author Tape's WebAssembly analytics kernel.
//
// No Rust / emscripten / wat2wasm: we emit the module's bytes directly with a
// tiny in-file assembler, instantiate it in Node to PROVE every kernel matches
// an f32 JS twin BIT-FOR-BIT, then commit the result as a base64 module the app
// imports (plus a .wasm static asset for inspection).
//
//   node scripts/gen-wasm-kernels.mjs        # build + verify + bench + write
//   npm run gen:wasm
//
// Exports (all over imported linear memory, f32 throughout — these are the loops
// the terminal runs across every series and every watchlist row):
//
//   sma(ptrIn, n, period, ptrOut)          Simple moving average. out[i]=NaN for
//                                          i<period-1 (windowed sum, no drift).
//   ema(ptrIn, n, period, ptrOut)          Exponential MA, alpha=2/(period+1),
//                                          seeded with in[0].
//   rsi(ptrIn, n, period, ptrOut)          Wilder's RSI. out[i]=NaN for i<period.
//   rollingStdev(ptrIn, n, period, ptrOut) Sample stdev (ddof=1) over a window;
//                                          feeds Bollinger bands + volatility.
//   maxDrawdown(ptrIn, n) -> f32           Peak-to-trough drawdown as a fraction.
//
// Double-rounding note: round-to-f32(round-to-f64(op)) == round-to-f32(op) for
// +,-,*,/ and sqrt when operands are f32 (f64 has >= 2p+2 bits), so Math.fround
// on each f64 step reproduces wasm's f32 result exactly.
// ─────────────────────────────────────────────────────────────────────────────
import { writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const OUT_WASM = join(ROOT, 'static', 'kernels', 'tape-kernels.wasm');
const OUT_BYTES = join(ROOT, 'src', 'lib', 'wasm', 'kernel-bytes.ts');
const OUT_VERSION = join(ROOT, 'src', 'lib', 'wasm', 'kernel-version.ts');

// ── tiny binary helpers ──────────────────────────────────────────────────────
const uleb = (n) => {
	const out = [];
	do {
		let b = n & 0x7f;
		n >>>= 7;
		if (n) b |= 0x80;
		out.push(b);
	} while (n);
	return out;
};
const sleb = (n) => {
	const out = [];
	let more = true;
	while (more) {
		let b = n & 0x7f;
		n >>= 7;
		if ((n === 0 && (b & 0x40) === 0) || (n === -1 && (b & 0x40) !== 0)) more = false;
		else b |= 0x80;
		out.push(b);
	}
	return out;
};
const f32bytes = (x) => {
	const dv = new DataView(new ArrayBuffer(4));
	dv.setFloat32(0, x, true);
	return [...new Uint8Array(dv.buffer)];
};
const str = (s) => {
	const b = [...Buffer.from(s, 'utf8')];
	return [...uleb(b.length), ...b];
};
const section = (id, payload) => [id, ...uleb(payload.length), ...payload];
const vec = (items) => [...uleb(items.length), ...items.flat()];

const I32 = 0x7f;
const F32 = 0x7d;

const OP = {
	block: 0x02, loop: 0x03, if: 0x04, else: 0x05, end: 0x0b, br: 0x0c, br_if: 0x0d,
	call: 0x10, select: 0x1b,
	localGet: 0x20, localSet: 0x21, localTee: 0x22,
	i32Const: 0x41, f32Const: 0x43,
	f32Load: 0x2a, f32Store: 0x38,
	i32Add: 0x6a, i32Sub: 0x6b, i32Mul: 0x6c, i32Shl: 0x74,
	i32Eq: 0x46, i32LtS: 0x48, i32GtS: 0x4a, i32GeS: 0x4e, i32LeS: 0x4c,
	f32Eq: 0x5b, f32Lt: 0x5d, f32Gt: 0x5e,
	f32Abs: 0x8b, f32Sqrt: 0x91, f32Add: 0x92, f32Sub: 0x93, f32Mul: 0x94, f32Div: 0x95,
	f32Min: 0x96, f32Max: 0x97,
	f32ConvertI32S: 0xb2,
	EMPTY: 0x40
};

function emitter() {
	const B = [];
	const e = {
		B,
		get: (i) => B.push(OP.localGet, ...uleb(i)),
		set: (i) => B.push(OP.localSet, ...uleb(i)),
		tee: (i) => B.push(OP.localTee, ...uleb(i)),
		ic: (n) => B.push(OP.i32Const, ...sleb(n)),
		fc: (x) => B.push(OP.f32Const, ...f32bytes(x)),
		op: (...c) => B.push(...c)
	};
	// load f32 at base[index + offsetElems]
	e.loadAt = (ptr, idx, offsetElems = 0) => {
		e.get(ptr);
		e.get(idx);
		if (offsetElems) {
			e.ic(offsetElems);
			e.op(OP.i32Add);
		}
		e.ic(2);
		e.op(OP.i32Shl);
		e.op(OP.i32Add);
		e.op(OP.f32Load, 2, 0);
	};
	// store: address first, then run valueFn() to push the f32, then f32.store
	e.storeAt = (ptr, idx, valueFn) => {
		e.get(ptr);
		e.get(idx);
		e.ic(2);
		e.op(OP.i32Shl);
		e.op(OP.i32Add);
		valueFn();
		e.op(OP.f32Store, 2, 0);
	};
	// counted up-loop: idx must be pre-set; runs while idx < limit
	e.countLoop = (idx, limit, body) => {
		e.op(OP.block, OP.EMPTY);
		e.op(OP.loop, OP.EMPTY);
		e.get(idx);
		e.get(limit);
		e.op(OP.i32GeS);
		e.op(OP.br_if, 1);
		body();
		e.get(idx);
		e.ic(1);
		e.op(OP.i32Add);
		e.set(idx);
		e.op(OP.br, 0);
		e.op(OP.end);
		e.op(OP.end);
	};
	return e;
}

const NAN32 = NaN;

// helper: local declarations grouped by type (all i32 locals first, then f32).
function declsFor(i32count, f32count) {
	const d = [];
	if (i32count) d.push([...uleb(i32count), I32]);
	if (f32count) d.push([...uleb(f32count), F32]);
	return d;
}

// ─────────────────────────────────────────────────────────────────────────────
// Every kernel is assembled here. Params come first in the local index space,
// then i32 locals, then f32 locals (matching declsFor's order). A "Z" local
// holds a constant 0 for index-0 memory access.
function buildAll() {
	const funcs = [];

	// helper to finish a function: returns { typeIdx, code }
	const finish = (typeIdx, i32count, f32count, e) => {
		e.op(OP.end);
		const localvec = vec(declsFor(i32count, f32count));
		const code = [...localvec, ...e.B];
		funcs.push({ typeIdx, code });
	};

	// ── sma : params(4 i32) + locals i32[i,j,start,jend]=4, f32[sum]=1 ──
	{
		const P = { in: 0, n: 1, period: 2, out: 3 };
		const Z = 4, i = 5, j = 6, start = 7, jend = 8; // i32 locals (Z=const-zero index holder)
		const sum = 9; // f32
		const e = emitter();
		e.ic(0); e.set(Z); // Z stays 0, used where we need index 0
		e.ic(0); e.set(i);
		e.countLoop(i, P.n, () => {
			e.get(i); e.get(P.period); e.ic(1); e.op(OP.i32Sub); e.op(OP.i32LtS);
			e.op(OP.if, OP.EMPTY);
			e.storeAt(P.out, i, () => e.fc(NAN32));
			e.op(OP.else);
			e.get(i); e.get(P.period); e.op(OP.i32Sub); e.ic(1); e.op(OP.i32Add); e.set(start);
			e.get(i); e.ic(1); e.op(OP.i32Add); e.set(jend);
			e.fc(0); e.set(sum);
			e.get(start); e.set(j);
			e.countLoop(j, jend, () => {
				e.get(sum); e.loadAt(P.in, j); e.op(OP.f32Add); e.set(sum);
			});
			e.storeAt(P.out, i, () => {
				e.get(sum); e.get(P.period); e.op(OP.f32ConvertI32S); e.op(OP.f32Div);
			});
			e.op(OP.end);
		});
		finish(0, 5 /*i32: Z,i,j,start,jend*/, 1 /*f32: sum*/, e);
	}

	// ── ema : locals i32[i,zero]=2, f32[alpha,oneMinus,prev,cur]=4 ──
	{
		const P = { in: 0, n: 1, period: 2, out: 3 };
		const i = 4, Z = 5; // i32
		const alpha = 6, oneMinus = 7, prev = 8, cur = 9; // f32
		const e = emitter();
		e.ic(0); e.set(Z);
		e.fc(2);
		e.get(P.period); e.ic(1); e.op(OP.i32Add); e.op(OP.f32ConvertI32S);
		e.op(OP.f32Div); e.set(alpha);
		e.fc(1); e.get(alpha); e.op(OP.f32Sub); e.set(oneMinus);
		// if (n > 0)
		e.ic(0); e.get(P.n); e.op(OP.i32LtS);
		e.op(OP.if, OP.EMPTY);
		// prev = in[0]; out[0] = prev
		e.loadAt(P.in, Z); e.set(prev);
		e.storeAt(P.out, Z, () => e.get(prev));
		// for i in [1,n): cur = in[i]*alpha + prev*oneMinus ; out[i]=cur ; prev=cur
		e.ic(1); e.set(i);
		e.countLoop(i, P.n, () => {
			e.loadAt(P.in, i); e.get(alpha); e.op(OP.f32Mul);
			e.get(prev); e.get(oneMinus); e.op(OP.f32Mul);
			e.op(OP.f32Add); e.set(cur);
			e.storeAt(P.out, i, () => e.get(cur));
			e.get(cur); e.set(prev);
		});
		e.op(OP.end);
		finish(0, 2 /*i,Z*/, 4 /*alpha,oneMinus,prev,cur*/, e);
	}

	// ── rsi (Wilder) : i32[i,Z]=2, f32[ag,al,diff,gain,loss,pf,pm1,neg]=8 ──
	{
		const P = { in: 0, n: 1, period: 2, out: 3 };
		const i = 4, Z = 5;
		const ag = 6, al = 7, diff = 8, gain = 9, loss = 10, pf = 11, pm1 = 12, neg = 13;
		const e = emitter();
		e.ic(0); e.set(Z);
		// not enough data (n <= period): fill all NaN, done
		e.get(P.n); e.get(P.period); e.op(OP.i32LeS);
		e.op(OP.if, OP.EMPTY);
		e.ic(0); e.set(i);
		e.countLoop(i, P.n, () => e.storeAt(P.out, i, () => e.fc(NAN32)));
		e.op(OP.else);
		// pf = (f32)period ; pm1 = pf - 1
		e.get(P.period); e.op(OP.f32ConvertI32S); e.set(pf);
		e.get(pf); e.fc(1); e.op(OP.f32Sub); e.set(pm1);
		// seed sums over i in [1, period+1)
		e.fc(0); e.set(ag);
		e.fc(0); e.set(al);
		e.ic(1); e.set(i);
		// limit = period+1 — reuse no extra local: compute into Z? need a local. Use jend via diff? Use a temp i32:
		// We'll just compare i <= period inside loop via a manual loop.
		e.op(OP.block, OP.EMPTY);
		e.op(OP.loop, OP.EMPTY);
		e.get(i); e.get(P.period); e.op(OP.i32GtS); e.op(OP.br_if, 1); // i > period → stop
		// diff = in[i]-in[i-1]
		e.loadAt(P.in, i); e.loadAt(P.in, i, -1); e.op(OP.f32Sub); e.set(diff);
		// gain = diff>0 ? diff : 0
		e.get(diff); e.fc(0); e.get(diff); e.fc(0); e.op(OP.f32Gt); e.op(OP.select); e.set(gain);
		// neg = 0-diff ; loss = diff<0 ? neg : 0
		e.fc(0); e.get(diff); e.op(OP.f32Sub); e.set(neg);
		e.get(neg); e.fc(0); e.get(diff); e.fc(0); e.op(OP.f32Lt); e.op(OP.select); e.set(loss);
		e.get(ag); e.get(gain); e.op(OP.f32Add); e.set(ag);
		e.get(al); e.get(loss); e.op(OP.f32Add); e.set(al);
		e.get(i); e.ic(1); e.op(OP.i32Add); e.set(i);
		e.op(OP.br, 0);
		e.op(OP.end); e.op(OP.end);
		// ag/=pf ; al/=pf
		e.get(ag); e.get(pf); e.op(OP.f32Div); e.set(ag);
		e.get(al); e.get(pf); e.op(OP.f32Div); e.set(al);
		// out[0..period-1] = NaN
		e.ic(0); e.set(i);
		e.countLoop(i, P.period, () => e.storeAt(P.out, i, () => e.fc(NAN32)));
		// out[period] = 100 - 100/(1 + ag/al)
		e.storeAt(P.out, P.period, () => {
			e.fc(100);
			e.fc(100);
			e.fc(1); e.get(ag); e.get(al); e.op(OP.f32Div); e.op(OP.f32Add);
			e.op(OP.f32Div);
			e.op(OP.f32Sub);
		});
		// Wilder smoothing for i in [period+1, n)
		e.get(P.period); e.ic(1); e.op(OP.i32Add); e.set(i);
		e.countLoop(i, P.n, () => {
			e.loadAt(P.in, i); e.loadAt(P.in, i, -1); e.op(OP.f32Sub); e.set(diff);
			e.get(diff); e.fc(0); e.get(diff); e.fc(0); e.op(OP.f32Gt); e.op(OP.select); e.set(gain);
			e.fc(0); e.get(diff); e.op(OP.f32Sub); e.set(neg);
			e.get(neg); e.fc(0); e.get(diff); e.fc(0); e.op(OP.f32Lt); e.op(OP.select); e.set(loss);
			// ag = (ag*pm1 + gain)/pf
			e.get(ag); e.get(pm1); e.op(OP.f32Mul); e.get(gain); e.op(OP.f32Add); e.get(pf); e.op(OP.f32Div); e.set(ag);
			e.get(al); e.get(pm1); e.op(OP.f32Mul); e.get(loss); e.op(OP.f32Add); e.get(pf); e.op(OP.f32Div); e.set(al);
			e.storeAt(P.out, i, () => {
				e.fc(100);
				e.fc(100);
				e.fc(1); e.get(ag); e.get(al); e.op(OP.f32Div); e.op(OP.f32Add);
				e.op(OP.f32Div);
				e.op(OP.f32Sub);
			});
		});
		e.op(OP.end); // end of else
		finish(0, 2 /*i,Z*/, 8 /*ag,al,diff,gain,loss,pf,pm1,neg*/, e);
	}

	// ── rollingStdev : i32[i,j,start,jend,Z]=5, f32[sum,mean,sq,dev,pf,pm1]=6 ──
	{
		const P = { in: 0, n: 1, period: 2, out: 3 };
		const i = 4, j = 5, start = 6, jend = 7, Z = 8;
		const sum = 9, mean = 10, sq = 11, dev = 12, pf = 13, pm1 = 14;
		const e = emitter();
		e.ic(0); e.set(Z);
		e.get(P.period); e.op(OP.f32ConvertI32S); e.set(pf);
		e.get(pf); e.fc(1); e.op(OP.f32Sub); e.set(pm1);
		e.ic(0); e.set(i);
		e.countLoop(i, P.n, () => {
			e.get(i); e.get(P.period); e.ic(1); e.op(OP.i32Sub); e.op(OP.i32LtS);
			e.op(OP.if, OP.EMPTY);
			e.storeAt(P.out, i, () => e.fc(NAN32));
			e.op(OP.else);
			e.get(i); e.get(P.period); e.op(OP.i32Sub); e.ic(1); e.op(OP.i32Add); e.set(start);
			e.get(i); e.ic(1); e.op(OP.i32Add); e.set(jend);
			e.fc(0); e.set(sum);
			e.get(start); e.set(j);
			e.countLoop(j, jend, () => { e.get(sum); e.loadAt(P.in, j); e.op(OP.f32Add); e.set(sum); });
			e.get(sum); e.get(pf); e.op(OP.f32Div); e.set(mean);
			e.fc(0); e.set(sq);
			e.get(start); e.set(j);
			e.countLoop(j, jend, () => {
				e.loadAt(P.in, j); e.get(mean); e.op(OP.f32Sub); e.set(dev);
				e.get(sq); e.get(dev); e.get(dev); e.op(OP.f32Mul); e.op(OP.f32Add); e.set(sq);
			});
			e.storeAt(P.out, i, () => {
				e.get(sq); e.get(pm1); e.op(OP.f32Div); e.op(OP.f32Sqrt);
			});
			e.op(OP.end);
		});
		finish(0, 5 /*i,j,start,jend,Z*/, 6 /*sum,mean,sq,dev,pf,pm1*/, e);
	}

	// ── maxDrawdown(ptrIn=0,n=1) -> f32 : i32[i,Z]=2, f32[peak,dd,maxdd,x]=4 ──
	{
		const P = { in: 0, n: 1 };
		const i = 2, Z = 3;
		const peak = 4, dd = 5, maxdd = 6, x = 7;
		const e = emitter();
		e.ic(0); e.set(Z);
		e.fc(0); e.set(maxdd);
		e.loadAt(P.in, Z); e.set(peak);
		e.ic(1); e.set(i);
		e.countLoop(i, P.n, () => {
			e.loadAt(P.in, i); e.set(x);
			e.get(peak); e.get(x); e.op(OP.f32Max); e.set(peak);
			e.get(peak); e.get(x); e.op(OP.f32Sub); e.get(peak); e.op(OP.f32Div); e.set(dd);
			e.get(maxdd); e.get(dd); e.op(OP.f32Max); e.set(maxdd);
		});
		e.get(maxdd); // result
		finish(1, 2 /*i,Z*/, 4 /*peak,dd,maxdd,x*/, e);
	}

	return funcs;
}

// ── assemble module ──────────────────────────────────────────────────────────
function assemble(funcs) {
	const types = [
		[0x60, ...vec([I32, I32, I32, I32].map((t) => [t])), ...vec([])], // t0 ()->()
		[0x60, ...vec([I32, I32].map((t) => [t])), ...vec([[F32]])] // t1 ->f32
	];
	const typesec = section(1, vec(types));

	const importsec = section(
		2,
		vec([[...str('env'), ...str('mem'), 0x02, 0x00, ...uleb(2)]]) // memory, min 2 pages
	);

	const funcsec = section(3, vec(funcs.map((f) => uleb(f.typeIdx))));

	const names = ['sma', 'ema', 'rsi', 'rollingStdev', 'maxDrawdown'];
	const exportsec = section(
		7,
		vec(funcs.map((f, idx) => [...str(names[idx]), 0x00, ...uleb(idx)]))
	);

	const codesec = section(
		10,
		vec(funcs.map((f) => [...uleb(f.code.length), ...f.code]))
	);

	return Uint8Array.from([
		0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
		...typesec,
		...importsec,
		...funcsec,
		...exportsec,
		...codesec
	]);
}

// ── JS twins (f32-exact via Math.fround) ─────────────────────────────────────
const f = Math.fround;

function jsSma(arr, period, out) {
	const n = arr.length;
	for (let i = 0; i < n; i++) {
		if (i < period - 1) { out[i] = NaN; continue; }
		let sum = f(0);
		for (let j = i - period + 1; j <= i; j++) sum = f(sum + arr[j]);
		out[i] = f(sum / period);
	}
}
function jsEma(arr, period, out) {
	const n = arr.length;
	const alpha = f(2 / f(period + 1));
	const oneMinus = f(1 - alpha);
	if (n <= 0) return;
	let prev = arr[0];
	out[0] = prev;
	for (let i = 1; i < n; i++) {
		const cur = f(f(arr[i] * alpha) + f(prev * oneMinus));
		out[i] = cur;
		prev = cur;
	}
}
function jsRsi(arr, period, out) {
	const n = arr.length;
	if (n <= period) { for (let i = 0; i < n; i++) out[i] = NaN; return; }
	const pf = f(period), pm1 = f(pf - 1);
	let ag = f(0), al = f(0);
	for (let i = 1; i <= period; i++) {
		const diff = f(arr[i] - arr[i - 1]);
		const gain = diff > 0 ? diff : f(0);
		const neg = f(0 - diff);
		const loss = diff < 0 ? neg : f(0);
		ag = f(ag + gain);
		al = f(al + loss);
	}
	ag = f(ag / pf); al = f(al / pf);
	for (let i = 0; i < period; i++) out[i] = NaN;
	out[period] = f(f(100) - f(f(100) / f(f(1) + f(ag / al))));
	for (let i = period + 1; i < n; i++) {
		const diff = f(arr[i] - arr[i - 1]);
		const gain = diff > 0 ? diff : f(0);
		const neg = f(0 - diff);
		const loss = diff < 0 ? neg : f(0);
		ag = f(f(f(ag * pm1) + gain) / pf);
		al = f(f(f(al * pm1) + loss) / pf);
		out[i] = f(f(100) - f(f(100) / f(f(1) + f(ag / al))));
	}
}
function jsRollingStdev(arr, period, out) {
	const n = arr.length;
	const pf = f(period), pm1 = f(pf - 1);
	for (let i = 0; i < n; i++) {
		if (i < period - 1) { out[i] = NaN; continue; }
		let sum = f(0);
		for (let j = i - period + 1; j <= i; j++) sum = f(sum + arr[j]);
		const mean = f(sum / pf);
		let sq = f(0);
		for (let j = i - period + 1; j <= i; j++) {
			const dev = f(arr[j] - mean);
			sq = f(sq + f(dev * dev));
		}
		out[i] = f(Math.sqrt(f(sq / pm1)));
	}
}
function jsMaxDrawdown(arr) {
	const n = arr.length;
	if (n <= 0) return f(0);
	let peak = arr[0], maxdd = f(0);
	for (let i = 1; i < n; i++) {
		const x = arr[i];
		peak = f(Math.max(peak, x));
		const dd = f(f(peak - x) / peak);
		maxdd = f(Math.max(maxdd, dd));
	}
	return maxdd;
}

// ── verify bit-exact + bench ─────────────────────────────────────────────────
function bitsEqual(a, b) {
	if (a.length !== b.length) return false;
	const ua = new Uint32Array(a.buffer, a.byteOffset, a.length);
	const ub = new Uint32Array(b.buffer, b.byteOffset, b.length);
	for (let i = 0; i < ua.length; i++) if (ua[i] !== ub[i]) return false;
	return true;
}

function makeSeries(seed, n) {
	let a = seed >>> 0;
	const rnd = () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const out = new Float32Array(n);
	let p = 100;
	for (let i = 0; i < n; i++) {
		p = Math.max(1, p * (1 + (rnd() - 0.5) * 0.04));
		out[i] = Math.fround(p);
	}
	return out;
}

async function main() {
	const funcs = buildAll();
	const bytes = assemble(funcs);

	const mem = new WebAssembly.Memory({ initial: 64 }); // 4 MB
	const { instance } = await WebAssembly.instantiate(bytes, { env: { mem } });
	const ex = instance.exports;
	const f32mem = () => new Float32Array(mem.buffer);

	const cases = [
		{ n: 1, period: 14 },
		{ n: 5, period: 14 },
		{ n: 14, period: 14 },
		{ n: 15, period: 14 },
		{ n: 60, period: 20 },
		{ n: 250, period: 50 },
		{ n: 1000, period: 200 }
	];

	let checks = 0;
	for (const { n, period } of cases) {
		for (let s = 1; s <= 3; s++) {
			const arr = makeSeries(s * 7919 + n, n);
			const inPtr = 0;
			const outPtr = n; // elements
			const m = f32mem();
			m.set(arr, inPtr);

			// sma
			ex.sma(inPtr * 4, n, period, outPtr * 4);
			let wasmOut = f32mem().slice(outPtr, outPtr + n);
			let jsOut = new Float32Array(n);
			jsSma(arr, period, jsOut);
			assert(bitsEqual(wasmOut, jsOut), `sma n=${n} p=${period} s=${s}`); checks++;

			// ema
			f32mem().set(arr, inPtr);
			ex.ema(inPtr * 4, n, period, outPtr * 4);
			wasmOut = f32mem().slice(outPtr, outPtr + n);
			jsOut = new Float32Array(n);
			jsEma(arr, period, jsOut);
			assert(bitsEqual(wasmOut, jsOut), `ema n=${n} p=${period} s=${s}`); checks++;

			// rsi
			f32mem().set(arr, inPtr);
			ex.rsi(inPtr * 4, n, period, outPtr * 4);
			wasmOut = f32mem().slice(outPtr, outPtr + n);
			jsOut = new Float32Array(n);
			jsRsi(arr, period, jsOut);
			assert(bitsEqual(wasmOut, jsOut), `rsi n=${n} p=${period} s=${s}`); checks++;

			// rollingStdev
			f32mem().set(arr, inPtr);
			ex.rollingStdev(inPtr * 4, n, period, outPtr * 4);
			wasmOut = f32mem().slice(outPtr, outPtr + n);
			jsOut = new Float32Array(n);
			jsRollingStdev(arr, period, jsOut);
			assert(bitsEqual(wasmOut, jsOut), `rollingStdev n=${n} p=${period} s=${s}`); checks++;

			// maxDrawdown
			f32mem().set(arr, inPtr);
			const w = ex.maxDrawdown(inPtr * 4, n);
			const j = jsMaxDrawdown(arr);
			assert(Object.is(Math.fround(w), Math.fround(j)), `maxDrawdown n=${n} s=${s}`); checks++;
		}
	}
	console.log(`✓ ${checks} bit-exact checks across ${cases.length} sizes × 3 seeds`);

	// ── honest benchmark: indicators across a big watchlist (many series) ──
	bench(ex, f32mem, mem);

	// ── write artifacts ──
	mkdirSync(dirname(OUT_WASM), { recursive: true });
	writeFileSync(OUT_WASM, bytes);
	const b64 = Buffer.from(bytes).toString('base64');
	const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
	mkdirSync(dirname(OUT_BYTES), { recursive: true });
	writeFileSync(
		OUT_BYTES,
		`// AUTO-GENERATED by scripts/gen-wasm-kernels.mjs — do not edit.\n` +
			`// ${bytes.length} bytes · sha256:${hash}\n` +
			`export const KERNEL_BASE64 = '${b64}';\n`
	);
	writeFileSync(
		OUT_VERSION,
		`// AUTO-GENERATED by scripts/gen-wasm-kernels.mjs — do not edit.\n` +
			`export const KERNEL_VERSION = '${hash}';\n` +
			`export const KERNEL_BYTES = ${bytes.length};\n`
	);
	console.log(`✓ wrote ${OUT_WASM} (${bytes.length} B, sha256:${hash})`);
	console.log(`✓ wrote ${OUT_BYTES} + kernel-version.ts`);
}

function bench(ex, f32mem, mem) {
	const N = 2000; // bars per series (≈ 8y daily)
	const SERIES = 500; // a fat watchlist / screen
	const period = 50;
	const arrs = Array.from({ length: SERIES }, (_, s) => makeSeries(s + 1, N));

	// JS twin total
	const jsOut = new Float32Array(N);
	let t0 = performance.now();
	for (const a of arrs) { jsSma(a, period, jsOut); jsRsi(a, period, jsOut); jsRollingStdev(a, period, jsOut); }
	const tJs = performance.now() - t0;

	// WASM total
	const inPtr = 0, outPtr = N;
	t0 = performance.now();
	for (const a of arrs) {
		f32mem().set(a, inPtr);
		ex.sma(inPtr * 4, N, period, outPtr * 4);
		ex.rsi(inPtr * 4, N, period, outPtr * 4);
		ex.rollingStdev(inPtr * 4, N, period, outPtr * 4);
	}
	const tWasm = performance.now() - t0;

	console.log(
		`▸ bench (sma+rsi+stdev over ${SERIES}×${N}): ` +
			`JS ${tJs.toFixed(0)}ms · WASM ${tWasm.toFixed(0)}ms · ${(tJs / tWasm).toFixed(2)}× ` +
			`(incl. JS→wasm memory copy each series)`
	);
}

function assert(cond, msg) {
	if (!cond) {
		console.error(`✗ MISMATCH: ${msg}`);
		process.exit(1);
	}
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
