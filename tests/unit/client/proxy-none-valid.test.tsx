import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { installClientEnv } from "../../helpers/client-env";
import { FakeElement, innerHtmlOf, installFakeDom } from "../../helpers/fake-dom";

type ProxyState = typeof import("../../../src/client/settings/server/proxies/proxy-state");

const WARNING = "settings-page.server.proxy-none-valid";
const toggle = new FakeElement("input") as FakeElement & { checked: boolean };
const list = new FakeElement("div");
let restoreDom: () => void;
let restoreEnv: () => void;
let state: ProxyState;

const _warned = (): boolean => innerHtmlOf(list).includes(WARNING);

const _switch = (on: boolean): void => {
  toggle.checked = on;
  toggle.dispatch("change");
};

const _find = (el: FakeElement, tag: string): FakeElement | undefined =>
  el.tagName === tag ? el : el.children.map((c) => _find(c, tag)).find(Boolean);

const _type = (value: string): void => {
  const input = _find(list, "input")!;
  input.dispatch("input", {
    currentTarget: { value, dataset: { rowId: input.getAttribute("data-row-id") } },
  });
};

beforeAll(async () => {
  restoreEnv = installClientEnv();
  restoreDom = installFakeDom();
  const byId: Record<string, FakeElement> = {
    "settings-proxy-enabled": toggle,
    "settings-proxy-list": list,
  };
  Object.assign(document, {
    getElementById: (id: string) => byId[id] ?? null,
    querySelector: () => null,
    addEventListener: () => {},
  });
  state = await import("../../../src/client/settings/server/proxies/proxy-state");
  state.initProxyList(() => null);
});

afterAll(() => {
  restoreDom();
  restoreEnv();
});

beforeEach(() => _switch(false));

describe("the warning under the proxy list", () => {
  test("shows after loading only when proxies are on and nothing in the list is valid", () => {
    state.loadProxyRows("");
    expect(_warned()).toBe(false);
    _switch(true);
    expect(_warned()).toBe(true);
    state.loadProxyRows("http://proxy.example:8080");
    expect(_warned()).toBe(false);
    state.loadProxyRows("not a proxy");
    expect(_warned()).toBe(true);
  });

  test("goes away once what is typed is a proxy, and comes back when it is cleared", () => {
    state.loadProxyRows("");
    _switch(true);
    _type("socks5://");
    expect(_warned()).toBe(true);
    _type("socks5://proxy.example:1080");
    expect(_warned()).toBe(false);
    _type(" ");
    expect(_warned()).toBe(true);
  });

  test("trusts a line the server fills in from its environment", () => {
    _switch(true);
    state.loadProxyRows("${PROXY_URL}");
    expect(_warned()).toBe(false);
  });

  test("follows the switch", () => {
    state.loadProxyRows("");
    _switch(true);
    expect(_warned()).toBe(true);
    _switch(false);
    expect(_warned()).toBe(false);
  });
});
