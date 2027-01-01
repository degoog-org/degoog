import {
  browserContext,
  type ExtensionSource,
  type PageContext,
} from "./context";

export function startPage(
  run: (ctx: PageContext) => void,
  source: ExtensionSource,
): void {
  run(browserContext(source));
}
