import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { listThemeOptions } from "../../../src/client/utils/app/theme-choice";
import { BUILT_IN_THEME, INSTANCE_THEME } from "../../../src/shared/settings/theme-choice";
import { SYNC_KEYS, THEME_CHOICE_KEY } from "../../../src/shared/settings/sync";
import * as db from "../../../src/client/utils/storage/db";

const realFetch = globalThis.fetch;
const realWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

let read: ReturnType<typeof spyOn>;

const _serve = (activeId: string | null, saved: string | null): void => {
  const themes = ["zen", "pokemon"].map((id) => ({
    id, name: id, description: "", configurable: false, thumbnail: null,
  }));
  globalThis.fetch = (async () => Response.json({ themes, activeId })) as unknown as typeof fetch;
  read.mockImplementation(async () => saved);
};

const _summary = async (): Promise<string[]> =>
  (await listThemeOptions()).map(
    ({ id, name, isDefault, isActive }) =>
      `${name}=${id}${isDefault ? " default" : ""}${isActive ? " active" : ""}`,
  );

describe("theme options", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "window", {
      value: { scopedT: () => (key: string) => key.split(".").at(-1) },
      configurable: true,
      writable: true,
    });
    read = spyOn(db, "idbGetOrThrow");
  });

  afterEach(() => {
    read.mockRestore();
    globalThis.fetch = realFetch;
    if (realWindow) Object.defineProperty(globalThis, "window", realWindow);
    else Reflect.deleteProperty(globalThis, "window");
  });

  test("the instance default comes first and picking it follows the instance", async () => {
    _serve("zen", null);
    expect(await _summary()).toEqual([
      `zen=${INSTANCE_THEME} default active`,
      `built-in-theme-name=${BUILT_IN_THEME}`,
      "pokemon=pokemon",
    ]);
  });

  test("the visitor's pick is the active one", async () => {
    _serve(null, "pokemon");
    expect(await _summary()).toEqual([
      `built-in-theme-name=${INSTANCE_THEME} default`,
      "zen=zen",
      "pokemon=pokemon active",
    ]);
  });

  test("a pick that was uninstalled shows the instance default as active", async () => {
    _serve("zen", "gone");
    expect((await _summary())[0]).toBe(`zen=${INSTANCE_THEME} default active`);
  });

  test("an admin's own theme is never published as an instance default", () => {
    expect(SYNC_KEYS as readonly string[]).not.toContain(THEME_CHOICE_KEY);
  });
});
