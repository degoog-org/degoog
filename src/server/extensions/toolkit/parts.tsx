import { SlotPanelPosition } from "../../../shared/search-types";
import { CommandResult } from "../../../shared/ui/components/search/command-result";
import { renderHtml } from "../../../shared/ui/tribute/html";
import { RawDogIt } from "../../../shared/ui/tribute/rawdogit";
import type { PluginType } from "../../../shared/extension-meta";
import type {
  BangCommand,
  GetFieldOptions,
  PartlessExtension,
  PluginRoute,
  QueryInterceptor,
  SearchResultTab,
  SlotPlugin,
} from "../../types/extension";
import type { SettingValue } from "../../utils/settings/plugin-settings";
import { isPlainObject, toAnswer, toHtml } from "./answer";
import { hidingAddresses } from "./errors";
import { tellingFailure } from "./failed-part";
import { tellForgottenReturn } from "./forgotten-return";
import type { ExtensionHome, ShownMeta } from "./home";
import {
  HEADER_POSITION,
  HOME_POSITION,
  type PagePlace,
  type ExtensionDefinition,
  type ToolkitCommand,
  type ToolkitInterceptor,
  type ToolkitRoute,
  type ToolkitSlot,
  type ToolkitTab,
  type Visitor,
} from "./types";

type Part = ToolkitCommand | ToolkitSlot | ToolkitTab | ToolkitInterceptor;

const HTML_TYPE = "text/html; charset=utf-8";

const _homes = new WeakMap<object, ExtensionHome>();
const _places = new WeakMap<object, PagePlace>();
const _options = new WeakMap<object, (locale?: string) => GetFieldOptions>();

export const isToolkitPart = (part: object): boolean => _homes.has(part);

export const metaInWords = <M extends ShownMeta>(
  part: object,
  meta: M,
  locale?: string,
): M => _homes.get(part)?.metaIn(meta, locale) ?? meta;

export const tabName = (tab: SearchResultTab, locale?: string): string => {
  const home = _homes.get(tab);
  return home && !home.definition.tab?.name ? home.nameIn(locale) : tab.name;
};

export const fieldOptionsIn = (
  part: object,
  locale?: string,
): GetFieldOptions | undefined => _options.get(part)?.(locale);

export const placeOf = (slot: object): PagePlace | undefined =>
  _places.get(slot);

const _visitor = (given?: Partial<Visitor>): Visitor => ({
  authenticated: given?.authenticated === true,
  clientIp: given?.clientIp,
  locale: given?.locale,
});

const _toCore = <T extends object>(
  home: ExtensionHome,
  part: Partial<Part>,
  changes: Partial<T>,
): T => {
  const { definition, manifest, schema } = home;
  const ask = part.getFieldOptions ?? definition.getFieldOptions;
  const core = Object.create(
    part,
    Object.getOwnPropertyDescriptors({
      name: part.name ?? definition.name,
      description:
        ("description" in part ? part.description : undefined) ??
        definition.description ??
        "",
      isClientExposed: part.isClientExposed ?? definition.isClientExposed,
      needsAppRestart: part.needsAppRestart ?? definition.needsAppRestart,
      settingsSchema: manifest ? [] : schema,
      getFieldOptions:
        ask &&
        ((...given: Parameters<GetFieldOptions>) =>
          fieldOptionsIn(core)?.(...given)),
      init: hidingAddresses(async (): Promise<void> => {
        await home.start();
        await part.init?.call(core, await home.context({}));
      }),
      configure: (settings: Record<string, SettingValue>): void => {
        definition.configure?.(settings);
        part.configure?.call(core, settings);
      },
      ...changes,
    }),
  ) as T;
  home.parts.push(core);
  _homes.set(core as object, home);
  if (ask) {
    _options.set(core as object, (locale) =>
      hidingAddresses(async (key, values, signal) =>
        ask.call(core, key, values, signal, await home.context({ locale })),
      ),
    );
  }
  return core;
};

export const toCommand = (
  home: ExtensionHome,
  part: ToolkitCommand,
): BangCommand => {
  const core: BangCommand = _toCore<BangCommand>(home, part, {
    supportsNojs: part.supportsNojs ?? true,
    execute: hidingAddresses(async (args, given) => {
      const ctx = await home.context({
        ..._visitor(given),
        page: given?.page ?? 1,
        searchType: given?.searchType,
        engines: given?.engines,
        bangs: given?.bangs,
        nojs: given?.nojs === true,
      });
      const answered = await part.execute.call(core, args, ctx);
      tellForgottenReturn(answered, home.folder, "the command");
      const { title, html, ...answer } = toAnswer(answered);
      const inside = await toHtml(html, ctx);
      return {
        ...answer,
        title: title ?? home.nameIn(ctx.locale),
        html:
          inside &&
          renderHtml(
            <CommandResult extension={home.folder} wide={part.wide}>
              <RawDogIt html={inside} />
            </CommandResult>,
          ),
      };
    }),
  });
  return core;
};

const NO_PANEL = "there is no panel";
const NOT_A_PANEL = {
  position: SlotPanelPosition.AboveResults,
  trigger: () => false,
};

const _pagePlace = ({ position }: ToolkitSlot): PagePlace | undefined =>
  position === HOME_POSITION || position === HEADER_POSITION
    ? position
    : undefined;

export const toSlot = (home: ExtensionHome, part: ToolkitSlot): SlotPlugin => {
  const place = _pagePlace(part);
  const isWide = part.position === HOME_POSITION && part.wide === true;
  const show: SlotPlugin["execute"] = hidingAddresses(async (query, given) => {
    const ctx = await home.context({
      ..._visitor(given),
      results: given?.results,
      nojs: given?.nojs === true,
    });
    const answered = await part.execute.call(core, query, ctx);
    tellForgottenReturn(answered, home.folder, "the slot");
    const { title, html } = toAnswer(answered);
    const inside = await toHtml(html, ctx);
    return {
      title,
      html:
        inside &&
        renderHtml(
          <div data-ext={home.folder} data-wide={isWide}>
            <RawDogIt html={inside} />
          </div>,
        ),
    };
  });
  const isToldByCore =
    place !== undefined || part.position === SlotPanelPosition.AtAGlance;
  const core: SlotPlugin = _toCore<SlotPlugin>(home, part, {
    ...(place
      ? NOT_A_PANEL
      : {
          trigger: tellingFailure(
            home.folder,
            "the slot's trigger",
            NO_PANEL,
            (query) => part.trigger!.call(core, query),
          ),
        }),
    supportsNojs: part.supportsNojs ?? true,
    execute: isToldByCore
      ? show
      : tellingFailure(home.folder, "the slot", NO_PANEL, show),
  });
  if (place) _places.set(core, place);
  return core;
};

export const toTab = (
  home: ExtensionHome,
  part: ToolkitTab,
): SearchResultTab => {
  const search = part.executeSearch;
  if (!search) return _toCore<SearchResultTab>(home, part, {});
  const core: SearchResultTab = _toCore<SearchResultTab>(home, part, {
    executeSearch: hidingAddresses(async (query, page = 1, given) =>
      search.call(
        core,
        query,
        await home.context({ ..._visitor(given), page }),
      ),
    ),
  });
  return core;
};

export const toInterceptor = (
  home: ExtensionHome,
  part: ToolkitInterceptor,
): QueryInterceptor => {
  const core: QueryInterceptor = _toCore<QueryInterceptor>(home, part, {
    intercept: tellingFailure(
      home.folder,
      "the interceptor",
      "the search goes on without it",
      hidingAddresses(async (query, given) => {
        const answer = await part.intercept.call(
          core,
          query,
          await home.context({ lang: given?.lang }),
        );
        tellForgottenReturn(answer, home.folder, "the interceptor");
        return answer ?? { query };
      }),
    ),
  });
  return core;
};

const _typeOf = ({
  searchButtons,
  settingsLogin,
  routes,
}: ExtensionDefinition): PluginType => {
  if (searchButtons) return "searchBarAction";
  if (settingsLogin) return "login";
  return routes ? "route" : "page";
};

export const toPartless = (home: ExtensionHome): PartlessExtension =>
  _toCore<PartlessExtension>(
    home,
    {},
    {
      settingsId: home.settingsId(),
      settingsSchema: home.schema,
      pluginType: _typeOf(home.definition),
    },
  );

export const toRoute = (
  home: ExtensionHome,
  route: ToolkitRoute,
): PluginRoute => ({
  ...route,
  rateLimit: route.rateLimit ?? true,
  handler: hidingAddresses(async (request, { authenticated }, visit) => {
    const ctx = await home.context({
      ..._visitor({ ...(await visit?.()), authenticated }),
      query: Object.fromEntries(new URL(request.url).searchParams),
    });
    const answer = await route.handler(request, ctx);
    if (answer instanceof Response) return answer;
    tellForgottenReturn(answer, home.folder, `the route ${route.path}`);
    if (isPlainObject(answer)) {
      throw new TypeError(
        `${route.path} returned an object. Return a component or Response.json(...)`,
      );
    }
    return new Response(await toHtml(answer, ctx), {
      headers: { "Content-Type": HTML_TYPE },
    });
  }),
});
