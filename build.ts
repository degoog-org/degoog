import * as sass from "sass";
import * as esbuild from "esbuild";
import { INSTANCE_LANGUAGES } from "./src/shared/settings/instance-language";
import { languageCoverage } from "./src/shared/settings/language-coverage";

const SASS_OPTIONS: sass.Options<"sync"> = { silenceDeprecations: ["import"] };

const result = sass.compile("src/styles/style.scss", SASS_OPTIONS);
await Bun.write("src/public/themes/degoog-theme/style.css", result.css);
await Bun.write(
  "src/public/themes/degoog-theme/style.layered.css",
  `@layer degoog {\n${result.css.replace(/^\uFEFF|@charset "[^"]*";\s*/g, "")}\n}\n`,
);

const nojsResult = sass.compile("src/styles/nojs.scss", SASS_OPTIONS);
await Bun.write("src/public/nojs.css", nojsResult.css);

const toolkitResult = sass.compile("src/styles/toolkit.scss", SASS_OPTIONS);
await Bun.write("src/public/toolkit.css", toolkitResult.css);
console.log("SCSS compiled successfully.");

const LOCALE_DIRS = ["src/locales", "src/public/themes/degoog-theme/locales"];

const readBank = async (dir: string): Promise<Record<string, unknown>> => {
  const bank: Record<string, unknown> = {};
  for (const code of INSTANCE_LANGUAGES) {
    const file = Bun.file(`${dir}/${code}.json`);
    if (await file.exists()) bank[code] = await file.json();
  }
  return bank;
};

const coverage = languageCoverage(await Promise.all(LOCALE_DIRS.map(readBank)));
console.log(
  `Translations: ${Object.entries(coverage).map(([code, percent]) => `${code} ${percent}%`).join(", ")}`,
);

await esbuild.build({
  entryPoints: [
    { in: "src/client/app.ts", out: "app" },
    { in: "src/client/modules/settings/settings.tsx", out: "settings-page" },
  ],
  bundle: true,
  outdir: "src/public",
  format: "esm",
  target: ["es2022"],
  minify: true,
  sourcemap: false,
  define: {
    "process.env.LOG_LEVEL": JSON.stringify(process.env.LOG_LEVEL ?? "info"),
    __LANGUAGE_COVERAGE__: JSON.stringify(coverage),
  },
});

console.log("TypeScript bundled successfully.");
