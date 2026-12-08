# Token Radar

A token-launch radar for the sealed `token-radar-01` snapshot. It reads DefiLlama's frozen protocol
record, ranks protocols whose record carries **no token** by a transparent implied value, and gives
every row a concrete, category- and chain-aware farm plan.

The entry is a Node 22 program plus a static, entirely offline dashboard. It makes no network request,
uses no dependency outside the Node standard library, and never reads an environment secret.

## Run it

From this repository:

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```

The program writes:

- `out/board.json` — 197 ranked rows: every watchlist slug plus 157 early pre-token records;
- `out/data.js` — the page's whole dataset, assigned to `window.RADAR`;
- `out/dashboard/` — `index.html`, `app.css`, `app.js`;
- `out/screenshots/` — the board, one detail view and one filtered view;
- `out/dossier.json` — written with `buildDossier` from `vendor/makefun-board.ts`.

Two runs in the same output directory write the same bytes: the program removes only the outputs it
owns before writing, and every sort has a stable tie-break.

## The model

One function scores every pre-token record:

```
implied = round( tvl_usd
                 × category_prior
                 × (1 + clamp(change_7d, -60, 120) / 100 × 0.35)
                 × (0.65 + min(age_days, 1460) / 1460 × 0.35) )
```

- **TVL** and **`change_7d`** come from the snapshot.
- **`age_days`** is `as_of - listed_at`, the snapshot's record of how long the protocol has run with no
  token. A null `listed_at` is treated as 365 days and flagged.
- **`category_prior`** is a broad, public business-model prior (for example, DEX TVL is capitalised at a
  higher multiple than curator TVL). The whole table is in `lib/model.ts` and in the dashboard. No
  protocol name is special-cased and no row is hand-picked.
- A null `change_7d` is scored as 0% and flagged. Growth is clamped so one wild week cannot dominate.
- Values are positive whole US dollars, capped well below the gate's $100 trillion limit. Ranks are
  1..N and nonincreasing; ties break on TVL then slug.

The value is the entry's own estimate, not a price, a promise, or a claim that a token will launch.

## Selection and the watchlist

Every slug in `snapshot.watchlist` is always included. The early radar adds other pre-token records
unless the record is a CEX, a bridge, a liquid-staking or restaking receipt, a wrapped or staked
product, a versioned pool, or an exchange-branded product. Protocols whose record already carries a
token are shown in a separate **Already trading** view and are never scored by the pre-token model.

The dashboard says *DefiLlama records no token*, never that a token does not exist: a protocol may have
a token its DefiLlama record does not carry.

## Dashboard

The page is a single static document with no framework and no external asset. It has:

- a ranked pre-token board with sortable columns;
- search, category, chain, signal and watchlist-only filters;
- a separate already-trading table;
- a detail drawer for every row, with the model's arithmetic, the category prior, the farm plan,
  risk limits, provenance and uncertainty;
- URL-hash state so a board, detail or filtered view can be reopened directly.

The three screenshots in `screenshots/` are 1440×900 PNGs and are copied into `out/screenshots/` on
every run. They were rendered from the page itself with the page's own `data.js`.

## Guardrails

- Node standard library only; no install step.
- No network access in the program or the page.
- No external URL in an HTML attribute, CSS file, or JavaScript import specifier.
- No credentials, wallet material or private prompt-capture files are part of this repository.
- Dossier source text is under 64 KiB and the dossier is under 1.5 MiB.
