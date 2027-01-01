import { mkdir, mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { dirname, join } from "path";

export interface PluginFolders {
  dir: string;
  write: (files: Record<string, string>) => Promise<void>;
  close: () => Promise<void>;
}

const ENV = ["DEGOOG_PLUGINS_DIR", "DEGOOG_PLUGIN_SETTINGS_FILE"] as const;

export const openPluginFolders = async (): Promise<PluginFolders> => {
  const root = await mkdtemp(join(tmpdir(), "degoog-toolkit-"));
  const dir = join(root, "plugins");
  await mkdir(dir);
  const before = ENV.map((name) => process.env[name]);
  process.env.DEGOOG_PLUGINS_DIR = dir;
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE = join(root, "plugin-settings.json");
  return {
    dir,
    write: async (files) => {
      for (const [name, text] of Object.entries(files)) {
        await mkdir(dirname(join(dir, name)), { recursive: true });
        await writeFile(join(dir, name), text);
      }
    },
    close: async () => {
      ENV.forEach((name, i) => {
        if (before[i] === undefined) delete process.env[name];
        else process.env[name] = before[i];
      });
      await rm(root, { recursive: true, force: true });
    },
  };
};

export const oldCommand = (trigger: string, answer: string): string =>
  `export default { name: "${trigger}", description: "", trigger: "${trigger}", execute: async () => ({ title: "", html: "${answer}" }) };\n`;
