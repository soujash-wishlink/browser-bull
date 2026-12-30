import assert from "node:assert/strict";
import test from "node:test";
import { describeForPlayer } from "../player-state.js";

const URL = "https://a.com/video";
const show = (state) => describeForPlayer(state && { url: URL, ...state }, URL);

test("starts fresh without a state, or on another page", () => {
  assert.deepEqual(show(null), { step: "idle" });
  assert.deepEqual(show({ running: false, url: null, text: "old" }), { step: "idle" });
  assert.deepEqual(show({ running: true, url: "https://a.com/other", choices: [] }), { step: "idle" });
});

test("shows the sizes and selects the best", () => {
  const choices = [{ side: 2160, size: 9e8 }, { side: 1080, size: 84e6 }, { sound: true, size: 4e6 }];
  const view = show({ running: true, text: "Choose what to save", choices });
  assert.equal(view.step, "choose");
  assert.equal(view.best, 1);
  assert.deepEqual(view.choices[1], { name: "1080p", size: "84 MB" });
});

test("shows the progress and the end", () => {
  assert.deepEqual(show({ running: true, text: "Saving", percent: 41.7 }), { step: "busy", text: "Saving", percent: 41 });
  assert.equal(show({ running: true, url: "https://a.com/other", text: "Saving", percent: 5 }).step, "busy");
  assert.equal(show({ running: false, text: "Saved to Downloads", id: "7" }).action, "show");
  assert.equal(show({ running: false, text: "x", other: "collect" }).label, "Get");
  assert.equal(show({ running: false, text: "Download failed" }).action, "start");
  assert.equal(show({ running: false, text: "Try Record video below" }).text, "Try Record video in the tools");
});
