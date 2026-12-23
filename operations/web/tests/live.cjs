const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "eye-test-"));
const url = "https://thegreatkashif.github.io/eye-osint/";
const launch = () =>
  chromium.launchPersistentContext(profile, {
    executablePath: process.env.EYE_TEST_BROWSER || "/usr/bin/google-chrome",
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
const errors = [];
async function start(browser, offline = false) {
  const p = browser.pages()[0];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(40000);
  if (process.env.EYE_STAGE_URL)
    await p.route(url + "**", async (route) => {
      const r = await route.fetch({
        url: route.request().url().replace(url, process.env.EYE_STAGE_URL),
      });
      await route.fulfill({ response: r });
    });
  if (offline)
    await p.route("https://eye-osint-feeds-k19.netlify.app/**", (r) =>
      r.abort(),
    );
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await p.locator(".layer").first().waitFor();
  return p;
}
(async () => {
  let b = await launch();
  try {
    let p = await start(b);
    try {
      await p.waitForFunction(
        () =>
          document.querySelectorAll(".segments [data-status=LIVE]").length ===
          9,
      );
    } finally {
      console.log("feeds", await p.locator(".layer").allTextContents());
    }
    await p.locator(".desks button").filter({ hasText: "Hazards" }).click();
    await p.getByLabel("Filter reports").fill("USGS");
    await p.locator(".stream .event").first().click();
    await p.getByLabel("Review note").fill("Unsaved draft recovery test");
    await p.getByText(/Saved on this device · Notes/).waitFor();
    await b.close();
    b = await launch();
    p = await start(b, true);
    await p.locator(".shiftBtn").click();
    await p.getByText("Unsaved draft recovery test").waitFor();
    console.log("Draft survived full browser restart");
    await p.keyboard.press("Escape");
    await p.waitForFunction(
      () =>
        document.querySelectorAll(".segments [data-status=LIVE]").length === 3,
    );
    assert.equal(
      await p
        .locator(".layer")
        .filter({ hasText: /KEV.*LIVE/ })
        .count(),
      0,
    );
    console.log(
      "Isolated relay failure",
      await p.locator(".layer").allTextContents(),
    );
    await p.locator(".shiftBtn").click();
    p.once("dialog", (d) => d.accept());
    await p.getByText("Clear saved log").click();
    await p.getByText("Download shift log · 0").waitFor();
    await p.reload();
    await p.locator(".shiftBtn").click();
    await p.getByText(/Saved on this device/).waitFor();
    assert.equal(await p.locator(".modal article").count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})();
