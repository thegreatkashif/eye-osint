const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const url = "https://thegreatkashif.github.io/eye-osint/";
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const esc = (p) => p.keyboard.press("Escape");
const synced = (p) => p.locator(".vaultBtn", { hasText: "Synced" }).waitFor();
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.EYE_TEST_BROWSER || "/usr/bin/google-chrome",
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  const errors = [];
  let exposed = false,
    code;
  async function device(width) {
    const p = await b.newPage({ viewport: { width, height: 900 } });
    p.setDefaultTimeout(32000);
    p.on("pageerror", (e) => errors.push(e.name));
    p.on("request", (r) => {
      if (r.url().includes("/vault")) {
        const serialized =
          r.url() +
          JSON.stringify(r.headers()) +
          r.postDataBuffer()?.toString();
        if (
          serialized.includes("Cloud check sample") ||
          (code && serialized.includes(code))
        )
          exposed = true;
      }
    });
    if (process.env.EYE_STAGE_URL)
      await p.route(url + "**", async (route) => {
        const r = await route.fetch({
          url: route.request().url().replace(url, process.env.EYE_STAGE_URL),
        });
        await route.fulfill({ response: r });
      });
    await p.goto(url, { waitUntil: "domcontentloaded" });
    await p.locator(".stream .event").first().waitFor();
    return p;
  }
  try {
    const a = await device(1440);
    await click(a, "Sign in");
    await click(a, "Create new vault");
    code = await a.getByLabel("Generated vault key").inputValue();
    await a.getByText("I saved my key").click();
    await click(a, "Create vault");
    await synced(a);
    await esc(a);
    console.log("Created isolated vault");
    await a.locator(".tool").filter({ hasText: "Case notebook" }).click();
    await a.getByLabel("Case name").fill("Cloud check sample");
    await click(a, "Create case");
    await esc(a);
    await a.locator(".stream .event").first().click();
    await a.getByLabel("Review note").fill("Cloud check sample");
    await a.locator(".capture").click();
    await synced(a);
    await esc(a);
    console.log("Case and draft synced");
    const m = await device(375);
    await click(m, "Sign in");
    const unlock = async (key) => {
      await m.getByLabel("Vault key", { exact: true }).fill(key);
      await click(m, "Unlock vault");
    };
    await unlock(
      "eye1-" + require("node:crypto").randomBytes(32).toString("hex"),
    );
    await m.getByText(/Vault not found/).waitFor();
    await unlock(code);
    await synced(m);
    await esc(m);
    await m.locator(".shiftBtn").click();
    await m.getByText("Cloud check sample", { exact: true }).waitFor();
    await esc(m);
    await m.locator(".tool").filter({ hasText: "Case notebook" }).click();

    await m
      .getByLabel("Active case")
      .selectOption({ label: "Cloud check sample · 1" });
    assert.equal(await m.locator(".modal article").count(), 1);
    assert.ok(
      await m.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log(
      "Invalid key denied. Named case, citation and note restored on independent mobile profile.",
    );
    m.on("dialog", (d) => d.accept());
    await click(m, "Delete case");
    await synced(m);
    await esc(m);
    await m.locator(".shiftBtn").click();
    await click(m, "Clear saved log");
    await synced(m);
    await esc(m);
    await m.locator(".vaultBtn").click();
    await click(m, "Sign out");
    await esc(m);
    await m.locator(".shiftBtn").click();
    await m.getByText("Download shift log · 0").waitFor();
    await a.locator(".vaultBtn").click();
    await click(a, "Sync now");
    await a.getByText(/1 case · 0 log entries/).waitFor();
    assert.ok(!exposed);
    assert.deepEqual(errors, []);
    console.log(
      "Sign-out, encrypted transport, synced deletion and guest isolation passed",
    );
  } finally {
    await b.close();
  }
})();
