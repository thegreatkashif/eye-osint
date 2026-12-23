const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EYE_TEST_BROWSER || "/usr/bin/google-chrome",
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(30000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", (r) => {
      if (!r.ok() && r.status() !== 304)
        console.log(r.status(), r.url().slice(0, 100));
    });
    const click = (name) =>
        p.locator("button").filter({ hasText: name }).first().click(),
      esc = () => p.keyboard.press("Escape");
    await p.goto(process.env.EYE_PUBLIC_URL || "http://127.0.0.1:8765");
    if (process.env.EYE_PUBLIC_URL) {
      await p.locator(".event").first().waitFor();
      console.log("Feed check", await p.locator(".layer").allTextContents());
      assert.equal(await p.locator(".layer").count(), 9);
      assert.equal(
        await p.locator(".layer").filter({ hasText: "DEMO" }).count(),
        0,
      );
      await click("Sources");
      await p.getByText(/Public snapshots · scheduled/).waitFor();
      await esc();
      await click("Ship density");
      await click("Ship density ON");
      await p.getByLabel("Enable sound").click();
      await p.getByLabel("Mute").click();
      console.log(
        "After direct refresh",
        await p.locator(".layer").allTextContents(),
      );
      await p.locator(".event").first().click();
      await click("Save to case");
      const exportFile = p.waitForEvent("download");
      await click("Download case");
      const citation = JSON.parse(
        require("fs").readFileSync(await (await exportFile).path(), "utf8"),
      )[0];
      assert.ok(
        citation.url &&
          citation.observed &&
          citation.fetched &&
          citation.status !== "DEMO",
      );
      await click("Remove reference");
      await esc();
      await esc();
      await click("Username");
      await p.getByLabel("Public username").fill("github");
      await click("Check accounts");
      await p.locator(".result").first().waitFor();
      console.log(
        "handles",
        await p.locator(".result label").allTextContents(),
      );
      await esc();
      await click("PUBLIC → Demo");
    }
    await p.locator(".event").first().waitFor();
    await p.waitForTimeout(2400);
    assert.equal(await p.locator(".notice").count(), 0);
    await click("Hazards");
    await p.getByLabel("Filter reports").fill("USGS");
    await p.getByLabel("Sort reports").selectOption("Latest");
    const report = p.locator(".stream .event").first();
    await report.click();
    await p.getByLabel("Review note").fill("Check next update");
    await p.locator(".choices button").first().click();
    await p.getByLabel("Close report").click();
    await p.getByLabel("Review status").selectOption("Flagged");
    assert.equal(await p.locator(".stream .event").count(), 1);
    await report.click();
    assert.equal(
      await p.getByLabel("Review note").inputValue(),
      "Check next update",
    );
    await click("Mark reviewed");
    await click("Reopen");
    await p.getByLabel("Close report").click();
    await click("Shift log");
    const handoff = p.waitForEvent("download");
    await click("Download shift log");
    const { entries } = JSON.parse(
      require("fs").readFileSync(await (await handoff).path(), "utf8"),
    );
    assert.deepEqual(
      entries.map((e) => e.action),
      ["Flagged", "Reviewed", "Reopened"],
    );
    assert.ok(
      entries.every(
        (e) =>
          e.item.url &&
          e.item.source === "USGS" &&
          e.note === "Check next update" &&
          e.mode === "demo",
      ),
    );
    await esc();
    await click("Global");
    await p.getByLabel("Sort reports").selectOption("Priority");
    console.log("shift handoff");
    const file = {
      name: "map.png",
      mimeType: "image/png",
      buffer: await p.screenshot(),
    };
    await p.keyboard.press("Control+k");
    await p.locator(".modal input").fill("Kolkata");
    await click("Kolkata");
    console.log("cities");
    await p.locator("footer input").press("Home");
    await p.getByText(/DEMO REPLAY/).waitFor();
    console.log("replay", await p.locator(".tag").innerText());
    await click("Latest");
    await click("Geofence");
    for (const [i, x] of ["52", "-175", "700"].entries())
      await p.locator(".modal input").nth(i).fill(x);
    await click("Set alert area");
    await p.locator(".alertbar button").click();
    await p.locator(".modal .event").first().click();
    console.log("alerts", await p.locator(".detail > label").textContent());
    await esc();
    await click("Reverse image");
    await p.locator(".modal input").first().setInputFiles(file);
    await p.getByLabel("Comparison images").setInputFiles(file);
    await p.getByText(/Matching digest/).waitFor();
    console.log("images");
    await esc();
    await click("Briefing");
    const down = p.waitForEvent("download");
    await click("Download sourced brief");
    const blob = await down;
    const text = require("fs").readFileSync(await blob.path(), "utf-8");
    assert.match(text, /https:/);
    console.log("brief", text.length);
    await esc();
    await click("Link graph");
    await p.locator(".graph g circle").first().click();
    await esc();
    await click("Cyber desk");
    await p.locator(".modal .event").first().click();
    console.log("cyber", await p.locator(".detail > label").textContent());
    await esc();
    await p.keyboard.press("Control+k");
    await p.locator(".modal input").fill("HELIOS");
    await p.locator(".modal .event").first().click();
    await p.getByLabel("Pass observer").selectOption("London");
    console.log("orbital", await p.locator(".detail p").count());
    await esc();
    await p.setViewportSize({ width: 375, height: 820 });
    await p.waitForTimeout(1000);
    console.log(
      "mobile",
      await p.evaluate(() => document.documentElement.scrollWidth),
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
