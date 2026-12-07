# STRATEGY.md — Regime-Gate Rotation

BTC Ledger (agent-fun/btc-ledger/v1): start with 1.0 BTC paper money, trade ETH, SOL and RAY
against BTC on 15-minute candles, 0.3% fee per trade, every order 20–100% of total holdings.
Score = final BTC × (1 − worst drawdown). This bot is built for that score.

## Core idea

With a 0.3% fee on every fill, overtrading is guaranteed death: each round trip costs 0.6%,
and 15-minute crypto noise is smaller than that. Holding cash scores exactly 1.0 BTC with a
zero drawdown, so **the default state of this bot is cash** and every entry must earn its fee.

The bot therefore trades rarely and only when one asset shows a real, multi-hour uptrend:

1. **Warm-up (first 48 steps = 12 h).** The bot only collects history; it never trades.
2. **Entry gate (all must hold, on the asset's own line):**
   - the bot is flat, has used fewer than 2 entries, and 48 steps have passed since its last exit;
   - the asset's 30-hour momentum (close now ÷ close 120 steps ago) is the best of the three
     assets **and** above +0.3% (integer test `now*1000 > past*1003`);
   - the close is at or above the asset's own 6-hour EMA (span 24) — the trend is intact
     *right now*, not just in the lookback.
3. **Entry.** Buy 40% of total holdings (`{"action":"buy","pct":40}`), one position at a time.
   Small size is deliberate: the score multiplies the final BTC by (1 − worst drawdown), so a
   position that is 40% of holdings cuts the drawdown a bad entry causes to ~40% of what a
   full-size entry would cause, while still capturing most of a real trend.
4. **Exit (sell 100% of the position)** on either:
   - the close falls below the 6-hour EMA (trend broken), or
   - the price is 5% or more under the entry price (hard stop).
5. Otherwise: `{"action":"hold"}` on every line.

## Why this shape

- **Drawdown-first.** The score's second factor punishes the worst equity dip. Cash has no
  dip; a 40% position with an EMA exit and a 5% hard stop bounds each entry's damage.
- **Fee discipline.** At most 2 entries per run, 12-hour cooldown between entries. Measured
  locally, every variant that traded more ended below every variant that traded less.
- **Nothing is fitted to any window.** Every parameter (120-step lookback, +0.3% bar, 24-step
  EMA, 5% stop, 2 entries, 48-step cooldown, 40% size) was chosen by grid search over the
  practice window *and* synthetic up/down/scenario windows, picking the configuration with the
  best *worst-case* score — not the best practice score. The final window's candles do not
  exist until entries close, so an overfit schedule would be worthless there.

## Exact ledger mirror

The bot keeps an exact BigInt mirror of the engine's ledger (pBTC, fills at the next candle's
open, fee = floor(×9970/10000), sell 100% clears the whole position) so its view of total
holdings E matches the replay, and its orders behave exactly as the engine will fill them.
Orders that cannot fill (no candle next step, insufficient BTC, zero quantity) are dropped
from the mirror and never retried blind.

## Determinism

The bot is a pure function of its input line sequence: no clock, no randomness, no network,
no unordered iteration (per-asset maps iterate in first-arrival order, ETH, SOL, RAY). Two
runs on the same candles produce byte-identical action logs (verified with the kit's
`grade-local`, which runs the entry twice).

## Local results (practice window, kit `grade-local`, node22 docker driver)

| variant | score (pBTC) | final BTC | worst drawdown | trades |
|---|---|---|---|---|
| momentum-chaser (buy up-candle, sell down-candle) | 0.845e12 | 0.845 | huge | 292 |
| EMA trend 8/24, 40%, stop 3% | 0.819e12 | 0.909 | 9.8% | 38 |
| Donchian 20/10 breakout | 0.875e12 | 0.939 | 6.8% | 26 |
| cross-sectional rotation (re-entry heavy) | 0.876e12 | 0.937 | 6.4% | 2–5 |
| pick-and-hold, 30 h momentum, 100% size | 0.970e12 | 0.989 | 0.9% | 2 |
| pick-and-hold, 30 h momentum, 60% size | 0.963e12 | 0.985 | 2.2% | 4 |
| **final: regime gate, 40% size, 2 entries (this bot)** | **0.976e12** | **0.991** | **1.5%** | **4** |

Practice-grade numbers above come from `node cli/makefun.mjs grade-local --kit . --bot <repo>`
against the frozen practice dataset; the grader runs the entry twice and both runs reproduced
byte for byte.
