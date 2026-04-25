import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { encrypt, decrypt } from "./crypto.js";

function escapeTomlString(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\"/g, "\\\"");
}

function unescapeTomlString(value) {
  return String(value)
    .replace(/\\n/g, "\n")
    .replace(/\\\"/g, '"')
    .replace(/\\\\/g, "\\");
}

function parseToml(text) {
  const out = {};
  const lines = String(text).split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#")) continue;
    if (line.startsWith("[")) continue;

    const idx = line.indexOf("=");
    if (idx === -1) continue;

    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();

    if (value.startsWith('"') && value.endsWith('"')) {
      value = unescapeTomlString(value.slice(1, -1));
    } else if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    }

    if (key) out[key] = value;
  }
  return out;
}

function toToml(config) {
  const lines = [];
  lines.push('# zentao CLI config');
  if (config.zentaoUrl) lines.push(`zentaoUrl = "${escapeTomlString(config.zentaoUrl)}"`);
  if (config.zentaoAccount) lines.push(`zentaoAccount = "${escapeTomlString(config.zentaoAccount)}"`);
  lines.push("");
  return lines.join("\n");
}

function getConfigDir(env) {
  const xdg = env.XDG_CONFIG_HOME;
  if (xdg) return xdg;
  const home = os.homedir();
  return path.join(home, ".config");
}

export function getConfigPath({ env = process.env } = {}) {
  return path.join(getConfigDir(env), "zentao", "config.toml");
}

function getCredentialsPath({ env = process.env } = {}) {
  return path.join(getConfigDir(env), "zentao", ".credentials");
}

function getKeyPath({ env = process.env } = {}) {
  return path.join(getConfigDir(env), "zentao", ".key");
}

function saveCredentials(password, { env = process.env } = {}) {
  const filePath = getCredentialsPath({ env });
  const keyPath = getKeyPath({ env });
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const encrypted = encrypt(password, keyPath);
  fs.writeFileSync(filePath, JSON.stringify(encrypted), { encoding: "utf8", mode: 0o600 });
}

function loadCredentials({ env = process.env } = {}) {
  const filePath = getCredentialsPath({ env });
  const keyPath = getKeyPath({ env });
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const encrypted = JSON.parse(raw);
    return decrypt(encrypted, keyPath);
  } catch {
    return null;
  }
}

export function loadConfig({ env = process.env } = {}) {
  const filePath = getConfigPath({ env });
  let data;
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    data = parseToml(raw);
    if (!data || typeof data !== "object") return null;
  } catch {
    return null;
  }

  // Load encrypted password from credentials file
  const encryptedPassword = loadCredentials({ env });
  if (encryptedPassword) {
    data.zentaoPassword = encryptedPassword;
  }

  // Migrate: if plaintext password still in config.toml, move to encrypted file
  if (data.zentaoPassword && !encryptedPassword) {
    saveCredentials(data.zentaoPassword, { env });
    // Remove plaintext password from TOML
    delete data.zentaoPassword;
    fs.writeFileSync(filePath, toToml(data), { encoding: "utf8", mode: 0o600 });
    // Reload the config without password in TOML
    const raw = fs.readFileSync(filePath, "utf8");
    data = parseToml(raw);
    data.zentaoPassword = loadCredentials({ env });
  }

  return data;
}

export function saveConfig(config, { env = process.env } = {}) {
  const filePath = getConfigPath({ env });
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  // Save password to encrypted credentials file
  if (config.zentaoPassword) {
    saveCredentials(config.zentaoPassword, { env });
  }

  // Save non-sensitive config to TOML (without password)
  fs.writeFileSync(filePath, toToml(config), { encoding: "utf8", mode: 0o600 });
  return filePath;
}
