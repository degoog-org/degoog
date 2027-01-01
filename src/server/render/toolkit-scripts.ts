import { pageScript } from "../extensions/toolkit/page-script";
import { toolkitRoutes } from "../extensions/toolkit/route-address";
import { getPluginNamespace, getToolkitFolders } from "../utils/extension-support/plugin-assets";
import { scriptVersion } from "../utils/net/asset-version";

export const PAGE_SCRIPT_PATH = "/extensions/:folder/page.client.js";

const _script = (folder: string, dir: string): Promise<string> =>
  pageScript({ folder, dir, routes: toolkitRoutes(folder), namespace: getPluginNamespace(folder) ?? "" });

export const findPageScript = async (folder: string): Promise<{ code: string; version: string } | null> => {
  const dir = (await getToolkitFolders()).get(folder);
  const code = dir ? await _script(folder, dir) : "";
  return code ? { code, version: scriptVersion(folder, code) } : null;
};

export const pageScriptTags = async (): Promise<string[]> => {
  const folders = [...(await getToolkitFolders()).keys()];
  const scripts = await Promise.all(folders.map(findPageScript));
  return scripts.flatMap((script, i) =>
    script
      ? [`<script type="module" src="${PAGE_SCRIPT_PATH.replace(":folder", folders[i])}?v=${script.version}"></script>`]
      : [],
  );
};
