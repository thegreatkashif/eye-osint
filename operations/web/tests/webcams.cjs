const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EYE_TEST_BROWSER || "/usr/bin/google-chrome",
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    p.setDefaultTimeout(18000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", (r) => {
      if (
        r.url().includes("/embed/player/") &&
        r.request().resourceType() === "document"
      )
        console.log(
          "Player",
          r.status(),
          new URL(r.url()).pathname.split("/").at(-1),
        );
    });
    await p.goto(process.env.EYE_PUBLIC_URL || "http://127.0.0.1:9188/", {
      waitUntil: "domcontentloaded",
    });
    await p.locator(".camLaunch").click();
    const cards = p.locator(".camList button");
    const menu = p.getByLabel("Continent", { exact: true });
    const regions = await menu.locator("option").allTextContents();
    console.log("World", await p.getByRole("status").innerText());
    for (const r of regions.slice(1)) {
      await menu.selectOption({ label: r });
      console.log(r, await cards.count());
      assert.ok(await cards.count());
    }
    assert.equal(regions.length, 8);
    await menu.selectOption("");
    await p.getByLabel("Search webcams").fill("zzzzzzzzzzzz");
    assert.equal(await cards.count(), 0);
    await p.getByLabel("Search webcams").fill("");
    await p.getByLabel("Live streams only").check();
    console.log("Live", await cards.count());
    assert.ok(await cards.count());
    await cards.first().click();
    const player = p.locator(".camFrame");
    const btn = (name) => p.getByRole("button", { name, exact: true });
    for (const [mode, segment] of [
      ["Live stream", "live"],
      ["Day", "day"],
    ]) {
      const current = btn(mode);
      if ((await current.getAttribute("aria-pressed")) !== "true")
        await current.click();
      await player.waitFor();
      const url = new URL(await player.getAttribute("src"));
      assert.equal(url.hostname, "webcams.windy.com");
      assert.ok(url.pathname.endsWith("/" + segment));
      const frame = await (await player.elementHandle()).contentFrame();
      await frame.waitForLoadState("domcontentloaded");
      await frame.locator("body").waitFor({ state: "attached" });
      await frame.waitForFunction(() =>
        [...document.images].some((img) => img.naturalWidth > 0),
      );
      const play = frame.locator(".play-icon").first();
      await p.waitForTimeout(1000);
      if (await play.isVisible()) {
        const popup = p
          .waitForEvent("popup", { timeout: 5000 })
          .catch(() => null);
        await play.click({ timeout: 8000 });
        const extra = await popup;
        if (extra) {
          await extra.waitForLoadState("domcontentloaded");
          console.log("Opened stream", new URL(extra.url()).hostname);
          await extra.waitForTimeout(5000);
          console.log(
            "Video status",
            await extra.evaluate(() =>
              Array.from(document.querySelectorAll("video")).map((v) => [
                v.readyState,
                v.videoWidth,
                v.currentTime,
              ]),
            ),
            extra.frames().map((f) => f.url().split("/")[2]),
          );
          for (const child of extra.frames()) {
            console.log(
              "Stream media",
              await child
                .evaluate(() => [
                  document.body.innerText.slice(0, 70),
                  Array.from(document.querySelectorAll("video")).map((v) => [
                    v.readyState,
                    v.videoWidth,
                    v.currentTime,
                  ]),
                ])
                .catch(() => null),
            );
          }
          await extra.close();
        }
      }
      console.log(
        mode,
        await frame.evaluate(() => ({
          text: document.body.innerText.slice(0, 110),
          media: Array.from(document.querySelectorAll("img,video,canvas"))
            .map((m) => [
              m.nodeName,
              m.naturalWidth || m.videoWidth || m.width,
              m.readyState,
            ])
            .slice(0, 6),
        })),
      );
    }
    await btn("Show on globe").click();
    await p.locator(".camReturn").click();
    await player.waitFor();
    await btn("← All cameras").click();
    await p.setViewportSize({ width: 375, height: 812 });
    await cards.first().waitFor();
    assert.ok(
      await p.evaluate(() => document.documentElement.scrollWidth <= 375),
    );
    await p.keyboard.press("Escape");
    await p.locator(".camLaunch").waitFor();
    console.log("Globe, navigation, mobile passed", errors);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
