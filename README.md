# Bleu

**Tokenized stocks on Solana don't always trade at the real stock price. Bleu shows the gap, and how much of it you'd actually keep if you traded.**

Built for the CoinGecko hackathon, **Long Tail: Trading & Financial Markets with CoinGecko Data** track. Built from scratch in December 2026.

Live link: [Bleu](https://bleu-7y4.pages.dev)


![Bleu screener](docs/bleu-screener.png)
![Bleu asset detail](docs/bleu-asset-detail.png)
![Bleu trade drawer](docs/bleu-asset-detail.png)
## The problem

Tokenized stocks like AAPLx and TSLAon trade on Solana around the clock, while the underlying stocks trade only during US market hours. Their prices can drift apart, sometimes by tens or hundreds of basis points. But the headline gap can be misleading: price impact and fees at real trade sizes can eat most of it, or all of it. What matters is how much of that gap survives an actual trade.

## What Bleu does

**Screener:** One row per stock across about 20 curated US stocks. Each row shows the on-chain price per share, reference stock price, gap in basis points, and the gap remaining after a $10,000 trade on the side that captures it. Sorting by exit surfaces gaps that survive execution.

**Asset page:** The headline gap and its context (premium, discount, or vs. last close), executable quotes at $1k, $10k and $50k, 24h and 7d gap history with market-session bands, the token's dividend multiplier, a data-quality check against CoinGecko's DEX pool price, and the same stock from other issuers.

**Trade drawer:** Connect a Solana wallet and preview a quote at any size. Before signing, Bleu fetches a fresh order showing the executable price, slippage tolerance and minimum received. Market-maker quotes include a countdown for the guaranteed price. Bleu flags adverse price drift since the preview, never signs a cached quote, and routes swaps through Jupiter. It never holds funds.

Everything except signing works without a wallet.

## How to use Bleu

1. **Find a gap:** Open the screener and sort by *Exit at $10k*. Stocks at the top keep the most of their gap after a $10,000 trade. Check the label: *Premium* or *Discount* means the market is open and the reference is fresh. *vs last close* means the stock market is closed.
2. **Inspect a stock:** Open its page to see the headline gap, the 24h or 7d history, the dividend multiplier and the same stock from other issuers. A divergence warning means another price source disagrees, so treat the prices with care.
3. **Check execution:** The quotes table shows the executable price, gap left, price impact and fee at $1k, $10k and $50k. Switch sides to compare. Flat prices across sizes usually mean a market maker's guaranteed quote.
4. **Execute:** Connect a Solana wallet, open the trade drawer and enter a size. Review fetches a fresh order with the minimum you'll receive and your slippage tolerance. Sign in your wallet, and the swap routes through Jupiter.

> Prices and gaps are indicative until you review a fresh executable order. A displayed gap does not guarantee a profitable trade.

How the numbers work, a glossary and FAQs: [How it works](https://bleu-7y4.pages.dev/how-it-works)

## How the numbers work

| Quantity | Definition |
|---|---|
| Mid price | Average of two Jupiter quotes: selling 1 token and buying $1,000 worth |
| On-chain price per share | Mid price ÷ the token's effective multiplier |
| Multiplier | Token-2022 Scaled UI Amount (`scaledUiAmountConfig`), read from the mint. A scheduled multiplier applies once its timestamp passes |
| Reference | Finnhub's last trade or last close for the ticker |
| Gap (bps) | (on-chain per share − reference) ÷ reference × 10,000 |
| Capturable side | Sell when the gap is positive, buy when it is negative |
| Gap left at size | Gap between the executable price of a sized Jupiter quote on the capturable side and the reference |
| Divergence | CoinGecko on-chain pool price vs the Jupiter mid. Flagged above 100 bps |
| Drift | Fresh order price vs the price shown in the preview. Adverse moves above 50 bps require confirmation |

Gap labels depend on reference freshness and market session:

| Label | When |
|---|---|
| Premium / Discount | Regular session and a reference at most 15 minutes old |
| vs overnight/extended price (thin) | A fresh reference at most 15 minutes old outside regular hours |
| vs last close | The reference is older than 15 minutes (nights, weekends, holidays) |

## Architecture

Bleu runs on Cloudflare Workers and Pages. The Worker handles scheduled data collection and serves the HTTP API. Collected data is stored in D1 and served to the React app. Market-data requests and Jupiter order/execute requests go through the Worker, keeping provider credentials server-side.

```mermaid
flowchart LR
  subgraph Cloudflare
    W[Worker<br/>Hono API]
    D[(D1)]
    C[Cron triggers]
    P[Pages<br/>React app]
  end
  CG[CoinGecko API]
  J[Jupiter Swap API]
  F[Finnhub]
  R[Solana RPC]
  U[Browser + wallet]

  C --> W
  W <--> D
  W --> CG
  W --> J
  W --> F
  W --> R
  U --> P
  U -- /api --> W
  U -- signs --> U
```
### Data pipeline

Jupiter's free tier allows one request per second, shared across jobs and users. To stay within that limit, price collection is split across scheduled jobs.

- **Discovery** (daily): Takes the curated list of stocks (`server/src/config/rwa-ids.json`), looks each one up on CoinGecko to find its Solana tokens, and reads token decimals and dividend multipliers from each mint. Selects one primary token per stock, preferring xStocks, then Ondo, then the first tradable token.
- **Poll** (every 5 minutes): Fetches reference prices and US market status from Finnhub, plus DEX pool prices from CoinGecko.
- **Mids** (every 5 minutes, in two halves): Fetches Jupiter mid prices and $10,000 exit quotes for each primary token. Calculates the gap and writes the latest snapshot and price history.

A failed mid-price fetch leaves the previous snapshot intact. The UI displays price age and marks data stale after 15 minutes. Discovery also retains existing records when a stock lookup fails and purges snapshots older than seven days.

### Trade flow

The browser requests a preview quote from the Worker, which fetches a Jupiter quote without a taker address. When the user reviews the trade, the Worker requests a fresh Jupiter order with the wallet address and checks for adverse price drift since the preview.

The wallet signs the transaction, which the browser sends back through the Worker for execution via Jupiter.

- Orders are refreshed immediately before signing. Cached previews are never used as executable orders.
- If the user cancels during signing, a late signature is discarded and not submitted.
- If execution cannot be confirmed because of a network error or server failure, the app reports the uncertainty and directs the user to check the wallet rather than risking a duplicate trade.

### API

The Worker exposes these endpoints:

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Data freshness. 503 when there are no assets, no snapshots yet, or the newest snapshot is older than 15 minutes |
| GET | `/api/assets` | Primary token per stock and its latest snapshot |
| GET | `/api/assets/:mint` | Asset details, snapshot, divergence and other issuers |
| GET | `/api/assets/:mint/history?range=24h\|7d` | Historical snapshots for the chart |
| GET | `/api/assets/:mint/quotes?side&sizeUsd` | Executable quotes at $1k, $10k, $50k or a custom size |
| POST | `/api/swap/order` | Fresh Jupiter order and unsigned transaction |
| POST | `/api/swap/execute` | Submits the signed transaction through Jupiter |

Swap routes are rate-limited per IP. CORS allows only configured origins.

## Data sources

| Source | Used for | Endpoints |
|---|---|---|
| CoinGecko | Tokenized-stock universe, token details, on-chain pool prices (divergence check) | `/rwas/list`, `/rwas/{id}`, `/onchain/simple/networks/solana/token_price/{addresses}` |
| Jupiter | Mid prices, executable quotes, swaps | `/swap/v2/order`, `/swap/v2/execute` |
| Finnhub | Reference stock price, US market session | `/quote`, `/stock/market-status` |
| Solana RPC (mainnet) | Token decimals and dividend multipliers (Token-2022 Scaled UI Amount) | `getMultipleAccounts` (jsonParsed) |

## How CoinGecko API is used
CoinGecko defines what Bleu tracks and checks the prices it shows.

- **Stock universe and issuers:** Daily discovery reads CoinGecko's RWA data (`/rwas/list`, `/rwas/{id}`) to find each curated stock's tokenized versions, their issuers (xStocks, Ondo, Backpack and others) and their Solana mint addresses. This is how Bleu knows that AAPLx and AAPLon are both Apple.
- **Names and logos:** Every stock name and token logo in the app comes from CoinGecko.
- **Data-quality check:** Every 5 minutes, one call to `/onchain/simple/networks/solana/token_price/{addresses}` fetches CoinGecko's DEX pool price for all tracked mints. Bleu compares it with the Jupiter mid and warns when they differ by more than 100 bps, so a stale or thin pool never passes silently.

## How Solana is used
- **Token data from the chain:** xStocks and Ondo tokens are Token-2022 mints. Bleu reads each mint with `getMultipleAccounts` (jsonParsed) to get its decimals and its Scaled UI Amount multiplier, which tracks reinvested dividends. Prices are divided by this multiplier so every price is per share.
- **Execution:** Swaps route through Jupiter's Swap API on Solana. Bleu requests an order for the user's wallet, Jupiter returns an unsigned v0 transaction, the user signs it in their own wallet, and Bleu submits it through Jupiter's execute endpoint.
- **Self-custody:** Bleu never holds keys or funds. Tokens land in the user's wallet, and each completed swap links to its transaction on Solscan.

## Repo layout
```text
bleu/
├── server/     # Cloudflare Worker, Hono API, D1 migrations
├── web/        # React, Vite frontend
├── package.json
└── package-lock.json
```

## Run locally

Requires Node.js 22+ and API keys for CoinGecko, Finnhub and Jupiter, plus a Solana RPC URL.

```bash
npm install
```

**Server** (`server/`)

Copy the example env file and fill in your keys (never commit `.dev.vars`):

```bash
cp server/.env.example server/.dev.vars
```

Log in to Cloudflare and create the D1 database. Note the database ID it returns:

```bash
cd server
npx cf auth login
npx cf d1 create
```

Apply the D1 migrations to the local database:

```bash
npx cf d1 migrations apply <DATABASE_ID> --local
```

Start the Worker:

```bash
npx cf dev
```

The API runs at `http://localhost:5173`.

Local development does not run Cron Triggers automatically.

Trigger the scheduled jobs manually, in this order:

1. Discovery
2. Poll
3. First half of mids
4. Second half of mids

You can trigger them through `cf dev`'s Local Explorer or the local scheduled endpoint:

```bash
URL=http://localhost:5173/cdn-cgi/local/scheduled

curl -G "$URL" --data-urlencode "cron=4 6 * * *"
curl -G "$URL" --data-urlencode "cron=0,5,10,15,20,25,30,35,40,45,50,55 * * * *"
curl -G "$URL" --data-urlencode "cron=1,6,11,16,21,26,31,36,41,46,51,56 * * * *"
curl -G "$URL" --data-urlencode "cron=3,8,13,18,23,28,33,38,43,48,53,58 * * * *"
```

If `cf dev` reports `no such table`, the migrations may have been applied to a different local D1 database than the one used by the Worker. Check the local database configuration and migration target. Or point `VITE_API_URL` at the deployed Worker and skip local D1.

**Web** (`web/`)

Copy the example env file and set the API URL:

```bash
cp web/.env.example web/.env.development
```

Start the development server:

```bash
npm run dev -w web
```

The web app runs at `http://localhost:5174`.

**Cloudflare authentication is required to create the D1 database and for any operation on remote resources**, such as deploying the Worker or applying migrations to the remote database.

## Known limitations

- **20 curated stocks:** Jupiter's free tier allows one request per second, shared by cron jobs and all users. This limits the number of stocks Bleu can monitor.
- **Intermittent quotes for thin tokens:** Some tokens have no available Jupiter route at times. The previous snapshot is retained, and its age is displayed.
- **Off-hours reference prices:** Finnhub's free tier was observed not to update outside regular US market hours. Off-hours gaps are therefore usually measured against the last close. The "vs overnight/extended price" label appears only while the reference is still under 15 minutes old, such as just after the close.
- **RFQ quote behaviour:** Market-maker quotes can remain unchanged across different trade sizes, up to the maker's limit. Their quoted price is guaranteed only within the maker's stated validity period and execution conditions.
- **Public API:** The API is public. No secrets or funds are exposed, but heavy traffic to the quote and order routes can exhaust the shared Jupiter budget. Swap routes are rate-limited per IP, per Worker instance.

## Roadmap

- Dynamic stock universe from CoinGecko's RWA list, with liquidity filters
- Fallback to the next issuer when the primary token has no route
- Pool liquidity and 24h trend from CoinGecko on-chain data
- Wallet balances, Max button and a pre-sign balance check
- Verify fee treatment across input-token and output-token fee cases
- Alerts when a gap survives at size

## Disclaimers

Not financial advice. A premium isn't an arbitrage guarantee. Redemption is issuer-gated. Overnight liquidity is thin. Tokenized stocks may be restricted in some jurisdictions.

## License

MIT. See [LICENSE](LICENSE).
