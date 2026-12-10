import { test, expect } from "bun:test";
import { checkDomain } from "../src/stores/manage";
import { clientIp, isCloudflareIp } from "../src/auth/client-ip";

test("behind Cloudflare, a domain that points to Cloudflare counts as set up; otherwise the server IP is what counts", async () => {
  const cf = async () => ["104.21.33.7", "172.67.140.2"];
  const was = process.env.BEHIND_CLOUDFLARE;
  try {
    process.env.BEHIND_CLOUDFLARE = "1";
    expect((await checkDomain("shop.ps", "", cf)).state).toBe("cloudflare");
    expect((await checkDomain("shop.ps", "203.0.113.5", async () => ["203.0.113.9"])).state).toBe("elsewhere");
    delete process.env.BEHIND_CLOUDFLARE;
    expect((await checkDomain("shop.ps", "203.0.113.5", cf)).state).toBe("elsewhere");
  } finally { if (was === undefined) delete process.env.BEHIND_CLOUDFLARE; else process.env.BEHIND_CLOUDFLARE = was; }
  expect(isCloudflareIp("104.16.0.1")).toBe(true);
  expect(isCloudflareIp("198.41.200.3")).toBe(true);
  expect(isCloudflareIp("8.8.8.8")).toBe(false);
});

test("the visitor's address comes from Cloudflare's header only when the server is set up behind Cloudflare", () => {
  const req = new Request("http://x/", { headers: { "cf-connecting-ip": "9.9.9.9", "x-forwarded-for": "1.1.1.1, 10.0.0.1" } });
  const was = process.env.BEHIND_CLOUDFLARE;
  try {
    delete process.env.BEHIND_CLOUDFLARE;
    expect(clientIp(req)).toBe("1.1.1.1"); // a visitor could fake cf-connecting-ip, so it's ignored here
    process.env.BEHIND_CLOUDFLARE = "1";
    expect(clientIp(req)).toBe("9.9.9.9");
    expect(clientIp(new Request("http://x/"))).toBe("local");
  } finally { if (was === undefined) delete process.env.BEHIND_CLOUDFLARE; else process.env.BEHIND_CLOUDFLARE = was; }
});
