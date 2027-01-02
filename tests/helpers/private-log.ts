import commandsRouter from "../../src/server/routes/extensions/commands";
import pluginRoutesRouter from "../../src/server/routes/extensions/plugin-routes";
import { initPlugins } from "../../src/server/extensions/commands/registry";
import { initInterceptors } from "../../src/server/extensions/interceptors/registry";
import { initPluginRoutes } from "../../src/server/extensions/plugin-routes/registry";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import { runSlotPlugins } from "../../src/server/extensions/slots/run";
import { initThemes } from "../../src/server/extensions/themes/registry";
import { setSettings } from "../../src/server/utils/settings/plugin-settings";
import { updateInstanceSettings } from "../../src/server/utils/settings/server-settings";

const OTHER_SLOT = "wikipedia-slot";
const LOCAL_HOSTS = ["127.0.0.1", "elsewhere.invalid", ""];
const realFetch = globalThis.fetch;
globalThis.fetch = Object.assign(
  async (...given: Parameters<typeof fetch>): Promise<Response> => {
    const { hostname } = new URL(
      given[0] instanceof Request ? given[0].url : given[0],
    );
    if (!LOCAL_HOSTS.includes(hostname))
      throw new Error("This test stays on this machine");
    return realFetch(...given);
  },
  realFetch,
);

const [words, ...ways] = process.argv.slice(2);
const q = encodeURIComponent(words);

await setSettings(OTHER_SLOT, { disabled: "true" });
await updateInstanceSettings({ proxyEnabled: "false" });
await initThemes();
await initPlugins();
await initSlotPlugins();
await initInterceptors();
await initPluginRoutes();

const askAll = async (): Promise<void> => {
  for (const way of ways) {
    for (const kind of ["logs", "throws", "global"]) {
      const command = await commandsRouter.request(
        `/api/command?q=!${kind}${encodeURIComponent(` ${way} `)}${q}`,
      );
      const route = await pluginRoutesRouter.request(
        `/api/plugin/${kind}/go?way=${way}&q=${q}`,
      );
      console.log(`asked ${kind} ${way} ${command.status} ${route.status}`);
      await runSlotPlugins(`${kind} ${way} ${words}`);
    }
  }
};

await askAll();
await updateInstanceSettings({
  proxyEnabled: "true",
  proxyUrls: "http://127.0.0.1:9",
});
await askAll();
process.exit(0);
