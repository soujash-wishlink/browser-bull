import assert from "node:assert/strict";
import { test } from "node:test";

const event = () => ({ addListener() {} });
globalThis.chrome = {
  runtime: {
    onConnect: event(),
    connectNative: () => ({ onMessage: event(), onDisconnect: event(), disconnect() {} }),
  },
  storage: { session: { get: async () => ({}), set() {} } },
  tabs: { onRemoved: event() },
};
const { DOWNLOAD, PLAYER, UPDATE, createSaver, findConflict } = await import("../saver.js");
const { isWorking } = await import("../tasks.js");
const saverOf = createSaver("video", {});
const [first, second] = [saverOf(1), saverOf(2)];

test("each tab has its own state, and one tab can be cancelled alone", () => {
  first.connect(DOWNLOAD);
  second.connect(DOWNLOAD);
  first.task.set({ running: true, percent: 10 });
  second.task.set({ running: true, percent: 60 });
  second.cancel();
  assert.equal(second.port, null);
  assert.equal(first.task.state.percent, 10);
  assert.ok(first.port);
  assert.equal(isWorking(), true);
  first.cancel();
  assert.equal(isWorking(), false);
});

test("downloads run together, but not with an update, and one player at a time", () => {
  first.connect(DOWNLOAD);
  assert.equal(findConflict(DOWNLOAD, second), null);
  assert.equal(findConflict(PLAYER, second), null);
  assert.equal(findConflict(UPDATE, second), "Other videos are saving");
  first.connect(UPDATE);
  assert.equal(findConflict(DOWNLOAD, second), "Downloader is updating");
  first.connect(PLAYER);
  assert.equal(findConflict(PLAYER, second), "Only one at a time");
  assert.equal(findConflict(PLAYER, first), null);
  first.cancel();
  assert.equal(findConflict(PLAYER, second), null);
});
