import { Hono } from "hono";
import { cors } from "hono/cors";
import type { Bindings } from "./env";
import { notFound, onError } from "./middleware/error";
import { assets } from "./routes/assets";
import { health } from "./routes/health";
import { swap } from "./routes/swap";
import { runScheduled } from "./services/poller";

const app = new Hono<{ Bindings: Bindings }>()
  .basePath("/api")
  .use(
    "*",
    cors({
      origin: (origin, c) =>
        c.env.ALLOWED_ORIGINS.split(",")
          .map((o: string) => o.trim())
          .includes(origin)
          ? origin
          : null,
      allowMethods: ["GET", "POST"],
      allowHeaders: ["Content-Type"],
      exposeHeaders: ["Retry-After"],
      maxAge: 600,
    }),
  )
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
