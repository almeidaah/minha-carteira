# Meu Patrimônio (My Net Worth)

A personal dashboard that brings Bitcoin, B3 (the Brazilian stock exchange), Revolut, real estate, vehicles and cash reserves into a single total, in Brazilian reais.

There is no sign-up and no database. The page always opens empty and only shows something after you import your data or open your `.money` file.

## What it does

- **Total in reais**, at the day's exchange rate, and each class's share of your net worth.
- **Holdings**: a list of all your assets, which you can sort.
- **Turn classes on and off**: click a class next to the pie chart to remove it from the chart and from Holdings. The percentages are recalculated for what is left. The total at the top, History and your `.money` file do not change.
- **History**: record your net worth whenever you want and see the chart over time.
- **Hide amounts**: the eye button blurs every net worth figure.
- **Tips**: the **?** button on each card explains how to import.
- **Total in reais, euros or dollars**: the **R$ | € | US$** button, next to "My net worth", shows the total in the currency you choose, at the day's rate. Cards, chart, table and History do not change. The browser remembers your last choice.
- **Report a problem**: the button in the footer opens an email in your own mail app. The page sends nothing by itself.
- **Portuguese and English**: the **PT | EN** button, at the top, switches the language instantly without losing what is open. The same `.money` file works in both.

## Where the data comes from

| Source | How to import | Updates |
|---|---|---|
| Bitcoin | public key (xpub, ypub or zpub), one or more accounts | automatic balance and price |
| B3 | Position (Posição) Excel file from the B3 Investor Area | stocks and funds at the day's price; fixed income and Tesouro at the value in the file |
| Revolut | stocks "Account statement" PDF, in English | the day's price |
| Real estate and vehicles | value you enter (real estate in reais, vehicles in euros) | manual |
| Cash reserves | amount you enter, in reais, euros or dollars | automatic exchange rate |

## How to use it

1. Click **Open** and choose your `.money` file. The first time, start with the cards.
2. Import or change whatever you want.
3. Click **Save**. The browser downloads a new `.money` file, and you keep it wherever you like.
4. Click **Clear** to remove everything from the screen. The file on your computer does not change.

Nothing is saved by itself: if you close the tab without saving, your changes are lost. The `.money` file is encrypted with your password (scrypt and AES-256-GCM). Without the password, the file cannot be opened or recovered.

## What leaves the browser

| What | Where to |
|---|---|
| Bitcoin account addresses, derived in the browser | mempool.space and, if it refuses or is slow, blockstream.info |
| Stock and fund tickers, and dates to check prices | Yahoo Finance, through `/api/query` |
| Request for the current Bitcoin price | Coinbase and, if it fails or is slow, mempool.space and Yahoo Finance |
| Time of each Bitcoin receipt, for the average price | Coinbase and, if it fails, Yahoo Finance (day only) |
| Exchange rate request, if Yahoo fails | AwesomeAPI |

Your Bitcoin public key, the `.money` file, the password, the B3 Excel file, the Revolut PDF, quantities and amounts are never sent. `/api/query` only forwards the question: it does not store or log anything. The project does not use any API keys.

## Run it locally

Requires Node 22 or newer.

```
npm install
npm start
```

Then open http://localhost:4190. To run the tests, use `npm test`.

## Deploy to Vercel

Import the repository and click Deploy without changing any option: `vercel.json` already has everything.

## Code layout

| Folder | What is in it |
|---|---|
| `public/` | the page: HTML, styles and UI |
| `lib/` | file readers, calculations, quotes and the `.money` format |
| `api/` | the only function that runs on the server, `/api/query` |
| `tests/` | automated tests, using made-up data only |

The public keys that appear in the tests are examples from the Bitcoin specifications (BIP84 and BIP86).
