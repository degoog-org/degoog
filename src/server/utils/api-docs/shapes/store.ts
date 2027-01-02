import { CompatLayerId } from "../../../../shared/engines/compat-layers";
import { ExtensionStoreType } from "../../../types/extension";
import { flag, list, oneOf, shape, text } from "../schema";

const STORE_TYPE = oneOf("store-type", Object.values(ExtensionStoreType));

const REPO_URL = text("repo-url", { example: "https://github.com/degoog-org/extensions.git" });

const REPO_SLUG = text("repo-slug");

export const REPO_SLUG_PARAMS = shape({ repoSlug: REPO_SLUG }, ["repoSlug"]);

export const REPO_URL_BODY = shape({ url: REPO_URL }, ["url"]);

export const REPO_REFRESH_BODY = shape({ url: REPO_URL });

export const REPO_BETA_BODY = shape({ url: REPO_URL, beta: flag("repo-beta") }, ["url", "beta"]);

export const REPO_ASSET_QUERY = shape({ path: text("repo-asset-path") }, ["path"]);

export const STORE_ITEM_BODY = shape(
  { repoUrl: REPO_URL, itemPath: text("item-path", { example: "plugins/weather" }), type: STORE_TYPE },
  ["repoUrl", "itemPath", "type"],
);

export const STORE_ACTION_RESPONSE = shape({
  ok: flag(),
  added: list(text(), "dependencies-added"),
  missing: list(text(), "dependencies-missing"),
});

export const UNTRACKED_BODY = shape(
  { type: STORE_TYPE, folderName: text("folder-name") },
  ["type", "folderName"],
);

export const STORE_SCREENSHOT_PARAMS = shape(
  { repoSlug: REPO_SLUG, type: STORE_TYPE, item: text("item-folder"), filename: text("screenshot-file") },
  ["repoSlug", "type", "item", "filename"],
);

export const COMPAT_LAYER_PARAMS = shape(
  { layer: oneOf("compat-layer", Object.values(CompatLayerId)) },
  ["layer"],
);

export const COMPAT_CODE_BODY = shape({ code: text("compat-code") }, ["code"]);

export const COMPAT_SOURCE_BODY = shape({ source: text("compat-source") }, ["source"]);

export const COMPAT_ENGINES_RESPONSE = shape({ engines: list(shape({ code: text(), name: text(), types: list(text()) })) });
