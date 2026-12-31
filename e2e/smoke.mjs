// End-to-end smoke test of the offline flows. Run with: pnpm e2e
// Needs Microsoft Edge or Chrome installed. Builds nothing: run `pnpm build` first.
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const PORT = 4173;
const BASE = `http://localhost:${PORT}`;
const channel = process.env.E2E_CHANNEL ?? "msedge";

const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"], {
  stdio: "ignore",
});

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
    // Shows up as an annotation on the GitHub run, readable without logging in.
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=e2e: ${name}::${msg.replace(/[\r\n]+/g, " ")}`);
  }
}

try {
  await waitForServer();
  const browser = await chromium.launch({ channel });
  const context = await browser.newContext({ locale: "en-US", viewport: { width: 1200, height: 800 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto(BASE);

  await step("redirects to notes", async () => {
    await page.waitForURL("**/notes");
  });

  await step("creates a note and keeps it after reload", async () => {
    await page.getByRole("button", { name: /New note/ }).click();
    await page.getByPlaceholder("Title").fill("Physics class");
    await page.getByPlaceholder("Write in Markdown…").fill("# Kinematics\n\nv = d / t");
    await page.waitForTimeout(700); // debounce
    await page.reload();
    await page.getByRole("button", { name: "← Notes" }).click();
    await page.getByRole("button", { name: /Physics class/ }).waitFor();
  });

  await step("renders Markdown preview", async () => {
    await page.getByRole("button", { name: /Physics class/ }).click();
    await page.getByRole("button", { name: "Preview" }).click();
    await page.getByRole("heading", { name: "Kinematics" }).waitFor();
  });

  await step("searches notes", async () => {
    await page.getByRole("button", { name: "← Notes" }).click();
    await page.getByLabel("Search notes").fill("zzz-nothing");
    await page.getByText("No notes yet").waitFor();
    await page.getByLabel("Search notes").fill("physics");
    await page.getByRole("button", { name: /Physics class/ }).waitFor();
  });

  await step("adds a course in settings", async () => {
    await page.getByRole("link", { name: /Settings/ }).click();
    await page.getByPlaceholder("New course").fill("Math");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByLabel("Course name").first().waitFor();
  });

  await step("uploads a text file, previews it and downloads it", async () => {
    await page.getByRole("link", { name: /Files/ }).click();
    // Wait for the Files page: the previous page may still have its own file input mounted.
    await page.getByLabel("Search files").waitFor();
    await page.locator('input[type="file"]').setInputFiles({
      name: "class-notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("hello from class"),
    });
    await page.locator("button.row", { hasText: "class-notes.txt" }).click();
    await page.getByText("hello from class").waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download", exact: true }).click(),
    ]);
    if (download.suggestedFilename() !== "class-notes.txt") throw new Error("wrong file name");
    await page.getByRole("button", { name: "Close" }).click();
  });

  await step("adds a calendar event on today", async () => {
    await page.getByRole("link", { name: /Calendar/ }).click();
    await page.getByRole("button", { name: "Add event" }).click();
    await page.getByLabel("Title").fill("Exam");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("button", { name: /Exam/ }).waitFor();
  });

  await step("rejects an event that ends before it starts", async () => {
    await page.getByRole("button", { name: "Add event" }).click();
    await page.getByLabel("Title").fill("Broken");
    await page.getByLabel("End").fill("2000-01-01T00:00");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByText("The end is before the start.").waitFor();
    await page.getByRole("button", { name: "Cancel" }).click();
  });

  await step("the assistant answers from shortcuts and typed questions", async () => {
    await page.getByRole("button", { name: "Open assistant" }).click();
    const dialog = page.getByRole("dialog", { name: "Assistant" });
    await dialog.getByText(/Good (morning|afternoon|evening)!/).waitFor();
    await dialog.getByRole("button", { name: "My summary" }).click();
    await dialog.getByText(/Notes: 1 \(0 pinned\)\. Files: 1\. Courses: 1\./).waitFor();
    await dialog.getByLabel("Ask something…").fill("how do I upload a file?");
    await dialog.getByRole("button", { name: "Send" }).click();
    await dialog.getByText(/press Upload, or drop files/).waitFor();
    await dialog.getByLabel("Ask something…").fill("asdf qwerty");
    await dialog.getByRole("button", { name: "Send" }).click();
    await dialog.getByText(/I don.t know that one/).waitFor();
    await dialog.getByRole("button", { name: "Close assistant" }).first().click();
    await dialog.waitFor({ state: "detached" });
  });

  await step("exports .ics and re-imports it without duplicates", async () => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export .ics" }).click(),
    ]);
    const path = await download.path();
    await page.locator('input[accept=".ics,text/calendar"]').setInputFiles(path);
    await page.getByText("Imported 0 of 1 events.").waitFor();
  });

  await step("shows local-only status", async () => {
    await page.getByText("Local only").first().waitFor();
  });

  await step("exports and restores a backup", async () => {
    await page.getByRole("link", { name: /Settings/ }).click();
    await page.getByRole("button", { name: "Export backup" }).waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export backup" }).click(),
    ]);
    await page.locator('input[accept="application/json,.json"]').setInputFiles(await download.path());
    await page.getByText("Restored 0 items.").waitFor();
  });

  await step("switches the language to Spanish and back", async () => {
    await page.getByLabel("Language").selectOption("es");
    await page.getByRole("link", { name: /Notas/ }).waitFor();
    await page.getByRole("heading", { name: "Idioma" }).waitFor();
    await page.getByLabel("Idioma").selectOption("en");
    await page.getByRole("link", { name: /Notes/ }).waitFor();
  });

  await step("uses the bottom bar on a phone-sized screen", async () => {
    await page.setViewportSize({ width: 390, height: 800 });
    const nav = await page.getByRole("navigation", { name: "Main" }).boundingBox();
    if (!nav || nav.y < 400) throw new Error(`nav is not at the bottom (y=${nav?.y})`);
  });

  await step("has no console errors", async () => {
    if (errors.length) throw new Error(errors.join(" | "));
  });

  await browser.close();
} finally {
  server.kill();
}

if (failures) {
  console.log(`\n${failures} step(s) failed`);
  process.exit(1);
}
console.log("\nAll steps passed");
