import { Hono } from "hono";
import { runScheduled } from "./services/poller";
import type { Bindings } from "./env";
import { notFound, onError } from "./middleware/error";
import { health } from "./routes/health";
import { assets } from "./routes/assets";

const app = new Hono<{ Bindings: Bindings }>()
  .basePath("/api")
  .route("/health", health)
  .route("/assets", assets);
app.onError(onError);
app.notFound(notFound);

app.get("/", (c) => {
  return c.text("Hello Hono!");
});

export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Bindings) {
    await runScheduled(controller.cron, env);
  },
};
