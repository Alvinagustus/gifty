import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { chromium } from "playwright-core";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");

function findSystemBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    // Windows
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    // macOS
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    // Linux
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
  ].filter(Boolean);

  for (const exe of candidates) {
    if (fs.existsSync(exe)) {
      return exe;
    }
  }

  // Fallback: probe PATH on POSIX systems
  if (process.platform !== "win32") {
    for (const bin of ["google-chrome", "chromium", "chromium-browser"]) {
      try {
        const found = execFileSync("which", [bin], { encoding: "utf8" }).trim();
        if (found && fs.existsSync(found)) return found;
      } catch {
        // continue
      }
    }
  }

  // Fallback: Playwright's bundled Chromium if installed
  try {
    const pwPath = chromium.executablePath();
    if (pwPath && fs.existsSync(pwPath)) return pwPath;
  } catch {
    // ignore
  }

  throw new Error(
    `No Chrome, Chromium, or Edge executable found. Set CHROME_PATH to a browser binary. Checked: ${candidates.join(", ")}`
  );
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Server at ${baseUrl} failed health check within ${timeoutMs}ms`);
}

async function assertNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth,
    `${label}: horizontal overflow detected (scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth})`
  );
}

async function run() {
  const executablePath = findSystemBrowser();
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const serverProc = spawn(process.execPath, ["netlify/server/index.mjs"], {
    cwd: PROJECT_ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let browser;
  const consoleErrors = [];
  const pageErrors = [];

  try {
    await waitForHealth(baseUrl);

    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ["--no-sandbox", "--disable-gpu"],
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message || String(err));
    });

    // ========================================================================
    // Flow A: Landing (Desktop 1440x900) -> Try Live Demo Room -> Live WS Bots
    // ========================================================================
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Try Live Demo Room/i }).waitFor();
    await assertNoHorizontalOverflow(page, "Landing Desktop 1440x900");

    await page.getByRole("button", { name: /Try Live Demo Room/i }).click();
    await page.waitForURL(/\/room\/DEMO-[A-Z0-9]{8,}/);

    // Wait for WS connection and simulated teammates (Maya, Sam, Jordan)
    await page.getByText(/LIVE \(\d+ ONLINE\) • WS:\/\/SYNC/i).waitFor({ timeout: 5000 });
    await page
      .locator("article", {
        hasText: "Small-Batch Single Origin Espresso Subscription (3 Mo)",
      })
      .waitFor({ timeout: 5000 });
    await page.locator('[data-friend-id="maya"]').waitFor({ timeout: 5000 });
    await page.locator('[data-friend-id="sam"]').waitFor({ timeout: 5000 });
    await page.locator('[data-friend-id="jordan"]').waitFor({ timeout: 5000 });
    // Trigger Simulate Live Friend on the Demo room
    await page.getByRole("button", { name: /Simulate Live Friend/i }).click();
    await assertNoHorizontalOverflow(page, "Demo War Room Desktop 1440x900");

    // ========================================================================
    // Flow B: Navigate back to Landing (+ New Gift Tag) -> Create Room via Dossier
    // ========================================================================
    await page.getByRole("button", { name: "+ New Gift Tag" }).click();
    await page.locator("#dossier-title").waitFor();

    await page.locator("#dossier-title").fill("Elena's Studio Launch");
    await page.locator("#dossier-occasion").selectOption("Farewell");
    await page.locator("#dossier-budget").fill("120");
    await page.locator("#dossier-host").fill("Casey");
    await page.getByRole("button", { name: /Tear Off & Open Table/i }).click();

    await page.waitForURL(/\/room\/[A-Z0-9]{4,5}-[A-Z0-9]{4,5}/);
    await page
      .getByRole("heading", { name: "Elena's Studio Launch", level: 1 })
      .waitFor();
    await page.getByText(/LIVE \(\d+ ONLINE\) • WS:\/\/SYNC/i).waitFor({ timeout: 5000 });

    // ========================================================================
    // Flow C: Scrape-to-Pin, Manual Pitch, Filters, Votes, Stamps, Lock, Receipt
    // ========================================================================
    // 1) URL scrape flow in PitchForm (mocking /api/scrape for deterministic public URL)
    await page.route("**/api/scrape**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          title: "Hario V60 Ceramic Dripper",
          image: null,
          price: 42,
          url: "https://shop.example.com/kettle",
          fallback: false,
        }),
      });
    });

    await page.getByLabel("Gift link URL").fill("https://shop.example.com/kettle");
    await page.getByRole("button", { name: /Fetch Link Details/i }).click();
    await page.getByText("Fetched product details from link.").waitFor();
    assert.equal(await page.getByLabel("Gift idea title").inputValue(), "Hario V60 Ceramic Dripper");
    assert.equal(await page.getByLabel("Gift price").inputValue(), "42");

    await page.getByRole("button", { name: "#ZeroClutter", exact: true }).click();
    await page.getByRole("button", { name: "+ Pin Card" }).click();
    await page.locator("article", { hasText: "Hario V60 Ceramic Dripper" }).waitFor();
    await page.unroute("**/api/scrape**");

    // 2) Manual pitch creation with #Experience tag
    await page.getByLabel("Gift idea title").fill("Pottery Wheel Class");
    await page.getByLabel("Gift price").fill("110");
    await page.getByLabel("Editorial margin note").fill("Zero clutter studio night");
    await page.getByRole("button", { name: "#Experience", exact: true }).click();
    await page.getByRole("button", { name: "+ Pin Card" }).click();
    const potteryCard = page.locator("article", { hasText: "Pottery Wheel Class" });
    await potteryCard.waitFor();

    // 3) Upvote toggle on Pottery Wheel Class (starts at 1 VOTE -> 0 VOTES -> 1 VOTE)
    const voteBtn = potteryCard.getByRole("button", { name: /VOTES?/i });
    assert.match(await voteBtn.innerText(), /1 VOTE\b/i);
    await voteBtn.click();
    await potteryCard.getByRole("button", { name: /0 VOTES/i }).waitFor();
    await voteBtn.click();
    await potteryCard.getByRole("button", { name: /1 VOTE\b/i }).waitFor();

    // 4) Diagonal rubber-stamp vetoing (ALREADY OWNS, TOO CLUTTERY, OVER BUDGET)
    const harioCard = page.locator("article", { hasText: "Hario V60 Ceramic Dripper" });
    for (const stamp of ["ALREADY OWNS", "TOO CLUTTERY", "OVER BUDGET"]) {
      await harioCard.getByRole("button", { name: stamp, exact: true }).click();
      await harioCard.getByText(`STAMP: ${stamp}`).waitFor();
    }

    // 5) Folder-divider filter tabs (ALL CARDS / IN CONTENTION / VETOED)
    await page.getByRole("button", { name: /VETOED \(1\)/i }).click();
    assert.equal(await harioCard.isVisible(), true);
    assert.equal(await potteryCard.isVisible(), false);

    await page.getByRole("button", { name: /IN CONTENTION \(1\)/i }).click();
    assert.equal(await potteryCard.isVisible(), true);
    assert.equal(await harioCard.isVisible(), false);

    await page.getByRole("button", { name: /ALL CARDS \(2\)/i }).click();
    assert.equal(await potteryCard.isVisible(), true);
    assert.equal(await harioCard.isVisible(), true);

    // 6) Lock winner
    await potteryCard.getByRole("button", { name: "LOCK WINNER", exact: true }).click();
    await potteryCard.getByRole("button", { name: "LOCKED WINNER", exact: true }).waitFor();
    await page.getByText("● LOCKED WINNING PICK").waitFor();

    // 7) Verify Simulate Live Friend is hidden on real rooms & test Sticky Thermal Split Receipt
    assert.equal(
      await page.getByRole("button", { name: /Simulate Live Friend/i }).count(),
      0,
      "Simulate Live Friend should not appear on real rooms"
    );

    const owesEl = page.getByTestId("each-person-owes");
    assert.equal((await owesEl.innerText()).trim(), "$110.00"); // $110 / 1 (Casey)

    const selfRow = page.locator('[data-friend-id]').first();
    await selfRow.locator('input[type="number"]').fill("50");
    await page.waitForFunction(
      () => document.querySelector('[data-testid="each-person-owes"]')?.textContent?.trim() === "$60.00"
    ); // STILL NEEDED: $110 - $50 = $60.00

    await selfRow.getByRole("button", { name: "✓ IN", exact: true }).click();
    await selfRow.getByRole("button", { name: "JOIN", exact: true }).waitFor();

    // A pledge typed while OUT must survive leaving the field, then be used on JOIN
    const pledgeInput = selfRow.locator('input[type="number"]');
    await pledgeInput.fill("");
    await selfRow.getByRole("button", { name: "JOIN", exact: true }).click();
    await selfRow.getByText("Enter a pledge amount ($) first").waitFor();
    await pledgeInput.fill("70");
    await pledgeInput.blur();
    assert.equal(await pledgeInput.inputValue(), "70");
    await selfRow.getByRole("button", { name: "JOIN", exact: true }).click();
    await selfRow.getByText("$70.00").waitFor();
    assert.equal((await owesEl.innerText()).trim(), "$40.00"); // STILL NEEDED: $110 - $70

    assert.match(await page.title(), /Elena's Studio Launch/);

    await page.getByRole("button", { name: /COPY SPLIT SUMMARY/i }).click();
    await page.getByRole("button", { name: /COPIED RECEIPT SUMMARY/i }).waitFor();

    // ========================================================================
    // Mobile Viewport (390x844) Layout & Zero-Overflow Check
    // ========================================================================
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page, "War Room Mobile 390x844");
    await page.getByText("*** GIFTY SPLIT RECEIPT ***").waitFor();

    await page.getByRole("button", { name: "+ New Gift Tag" }).click();
    await page.locator("#dossier-title").waitFor();
    await assertNoHorizontalOverflow(page, "Landing Mobile 390x844");

    assert.deepEqual(consoleErrors, [], `Console errors occurred: ${consoleErrors.join(" | ")}`);
    assert.deepEqual(pageErrors, [], `Uncaught page errors occurred: ${pageErrors.join(" | ")}`);

    console.log("[e2e] All Playwright E2E assertions passed with 0 console/page errors.");
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (!serverProc.killed) {
      serverProc.kill("SIGTERM");
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          try {
            serverProc.kill("SIGKILL");
          } catch {
            // ignore
          }
          resolve();
        }, 2000);
        serverProc.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }
}

run().catch((err) => {
  console.error("[e2e] FAILED:", err);
  process.exit(1);
});
