import {
  type BangCommand,
  type CommandContext,
  type CommandResult,
  type PluginContext,
  TranslateFunction,
} from "../../../../types/extension";
import { getCustomEngineTypes } from "../../../engines/catalog";
import { getEngineShortcutName, getFilteredCommandRegistry } from "../../registry";
import {
  renderEngineTypeCode,
  renderHelpContainer,
  renderPanels,
  renderPrefixHint,
  renderTabButtons,
} from "./render";

const CATEGORY_KEYS: Record<string, string> = {
  "Built-in": "help.category-builtin",
  Plugins: "help.category-plugins",
  "Engine shortcuts": "help.category-engines",
};

let template = "";

export const helpCommand: BangCommand = {
  name: "Help",
  isClientExposed: false,
  get description(): string {
    return this.t!("help.description");
  },
  trigger: "help",
  supportsNojs: true,

  t: TranslateFunction,

  init(ctx: PluginContext): void {
    template = ctx.template;
  },

  async execute(
    _args: string,
    context?: CommandContext,
  ): Promise<CommandResult> {
    const nojs = context?.nojs === true;
    const locale = context?.locale;
    const [commands, engineTypes] = await Promise.all([
      getFilteredCommandRegistry(context?.bangs, locale),
      getCustomEngineTypes(),
    ]);

    const groups: Record<string, typeof commands> = {};
    for (const c of commands) {
      const cat = c.category || this.t!("help.category-other", undefined, locale);
      if (!groups[cat]) groups[cat] = [];
      const engine = c.id ? undefined : getEngineShortcutName(c.trigger);
      groups[cat].push(
        engine
          ? {
              ...c,
              name: this.t!("help.engine-name", { engine }, locale),
              description: this.t!("help.engine-description", { engine }, locale),
            }
          : c,
      );
    }

    const categoryOrder = Object.keys(CATEGORY_KEYS);
    const sortedCategories = Object.keys(groups).sort((a, b) => {
      const ai = categoryOrder.indexOf(a);
      const bi = categoryOrder.indexOf(b);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });

    const aliasesLabel = (aliases: string): string =>
      this.t!("help.aliases", { aliases }, locale);

    const categoryLabel = (category: string): string =>
      CATEGORY_KEYS[category]
        ? this.t!(CATEGORY_KEYS[category], undefined, locale)
        : category;

    const prefixHint =
      engineTypes.length > 0
        ? this.t!(
            "help.prefix-hint",
            { types: engineTypes.map(renderEngineTypeCode).join(", ") },
            locale,
          )
        : "";

    if (!nojs && template) {
      const html = template
        .replace("{{tabButtons}}", renderTabButtons(sortedCategories, groups, categoryLabel))
        .replace(
          "{{panels}}",
          renderPanels(sortedCategories, groups, nojs, aliasesLabel),
        )
        .replace("{{prefixHint}}", renderPrefixHint(prefixHint));
      return { title: this.t!("help.title", undefined, locale), html };
    }

    return {
      title: this.t!("help.title", undefined, locale),
      html: renderHelpContainer({
        nojs,
        searchPlaceholder: nojs ? "" : this.t!("help.search-placeholder", undefined, locale),
        prefixHint,
        categories: sortedCategories,
        groups,
        categoryLabel,
        aliasesLabel,
      }),
    };
  },
};

export default helpCommand;
