import { CommandResult } from "../../../shared/ui/components/search/command-result";
import { renderHtml } from "../../../shared/ui/tribute/html";
import { RawDogIt } from "../../../shared/ui/tribute/rawdogit";
import type {
  BangCommand,
  PluginRoute,
  QueryInterceptor,
  SearchResultTab,
  SlotPlugin,
} from "../../types/extension";
import type { SettingValue } from "../../utils/settings/plugin-settings";
import { isPlainObject, toAnswer, toHtml } from "./answer";
import { hidingAddresses } from "./errors";
import { tellForgottenReturn } from "./forgotten-return";
import type { ExtensionHome } from "./home";
import type {
  ToolkitCommand,
  ToolkitInterceptor,
  ToolkitRoute,
  ToolkitSlot,
  ToolkitTab,
  Visitor,
} from "./types";

type Part = ToolkitCommand | ToolkitSlot | ToolkitTab | ToolkitInterceptor;

const HTML_TYPE = "text/html; charset=utf-8";

const _parts = new WeakSet<object>();

export const isToolkitPart = (part: object): boolean => _parts.has(part);

const _visitor = (given?: Partial<Visitor>): Visitor => ({
  authenticated: given?.authenticated === true,
  clientIp: given?.clientIp,
  locale: given?.locale,
});

const _toCore = <T extends object>(home: ExtensionHome, part: Part, changes: Partial<T>): T => {
  const { definition, manifest, schema } = home;
  const core = Object.create(
    part,
    Object.getOwnPropertyDescriptors({
      name: part.name ?? definition.name,
      description: ("description" in part ? part.description : undefined) ?? definition.description ?? "",
      isClientExposed: part.isClientExposed ?? definition.isClientExposed,
      needsAppRestart: part.needsAppRestart ?? definition.needsAppRestart,
      settingsSchema: manifest ? [] : schema,
      getFieldOptions: part.getFieldOptions ?? definition.getFieldOptions,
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
  _parts.add(core as object);
  return core;
};

export const toCommand = (home: ExtensionHome, part: ToolkitCommand): BangCommand => {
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
            <CommandResult extension={home.folder}><RawDogIt html={inside} /></CommandResult>,
          ),
      };
    }),
  });
  return core;
};

export const toSlot = (home: ExtensionHome, part: ToolkitSlot): SlotPlugin => {
  const core: SlotPlugin = _toCore<SlotPlugin>(home, part, {
    supportsNojs: part.supportsNojs ?? true,
    execute: hidingAddresses(async (query, given) => {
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
        html: inside && renderHtml(<div data-ext={home.folder}><RawDogIt html={inside} /></div>),
      };
    }),
  });
  return core;
};

export const toTab = (home: ExtensionHome, part: ToolkitTab): SearchResultTab => {
  const search = part.executeSearch;
  if (!search) return _toCore<SearchResultTab>(home, part, {});
  const core: SearchResultTab = _toCore<SearchResultTab>(home, part, {
    executeSearch: hidingAddresses(async (query, page = 1, given) =>
      search.call(core, query, await home.context({ ..._visitor(given), page }))),
  });
  return core;
};

export const toInterceptor = (home: ExtensionHome, part: ToolkitInterceptor): QueryInterceptor => {
  const core: QueryInterceptor = _toCore<QueryInterceptor>(home, part, {
    intercept: hidingAddresses(async (query, given) =>
      part.intercept.call(core, query, await home.context({ lang: given?.lang }))),
  });
  return core;
};

export const toRoute = (home: ExtensionHome, route: ToolkitRoute): PluginRoute => ({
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
      throw new TypeError(`${route.path} returned an object. Return a component or Response.json(...)`);
    }
    return new Response(await toHtml(answer, ctx), { headers: { "Content-Type": HTML_TYPE } });
  }),
});
