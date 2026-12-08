// Token Radar's scoring model: one sealed DefiLlama snapshot in, one ranked board out.
//
// The board ranks protocols that record no token. It always includes every slug in the snapshot's
// watchlist and adds the other pre-token protocols it can identify without guessing at token existence:
// protocols whose record is not a CEX, a bridge, a liquid-staking or restaking receipt, a wrapped or
// staked product, a versioned pool, or an exchange-branded product. The watchlist is the floor, never
// the ceiling; protocols below the floor compete on exactly the same terms as protocols above it.
//
// Implied value is one transparent function of the snapshot's own numbers:
//
//   implied = round( tvl_usd x category_prior
//                    x (1 + clamp(change_7d, -60, 120) / 100 x 0.35)
//                    x (0.65 + min(age_days, 1460) / 1460 x 0.35) )
//
// category_prior is a broad public prior for the protocol's business model (a DEX's TVL supports a
// larger hypothetical token than a curator's TVL, and so on), not a hand-written protocol ranking.
// age_days is as_of - listed_at, the snapshot's own record of how long the protocol has run with no
// token. A null change_7d is treated as 0% and a null listed_at as 365 days; both are labelled in the
// row so the reader can see when the estimate is resting on a default. No protocol name is ever
// special-cased. Values are positive whole dollars, ranks are 1..N, and ties break on TVL then slug.

/** One protocol exactly as the sealed snapshot carries it. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The sealed snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The constants every row shares; the dashboard states them and the page recomputes each row. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  default_prior: number;
}

/** The model plus its category priors and version label. */
export interface ModelSpec extends ModelConstants {
  version: string;
  category_priors: Record<string, number>;
  prior_note: string;
}

/**
 * Broad business-model priors. A prior is the fraction of TVL we would capitalise into a hypothetical
 * token if the protocol's record stayed as it is. The table ships in the data and in the page; it is
 * deliberately coarse and public, so two entries can compare it. It never sorts by protocol name.
 */
export const CATEGORY_PRIORS: Record<string, number> = {
  Dexs: 0.5,
  Chain: 0.42,
  Lending: 0.4,
  CDP: 0.38,
  Derivatives: 0.36,
  RWA: 0.35,
  'Yield Aggregator': 0.34,
  Yield: 0.32,
  'Prediction Market': 0.3,
  CeDeFi: 0.3,
  Launchpad: 0.3,
  'Uncollateralized Lending': 0.3,
  'CDP Manager': 0.3,
  Synthetics: 0.3,
  'AI Agents': 0.3,
  'Decentralized AI': 0.3,
  Payments: 0.28,
  Options: 0.28,
  'Interest Rate Derivatives': 0.28,
  Indexes: 0.28,
  'Decentralized BTC': 0.35,
  Insurance: 0.25,
  Farm: 0.25,
  'OTC Marketplace': 0.25,
  'NFT Marketplace': 0.25,
  Privacy: 0.25,
  'Reserve Currency': 0.25,
  DOR: 0.25,
  'Onchain Capital Allocator': 0.25,
  'Risk Curators': 0.24,
  'Collateral Markets': 0.24,
  'Options Vault': 0.24,
  'Basis Trading': 0.22,
  'Staking Pool': 0.22,
  'Liquidity Manager': 0.22,
  'Crypto Card Issuer': 0.22,
  'Leveraged Farming': 0.2,
  Restaking: 0.18,
  'Token Locker': 0.2,
  'Governance Incentives': 0.18,
  'Dual-Token Stablecoin': 0.18,
  'Stablecoin Wrapper': 0.15,
  'Algo-Stables': 0.2,
  'Stablecoin Issuer': 0.2,
  'Anchor BTC': 0.2,
  'Liquid Staking': 0.2,
  'Liquid Restaking': 0.18,
  'Restaked BTC': 0.18,
  Bridge: 0.18,
  'Canonical Bridge': 0.16,
  'Cross Chain Bridge': 0.18,
  CEX: 0.1,
};

/** The sealed model. Change these constants, never a protocol's name, to change the board. */
export const MODEL: ModelSpec = {
  version: 'radar-2 / category-prior',
  growth_weight: 0.35,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.65,
  maturity_range: 0.35,
  maturity_days: 1460,
  unknown_age_days: 365,
  default_prior: 0.22,
  category_priors: CATEGORY_PRIORS,
  prior_note:
    'Coarse business-model priors only: how much of TVL a hypothetical token might capitalise, before growth and age adjustments. They are not per-protocol ranks.',
};

/** The gate's hard cap on one implied value. */
export const IMPLIED_CAP_USD = 100_000_000_000_000;

/** A farm step after it is written into board.json: one string with its action, cost and time. */
export interface FarmStep {
  action: string;
  cost: string;
  time: string;
}

/** The model's arithmetic for one row, kept beside the value so the page can show its work. */
export interface ImpliedBreakdown {
  implied: number;
  category_prior: number;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  age_days: number;
  age_known: boolean;
  growth_known: boolean;
}

/** One row of the ranked board written to board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: null;
  listed_at: string | null;
  age_days: number;
  age_known: boolean;
  growth_known: boolean;
  category_prior: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  implied_value_usd: number;
  token_status: 'pre-token';
  is_watchlist: boolean;
  farm_steps: string[];
}

/** A protocol whose record already carries a token: set aside from the ranking, never scored. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  symbol: string | null;
  gecko_id: string | null;
  listed_at: string | null;
  token_status: 'listed';
}

/** The screen's whole dataset. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelSpec;
  watchlist_size: number;
  universe_size: number;
  pre_token_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  excluded_pre_token: number;
  median_growth_7d: number | null;
  rows: RadarRow[];
  live: LiveRow[];
  notes: {
    provenance: string;
    uncertainty: string;
    risk: string;
  };
}

/** A board row as the page consumes it (the full row plus no private fields). */
export type RadarRow = BoardRow;

/** Why a snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else the fallback. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Whole days from listed_at to as_of, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The prior for a category, or the model's stated default. */
export function categoryPrior(category: string | null, model: ModelSpec = MODEL): number {
  return category !== null && Object.prototype.hasOwnProperty.call(model.category_priors, category)
    ? model.category_priors[category]!
    : model.default_prior;
}

/** The full arithmetic for one protocol. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelSpec = MODEL): ImpliedBreakdown {
  const age = ageDays(asOf, protocol.listed_at);
  const ageKnown = age !== null;
  const growthKnown = protocol.change_7d !== null && Number.isFinite(protocol.change_7d);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const prior = categoryPrior(protocol.category, model);
  const raw = protocol.tvl_usd * prior * growthMult * maturityMult;
  const implied = Math.min(IMPLIED_CAP_USD, Math.max(1, Math.round(raw)));
  return {
    implied,
    category_prior: prior,
    growth_pct: growthPct,
    growth_multiplier: round4(growthMult),
    maturity_multiplier: round4(maturityMult),
    age_days: ageForModel,
    age_known: ageKnown,
    growth_known: growthKnown,
  };
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Whether DefiLlama's record carries no token for the protocol. That is a record, never proof. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Exchange-branded products: a venue's own wrapper, not a protocol waiting on a launch. */
const EXCHANGE_BRAND = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

/** Categories that describe a receipt or a bridge, not an independent protocol's launch. */
const STRUCTURAL_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/**
 * Whether a pre-token record is a structural product of a protocol whose token already trades. The
 * watchlist already applies this rule; the early radar applies it too, so a bridge or a staked receipt
 * is not mistaken for a launch candidate. The watchlist always wins: a slug on it is never filtered.
 */
export function isStructuralProduct(p: SnapshotProtocol): boolean {
  return (
    STRUCTURAL_CATEGORIES.has(p.category ?? '') ||
    VERSIONED.test(p.name) ||
    /\b(wrapped|staked|staking)\b/i.test(p.name) ||
    EXCHANGE_BRAND.test(p.name)
  );
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The set of rows the radar scores: the whole watchlist plus every plausible early pre-token record. */
export function selectProtocols(snapshot: Snapshot): { chosen: SnapshotProtocol[]; excluded: number } {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const watch = new Set(snapshot.watchlist);
  let excluded = 0;
  for (const p of snapshot.protocols) {
    if (chosen.has(p.slug) || !isPreToken(p)) continue;
    if (isStructuralProduct(p) && !watch.has(p.slug)) {
      excluded += 1;
      continue;
    }
    chosen.set(p.slug, p);
  }
  return { chosen: [...chosen.values()], excluded };
}

/** The headline figures the page shows. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  excluded_pre_token: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelSpec = MODEL): BoardRow[] {
  const watch = new Set(snapshot.watchlist);
  const { chosen } = selectProtocols(snapshot);
  const scored = chosen.map((p) => ({ p, b: impliedValue(p, snapshot.as_of, model) }));
  scored.sort(
    (a, b) =>
      b.b.implied - a.b.implied ||
      b.p.tvl_usd - a.p.tvl_usd ||
      (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0),
  );
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: null,
    listed_at: s.p.listed_at,
    age_days: s.b.age_days,
    age_known: s.b.age_known,
    growth_known: s.b.growth_known,
    category_prior: s.b.category_prior,
    growth_multiplier: s.b.growth_multiplier,
    maturity_multiplier: s.b.maturity_multiplier,
    implied_value_usd: s.b.implied,
    token_status: 'pre-token',
    is_watchlist: watch.has(s.p.slug),
    farm_steps: farmSteps(s.p, s.b.age_days).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.action} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 597).trimEnd()}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Two chain names for a chain-aware plan, without inventing a chain the record does not name. */
function chainPair(p: SnapshotProtocol): string {
  if (p.chains.length === 0) return 'its main chain';
  if (p.chains.length === 1) return p.chains[0]!;
  return `${p.chains[0]} (also tracked on ${p.chains[1]})`;
}

/** How much one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 2_000_000_000) return 300;
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 250_000_000) return 150;
  if (p.tvl_usd >= 50_000_000) return 100;
  return 50;
}

/** Gas budget in dollars, sized to the chain count and the venue's size. */
function gasFor(p: SnapshotProtocol): number {
  const chains = Math.max(1, Math.min(3, p.chains.length));
  return chains >= 3 ? 12 : chains === 2 ? 8 : 5;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's core action, in words a farmer can follow on the chains the record names. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} of USDC to ${n} on ${chain}, borrow at most 25% of it, and keep the health factor above 1.8.`;
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('liquidity') || c.includes('farm')) {
    return `Provide $${capital} of a 50/50 stable or blue-chip pair to ${n} on ${chain}, and keep the position in range.`;
  }
  if (c.includes('rwa') || c.includes('curator') || c.includes('allocator') || c.includes('index')) {
    return `Deposit $${capital} of USDC into a ${n} vault on ${chain}, read its mandate first, and keep the receipt.`;
  }
  if (c.includes('derivative') || c.includes('basis') || c.includes('option') || c.includes('synthetic') || c.includes('interest rate')) {
    return `Deposit $${capital} of USDC as margin on ${n} on ${chain} and open one small hedged position, never a naked one.`;
  }
  if (c.includes('chain') || c.includes('payment') || c.includes('governance') || c.includes('ce-defi') || c.includes('stable') || c.includes('reserve')) {
    return `Mint or deposit $${capital} of the protocol's stable asset through ${n} on ${chain}, and verify the collateral.`;
  }
  if (c.includes('prediction')) {
    return `Fund $${capital} on ${n} and place one liquid market position on ${chain}, sized so a total loss is acceptable.`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover from ${n} on ${chain} for a position you already hold, and keep the policy.`;
  }
  if (c.includes('staking') || c.includes('restak')) {
    return `Stake $${capital} of the chain's staking asset through ${n} on ${chain}, and keep the receipt and its issuer.`;
  }
  return `Deposit $${capital} of USDC into ${n} on ${chain}, using the protocol's own app, and keep the position open.`;
}

/**
 * A protocol's farm plan: eight steps, each an action with an indicative cost and time. The plan is
 * derived from the protocol's own record (category, chains, TVL, age), never from a hand-written list
 * of names. It is deliberately conditional: no step promises a token, points, or an airdrop.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const chains = chainPair(p);
  const capital = capitalFor(p);
  const gas = gasFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  return [
    {
      action: `Open ${p.name}'s own app on ${chains} and confirm the pool, vault or market you will use; the record we read says it lists no token, which is a record, not proof one will launch.`,
      cost: '$0 of capital to check',
      time: '20 minutes',
    },
    {
      action: `Set a hard risk budget of 5% of your farm bankroll (about $${capital} here), keep at least half the bankroll in stablecoins, and do not borrow money to farm.`,
      cost: 'no fee; the limit is the cost',
      time: '5 minutes',
    },
    {
      action: `Fund a fresh wallet with $${capital} of USDC and keep about $${gas} of the chain's gas token on ${chain}; bridge only through a venue you already trust.`,
      cost: `$${capital} of capital plus about $${gas} of gas and bridge fees`,
      time: '15 minutes',
    },
    {
      action,
      cost: `$${capital} stays at risk plus about $${gas} of setup gas`,
      time: '20 minutes to set up',
    },
    {
      action: `Make one qualifying action a week on ${chain}, such as a deposit, a borrow, a swap or a vote, and never chase a streak with new capital.`,
      cost: 'about $2 to $4 of gas a week',
      time: '10 minutes a week',
    },
    {
      action: `Hold for at least ${hold} days and re-check ${p.name}'s TVL each week; unwind if its TVL falls 25% from your entry or the app's withdrawals stay paused.`,
      cost: 'the capital stays at risk; no extra fee',
      time: `${hold} days, checked weekly`,
    },
    {
      action: `Exit through the protocol's own app, revoke approvals, and log the wallet, dates, amounts and transaction hashes; claim only from an official page and never pay to claim.`,
      cost: `about $${gas} of exit gas`,
      time: '30 minutes',
    },
    {
      action: 'Treat any future token or distribution as unannounced: this radar promises none, and the position must be small enough that losing all of it is tolerable.',
      cost: '$0; the risk is the whole position',
      time: '1 minute to re-read',
    },
  ];
}

/** The live-token protocols, by market cap then TVL, set apart from the ranked board. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort(
      (a, b) =>
        (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) ||
        b.tvl_usd - a.tvl_usd ||
        (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0),
    )
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      symbol: p.symbol,
      gecko_id: p.gecko_id,
      listed_at: p.listed_at,
      token_status: 'listed',
    }));
}

/** A median that ignores nulls, or null when there are none. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : round4((sorted[mid - 1]! + sorted[mid]!) / 2);
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelSpec = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const { chosen, excluded } = selectProtocols(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const growths = board
    .filter((r) => r.change_7d !== null && Number.isFinite(r.change_7d))
    .map((r) => r.change_7d as number);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    watchlist_size: snapshot.watchlist.length,
    universe_size: snapshot.protocols.length,
    pre_token_size: snapshot.protocols.filter(isPreToken).length,
    board_size: board.length,
    early_size: board.filter((r) => !watchlist.has(r.slug)).length,
    live_size: live.length,
    excluded_pre_token: excluded,
    median_growth_7d: median(growths),
    rows: board,
    live,
    notes: {
      provenance: `Snapshot ${snapshot.as_of}, fetched once from DefiLlama's public protocol index. The program reads these bytes only; it makes no network request.`,
      uncertainty:
        'TVL is not market cap and a category prior is a broad assumption, not a valuation. A null change_7d is scored as 0% and a null listed_at as 365 days; both are flagged. Seven-day swings are capped, and every value is an estimate that can be wrong by a wide margin.',
      risk:
        'A protocol may have a token its DefiLlama record does not carry. Contracts, bridges, stablecoins and withdrawal queues can fail. Never farm with borrowed money, never pay to claim, and cap each position at 5% of the bankroll.',
    },
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/**
 * Why a board is not one the gate will take, or null. This is the model's own local guard: coverage,
 * unique snapshot slugs, 100..4000 rows, ranks 1..N, nonincreasing positive values, one shared value,
 * and farm steps of 3..12 strings of 20..600 characters.
 */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board has ${board.length} rows, outside 100..4000`;
  const index = bySlug(snapshot.protocols);
  const seen = new Set<string>();
  for (const r of board) {
    if (!index.has(r.slug)) return `${r.slug} is not a snapshot protocol`;
    if (seen.has(r.slug)) return `${r.slug} appears twice`;
    seen.add(r.slug);
    if (r.name.trim().length === 0) return `${r.slug} has an empty name`;
  }
  const missing = snapshot.watchlist.filter((s) => !seen.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > IMPLIED_CAP_USD) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
  }
  return null;
}

/** A compact data.js: the page's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
