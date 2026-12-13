import { Hono } from "hono";
import { runScheduled } from "./services/poller";
import type { Bindings } from "./env";
import { notFound, onError } from "./middleware/error";
import { health } from "./routes/health";
import { assets } from "./routes/assets";
import { swap } from "./routes/swap";

const app = new Hono<{ Bindings: Bindings }>()
  .basePath("/api")
  .route("/health", health)
  .route("/assets", assets)
  .route("/swap", swap);

app.onError(onError);
app.notFound(notFound);

export type AppType = typeof app;

export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Bindings) {
    await runScheduled(controller.cron, env);
  },
};
