import { describe, test, expect, beforeAll } from "bun:test";
import {
  initPlugins,
  getCommandInstanceById,
  getCommandRegistry,
  getFilteredCommandRegistry,
  matchBangCommand,
} from "../../src/server/extensions/commands/registry";
import { DEGOOG_ENGINE_ID } from "../../src/server/extensions/engines/builtins/degoog";

describe("commands registry", () => {
  beforeAll(async () => {
    const { initEngines } =
      await import("../../src/server/extensions/engines/loader");
    const origPlugins = process.env.DEGOOG_PLUGINS_DIR;
    const origEngines = process.env.DEGOOG_ENGINES_DIR;
    process.env.DEGOOG_PLUGINS_DIR = "/nonexistent-plugins-dir";
    process.env.DEGOOG_ENGINES_DIR = "/nonexistent-engines-dir";
    await initEngines();
    await initPlugins();
    if (origPlugins !== undefined) process.env.DEGOOG_PLUGINS_DIR = origPlugins;
    else delete process.env.DEGOOG_PLUGINS_DIR;
    if (origEngines !== undefined) process.env.DEGOOG_ENGINES_DIR = origEngines;
    else delete process.env.DEGOOG_ENGINES_DIR;
  });

  test("getCommandInstanceById returns help command by -command id", () => {
    const cmd = getCommandInstanceById("help-command");
    expect(cmd).toBeDefined();
    expect(cmd!.trigger).toBe("help");
  });

  test("matchBangCommand parses leading and trailing bangs", () => {
    const leading = matchBangCommand("!help trailing text");
    expect(leading?.type).toBe("command");
    if (leading?.type === "command") {
      expect(leading.command.trigger).toBe("help");
      expect(leading.args).toBe("trailing text");
    }

    const trailing = matchBangCommand("some query !help");
    expect(trailing?.type).toBe("command");
    if (trailing?.type === "command") {
      expect(trailing.command.trigger).toBe("help");
      expect(trailing.args).toBe("some query");
    }
  });

  test("matchBangCommand returns null without a standalone bang", () => {
    expect(matchBangCommand("help")).toBeNull();
    expect(matchBangCommand("foo!help")).toBeNull();
  });

  test("engine shortcuts follow the bangs the caller allows", async () => {
    const on = await getFilteredCommandRegistry({ [DEGOOG_ENGINE_ID]: true });
    expect(on.map((c) => c.trigger)).toContain("degoog");
    const off = await getFilteredCommandRegistry({ [DEGOOG_ENGINE_ID]: false });
    expect(off.map((c) => c.trigger)).not.toContain("degoog");
    expect(off.map((c) => c.trigger)).toContain("help");
  });

  test("help lists built-ins, tabs and engine shortcuts in the visitor's language", async () => {
    const help = getCommandInstanceById("help-command")!;
    const bangs = { [DEGOOG_ENGINE_ID]: true };
    const { html } = await help.execute("", { authenticated: false, bangs, locale: "it" });
    expect(html).toContain("Ricerca IP");
    expect(html).toContain("Cerca informazioni su un indirizzo IP");
    expect(html).toMatch(/data-help-cat="Built-in">\s*Integrati/);
    expect(html).toContain("Cerca solo su Degoog");
    expect(html).not.toContain("Search only");
  });

  test("commands stay untranslated for callers that pass no locale", () => {
    const ip = getCommandRegistry().find((c) => c.trigger === "ip");
    expect(ip?.name).toBe("IP Lookup");
    expect(ip?.description).toBe("Look up IP address information");
  });

  test("loaded commands have no duplicate triggers", () => {
    const reg = getCommandRegistry();
    const builtinTriggers = reg
      .filter((c) => c.category !== "Engine shortcuts")
      .map((c) => c.trigger);
    const unique = new Set(builtinTriggers);
    expect(unique.size).toBe(builtinTriggers.length);
  });
});
