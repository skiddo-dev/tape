// ── SQLite store (node:sqlite, a Node 22+/24+ builtin — no native build) ──────
// Backs three things: a TTL cache for market data (so we hammer Yahoo gently and
// stay responsive) and the user's persisted watchlists.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { env } from '$env/dynamic/private';
import type { Alert, Position } from '$lib/types';

let _db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
	if (_db) return _db;
	const path = env.DATABASE_PATH || './data/tape.db';
	if (path !== ':memory:') {
		try {
			mkdirSync(dirname(path), { recursive: true });
		} catch {
			// directory already exists — fine
		}
	}
	const db = new DatabaseSync(path);
	db.exec('PRAGMA journal_mode = WAL;');
	db.exec('PRAGMA busy_timeout = 4000;');
	migrate(db);
	_db = db;
	return db;
}

function migrate(db: DatabaseSync): void {
	db.exec(`
		CREATE TABLE IF NOT EXISTS cache (
			k        TEXT PRIMARY KEY,
			v        TEXT NOT NULL,
			fetched  INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS watchlist (
			name     TEXT NOT NULL,
			symbol   TEXT NOT NULL,
			rank     INTEGER NOT NULL DEFAULT 0,
			added    INTEGER NOT NULL,
			PRIMARY KEY (name, symbol)
		);

		CREATE TABLE IF NOT EXISTS position (
			symbol   TEXT PRIMARY KEY,
			qty      REAL NOT NULL,
			cost     REAL NOT NULL,
			added    INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS alert (
			id        INTEGER PRIMARY KEY AUTOINCREMENT,
			symbol    TEXT NOT NULL,
			op        TEXT NOT NULL,
			price     REAL NOT NULL,
			created   INTEGER NOT NULL,
			triggered INTEGER
		);
	`);

	// Seed a starter watchlist once, so a fresh terminal isn't empty.
	const row = db.prepare('SELECT COUNT(*) AS n FROM watchlist').get() as { n: number };
	if (row.n === 0) {
		const ins = db.prepare(
			'INSERT INTO watchlist (name, symbol, rank, added) VALUES (?, ?, ?, ?)'
		);
		const now = Date.now();
		const seed = ['AAPL', 'MSFT', 'NVDA', 'SPY', 'BTC-USD', '^GSPC'];
		seed.forEach((s, i) => ins.run('default', s, i, now));
	}
}

// ── cache helpers ────────────────────────────────────────────────────────────
/** Returns the cached value plus whether it is older than `ttlSec`. */
export function cacheGet<T>(key: string, ttlSec: number): { value: T; stale: boolean } | null {
	const db = getDb();
	const row = db.prepare('SELECT v, fetched FROM cache WHERE k = ?').get(key) as
		| { v: string; fetched: number }
		| undefined;
	if (!row) return null;
	const age = (Date.now() - row.fetched) / 1000;
	try {
		return { value: JSON.parse(row.v) as T, stale: age > ttlSec };
	} catch {
		return null;
	}
}

export function cacheSet(key: string, value: unknown): void {
	const db = getDb();
	db.prepare('INSERT OR REPLACE INTO cache (k, v, fetched) VALUES (?, ?, ?)').run(
		key,
		JSON.stringify(value),
		Date.now()
	);
}

// ── watchlist helpers ────────────────────────────────────────────────────────
export function getWatchlist(name = 'default'): string[] {
	const db = getDb();
	const rows = db
		.prepare('SELECT symbol FROM watchlist WHERE name = ? ORDER BY rank, added')
		.all(name) as { symbol: string }[];
	return rows.map((r) => r.symbol);
}

export function addToWatchlist(symbol: string, name = 'default'): void {
	const db = getDb();
	const max = db
		.prepare('SELECT COALESCE(MAX(rank), -1) AS m FROM watchlist WHERE name = ?')
		.get(name) as { m: number };
	db.prepare(
		'INSERT OR IGNORE INTO watchlist (name, symbol, rank, added) VALUES (?, ?, ?, ?)'
	).run(name, symbol.toUpperCase(), max.m + 1, Date.now());
}

export function removeFromWatchlist(symbol: string, name = 'default'): void {
	const db = getDb();
	db.prepare('DELETE FROM watchlist WHERE name = ? AND symbol = ?').run(
		name,
		symbol.toUpperCase()
	);
}

// ── portfolio positions ──────────────────────────────────────────────────────
export function getPositions(): Position[] {
	const db = getDb();
	return db
		.prepare('SELECT symbol, qty, cost, added FROM position ORDER BY added')
		.all() as unknown as Position[];
}

/** Upsert a position. If it exists, blend into a weighted-average cost. */
export function upsertPosition(symbol: string, qty: number, cost: number): void {
	const db = getDb();
	const sym = symbol.toUpperCase();
	const existing = db.prepare('SELECT qty, cost FROM position WHERE symbol = ?').get(sym) as
		| { qty: number; cost: number }
		| undefined;
	if (existing && existing.qty + qty !== 0) {
		const totalQty = existing.qty + qty;
		const blended = (existing.qty * existing.cost + qty * cost) / totalQty;
		db.prepare('UPDATE position SET qty = ?, cost = ? WHERE symbol = ?').run(totalQty, blended, sym);
	} else {
		db.prepare(
			'INSERT OR REPLACE INTO position (symbol, qty, cost, added) VALUES (?, ?, ?, ?)'
		).run(sym, qty, cost, Date.now());
	}
}

export function removePosition(symbol: string): void {
	getDb().prepare('DELETE FROM position WHERE symbol = ?').run(symbol.toUpperCase());
}

// ── price alerts ─────────────────────────────────────────────────────────────
export function getAlerts(): Alert[] {
	return getDb()
		.prepare('SELECT id, symbol, op, price, created, triggered FROM alert ORDER BY created DESC')
		.all() as unknown as Alert[];
}

export function addAlert(symbol: string, op: 'above' | 'below', price: number): void {
	getDb()
		.prepare('INSERT INTO alert (symbol, op, price, created, triggered) VALUES (?, ?, ?, ?, NULL)')
		.run(symbol.toUpperCase(), op, price, Date.now());
}

export function removeAlert(id: number): void {
	getDb().prepare('DELETE FROM alert WHERE id = ?').run(id);
}

export function markAlertTriggered(id: number, when: number): void {
	getDb().prepare('UPDATE alert SET triggered = ? WHERE id = ?').run(when, id);
}
