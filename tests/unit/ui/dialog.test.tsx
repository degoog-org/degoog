import { expect, test } from "bun:test";
import { Dialog } from "../../../src/shared/ui/components/overlay/dialog";
import { Modal } from "../../../src/shared/ui/components/overlay/modal";
import { Card } from "../../../src/shared/ui/components/primitives/card";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

const IDS = / id="[^"]*"/g;
const INSIDE =
  /<div class="ext-modal-header">.*<\/div>(?=<\/div><\/div>$|<\/dialog>)/;
const close = (): void => {};

test("Dialog is closed until open, and wide when asked", () => {
  const shown = renderHtml(
    <Dialog title="Themes" onClose={close}>
      a
    </Dialog>,
  );
  expect(shown).toStartWith(`<degoog-dialog><dialog class="ext-modal"`);
  const open = renderHtml(
    <Dialog title="Themes" onClose={close} open wide class="mine">
      a
    </Dialog>,
  );
  expect(open).toStartWith(
    `<degoog-dialog data-open><dialog class="ext-modal ext-modal--wide mine"`,
  );
});

test("Dialog and core's Modal have the same inside", () => {
  const modal = renderHtml(
    <Modal id="m" title="Themes" footer="b">
      <div>a</div>
    </Modal>,
  ).replace(IDS, "");
  const dialog = renderHtml(
    <Dialog title="Themes" footer="b" onClose={close}>
      a
    </Dialog>,
  );
  expect(dialog.match(INSIDE)?.[0]).toBe(modal.match(INSIDE)?.[0] ?? "");
});

test("a Card with onClick has its title as the button", () => {
  expect(renderHtml(<Card title="Zen" onClick={close} />)).toContain(
    `<button class="degoog-card-link" type="button"`,
  );
  expect(() => renderHtml(<Card onClick={close} />)).toThrow("needs a title");
});
