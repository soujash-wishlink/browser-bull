import assert from "node:assert/strict";
import test from "node:test";
import { cleanProvider, formatBytes, formatMs, formatPage, jitter, networkName, parseTrace } from "../internet.js";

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
  assert.equal(formatBytes(8400), "8 KB");
});

const TIMES = {
  protocol: "h2", status: 200, dns: 5, connect: 40, tls: 25, wait: 90, paint: 400, load: 1500,
  requests: 12, cached: 3, failed: 0, bytes: 1_500_000, isHidden: true, slowest: { url: "https://a.example/x/app.js?v=1", time: 812 },
};

test("describes a page", () => {
  const page = formatPage(TIMES, { ip: "192.0.2.1", status: 200 });
  const rows = Object.fromEntries(page.rows);
  assert.equal(page.state, "200 · HTTP/2");
  assert.deepEqual(page.numbers, [["First answer", "90 ms"], ["First content", "400 ms"], ["Page loaded", "1.5 sec"]]);
  assert.deepEqual(page.steps.map(([label, , text]) => `${label} ${text}`), ["DNS 5 ms", "Connect 15 ms", "TLS 25 ms", "Answer 90 ms"]);
  assert.equal(rows.Requests, "12, 3 from cache");
  assert.equal(rows.Size, "At least 1.5 MB");
  assert.equal(rows["Slowest file"], "812 ms, app.js");
  assert.equal(rows.Server, "192.0.2.1");
  assert.equal(rows.Failed, undefined);
});

test("leaves out what is not known", () => {
  const page = formatPage({ ...TIMES, dns: 0, connect: 0, tls: 0, protocol: "", requests: 251, cached: 0, isFull: true }, null);
  const rows = Object.fromEntries(page.rows);
  assert.equal(page.state, "200");
  assert.deepEqual(page.steps, []);
  assert.equal(rows.Requests, "251 or more");
  assert.equal(rows.Server, undefined);
});
