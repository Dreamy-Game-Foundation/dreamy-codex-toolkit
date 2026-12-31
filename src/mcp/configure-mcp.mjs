import fs from "node:fs";
import path from "node:path";
import { atomicJson, readJson } from "../lib/local-data.mjs";
import { runtimeHomes } from "../runtimes/registry.mjs";

function mcpConfigPath(runtime, target) {
  const homes = runtimeHomes();
  if (runtime === "claude") {
    return target === "global"
      ? path.join(path.dirname(homes.claude), ".claude.json")
      : path.join(path.resolve(target), ".mcp.json");
  }
  if (runtime === "antigravity") {
    return target === "global"
      ? path.join(homes.antigravity, "mcp_config.json")
      : path.join(path.resolve(target), ".agents", "plugins", "dreamy-toolkit", "mcp_config.json");
  }
  if (runtime === "codex") {
    return target === "global"
      ? path.join(homes.codex, "config.toml")
      : path.join(path.resolve(target), ".codex", "config.toml");
  }
  throw new Error(`Unsupported MCP runtime: ${runtime}`);
}

function buildServerEntry(runtime, { command, args, url }) {
  if (url) {
    return runtime === "claude"
      ? { type: "http", url }
      : { url };
  }
  if (command) {
    return {
      command,
      ...(Array.isArray(args) && args.length ? { args } : {}),
    };
  }
  throw new Error("MCP configure requires either --url (Streamable HTTP) or --command (Stdio)");
}

export function configureMcp({
  action = "status",
  target = ".",
  runtimes = ["claude"],
  serverName = "unity-mcp",
  command,
  args,
  url,
  dryRun = false,
}) {
  if (!["status", "configure", "remove"].includes(action)) {
    throw new Error(`Unsupported mcp action: ${action}. Use status, configure, or remove`);
  }

  const results = {};
  for (const rt of runtimes) {
    const configFile = mcpConfigPath(rt, target);

    if (rt === "codex") {
      results[rt] = {
        runtime: rt,
        configFile,
        status: action === "status" ? (fs.existsSync(configFile) ? "detected" : "not-configured") : "manual-required",
        reason:
          "Codex uses TOML config.toml; inspect and configure MCP servers explicitly via `codex mcp add` to avoid corrupting user TOML formatting.",
      };
      continue;
    }

    if (rt === "claude" && target === "global" && action !== "status") {
      results[rt] = {
        runtime: rt,
        configFile,
        status: "manual-required",
        reason:
          "Claude Code user-scope MCP servers live in ~/.claude.json alongside live session state; use `claude mcp add --scope user` or `claude mcp remove --scope user` instead of editing ~/.claude.json directly.",
        recommendedCommand:
          action === "remove"
            ? `claude mcp remove --scope user ${serverName}`
            : url
              ? `claude mcp add --scope user --transport http ${serverName} ${url}`
              : `claude mcp add --scope user ${serverName} -- ${command ?? "<cmd>"}${Array.isArray(args) && args.length ? ` ${args.join(" ")}` : ""}`,
      };
      continue;
    }

    const current = readJson(configFile, { mcpServers: {} });
    const servers =
      current && typeof current.mcpServers === "object" && !Array.isArray(current.mcpServers)
        ? { ...current.mcpServers }
        : {};

    if (action === "status") {
      results[rt] = {
        runtime: rt,
        configFile,
        exists: fs.existsSync(configFile),
        servers: Object.keys(servers),
        configured: Object.hasOwn(servers, serverName),
      };
      continue;
    }

    const next = { ...current, mcpServers: servers };
    if (action === "configure") {
      next.mcpServers[serverName] = buildServerEntry(rt, { command, args, url });
    } else if (action === "remove") {
      delete next.mcpServers[serverName];
    }

    if (dryRun) {
      results[rt] = {
        runtime: rt,
        action,
        configFile,
        serverName,
        dryRun: true,
        before: current,
        after: next,
      };
      continue;
    }

    if (fs.existsSync(configFile) && !fs.existsSync(`${configFile}.dreamy-backup`)) {
      fs.copyFileSync(configFile, `${configFile}.dreamy-backup`);
    }
    atomicJson(configFile, next);
    results[rt] = {
      runtime: rt,
      action,
      status: "ok",
      configFile,
      serverName,
    };
  }

  return { action, target, runtimes, results };
}
