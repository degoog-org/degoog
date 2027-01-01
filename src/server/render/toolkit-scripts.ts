import {
  toolkitScript,
  TOOLKIT_SCRIPT,
} from "../extensions/toolkit/browser-toolkit";
import { partNames } from "../extensions/toolkit/client-part";
import { clientFile, pageScript } from "../extensions/toolkit/client-script";
import {
  getPluginNamespace,
  getToolkitFolders,
} from "../utils/extension-support/plugin-assets";
import { scriptVersion } from "../utils/net/asset-version";
import { getBasePath } from "../utils/net/base-url";

export const TOOLKIT_SCRIPT_PATH = `/extensions/${TOOLKIT_SCRIPT}`;
export const CLIENT_SCRIPT_PATH = "/extensions/:folder/:name{.+\\.client\\.js}";

const PAGE_SCRIPT = "page.client.js";

interface Script {
  code: string;
  version: string;
}

const _page = (folder: string, dir: string): Promise<string> =>
  pageScript(dir, {
    base: getBasePath(),
    folder,
    namespace: getPluginNamespace(folder) ?? "",
  });

export const findClientScript = async (
  folder: string,
  name: string,
): Promise<Script | null> => {
  const dir = (await getToolkitFolders()).get(folder);
  if (!dir) return null;
  const code = await (name === PAGE_SCRIPT
    ? _page(folder, dir)
    : clientFile(dir, name));
  return code ? { code, version: scriptVersion(folder, code) } : null;
};

export async function buildForBrowser(folder: string): Promise<void> {
  const dir = (await getToolkitFolders()).get(folder);
  if (!dir) return;
  await Promise.all(
    [PAGE_SCRIPT, ...partNames(dir)].map((name) =>
      findClientScript(folder, name),
    ),
  );
}

const _tag = (path: string, version: string): string =>
  `<script type="module" src="${path}?v=${version}"></script>`;

export const toolkitScriptTag = async (): Promise<string> =>
  _tag(TOOLKIT_SCRIPT_PATH, (await toolkitScript()).version);

export const toolkitScriptTags = async (): Promise<string[]> => {
  const extensions = await getToolkitFolders();
  const folders = [...extensions.keys()];
  const shared = [...extensions.values()].some(
    (dir) => partNames(dir).length > 0,
  )
    ? [await toolkitScriptTag()]
    : [];
  const pages = await Promise.all(
    folders.map((folder) => findClientScript(folder, PAGE_SCRIPT)),
  );
  return [
    ...shared,
    ...pages.flatMap((script, i) =>
      script
        ? [_tag(`/extensions/${folders[i]}/${PAGE_SCRIPT}`, script.version)]
        : [],
    ),
  ];
};
