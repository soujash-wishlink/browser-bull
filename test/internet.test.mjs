import assert from "node:assert/strict";
import test from "node:test";
import { cleanProvider, formatBytes, formatDelay, formatMs, formatPage, networkName, parseTrace } from "../internet.js";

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
  assert.equal(formatDelay([12, 10, 18]), "12 ms, varies by 8 ms");
  assert.equal(formatDelay([12, 12]), "12 ms");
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
  const lines = Object.fromEntries(formatPage(TIMES, { ip: "192.0.2.1", status: 200 }));
  assert.equal(lines["Server address"], "192.0.2.1");
  assert.equal(lines.Protocol, "HTTP/2");
  assert.equal(lines.Connect, "15 ms");
  assert.equal(lines.TLS, "25 ms");
  assert.equal(lines.Requests, "12, 3 from cache");
  assert.equal(lines.Downloaded, "At least 1.5 MB");
  assert.equal(lines["Slowest file"], "app.js, 812 ms");
  assert.equal(lines["Failed requests"], undefined);
});

test("says when the connection was open already", () => {
  const lines = Object.fromEntries(formatPage({ ...TIMES, dns: 0, connect: 0, tls: 0 }, null));
  assert.equal(lines["DNS lookup"], "Not needed");
  assert.equal(lines.Connect, "Already open");
  assert.equal(lines.TLS, "Already open");
  assert.equal(lines["Server address"], null);
});
