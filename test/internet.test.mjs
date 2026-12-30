import assert from "node:assert/strict";
import test from "node:test";
import { cleanProvider, formatBytes, formatMs, formatPage, formatReason, jitter, networkName, parseTrace } from "../internet.js";

test("reads the answer of Cloudflare", () => {
  assert.deepEqual(parseTrace("ip=192.0.2.1\nuag=a=b\n\n"), { ip: "192.0.2.1", uag: "a=b" });
});

test("makes the name that gives the network of an address", () => {
  assert.equal(networkName("192.0.2.1"), "1.2.0.192.origin.asn.cymru.com");
  const zeros = "0.".repeat(20);
  assert.equal(networkName("2001:db8::1"), `1.${zeros}0.0.0.8.b.d.0.1.0.0.2.origin6.asn.cymru.com`);
  assert.equal(networkName("2001:db8::1"), networkName("2001:db8:0:0:0:0:0:1"));
});

test("shows a provider with its normal name", () => {
  assert.equal(cleanProvider("16509 | US | arin | 2000-05-04 | AMAZON-02 - Amazon.com, Inc., US"), "Amazon.com, Inc.");
  assert.equal(cleanProvider("1 | IN | apnic | 2010-01-01 | EXAMPLE-AS-AP Example Broadband Limited, IN"), "Example Broadband Limited");
  assert.equal(cleanProvider("1 | IN | apnic | 2010-01-01 | EXAMPLE, IN"), "EXAMPLE");
});

test("shows times and sizes", () => {
  assert.equal(jitter([12, 10, 18]), 5);
  assert.equal(jitter([12]), 0);
  assert.equal(formatMs(84.4), "84 ms");
  assert.equal(formatMs(1240), "1.2 sec");
  assert.equal(formatBytes(2_140_000), "2.1 MB");
  assert.equal(formatBytes(8400), "9 KB");
});

const TIMES = {
  protocol: "h2", status: 200, isFromWorker: false, isFromCache: false, redirect: 0, dns: 5, connect: 40, tls: 25,
  wait: 90, paint: 400, largest: 700, load: 1500, requests: 12, isFull: false, cached: 3, bytes: 1_500_000, isHidden: true,
  slowFile: { url: "https://a.example/x/app.js?v=1", time: 812 },
  slowCalls: [{ url: "https://a.example/api/list?x=1", time: 1240 }, { url: "https://b.example/v1/me", time: 90 }],
};
const LOG = {
  start: 1, isWhole: true, bytes: 2_000_000, unsized: 0, failed: 2,
  main: { ip: "192.0.2.1", status: 200, server: "nginx", cache: "HIT", requestId: "abc" },
  failures: [
    { reason: "500", method: "POST", url: "https://a.example/api/save" },
    { reason: "net::ERR_NAME_NOT_RESOLVED", method: "GET", url: "https://b.example/x" },
  ],
};
const rowsOf = (page) => Object.fromEntries(page.rows);

test("describes a page", () => {
  const page = formatPage(TIMES, LOG, "a.example");
  const rows = rowsOf(page);
  assert.equal(page.state, "200 · HTTP/2");
  assert.deepEqual(page.numbers, [["First answer", "90 ms"], ["First content", "400 ms"], ["Page loaded", "1.5 sec"]]);
  assert.deepEqual(page.steps.map(([label, , text]) => `${label} ${text}`), ["DNS 5 ms", "Connect 15 ms", "TLS 25 ms", "Answer 90 ms"]);
  assert.equal(rows["Largest content"], "700 ms");
  assert.equal(rows.Requests, "12, 3 from cache");
  assert.equal(rows["Slowest file"], "812 ms, app.js");
  assert.equal(rows.Server, "nginx, 192.0.2.1");
  assert.equal(rows["Server cache"], "HIT");
  assert.equal(rows["Request ID"], "abc");
  assert.equal(rows["Page from"], undefined);
});

test("lists failed requests and slow API calls without secrets", () => {
  const page = formatPage(TIMES, LOG, "a.example");
  assert.equal(rowsOf(page).Failed, "2");
  assert.deepEqual(page.failures, [["500", "POST /api/save"], ["DNS failed", "GET b.example/x"]]);
  assert.deepEqual(page.calls, [["1.2 sec", "/api/list"], ["90 ms", "b.example/v1/me"]]);
});

test("explains the errors of Chrome", () => {
  assert.equal(formatReason("404"), "404");
  assert.equal(formatReason("net::ERR_CERT_DATE_INVALID"), "Bad certificate");
  assert.equal(formatReason("net::ERR_HTTP2_PROTOCOL_ERROR"), "Http2 protocol error");
});

test("says if a size is exact", () => {
  const size = (times, log) => rowsOf(formatPage({ ...TIMES, ...times }, log, "a.example")).Size;
  assert.equal(size({}, LOG), "2.0 MB");
  assert.equal(size({}, { ...LOG, unsized: 1 }), "At least 2.0 MB");
  assert.equal(size({ isFromWorker: true }, LOG), "At least 2.0 MB");
  assert.equal(size({}, null), "At least 1.5 MB");
  assert.equal(size({ isHidden: false }, null), "1.5 MB");
});

test("leaves out what is not known", () => {
  const times = { ...TIMES, dns: 0, connect: 0, tls: 0, protocol: "", requests: 251, cached: 0, isFull: true, slowCalls: [] };
  const page = formatPage(times, null, "a.example");
  const rows = rowsOf(page);
  assert.equal(page.state, "200");
  assert.deepEqual([page.steps, page.failures, page.calls], [[], [], []]);
  assert.equal(rows.Requests, "251 or more");
  assert.equal(rows.Failed, undefined);
  assert.equal(rows.Server, undefined);
  assert.equal(rowsOf(formatPage(times, { ...LOG, failed: 0, failures: [] })).Failed, "None");
  assert.equal(rowsOf(formatPage({ ...times, isFromWorker: true }, null))["Page from"], "Service worker, in your browser");
});
