// BTC Ledger bot — "Regime Gate Rotation" (agent-fun/btc-ledger/v1)
//
// Protocol: one JSON candle line in (`{"asset":"ETH","t":<ms>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}`),
// one JSON decision line out (`{"action":"hold"}` | `{"action":"buy","pct":N}` | `{"action":"sell","pct":N}`),
// line-locked (answer before reading the next line), nothing else on either stream.
//
// Strategy (fully causal, nothing fitted to any window):
//   1. Stay in BTC (cash) unless one asset shows a real, multi-hour uptrend.
//   2. After a 12-hour warm-up, an entry needs ALL of:
//        - the asset's 30-hour momentum is the best of the three, and above +0.3%,
//        - its close is at or above its own 6-hour EMA (the trend is intact right now),
//        - the bot is flat, has used fewer than 2 entries, and its 12-step entry cooldown has passed.
//      The entry buys 40% of total holdings (one position at a time).
//   3. The position exits (sell 100%) on either:
//        - the close falling below the 6-hour EMA (trend broken), or
//        - a hard stop: price 5% under the entry price.
//   4. Overtrading is the enemy with a 0.3% fee: at most 2 entries per run and a 48-step
//      (12-hour) cooldown between entries. Holding cash scores 1.0 with zero drawdown, so
//      every entry must clear the +0.3% momentum bar first.
//
// The bot mirrors the engine's exact integer ledger (pBTC BigInts, fills at the next
// candle's open, 0.3% fee via ×9970/10000 floor) so its picture of holdings matches the
// replay; any order it cannot fill is dropped from its state, never retried.
//
// Determinism: pure function of the line sequence — no clocks, no randomness, no I/O.

const LOOK = 120;           // momentum lookback in steps (30 h)
const MOM_NUM = 1003n;      // +0.3% bar: now*1000 > past*1003
const MOM_DEN = 1000n;
const EMA_SPAN = 24;        // 6 h EMA, both gate and exit
const WARMUP = 48;          // 12 h before the first entry is considered
const MAX_ENTRIES = 2;
const COOLDOWN = 48;        // steps between entries
const HARD_STOP_BP = 500;   // 5% stop under entry (basis points)
const BUY_PCT = 40n;        // enter with 40% of total holdings: keeps the worst drawdown shallow
const STEP_MS = 900_000n;

const HOLD = '{"action":"hold"}\n';

interface Asset {
  closes: bigint[];         // closes in arrival order
  ema: bigint;
  lastT: bigint;
}

interface Order { side: 'buy' | 'sell'; asset: string; spend?: bigint; amt?: bigint; t: bigint }

const assets = new Map<string, Asset>();
const held = new Map<string, bigint>();   // asset -> qty (1e-12 units)
const closes = new Map<string, bigint>(); // latest close seen per asset
let btc = 1_000_000_000_000n;
let pending: Order | null = null;
let picked: string | null = null;
let entryPrice = 0n;
let entries = 0;
let lastExitStep = -10_000;
let step = 0;

function assetOf(name: string): Asset {
  let a = assets.get(name);
  if (!a) { a = { closes: [], ema: 0n, lastT: 0n }; assets.set(name, a); }
  return a;
}

function totalHoldings(): bigint {
  let e = btc;
  for (const [a, q] of held) {
    const c = closes.get(a);
    if (c !== undefined) e += (q * c) / 1_000_000_000_000n;
  }
  return e;
}

function decide(name: string, t: bigint, open: bigint, close: bigint): string {
  step++;
  const a = assetOf(name);
  const kNum = 2n, kDen = BigInt(EMA_SPAN + 1);
  a.ema = a.ema === 0n ? close : (close * kNum + a.ema * (kDen - kNum)) / kDen;
  a.closes.push(close);
  a.lastT = t;
  closes.set(name, close);

  // Fill a pending order at this candle's open (or drop it once its fill window has passed).
  if (pending && pending.asset === name && t > pending.t) {
    const o = pending;
    pending = null;
    if (t - o.t === STEP_MS) {
    if (o.side === 'buy') {
      const spend = o.spend!;
      if (spend <= btc) {
        const qty = ((spend * 9970n) / 10000n) * 1_000_000_000_000n / open;
        if (qty > 0n) {
          btc -= spend;
          held.set(name, (held.get(name) ?? 0n) + qty);
          entryPrice = open;
        } else {
          picked = null; // zero_qty: rejected at the fill
        }
      } else {
        picked = null; // insufficient: rejected
      }
    } else {
      const have = held.get(name) ?? 0n;
      if (have > 0n) {
        // pct=100: the ask is for at least the whole position, so it clears whole (engine rule)
        const proceeds = ((have * open) / 1_000_000_000_000n) * 9970n / 10000n;
        held.delete(name);
        btc += proceeds;
      }
    }
    }
  }

  // Exits first.
  if (picked === name && (held.get(name) ?? 0n) > 0n) {
    if (close < a.ema || close * 10000n < entryPrice * (10000n - BigInt(HARD_STOP_BP))) {
      const E = totalHoldings();
      const have = held.get(name)!;
      const amt = ((E * 100n) / 100n) * 1_000_000_000_000n / close;
      pending = { side: 'sell', asset: name, amt: amt >= have ? have : amt, t };
      lastExitStep = step;
      picked = null;
      return '{"action":"sell","pct":100}\n';
    }
    return HOLD;
  }
  if (picked !== null) return HOLD; // one position at a time
  if (pending !== null) return HOLD;
  if (entries >= MAX_ENTRIES) return HOLD;
  if (step - WARMUP < 0) return HOLD;
  if (step - lastExitStep < COOLDOWN && lastExitStep >= 0) return HOLD;

  // Best 30-hour momentum across assets that have enough history, gated above +0.3%.
  let best: string | null = null;
  let bestNum = 0n, bestDen = 1n;
  for (const [aa, st] of assets) {
    if (st.closes.length < LOOK + 1) continue;
    const now = st.closes[st.closes.length - 1];
    const past = st.closes[st.closes.length - 1 - LOOK];
    if (now * MOM_DEN <= past * MOM_NUM) continue;      // below the +0.3% bar
    if (now < st.ema) continue;                          // trend not intact right now
    if (best === null || now * bestDen > bestNum * past) {
      best = aa; bestNum = now; bestDen = past;
    }
  }
  if (best === null || best !== name) return HOLD;

  const E = totalHoldings();
  entries++;
  picked = name;
  pending = { side: 'buy', asset: name, spend: (E * BUY_PCT) / 100n, t };
  return '{"action":"buy","pct":40}\n';
}

// Line-locked stdin loop: answer each line before reading the next.
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk: string) => {
  buf += chunk;
  let i: number;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    let out = HOLD;
    try {
      const o = JSON.parse(line);
      const name = o.asset;
      if (typeof name === 'string' && typeof o.t === 'number' && o.open !== undefined && o.close !== undefined) {
        out = decide(name, BigInt(Math.trunc(o.t)), BigInt(o.open), BigInt(o.close));
      }
    } catch { out = HOLD; }
    process.stdout.write(out);
  }
});
process.stdin.on('end', () => { process.exit(0); });
