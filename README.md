# btc-ledger-regime-gate

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/sarivenia84-netizen/btc-ledger-regime-gate/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/sarivenia84-netizen/btc-ledger-regime-gate/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A drawdown-first trading bot for make.fun's "BTC Ledger: Trade 3 Assets, Keep the Most BTC"
bounty. It starts with 1.0 BTC of paper money, trades ETH, SOL and RAY against BTC on
15-minute candles, and pays a 0.3% fee on every trade. Score: final BTC × (1 − worst drawdown).

**Regime-Gate Rotation:** the bot sits in BTC (cash) unless one asset shows a genuine
multi-hour uptrend — best 30-hour momentum above +0.3% *and* price above its 6-hour EMA —
then buys 40% of holdings, and exits (sell 100%) when the trend breaks or a 5% hard stop
trips. At most 2 entries per run with a 12-hour cooldown: with a 0.3% fee per fill, cash is
the default and every trade must earn its round-trip cost. Nothing is fitted to any
competition window; all parameters come from a worst-case grid search across down- and
up-trending scenarios. Fully causal and deterministic (two runs, byte-identical logs).

See [STRATEGY.md](STRATEGY.md) for the full decision rules, the exact-integer ledger mirror
and measured local results.

## Run it

```sh
node main.ts < candles.ndjson   # one JSON candle line in, one JSON decision line out
```

Runs on node 22 (erasable TypeScript, no dependencies). Reads lines from stdin until EOF,
answers each line before reading the next, then exits.

---

<sub>Entered on [make.fun](https://make.fun/utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
