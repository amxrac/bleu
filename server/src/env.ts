export type Bindings = {
  DB: D1Database;
  COINGECKO_API_KEY: string;
  FINNHUB_API_KEY: string;
  JUP_API_KEY: string;
  REFERENCE_MODE?: "live" | "mock";
  SOLANA_RPC_URL: string;
};
