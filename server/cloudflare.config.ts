import { bindings, defineConfig, triggers } from 'cf/config' // CHANGED: import bindings + triggers
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' }

export default defineConfig({
  worker: {
    name: 'server',
    compatibilityDate: '2026-10-06',
    entrypoint,
    env: {
      DB: bindings.d1({ name: 'bleu' }),
      COINGECKO_API_KEY: bindings.secret(),
      FINNHUB_API_KEY: bindings.secret(),
      JUP_API_KEY: bindings.secret(),
      REFERENCE_MODE: bindings.text('live'),
      SOLANA_RPC_URL: bindings.secret(),
    },
    triggers: [triggers.scheduled({ schedule: '*/5 * * * *' })],
  },
})
