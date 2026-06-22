# Tape

A **free, keyless Bloomberg-style terminal**. Keyboard-driven command bar, the
classic amber-on-black look, a scrolling ticker tape, live quotes, charts with
technical overlays, news, watchlists, and natural-language queries — all on free
public market data instead of a $24k/yr Bloomberg login.

> _"Reading the tape"_ — trader slang for watching the live price feed.

```
»  AAPL US Equity GP  GO⏎       ← graph Apple
»  NVDA DES                     ← description / snapshot
»  W                            ← watchlist monitor
»  N TSLA                       ← news for Tesla
»  ASK  "how is bitcoin doing?" ← natural language
```

## What it does

| Mnemonic | Function | |
|---|---|---|
| `DES` | Description | Snapshot: price, day/52-week range bars, key stats, RSI, volatility, drawdown |
| `GP` | Graph Price | **Candlestick** (or line) chart with volume, SMA / Bollinger / RSI overlays, crosshair OHLC readout + range selector |
| `FA` | Fundamentals | Valuation, margins, financials, analyst targets, ownership & company profile |
| `COMP` | Compare | Relative-performance overlay of several securities, indexed to 0% |
| `MOV` | Market Monitor | Major indices + top gainers / losers / most-actives |
| `OMON` | Options | Options chain — calls & puts with IV and open interest, by expiry |
| `PORT` | Portfolio | Positions with live P&L, blended cost basis, allocation weights |
| `ALRT` | Alerts | Price-threshold alerts that fire on the refresh cycle (banner) |
| `W` | Watchlist | Live monitor grid, tick flashes, auto-refresh, add/remove |
| `N` | News | Headlines per security (or top market news) |
| `ASK` | Ask Tape | NL question → constrained spec, resolved against real data |
| `HELP` | Help | Command reference |

The command bar accepts full Bloomberg-style syntax (`AAPL US Equity GP`) — the
asset-class words are ignored — or just `AAPL GP`, or a bare ticker. Press `/`
from anywhere to jump to it.

## Architecture

- **SvelteKit 2 + Svelte 5** (runes), `adapter-node`. No client secrets.
- **Data:** Yahoo Finance public endpoints — v8 chart (OHLCV + snapshot quote),
  v1 search (symbols + headlines), v10 quoteSummary (fundamentals), v7 options,
  and the predefined screeners (movers). The authenticated ones use a
  cookie+crumb handshake that Tape negotiates and caches automatically.
  **No API key, no login.** Behind a `Provider` interface so the deterministic
  **fake provider** gives a fully offline mode (`TAPE_PROVIDER=fake`).
- **Charting:** a hand-built SVG candlestick engine (candles/line, volume,
  moving-average + Bollinger overlays, and a crosshair OHLC readout) — no chart
  library for the price pane. Chart.js (via a local wrapper) drives the RSI and
  comparison panes.
- **Cache + storage:** `node:sqlite` (a Node builtin — no native module). TTL
  cache for market data (and *stale-on-error* fallback so a Yahoo hiccup never
  blanks the screen), plus persisted watchlists.
- **Analytics in WebAssembly:** SMA / EMA / RSI / rolling-stdev / max-drawdown
  run in a hand-authored WASM kernel (`scripts/gen-wasm-kernels.mjs` — a tiny
  in-file assembler, no Rust/emscripten). Every kernel is proven **bit-for-bit
  identical** to a JS twin at generation time; ~4.4× faster than JS across a fat
  watchlist (incl. the JS→wasm copy). 1.2 KB module.
- **Ask Tape:** a local Ollama model only ever *proposes* a constrained query
  spec; Tape *resolves* it against real quotes (the model never invents a
  number). With no model — or `TAPE_FAKE_LLM=1` — an offline rule parser handles
  it. **No cloud fallback.**

## Run

```bash
npm install
npm run gen:wasm     # build + bit-exact-verify the WASM analytics kernel
npm run dev          # http://localhost:5173  (live Yahoo data, zero config)
```

Offline / hermetic mode:

```bash
TAPE_PROVIDER=fake TAPE_FAKE_LLM=1 npm run dev
```

## Verify

```bash
npm run gen:wasm        # 105 bit-exact kernel checks + an honest benchmark
npm run check           # svelte-check, 0 errors
node scripts/verify.mjs # boots a dev server (fake provider + throwaway DB) and
                        # drives every route over HTTP — fully offline
```

## Config

All optional — see `.env.example`. Defaults work with zero setup.

| Var | Default | |
|---|---|---|
| `TAPE_PROVIDER` | `yahoo` | `yahoo` (live) or `fake` (offline) |
| `DATABASE_PATH` | `./data/tape.db` | SQLite cache + watchlists |
| `QUOTE_TTL` / `HISTORY_TTL` / `NEWS_TTL` | `20` / `3600` / `900` | cache seconds |
| `OLLAMA_URL` / `OLLAMA_MODEL` | `…:11434` / `llama3.1:8b` | local model for ASK |
| `TAPE_FAKE_LLM` | `0` | `1` = skip the model, use the offline parser |

---

Quotes are cached and may be delayed. Not investment advice.
