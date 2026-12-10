export function hashPassword(p: string): Promise<string> {
  return Bun.password.hash(p, { algorithm: "argon2id" });
}

export async function verifyPassword(p: string, hash: string): Promise<boolean> {
  try {
    return await Bun.password.verify(p, hash);
  } catch {
    return false;
  }
}
