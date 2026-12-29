import assert from "node:assert/strict";
import { test } from "node:test";
import "../mkv.js";
import { formatWait } from "../record.js";

const { header, frame } = globalThis.browserBullMkv;
const hex = (bytes) => Buffer.from(bytes).toString("hex");

test("the file starts with a Matroska header and holds the picture size", () => {
  const start = hex(header({ width: 1920, height: 1080, avcC: new Uint8Array([1, 2, 3]) }));
  assert.ok(start.startsWith("1a45dfa3"));
  assert.ok(start.includes(Buffer.from("matroska").toString("hex")));
  assert.ok(start.includes("63a20100000000000003010203"));
  assert.ok(start.includes("b001000000000000020780"));
  assert.ok(start.includes("ba01000000000000020438"));
});

test("a frame keeps its exact time and its data", () => {
  const data = new Uint8Array([9, 8]);
  const time = 5_000_000_000; // More than 32 bits, about 83 minutes.
  assert.equal(
    hex(frame({ microseconds: time, isKey: true, data })),
    "1f43b675010000000000001d" + "e70100000000000005012a05f200" + "a30100000000000006810000800908",
  );
  assert.ok(hex(frame({ microseconds: 0, isKey: false, data })).endsWith("810000000908"));
});

test("the time to wait is short text", () => {
  assert.equal(formatWait(20), "under 1 min");
  assert.equal(formatWait(61), "2 min");
});
