import { Hono } from "hono";
import { loadHealth } from "../db/queries";
import type { Bindings } from "../env";

const STALE_AFTER_SEC = 15 * 60;

export const health = new Hono<{ Bindings: Bindings }>().get("/", async (c) => {
  const now = Math.floor(Date.now() / 1000);
  const { assets, lastPollAt, lastSnapshotAt } = await loadHealth(c.env.DB);
  const ok =
    assets > 0 &&
    lastSnapshotAt !== null &&
    now - lastSnapshotAt <= STALE_AFTER_SEC;

  return c.json(
    { ok, now, assets, lastPollAt, lastSnapshotAt },
    ok ? 200 : 503,
  );
});
