import { Hono } from "hono";
import { runScheduled } from "./services/poller";
import type { Bindings } from "./env";

const app = new Hono<{ Bindings: Bindings }>();

app.get("/", (c) => {
  return c.text("Hello Hono!");
});

export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Bindings) {
    await runScheduled(controller.cron, env);
  },
};
