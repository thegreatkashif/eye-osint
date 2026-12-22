const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EYE_TEST_BROWSER || "/usr/bin/google-chrome",
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    p.setDefaultTimeout(35000);
    // Keep third-party player tests on UTC even on a skewed development host.
    if (process.env.EYE_TEST_SYNC_CLOCK === "yes") {
      const probe = await p.request.head(
        "https://thegreatkashif.github.io/eye-osint/",
      );
      const serverNow =
        Date.parse(probe.headers().date) +
        Number(probe.headers().age || 0) * 1000;
      if (
        Number.isFinite(serverNow) &&
        Math.abs(Date.now() - serverNow) > 60000
      ) {
        console.log("Synchronizing isolated test browser to Pages HTTP Date");
        await p.clock.setSystemTime(new Date(serverNow));
      }
    }
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.stack));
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
      await play.waitFor();
      if (segment === "live") {
        const popup = p.waitForEvent("popup", { timeout: 12000 });
        await play.click();
        const extra = await popup;
        try {
          await extra.waitForLoadState("domcontentloaded");
          const deadline = Date.now() + 30000;
          let playing = false;
          while (!playing && Date.now() < deadline) {
            for (const child of extra.frames()) {
              const status = await child
                .evaluate(() =>
                  Array.from(document.querySelectorAll("video")).map((v) => ({
                    width: v.videoWidth,
                    time: v.currentTime,
                    ready: v.readyState,
                    paused: v.paused,
                  })),
                )
                .catch(() => []);
              const video = status.find(
                (v) => v.width > 0 && v.ready >= 2 && v.time > 0 && !v.paused,
              );
              if (video) {
                console.log("Live video", video);
                playing = true;
                break;
              }
            }
            if (!playing) await extra.waitForTimeout(500);
          }
          assert.ok(playing, "Sample operator stream did not play");
        } finally {
          await extra.close();
        }
      } else {
        const before = await frame.locator("body").innerText();
        await play.click();
        await frame.waitForFunction(
          (initial) =>
            document.body.innerText !== initial &&
            [...document.images].filter((img) => img.naturalWidth > 100)
              .length > 1,
          before,
        );
        console.log("Timelapse advanced");
      }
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
