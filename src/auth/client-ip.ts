/** Cloudflare's published IPv4 ranges (https://www.cloudflare.com/ips-v4). */
const CF_V4 = ["173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20",
  "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22"];
const toNum = (ip: string) => ip.split(".").reduce((n, p) => n * 256 + (Number(p) & 255), 0);
export function isCloudflareIp(ip: string): boolean {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
  const n = toNum(ip);
  return CF_V4.some((r) => { const [base, bits] = r.split("/"); const size = 2 ** (32 - Number(bits)); const b = toNum(base); return n >= b && n < b + size; });
}

export const behindCloudflare = () => process.env.BEHIND_CLOUDFLARE === "1";

/** The visitor's address, for login rate limits. Cloudflare's header is trusted only when the server is set up behind Cloudflare. */
export function clientIp(req: Request): string {
  if (behindCloudflare()) { const cf = req.headers.get("cf-connecting-ip")?.trim(); if (cf) return cf; }
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}
