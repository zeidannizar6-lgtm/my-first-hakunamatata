import { verifyKey } from "./keys";
import { TOOLS, ToolError } from "./tools";
import type { Ctx } from "../pages/context";

const PROTOCOL = "2025-06-18";
const SUPPORTED = new Set(["2025-06-18", "2025-03-26", "2024-11-05"]);

const rpcResult = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function bearer(req: Request): string | null {
  const h = req.headers.get("authorization");
  return h?.startsWith("Bearer ") ? h.slice(7).trim() : null;
}

async function handle(ctx: Ctx, msg: any): Promise<object | null> {
  const id = msg?.id;
  const isNotification = id === undefined;
  if (msg?.jsonrpc !== "2.0" || typeof msg.method !== "string") return rpcError(id, -32600, "Invalid request");
  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      return rpcResult(id, {
        protocolVersion: SUPPORTED.has(asked) ? asked : PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: `${ctx.store.slug}-store`, title: ctx.store.name, version: "1.0.0" },
        instructions: `You manage the online clothing store "${ctx.store.name}". Prices are in Israeli shekels (₪). Product names should be given in Arabic (name_ar) and optionally English (name_en). Confirm with the owner before cancelling orders.`,
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === msg.params?.name);
      if (!tool) return rpcError(id, -32602, `Unknown tool: ${msg.params?.name}`);
      try {
        const out = await tool.run(ctx.db, ctx.store, msg.params?.arguments ?? {});
        return rpcResult(id, { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out, isError: false });
      } catch (e) {
        const message = e instanceof ToolError ? e.message : "Something went wrong";
        if (!(e instanceof ToolError)) console.error(e);
        return rpcResult(id, { content: [{ type: "text", text: message }], isError: true });
      }
    }
    default:
      if (isNotification) return null;
      return rpcError(id, -32601, "Method not found");
  }
}

export async function mcpEndpoint(ctx: Ctx): Promise<Response> {
  const key = ctx.params.key ?? bearer(ctx.req);
  if (!verifyKey(ctx.db, ctx.store, key)) {
    return new Response(JSON.stringify({ error: "invalid_token" }), {
      status: 401, headers: { "content-type": "application/json", "www-authenticate": 'Bearer realm="store"' },
    });
  }
  if (!ctx.store.settings.aiEnabled) return jsonRes({ error: "AI connection is turned off in the control panel" }, 403);

  let body: any;
  try { body = await ctx.req.json(); } catch { return jsonRes(rpcError(null, -32700, "Parse error"), 400); }

  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handle(ctx, m)))).filter(Boolean);
    return out.length ? jsonRes(out) : new Response(null, { status: 202 });
  }
  const res = await handle(ctx, body);
  return res ? jsonRes(res) : new Response(null, { status: 202 });
}

export function mcpGet(): Response {
  // No server-initiated stream; clients fall back to plain request/response.
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
