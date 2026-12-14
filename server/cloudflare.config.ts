import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };
// import { CRONS } from "./src/crons.ts";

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
      ALLOWED_ORIGINS: bindings.text(
        "http://localhost:5174,https://bleu-7y4.pages.dev",
      ),
    },
    // must match src/crons.ts
    triggers: [
      triggers.scheduled({
        schedule: "0,5,10,15,20,25,30,35,40,45,50,55 * * * *",
      }),
      triggers.scheduled({
        schedule: "1,6,11,16,21,26,31,36,41,46,51,56 * * * *",
      }),
      triggers.scheduled({
        schedule: "3,8,13,18,23,28,33,38,43,48,53,58 * * * *",
      }),
      triggers.scheduled({ schedule: "4 6 * * *" }),
    ],
  },
});
