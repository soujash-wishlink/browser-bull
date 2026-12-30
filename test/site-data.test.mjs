import assert from "node:assert/strict";
import test from "node:test";
import { cleanGraphics, formatCookies, formatSite, listOthers } from "../site-data.js";
import { isSameCompany, siteOf, trackerName } from "../sites.js";

test("finds the site of a host", () => {
  assert.equal(siteOf("www.example.com"), "example.com");
  assert.equal(siteOf("cdn.shop.co.in"), "shop.co.in");
  assert.equal(siteOf("example.com"), "example.com");
  assert.equal(siteOf("192.0.2.1"), "192.0.2.1");
  assert.equal(siteOf("localhost"), "localhost");
});

test("knows the sites of one company", () => {
  assert.ok(isSameCompany("google.co.in", "gstatic.com"));
  assert.ok(!isSameCompany("google.com", "facebook.com"));
  assert.ok(!isSameCompany("notgoogle.com", "google.com"));
});

test("knows common trackers", () => {
  assert.equal(trackerName("https://region1.google-analytics.com/g/collect"), "Google Analytics");
  assert.equal(trackerName("https://www.facebook.com/tr?id=1"), "Facebook");
  assert.equal(trackerName("https://www.facebook.com/page"), null);
  assert.equal(trackerName("https://bat.bing.com/x"), "Microsoft Ads");
  assert.equal(trackerName("https://www.bing.com/"), null);
  assert.equal(trackerName("https://notclarity.ms/"), null);
});

test("lists the other sites, trackers first", () => {
  const sites = { "a.com": { count: 9, tracker: null }, "b.com": { count: 5, tracker: null }, "hotjar.com": { count: 1, tracker: "Hotjar" } };
  const { count, trackers, rows } = listOthers(sites, "a.com");
  assert.deepEqual([count, trackers], [2, 1]);
  assert.deepEqual(rows, [["hotjar.com", "Tracker: Hotjar", true], ["b.com", "5 requests", false]]);
  assert.equal(listOthers(null, "a.com").count, null);
  const maps = listOthers({ "gstatic.com": { count: 31, tracker: null }, "googlesyndication.com": { count: 1, tracker: "Google Ads" } }, "google.com");
  assert.deepEqual([maps.count, maps.trackers], [0, 0]);
  assert.deepEqual(maps.rows[0], ["gstatic.com", "Same company, 31 requests"]);
  const many = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`s${i}.com`, { count: 1, tracker: null }]));
  assert.deepEqual(listOthers(many, "a.com").rows.at(-1), ["And", "3 more"]);
});

test("describes cookies without their values", () => {
  const cookies = [
    { name: "sid", value: "very-secret", expirationDate: 864000 },
    { name: "lang", value: "en" },
    { name: "lang", value: "fr" },
  ];
  const rows = Object.fromEntries(formatCookies(cookies, 0));
  assert.equal(rows.Cookies, "3, 1 KB with each request");
  assert.equal(rows["Stay after closing"], "1, up to 10 days");
  assert.equal(rows["Cookie names"], "lang, sid");
  assert.ok(!JSON.stringify(rows).includes("secret"));
  assert.deepEqual(formatCookies([], 0), [["Cookies", "None"]]);
});

test("shortens the name of the graphics chip", () => {
  assert.equal(cleanGraphics("ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)"), "Apple M3 Pro");
  assert.equal(cleanGraphics("ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)"), "Intel(R) UHD Graphics 620");
  assert.equal(cleanGraphics(null), null);
});

test("describes what a site gets", () => {
  const site = {
    isEncrypted: true, permissions: { Location: "granted", Camera: "denied", Microphone: "prompt" }, pageStorage: 1000, database: 0,
    languages: ["en-GB", "en"], timeZone: "Asia/Kolkata", screen: [1512, 982, 2], isDark: true, cores: 11, memory: 16, graphics: null, speed: 10, from: "",
  };
  const found = formatSite(site, [], { count: 0, trackers: 0, rows: [] }, "Chrome 1, macOS 1", 0);
  assert.deepEqual(found.allowed, [["Allowed", "Location", true], ["Blocked", "Camera"], ["Must ask you", "Microphone"]]);
  const readable = Object.fromEntries(found.readable);
  assert.equal(readable.Screen, "1512 × 982, 2x");
  assert.equal(readable.Memory, "About 16 GB");
  assert.equal(readable.Graphics, undefined);
  assert.equal(readable["You came from"], undefined);
});
