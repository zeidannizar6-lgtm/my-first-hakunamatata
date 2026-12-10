import type { Ctx } from "./pages/context";

export type Handler = (ctx: Ctx) => Response | Promise<Response>;
type Route = { method: string; parts: string[]; handler: Handler };

export class Router {
  private routes: Route[] = [];
  on(method: string, pattern: string, handler: Handler): this {
    this.routes.push({ method, parts: pattern.split("/").filter(Boolean), handler });
    return this;
  }
  get(p: string, h: Handler) { return this.on("GET", p, h); }
  post(p: string, h: Handler) { return this.on("POST", p, h); }

  match(method: string, path: string): { handler: Handler; params: Record<string, string> } | null {
    const segs = path.split("/").filter(Boolean);
    const m = method === "HEAD" ? "GET" : method;
    for (const r of this.routes) {
      if (r.method !== m || r.parts.length !== segs.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < segs.length; i++) {
        if (r.parts[i].startsWith(":")) {
          try { params[r.parts[i].slice(1)] = decodeURIComponent(segs[i]); } catch { ok = false; break; }
        } else if (r.parts[i] !== segs[i]) { ok = false; break; }
      }
      if (ok) return { handler: r.handler, params };
    }
    return null;
  }
}
