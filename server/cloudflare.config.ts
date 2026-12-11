import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };
import { CRONS } from "./src/crons";

export default defineConfig({
  worker: {
    name: "server",
    compatibilityDate: "2026-10-06",
    entrypoint,
    env: {
      DB: bindings.d1({ name: "bleu" }),
      COINGECKO_API_KEY: bindings.secret(),
      FINNHUB_API_KEY: bindings.secret(),
      JUP_API_KEY: bindings.secret(),
      SOLANA_RPC_URL: bindings.secret(),
    },
    triggers: Object.values(CRONS).map((schedule) =>
      triggers.scheduled({ schedule }),
    ),
  },
});
