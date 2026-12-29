import { afterAll, afterEach, expect, setSystemTime, spyOn, test } from "bun:test";
import { useIndexerDir } from "../helpers/indexer-env";

useIndexerDir("degoog-idle-upkeep-");

import * as upkeep from "../../src/server/indexer/words/upkeep";
import { flushQueue, startQueue, stopQueue } from "../../src/server/indexer/queue/queue";

const pass = spyOn(upkeep, "wordPass").mockResolvedValue(undefined);

afterEach(async () => {
  setSystemTime();
  await stopQueue();
});

afterAll(() => pass.mockRestore());

test("upkeep still runs when nothing new is being saved", async () => {
  await startQueue();
  expect(pass).toHaveBeenCalledTimes(1);
  await flushQueue();
  expect(pass).toHaveBeenCalledTimes(1);
  setSystemTime(Date.now() + 61_000);
  await flushQueue();
  expect(pass).toHaveBeenCalledTimes(2);
});
