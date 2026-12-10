import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  getRwaDetail,
  getRwaList,
  getSolanaTokenPrices,
  toSolanaAssets,
} from "../src/clients/coingecko";
import type { Asset, FinnhubQuote } from "../src/types";

const OUTPUT_PATH = resolve("src/config/all-rwa-ids.json");
const FINNHUB_QUOTE_URL = "https://finnhub.io/api/v1/quote";
const COINGECKO_DELAY_MS = 150;
const FINNHUB_DELAY_MS = 1_100;
const FINNHUB_TIMEOUT_MS = 10_000;
const MIN_EXPECTED_IDS = 10;

interface Failure {
  id: string;
  stage: "detail" | "reference";
  error: string;
}

interface Candidate {
  rwaId: string;
  referenceSymbol: string;
  pricedMints: string[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env var ${name}`);
  return value;
}

async function hasFinnhubQuote(
  apiKey: string,
  symbol: string,
): Promise<boolean> {
  const url = `${FINNHUB_QUOTE_URL}?symbol=${encodeURIComponent(symbol)}`;
  const res = await fetch(url, {
    headers: { "X-Finnhub-Token": apiKey },
    signal: AbortSignal.timeout(FINNHUB_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Finnhub ${res.status} for ${symbol}`);
  const quote = (await res.json()) as FinnhubQuote;
  return !(quote.c === 0 && quote.pc === 0 && quote.t === 0);
}

async function main(): Promise<void> {
  const coingeckoKey = requireEnv("COINGECKO_API_KEY");
  const checkReference = process.argv.includes("--check-reference");
  const finnhubKey = checkReference ? requireEnv("FINNHUB_API_KEY") : null;
  const failures: Failure[] = [];

  const list = await getRwaList(coingeckoKey);

  const solanaByRwa = new Map<string, Asset[]>();
  for (const [i, item] of list.entries()) {
    try {
      const assets = toSolanaAssets(await getRwaDetail(coingeckoKey, item.id));
      if (assets.length > 0) solanaByRwa.set(item.id, assets);
    } catch (err) {
      failures.push({
        id: item.id,
        stage: "detail",
        error: (err as Error).message,
      });
    }
    process.stdout.write(`\rScanning RWAs ${i + 1}/${list.length}`);
    await sleep(COINGECKO_DELAY_MS);
  }
  process.stdout.write("\n");

  const allMints = [...solanaByRwa.values()].flat().map((a) => a.mint);
  const prices = await getSolanaTokenPrices(coingeckoKey, allMints);

  const priced: Candidate[] = [];
  for (const [rwaId, assets] of solanaByRwa) {
    const pricedMints = assets
      .filter((a) => prices[a.mint] !== null)
      .map((a) => a.mint);
    if (pricedMints.length > 0) {
      priced.push({
        rwaId,
        referenceSymbol: assets[0].referenceSymbol,
        pricedMints,
      });
    }
  }

  let kept = priced;
  if (finnhubKey) {
    kept = [];
    for (const candidate of priced) {
      try {
        if (await hasFinnhubQuote(finnhubKey, candidate.referenceSymbol))
          kept.push(candidate);
      } catch (err) {
        failures.push({
          id: candidate.rwaId,
          stage: "reference",
          error: (err as Error).message,
        });
      }
      await sleep(FINNHUB_DELAY_MS);
    }
  }

  kept.sort((a, b) => a.rwaId.localeCompare(b.rwaId));
  const filters = ["solana_token", "cg_priced"];
  if (checkReference) filters.push("finnhub_reference");
  const output = {
    generatedAt: new Date().toISOString(),
    filters,
    rwaIds: kept.map((c) => c.rwaId),
  };
  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`);

  console.log(`Scanned:            ${list.length}`);
  console.log(`With Solana tokens: ${solanaByRwa.size}`);
  console.log(`CoinGecko priced:   ${priced.length}`);
  if (checkReference) console.log(`With reference:     ${kept.length}`);
  console.log(`Kept:               ${kept.length} -> ${OUTPUT_PATH}`);

  console.log(
    "\nKept (rwaId, reference symbol, first priced mint for spot-checks):",
  );
  for (const c of kept)
    console.log(`  ${c.rwaId}\t${c.referenceSymbol}\t${c.pricedMints[0]}`);

  if (failures.length > 0) {
    console.log(`\nFailed: ${failures.length}`);
    for (const f of failures) console.log(`  [${f.stage}] ${f.id}: ${f.error}`);
  }
  if (kept.length < MIN_EXPECTED_IDS) {
    console.warn(
      `\nWarning: only ${kept.length} IDs kept (expected >= ${MIN_EXPECTED_IDS})`,
    );
  }
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
