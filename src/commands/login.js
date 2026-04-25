import process from "node:process";
import readline from "node:readline";
import { hasHelpFlag, parseCliArgs, getOption } from "../cli/args.js";
import { saveConfig } from "../config/store.js";
import { ZentaoClient } from "../zentao/client.js";

function printHelp() {
  process.stdout.write(`zentao login - save credentials locally\n\n`);
  process.stdout.write(`Usage:\n`);
  process.stdout.write(`  zentao login --zentao-url=... --zentao-account=... --zentao-password=... [--yes]\n`);
  process.stdout.write(`\n`);
  process.stdout.write(`Notes:\n`);
  process.stdout.write(`  Password is stored encrypted in a separate file; other settings in TOML.\n`);
}

async function prompt(question, { hidden = false } = {}) {
  if (!hidden || !process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      return await new Promise((resolve) => rl.question(question, resolve));
    } finally {
      rl.close();
    }
  }

  // Hidden input (e.g. password) using raw mode
  process.stdout.write(question);
  return new Promise((resolve) => {
    const stdin = process.stdin;
    stdin.setRawMode(true);
    let value = "";
    const onData = (ch) => {
      const c = ch.toString();
      if (c === "\n" || c === "\r") {
        stdin.setRawMode(false);
        stdin.removeListener("data", onData);
        stdin.pause();
        process.stdout.write("\n");
        resolve(value);
      } else if (c === "\u007f" || c === "\b") {
        // Backspace
        if (value.length > 0) value = value.slice(0, -1);
      } else if (c === "\u0003") {
        // Ctrl+C
        stdin.setRawMode(false);
        stdin.removeListener("data", onData);
        stdin.pause();
        process.stdout.write("\n");
        process.exit(1);
      } else {
        value += c;
      }
    };
    stdin.resume();
    stdin.on("data", onData);
  });
}

export async function runLogin({ argv = [], env = process.env } = {}) {
  if (hasHelpFlag(argv)) {
    printHelp();
    return;
  }

  const cliArgs = parseCliArgs(argv);
  const yes = Boolean(cliArgs.yes);
  let baseUrl = getOption(cliArgs, env, "ZENTAO_URL", "zentao-url");
  let account = getOption(cliArgs, env, "ZENTAO_ACCOUNT", "zentao-account");
  let password = getOption(cliArgs, env, "ZENTAO_PASSWORD", "zentao-password");

  if (!baseUrl && !yes) baseUrl = String(await prompt("ZENTAO_URL: ")).trim();
  if (!account && !yes) account = String(await prompt("ZENTAO_ACCOUNT: ")).trim();
  if (!password && !yes) password = String(await prompt("ZENTAO_PASSWORD: ", { hidden: true })).trim();

  if (!baseUrl || !account || !password) {
    throw new Error("Missing credentials. Provide flags/env, or run interactively.");
  }

  // Verify credentials by requesting a token.
  const client = new ZentaoClient({ baseUrl, account, password });
  await client.ensureToken();

  const filePath = saveConfig(
    {
      zentaoUrl: baseUrl,
      zentaoAccount: account,
      zentaoPassword: password,
    },
    { env }
  );

  process.stdout.write(`Logged in as ${account}\n`);
  process.stdout.write(`Saved to ${filePath}\n`);
}
