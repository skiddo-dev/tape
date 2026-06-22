// ── Display formatting (terminal-style: tabular, terse) ──────────────────────

export function price(v: number | null | undefined, dp = 2): string {
	if (v == null || !Number.isFinite(v)) return '—';
	return v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

export function signed(v: number | null | undefined, dp = 2): string {
	if (v == null || !Number.isFinite(v)) return '—';
	return `${v >= 0 ? '+' : ''}${price(v, dp)}`;
}

export function pct(v: number | null | undefined, dp = 2): string {
	if (v == null || !Number.isFinite(v)) return '—';
	return `${v >= 0 ? '+' : ''}${v.toFixed(dp)}%`;
}

export function compact(v: number | null | undefined): string {
	if (v == null || !Number.isFinite(v)) return '—';
	const abs = Math.abs(v);
	if (abs >= 1e12) return (v / 1e12).toFixed(2) + 'T';
	if (abs >= 1e9) return (v / 1e9).toFixed(2) + 'B';
	if (abs >= 1e6) return (v / 1e6).toFixed(2) + 'M';
	if (abs >= 1e3) return (v / 1e3).toFixed(2) + 'K';
	return String(v);
}

export function dirClass(v: number | null | undefined): 'up' | 'down' | 'flat' {
	if (v == null || !Number.isFinite(v) || v === 0) return 'flat';
	return v > 0 ? 'up' : 'down';
}

export function timeAgo(ms: number): string {
	const s = Math.floor((Date.now() - ms) / 1000);
	if (s < 60) return `${s}s ago`;
	if (s < 3600) return `${Math.floor(s / 60)}m ago`;
	if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
	return `${Math.floor(s / 86400)}d ago`;
}

export function clock(ms: number): string {
	return new Date(ms).toLocaleTimeString('en-US', { hour12: false });
}
