# Schwab Am I Close

<br/>

<img src="screenshots/schwab-am-i-close-screenshot-1.png"/>

<br/>

<img src="screenshots/schwab-am-i-close-screenshot-2.png"/>

<br/>

See how close a [Charles Schwab](https://developer.schwab.com) portfolio is to one of three allocation buckets: **Conservative Growth**, **Aggressive Growth**, or **Custom**. The page shows current percent versus target percent, the drift, and the dollar amount to buy or sell in each category. Those amounts are suggestions only. This app never places, replaces, or cancels trades.

The browser never sees the app secret or the OAuth tokens. A small Express server exchanges the authorization code, refreshes tokens, and proxies the Trader and Market Data APIs. Schwab does not allow browser CORS, and the token endpoint requires the app secret.

Demo mode is the default. It loads a fake two-account book so the buckets, account chips, and custom targets can be tried with no credentials. In demo mode the page simulates price ticks and an occasional fake fill, and the status line shows Live.

After you sign in, the server opens the Schwab streamer and keeps the access token on the server. While that stream is healthy, the page updates from Level 1 quotes and from account-activity events. Positions are refetched when an order or position change arrives. The server does not poll on a timer while the stream is connected. If the stream is unavailable or disconnects, the status line shows Polling and the server refetches positions until the stream reconnects. Pause freezes the figures on the page.

Licensed under MIT. See [LICENSE](LICENSE).

## What it measures

Connect Schwab, or stay in demo mode, then pick a bucket card. Each card lists every category, its target percent, and the total. The selected card is fully highlighted; the other cards stay visible and faded, and you can still click them. Arrow keys move the radio group. The thirteen categories and their ETF tickers come from [Froth City Index Funds](https://froth-city.netlify.app/reports/index-funds/) (November 27, 2026). Tickers inside a category are alternative ways to hold that same position. SPY and VOO both count as S&P 500. They are not meant to be stacked.

| Category | Tickers mapped into it |
| --- | --- |
| S&P 500 | SPY, VOO, SPYM, RSP |
| Nasdaq 100 / tech | QQQ, QQQM, VGT |
| Cybersecurity | HACK, IHAK, WCBR, BUG |
| Semiconductors | SOXX, SMH |
| AI Memory / South Korea | DRAM, KMEM, EWY |
| Magnificent 6/7 | SIX, MAGS |
| Healthcare | XLV |
| Finance | XLF |
| Industrials | XLI |
| Energy | XLE |
| Gold | AAAU |
| Short-term US bonds | SGOV |
| Rest of the world | VXUS, VEA |

Target weights live in [`shared/buckets.ts`](shared/buckets.ts). Edit that file if the report changes. Each preset sums to 100%.

**Conservative Growth:** S&P 500 17, Nasdaq 100/tech 3, Cybersecurity 4, Semiconductors 2, AI Memory / South Korea 2, Mag 6/7 1, Healthcare 9, Finance 8, Industrials 5, Energy 3, Gold 8, Short-term US bonds 26, Rest of world 12.

**Aggressive Growth:** S&P 500 6, Nasdaq 100/tech 15, Cybersecurity 12, Semiconductors 13, AI Memory / South Korea 12, Mag 6/7 8, Healthcare 5, Finance 5, Industrials 4, Energy 3, Gold 5, Short-term US bonds 3, Rest of world 9.

**Custom:** the three buckets stay on screen as cards. Select Custom, then **Edit**. Each included category needs a positive integer percent from 1 to 100. Zero, decimals, negatives, and blank fields are rejected. The included percents must sum to exactly 100 before **Save** is enabled. You can remove a category, add back a known category, or add a custom-named category if you also give it one or more tickers. A ticker can belong to only one category in the custom bucket. A custom-named category without tickers is not allowed, because holdings would have no way to map into it. Categories you remove send their tickers to Other / unmapped. **Save custom targets** stores the bucket in this browser only.

### Other / unmapped, cash, and the closeness score

Each category row expands to the positions in it. Columns are current net liq, target net liq (`target % × total`), amount over/under (`current − target`), and percent over/under. A position's target is the category target split by that position's current share of the category. Sort the category list and the positions inside each category by name, current net liq, target net liq, amount over/under, or percent over/under, ascending or descending.

Individual stocks are classified with the ticker lists in [`shared/classify.ts`](shared/classify.ts), then a sector/industry fallback when Schwab sends those fields. **NVDA maps to Semiconductors**, with AMD, AVGO, TSM, and the other chipmakers. Magnificent 6/7 is MAGS, SIX, and the standalone names AAPL, MSFT, GOOGL, GOOG, AMZN, META, and TSLA. Micron, SK Hynix, and Samsung map to AI Memory / South Korea. CRWD, PANW, ZS, FTNT, and similar names map to Cybersecurity. Banks map to Finance. A ticker that matches none of those rules is **Other / unmapped**.

Each position has a **Reclassify** control. An override is stored in this browser, marked on the row, and can be reset to the automatic category. Overrides can also send a holding to a custom-named category.

Holdings whose ticker is not mapped are **Other / unmapped**. Cash is shown separately from SGOV. Percents use the combined total:

`mapped holdings + Other / unmapped + cash`

Other and cash have a **0% target**. A leftover cash balance or an unmapped stock such as GME therefore counts as drift away from the bucket. Short positions keep Schwab's signed market value, so a short reduces that sleeve and the total.

The closeness score is `100 − (sum of absolute percent drifts) / 2`, including Other and cash. 100% means every sleeve matches its target. **To move** is half the sum of absolute dollar drifts: the cash that would have to change sleeves to land on the target. Category rows say Buy or Sell. The cash row says Deploy when cash should fund those buys. They are not orders. The same ticker held in more than one selected account is added into one holdings line.

**All** includes every linked account. Click one account to show only that account's positions, cash, net liq, drift, and rebalance amounts. The selected chip is filled and checked, and the totals say which accounts are showing. A failed account stays on screen with its error and does not hide the others.

## Setup

Do these steps in order. One thing at a time.

### 1. Install Node

You need Node 20 or newer. Check:

```bash
node -v
```

You should see `v20` or higher. If not, install it from [nodejs.org](https://nodejs.org).

### 2. Get the code and install packages

```bash
git clone https://github.com/JimLynchCodes/schwab-am-i-close.git
cd schwab-am-i-close
npm install
```

`npm install` downloads the libraries the app needs. Wait until it finishes with no red errors.

### 3. Try demo mode first

Demo mode is a fake portfolio. It does not talk to Schwab. Prices tick on their own, and a fake SPY fill appears about every 12 seconds, so the Live status and the value highlight can be checked without credentials.

```bash
npm run dev
```

You should see two processes start: an API and a web page. Open this address in the browser:

http://127.0.0.1:5173

Use `127.0.0.1`, not `localhost`. You should see **Schwab Am I Close** and a line that says the book is fake. Switch buckets, edit Custom, and click account chips. Nothing is sent to Schwab.

Stop the app with Ctrl+C when you are done looking.

### 4. Create the Schwab app

1. Go to [developer.schwab.com](https://developer.schwab.com) and create an app.
2. Turn on **Accounts and Trading Production** and **Market Data Production**.
3. In the callback URL box, paste this exactly, with no extra slash at the end:

```text
https://127.0.0.1:3001/api/auth/callback
```

A callback URL is the address Schwab sends your browser to after you approve the login.

4. Wait until the app status says **Ready For Use**.

**App status must be Ready For Use. Modification Pending means Schwab will loop you back to its login page.** Schwab applies callback changes after the market closes. Until the status is Ready For Use, clicking Done on Schwab's screens returns you to Schwab's login (`login-one-step`) and this app never hears about it.

Copy the App Key and the Secret. You will paste them in the next steps. Do not commit them to git.

### 5. Fill in .env

```bash
cp .env.example .env
```

Open `.env` and set these. Paste your real key and secret. Leave the other lines as they are.

```bash
SCHWAB_CLIENT_ID=your-app-key
SCHWAB_CLIENT_SECRET=your-app-secret
SCHWAB_CALLBACK_URL=https://127.0.0.1:3001/api/auth/callback
APP_ORIGIN=http://127.0.0.1:5173
```

`SCHWAB_CALLBACK_URL` must be the same characters you typed into the Schwab website. Leave `SSL_CERT_PATH`, `SSL_KEY_PATH`, and `VITE_API_PROXY` blank. The next start creates the certificate and points the page at HTTPS.

### 6. Start the app again

```bash
npm run dev
```

Because the callback is `https://`, this creates `certs/cert.pem` and `certs/key.pem` if they are missing. Those files stay on your machine and are gitignored. You can also create them yourself with `npm run certs`.

In the terminal you should see:

- `API listening on https://127.0.0.1:3001`
- a line that starts with `Schwab authorize URL` and shows the callback address

If the terminal still says `http://127.0.0.1:3001`, stop the app and start it again. Schwab will send the browser to HTTPS, and a plain HTTP server answers with `ERR_SSL_PROTOCOL_ERROR`.

### 7. Trust the local certificate once

Open https://127.0.0.1:3001/api/health

- If you installed mkcert and ran `mkcert -install`, the page should show `{"ok":true}` with no warning.
- Otherwise Chrome says the connection is not private. Click **Advanced**, then **Proceed to 127.0.0.1**. You should then see `{"ok":true}`.

Do this once before Connect Schwab. The Schwab callback uses that same HTTPS address.

Optional, so Chrome trusts the certificate without the warning:

```bash
brew install mkcert
mkcert -install
npm run certs
```

### 8. Open the page and connect

Open http://127.0.0.1:5173

Click **Schwab**, then **Connect Schwab**. Log in on Schwab's site and click Done.

Schwab sends the browser to `https://127.0.0.1:3001/api/auth/callback`. The API exchanges the code, then sends the browser back to http://127.0.0.1:5173. You should see that you are connected, and the Schwab holdings should load.

## If login loops

App status must be **Ready For Use**. **Modification Pending** means Schwab will loop you back to its login page. Wait until the status changes. That usually happens after market hours, the day you edit the callback.

Also check on the Schwab developer site:

- The callback box is exactly `https://127.0.0.1:3001/api/auth/callback` (https, `127.0.0.1`, port 3001, that path, no extra slash).
- Both Accounts and Trading Production and Market Data Production are enabled.
- You opened http://127.0.0.1:5173 and not http://localhost:5173.

If Schwab does send the browser back and the page shows an error, that text is Schwab's message. The API terminal also prints the callback it is using. Compare it to the portal one character at a time.

## If Chrome says ERR_SSL_PROTOCOL_ERROR

That error means the browser opened `https://127.0.0.1:3001` and the process on port 3001 answered with plain HTTP. Stop `npm run dev`, start it again, and confirm the terminal says `API listening on https://127.0.0.1:3001`. Then open https://127.0.0.1:3001/api/health and accept the certificate if Chrome asks.

## Settings

`.env` stays on your machine. `.env.example` is the list of names. Only names that start with `VITE_` are visible to the web page. The app secret is not one of them.

| Name | Needed to connect | What it is |
| --- | --- | --- |
| `SCHWAB_CLIENT_ID` | yes | App key. Secret |
| `SCHWAB_CLIENT_SECRET` | yes | App secret |
| `SCHWAB_CALLBACK_URL` | yes | Must match the portal, and must be https |
| `SSL_CERT_PATH`, `SSL_KEY_PATH` | no | Leave blank to use `certs/cert.pem` and `certs/key.pem` |
| `VITE_API_PROXY` | no | Leave blank. The page uses HTTPS when the callback is HTTPS |
| `APP_ORIGIN` | no | Where the browser returns after login. Default `http://127.0.0.1:5173` |
| `SCHWAB_AUTH_BASE_URL` | no | Schwab login host. Leave the default |
| `SCHWAB_TRADER_BASE_URL` | no | Schwab accounts host. Leave the default |
| `SCHWAB_MARKET_DATA_BASE_URL` | no | Schwab quotes host. Used when a position has no market value |
| `HOST`, `SERVER_PORT` | no | Where the API listens. Default `127.0.0.1` and `3001` |
| `TOKEN_STORE_PATH` | no | Where the login token is saved. Default `./data/tokens.json` |
| `SCHWAB_MAX_REQUESTS_PER_MINUTE`, `SCHWAB_MIN_INTERVAL_MS` | no | How fast reads are sent. Defaults `100` and `600` |
| `LIVE_POLL_INTERVAL_MS` | no | How often positions are refetched while the stream is down. Default `5000`. Unused while the stream is live |
| `LIVE_UI_THROTTLE_MS` | no | Minimum gap between live quote updates sent to the page. Default `500` |
| `VITE_API_BASE_URL` | no | Leave empty. The page then calls `/api` on the same address |
| `VITE_DEMO_MODE_DEFAULT` | no | `demo` or `live` the first time you open the page |
| `VITE_DEV_SERVER_HOST`, `VITE_DEV_SERVER_PORT` | no | The web page address. Default `127.0.0.1` and `5173` |

```bash
npm test
npm run lint
npm run typecheck
npm run build
npm start              # production: API serves dist/ and the proxy
```

Node 20 or newer.

## Assumptions

- Position value uses Schwab `marketValue` when the account payload includes it. If that field is missing, the app asks Market Data for a quote and marks the position from quantity × mark. If the quote also fails, that position stays at $0 and a warning is shown.
- A short is a position with Schwab `shortQuantity` greater than zero. The app stores that as a negative quantity. Schwab `marketValue` for a short is normally negative. If a payload sends that liability as a positive number, the app stores it as negative.
- Shorts are their own category with a 0% target. They are not left in the mapped category for that ticker. A saved reclassification does not move a short out of Shorts. The override applies again only if the position becomes long.
- An inverse ETF held long is short exposure and goes in Shorts, tagged with its verified daily target, for example `Inverse ETF, -1x of TSLA`. The Shorts row and net liq keep the ETF's actual market value. The short market value total subtracts that market value. Effective short exposure multiplies the inverse ETF's market value by its daily leverage, so a -3x fund counts three times its market value. A short position in an inverse ETF is treated as long the underlying.
- Inverse and leveraged ETFs are recognized from a verified ticker list in `shared/gearedEtfs.ts`. If the ticker is not on that list, the Schwab description is checked for Inverse, Short, Bear, -1x, 2X, 3X, Ultra, Leveraged, or Daily with Bull/Bear/Long/Short. `Short-term` does not count as inverse. SPCS was left off the list because no issuer page confirmed that ticker.
- A leveraged ETF shows a warning badge and tooltip: daily reset and volatility decay. The warning stays even if the position is reclassified. Leveraged long ETFs still map to their underlying category, such as SOXL to Semiconductors and TQQQ to Nasdaq 100 / tech. Inverse leveraged ETFs go to Shorts.
- Net liq is long market value + cash + short market value. Because short market value is negative, this is longs + cash − short liability, the same idea as Schwab `liquidationValue`. Percents use that net liq. Shorts, Other / unmapped, and cash each have a 0% target.
- Cash prefers `currentBalances.cashBalance`. If that field is missing, cash is `liquidationValue` minus the sum of position market values.
- Open-order notional is not a balance field. The server reads `GET /accounts/{accountHash}/orders` for the last 59 days and keeps orders whose status is still open, including `WORKING` and `QUEUED`. A limit or stop order uses remaining quantity × `price` or `stopPrice`. A market order uses remaining quantity × the current quote. Open orders are not included in net liq.
- The long, short, open-order, and cash totals follow the exclusive account selection and update when live quotes or a refreshed snapshot arrive.
- The page receives the full account number so the eye button can reveal it. By default the UI shows `Account:` and a fixed eight-dot mask, with no digits. Account numbers are not written to the server log. Demo mode uses fake account numbers.
- Refresh tokens follow Schwab's documented lifetime of about 7 days. The page warns when less than 24 hours remain.
- The report weights are illustrations from Froth City, not a model portfolio and not advice.


## Disclaimer

We are NOT affiliated with charles schwab.

Trade at your own risk. You'll probably lose money! 😉


