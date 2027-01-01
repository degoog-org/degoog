import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  mock,
  test,
} from "bun:test";
import { installClientEnv } from "../../helpers/client-env";

const TOUR_MOD = "../../../src/client/modules/wizard/tour";
const SERVER_MOD = "../../../src/client/modules/wizard/server";
const PENDING = "degoog-wizard-settings-pending";

const runTour = mock(async () => {});
const memory = new Map<string, string>();
const storage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
};
const globals = globalThis as unknown as Record<string, unknown>;
const saved = {
  localStorage: globals.localStorage,
  sessionStorage: globals.sessionStorage,
};

let restore: () => void;
let initSettingsWizard: () => Promise<void>;

const open = async (pathname: string): Promise<boolean> => {
  Object.assign(window, { location: { pathname } });
  await initSettingsWizard();
  return runTour.mock.calls.length > 0;
};

beforeAll(async () => {
  restore = installClientEnv();
  Object.assign(globals, { localStorage: storage, sessionStorage: storage });
  mock.module(TOUR_MOD, () => ({ runTour, isTourActive: () => false }));
  mock.module(SERVER_MOD, () => ({
    fetchWizardDone: async () => false,
    fetchWizardDisabled: async () => false,
    markServerDone: async () => {},
    patchServerWizard: async () => {},
  }));
  ({ initSettingsWizard } =
    await import("../../../src/client/modules/wizard/wizard"));
});

beforeEach(() => {
  memory.clear();
  runTour.mockClear();
});

afterAll(() => {
  Object.assign(globals, saved);
  restore();
});

describe("the tour on a first visit to Settings", () => {
  test.each(["/settings", "/settings/store", "/degoog/settings"])(
    "starts on %s",
    async (path) => {
      expect(await open(path)).toBe(true);
    },
  );

  test.each(["/settings/plugins", "/settings/server", "/degoog/settings/api"])(
    "leaves you on %s",
    async (path) => {
      expect(await open(path)).toBe(false);
    },
  );

  test("starts anywhere once somebody asked for it again", async () => {
    memory.set(PENDING, "true");
    expect(await open("/settings/plugins")).toBe(true);
  });
});
