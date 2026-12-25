import web from "../apps/web/.open-next/worker.js";

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/v1/")) return web.fetch(request, env, ctx);
    url.pathname = url.pathname.slice("/api".length);
    return env.API.fetch(new Request(url, request));
  },
};
