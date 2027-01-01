import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { FakeElement, installFakeDom } from "../../helpers/fake-dom";
import { Card } from "../../../src/shared/ui/components/primitives/card";
import { Image } from "../../../src/shared/ui/components/primitives/image";
import { Result } from "../../../src/shared/ui/components/search/result";
import { render } from "../../../src/shared/ui/tribute/dom";
import type { VNode } from "../../../src/shared/ui/tribute/types";

let restore: () => void;
beforeAll(() => {
  restore = installFakeDom();
});
afterAll(() => restore());

const PICTURE = "/a.png";
const LAZY_THEN_SRC = ["loading", "src"];

const into = (host: FakeElement, node: VNode): void =>
  render(node, host as unknown as Element);

const pictures = (el: FakeElement): FakeElement[] =>
  el.children.flatMap((child) =>
    child.localName === "img" ? [child] : pictures(child),
  );

const loadOrders = (host: FakeElement): string[][] =>
  pictures(host).map((img) =>
    [...img.attributes.keys()].filter((name) => LAZY_THEN_SRC.includes(name)),
  );

describe("lazy images", () => {
  const cases: [string, number, () => VNode][] = [
    ["an img", 1, () => <img src={PICTURE} loading="lazy" />],
    ["Image", 1, () => <Image src={PICTURE} />],
    ["Card with a picture", 1, () => <Card title="a" image={PICTURE} />],
    ["Card with a favicon", 1, () => <Card title="a" favicon={PICTURE} />],
    [
      "Result",
      2,
      () => (
        <Result
          title="a"
          url="https://example.com"
          image={PICTURE}
          favicon={PICTURE}
        />
      ),
    ],
  ];

  test.each(cases)(
    "%s is lazy before it gets its address",
    (_name, count, draw) => {
      const host = new FakeElement("div");
      into(host, draw());
      expect(loadOrders(host)).toEqual(Array(count).fill(LAZY_THEN_SRC));
    },
  );

  test("an img that gets its address later is lazy first too", () => {
    const host = new FakeElement("div");
    into(host, <img alt="" />);
    into(host, <img alt="" src={PICTURE} loading="lazy" />);
    expect(loadOrders(host)).toEqual([LAZY_THEN_SRC]);
  });
});
