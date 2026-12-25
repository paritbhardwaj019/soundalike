import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import type { AppEnv } from "./lib/env";
import { AppError, errorResponse } from "./lib/errors";
import { database } from "./middleware/database";
import { sampleRoutes } from "./routes/samples";
import { searchRoutes } from "./routes/search";
import { uploadRoutes } from "./routes/uploads";

const sameOrigin = createMiddleware<AppEnv>((c, next) =>
  csrf({
    origin: [c.env.WEB_ORIGIN, new URL(c.req.url).origin],
  })(c, next),
);

export const app = new Hono<AppEnv>();

app.use(requestId(), secureHeaders(), sameOrigin);

app.get("/v1/health", (c) => c.json({ status: "ok" }));
app.use("/v1/search/*", database);
app.use("/v1/samples/*", database);
app.use("/v1/uploads/*", database);
app.route("/v1/search", searchRoutes);
app.route("/v1/samples", sampleRoutes);
app.route("/v1/uploads", uploadRoutes);

app.notFound(() => errorResponse("not_found", "Not found"));

app.onError((error, c) => {
  if (error instanceof AppError) {
    if (error.code === "embedder_unavailable") {
      console.error("Embedder unavailable", { requestId: c.var.requestId }, error.cause);
    }
    return errorResponse(error.code, error.message);
  }
  if (error instanceof HTTPException && error.status < 500) {
    return errorResponse("invalid_request", "The request was rejected", error.status);
  }
  console.error("Request failed", { requestId: c.var.requestId }, error);
  return errorResponse("internal", "Something went wrong");
});
