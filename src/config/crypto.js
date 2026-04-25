import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ALGORITHM = "aes-256-gcm";
const KEY_LENGTH = 32;

/**
 * Get or create the persistent encryption key.
 * The key file is stored at the given path; if it doesn't exist yet, a random
 * key is generated and saved (mode 0600). This key is stable across runs,
 * Node upgrades, and hostname changes — it only changes if the file is deleted.
 */
export function getKey(keyPath) {
  try {
    const hex = fs.readFileSync(keyPath, "utf8").trim();
    const buf = Buffer.from(hex, "hex");
    if (buf.length === KEY_LENGTH) return buf;
  } catch {
    // key file doesn't exist yet
  }
  const key = crypto.randomBytes(KEY_LENGTH);
  fs.mkdirSync(path.dirname(keyPath), { recursive: true });
  fs.writeFileSync(keyPath, key.toString("hex"), { encoding: "utf8", mode: 0o600 });
  return key;
}

export function encrypt(plaintext, keyPath) {
  const key = getKey(keyPath);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString("hex"),
    tag: tag.toString("hex"),
    data: encrypted.toString("hex"),
  };
}

export function decrypt({ iv, tag, data }, keyPath) {
  const key = getKey(keyPath);
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(iv, "hex"),
  );
  decipher.setAuthTag(Buffer.from(tag, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(data, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}
