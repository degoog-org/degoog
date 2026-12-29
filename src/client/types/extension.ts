import type { EngineFilters } from "../../shared/engines/engine-filters";
import type { EngineOrigin } from "../../shared/engines/engine-origins";
import type { ExtensionMeta } from "../../shared/extension-meta";
import type { EngineInput } from "../../shared/engines/engine-input";

export type { ExtensionMeta, PluginType, SearchBarAction } from "../../shared/extension-meta";

export interface AllExtensions {
  engines: ExtensionMeta[];
  plugins: ExtensionMeta[];
  themes: ExtensionMeta[];
  transports: ExtensionMeta[];
  autocomplete: ExtensionMeta[];
  favicon: ExtensionMeta[];
  shortcuts: ExtensionMeta[];
}

export interface Command {
  id: string;
  trigger: string;
  aliases?: string[];
  naturalLanguage?: boolean;
  naturalLanguagePhrases?: string[];
}

export interface EngineRegistry {
  engines: Array<{
    id: string;
    displayName: string;
    primaryType: string;
    searchTypes: string[];
    disabledByDefault?: boolean;
    filters?: EngineFilters;
    regions?: string[];
    input?: EngineInput;
    origin?: EngineOrigin;
  }>;
  defaults?: Record<string, boolean>;
  bangDefaults?: Record<string, boolean>;
  imageQuery?: boolean;
}
