// Two-device sync test against a real Supabase project. Run with: pnpm e2e:sync
//
// Needs .env.local (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) when you run `pnpm build`.
// Creates a throwaway user (e2e-<time>@example.com) in your project each run. Delete those users
// from Authentication, Users in the Supabase dashboard when you like.
// "Device A" and "device B" are two browser contexts, so each has its own IndexedDB.
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const PORT = 4174;
// Set E2E_BASE_URL to test a deployed copy instead of a local preview server.
const REMOTE = process.env.E2E_BASE_URL?.replace(/\/$/, "");
const BASE = REMOTE ?? `http://localhost:${PORT}`;
const channel = process.env.E2E_CHANNEL ?? "msedge";
const email = `c4l1n.e2e.${Date.now()}@example.com`;
const password = "E2e-test-pass-12345";
const WAIT = 45_000; // a pull happens at most every 30 s, usually much sooner

const server = REMOTE
  ? null
  : spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"], { stdio: "ignore" });

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("preview server did not start");
}

let failures = 0;
async function step(name, fn) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failures++;
    const msg = e instanceof Error ? e.message.split("\n").slice(0, 4).join(" ") : String(e);
    console.log(`FAIL ${name}\n     ${msg}`);
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=sync e2e: ${name}::${msg.replace(/[\r\n]+/g, " ")}`);
  }
}

const seen = (page, text) => page.getByText(text).first().waitFor({ timeout: WAIT });

try {
  await waitForServer();
  const browser = await chromium.launch({ channel });
  const open = async () => {
    const ctx = await browser.newContext({ locale: "en-US", viewport: { width: 1200, height: 800 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(BASE);
    return { ctx, page, errors };
  };
  const A = await open();
  const B = await open();

  const signIn = async (page, create) => {
    await page.getByRole("link", { name: /Settings/ }).click();
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: create ? "Create account" : "Sign in", exact: true }).click();
    await page.getByText(`Signed in as ${email}`).waitFor({ timeout: 20_000 });
  };

  await step("device A creates an account", () => signIn(A.page, true));

  await step("device A writes a note", async () => {
    await A.page.getByRole("link", { name: /Notes/ }).click();
    await A.page.getByRole("button", { name: /New note/ }).click();
    await A.page.getByPlaceholder("Title").fill("Synced note");
    await A.page.getByPlaceholder("Write in Markdown…").fill("written on device A");
    await A.page.waitForTimeout(800);
  });

  await step("device B signs in and sees the note", async () => {
    await signIn(B.page, false);
    await B.page.getByRole("link", { name: /Notes/ }).click();
    await seen(B.page, "Synced note");
  });

  await step("device B opens the note and reads the body", async () => {
    await B.page.getByRole("button", { name: /Synced note/ }).click();
    await B.page.waitForFunction(
      () => [...document.querySelectorAll("textarea")].some((t) => t.value === "written on device A"),
      null,
      { timeout: 10_000 },
    );
  });

  await step("an edit on B reaches A", async () => {
    await B.page.getByPlaceholder("Title").fill("Edited on B");
    await B.page.waitForTimeout(800);
    // Device A still has the note open, so the new title shows in its editor.
    await A.page.waitForFunction(
      () => [...document.querySelectorAll("input")].some((i) => i.value === "Edited on B"),
      null,
      { timeout: WAIT },
    );
  });

  await step("a file uploaded on A can be opened on B", async () => {
    await A.page.getByRole("link", { name: /Files/ }).click();
    await A.page.getByLabel("Search files").waitFor();
    await A.page.locator('input[type="file"]').setInputFiles({
      name: "class-notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("file made on device A"),
    });
    await B.page.getByRole("link", { name: /Files/ }).click();
    await B.page.getByLabel("Search files").waitFor();
    await B.page.locator("button.row", { hasText: "class-notes.txt" }).waitFor({ timeout: WAIT });
    await B.page.locator("button.row", { hasText: "class-notes.txt" }).click();
    await B.page.getByText("file made on device A").waitFor({ timeout: 20_000 });
    await B.page.getByRole("button", { name: "Close" }).click();
  });

  await step("an event made on B shows on A", async () => {
    await B.page.getByRole("link", { name: /Calendar/ }).click();
    await B.page.getByRole("button", { name: "Add event" }).click();
    await B.page.getByLabel("Title").fill("Shared exam");
    await B.page.getByRole("button", { name: "Save" }).click();
    await A.page.getByRole("link", { name: /Calendar/ }).click();
    await A.page.getByRole("button", { name: /Shared exam/ }).waitFor({ timeout: WAIT });
  });

  await step("a task made on A can be completed on B and the change returns to A", async () => {
    // Needs supabase/migrations/0002_tasks_and_repeat.sql to be applied.
    await A.page.getByRole("link", { name: /Tasks/ }).click();
    await A.page.getByLabel("New task").fill("Synced task");
    await A.page.getByRole("button", { name: "Add task" }).click();
    await B.page.getByRole("link", { name: /Tasks/ }).click();
    const onB = B.page.getByRole("checkbox", { name: "Mark Synced task as done" });
    await onB.waitFor({ timeout: WAIT });
    await onB.click();
    await A.page.getByRole("heading", { name: /^Done/ }).waitFor({ timeout: WAIT });
  });

  await step("a weekly event made on B shows on A next week", async () => {
    await B.page.getByRole("link", { name: /Today/ }).click();
    await B.page.getByRole("button", { name: "+ Add event" }).click();
    await B.page.getByLabel("Title", { exact: true }).fill("Weekly sync class");
    await B.page.locator("select").filter({ has: B.page.locator('option[value="weekly"]') }).selectOption("weekly");
    await B.page.getByRole("button", { name: "Save" }).click();
    await A.page.getByRole("link", { name: /Today/ }).click();
    for (let i = 0; i < 7; i++) await A.page.getByRole("button", { name: "Next day" }).click();
    await A.page.getByRole("button", { name: /Weekly sync class/ }).waitFor({ timeout: WAIT });
  });

  await step("a note deleted on A disappears from B", async () => {
    await A.page.getByRole("link", { name: /Notes/ }).click();
    await A.page.getByRole("button", { name: /Edited on B/ }).click();
    A.page.once("dialog", (d) => void d.accept());
    await A.page.getByRole("button", { name: "Delete", exact: true }).click();
    await B.page.getByRole("link", { name: /Notes/ }).click();
    await B.page.getByRole("button", { name: /Edited on B/ }).waitFor({ state: "detached", timeout: WAIT });
  });

  await step("a second sign-in on a fresh device gets everything", async () => {
    const C = await open();
    await signIn(C.page, false);
    await C.page.getByRole("link", { name: /Calendar/ }).click();
    await C.page.getByRole("button", { name: /Shared exam/ }).waitFor({ timeout: WAIT });
    await C.page.getByRole("link", { name: /Files/ }).click();
    await C.page.locator("button.row", { hasText: "class-notes.txt" }).waitFor({ timeout: WAIT });
    await C.ctx.close();
  });

  await step("no page errors on either device", async () => {
    const all = [...A.errors, ...B.errors];
    if (all.length) throw new Error(all.join(" | "));
  });

  await browser.close();
} finally {
  server?.kill();
}

if (failures) {
  console.log(`\n${failures} step(s) failed`);
  process.exit(1);
}
console.log("\nAll steps passed");
