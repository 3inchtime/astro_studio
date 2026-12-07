// With Node dependencies installed, run:
// npm exec --package=playwright -- node scripts/promo-smoke/chair.mjs
// Set CHROME_PATH to use another Chromium binary. Outputs are under output/playwright/chair.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { delimiter, dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { measureChair } from "./measureChair.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const output = join(root, "output/playwright/chair");
const require = createRequire(import.meta.url);
function playwright() {
  try {
    return require("playwright");
  } catch (error) {
    if (error.code !== "MODULE_NOT_FOUND") throw error;
    for (const dir of process.env.PATH.split(delimiter)) {
      const executable = join(dir, process.platform === "win32" ? "playwright.cmd" : "playwright");
      if (existsSync(executable)) return createRequire(resolve(dir, "..", "package.json"))("playwright");
    }
    throw Error("Run via npm exec --package=playwright -- node scripts/promo-smoke/chair.mjs");
  }
}
const { chromium } = playwright();
const server = await createServer({
  root,
  server: { host: "127.0.0.1", port: 5173, strictPort: false, hmr: false },
  logLevel: "error",
});
let browser, page;
await mkdir(output, { recursive: true });
try {
  await server.listen();
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : existsSync(chromium.executablePath())
        ? { channel: "chromium" }
        : { channel: "chrome" }),
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: "en-US" });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const data = () => page.evaluate(() => window.chairEvidence.subject);
  const snapshot = (label) => page.screenshot({ path: join(output, label + ".png") });
  async function importAndCalibrate(query = "") {
    await page.goto(server.resolvedUrls.local[0] + "scripts/promo-smoke/chair.html" + query);
    await click("Advanced editing");
    await click("Add");
    await click("Confirm view directions");
    await page.getByRole("spinbutton", { name: "Known length (mm)" }).fill("390");
    await page.getByRole("spinbutton", { name: "Known length (mm)" }).press("Enter");
    await click("Ruler (2 points)");
    const surface = page.locator(".model-frame.marking .model-webgl canvas");
    assert(await surface.evaluate((el) => !!el.getContext("webgl2")), "Actual WebGL2 canvas missing");
    // The drawn seat is 390 mm wide; its front-view edges lie at x=190 and 450.
    for (const x of [190, 450]) {
      // Entering ruler mode expands the model pane; wait for stable dimensions
      // before converting source-image points to actual pointer coordinates.
      await surface.click({ trial: true });
      const box = await surface.boundingBox();
      await surface.click({ position: { x: (x * box.width) / 640, y: (350 * box.height) / 640 } });
    }
    await page.waitForFunction(() => window.chairEvidence.subject?.references[0].ruler?.length === 390);
    const { a, b, length } = (await data()).references[0].ruler;
    assert(
      Math.abs(length / Math.hypot(a[0] - b[0], a[1] - b[1]) - 1.5) < 0.006,
      "Front drawing calibration drifted",
    );
  }
  await importAndCalibrate();
  async function requestChair(expectedArm) {
    await page.locator('summary[aria-label="Model instructions"]').click();
    await page
      .getByRole("textbox", { name: "Model instructions" })
      .fill("Reconstruct the bent-tube chair from the labeled orthographic drawings.");
    await click("Read drawings with AI");
    await page.getByRole("checkbox", { name: expectedArm }).waitFor();
    await page
      .locator("details")
      .filter({ has: page.getByRole("textbox", { name: "Model instructions" }) })
      .getByRole("button", { name: "Apply", exact: true })
      .click();
  }
  await requestChair(/Bent armrest/);
  await click("Bent armrest");
  const initial = await data();
  assert.equal(initial.draft.unit, "mm");
  assert.equal(initial.draft.parts.find((p) => p.id === "armrest").tube.diameter, 24);
  const initialRequest = await page.evaluate(() => {
    const { requests, original } = window.chairEvidence;
    return {
      kind: requests[0].request.kind,
      views: requests[0].request.context.views.map((v) => v.direction),
      sourceMatches: requests[0].images.map(
        (image, i) => image === original[requests[0].request.context.views[i].direction],
      ),
    };
  });
  assert.equal(initialRequest.kind, "model");
  assert.deepEqual(initialRequest.views, ["front", "right", "top"]);
  assert.deepEqual(initialRequest.sourceMatches, [true, true, true]);

  const near = (actual, expected, tolerance) =>
    assert(
      Math.abs(actual - expected) <= tolerance,
      "Measured " + actual + ", expected " + expected + " ± " + tolerance,
    );

  async function confirmedExport(name, count, armrestId = "armrest") {
    await click("Confirm model");
    await click("Open camera");
    await click("Export model (.glb)");
    await page.waitForFunction((n) => window.chairEvidence.exports.length === n, count);
    const bytes = Buffer.from(await page.evaluate(() => window.chairEvidence.exports.at(-1)), "base64");
    await writeFile(join(output, name + ".glb"), bytes);
    return measureChair(bytes, armrestId);
  }
  const before = await confirmedExport("before", 1);
  await click("Save camera");
  const originalCamera = (await data()).cameras.at(-1);
  const orbit = page.getByRole("group", { name: /Orbit with arrow keys/ });
  await orbit.press("ArrowRight");
  await orbit.press("=");
  const lens = page.getByRole("spinbutton", { name: /Field of view/ });
  await lens.fill("48");
  await lens.press("Enter");
  await click("Save camera");
  const composedCamera = (await data()).cameras.at(-1);
  const offset = (c) => c.position.map((n, i) => n - c.cameraTarget[i]);
  const firstOffset = offset(originalCamera), finalOffset = offset(composedCamera);
  assert.equal(composedCamera.fov, 48);
  near(Math.hypot(...finalOffset) / Math.hypot(...firstOffset), 0.9, 0.001);
  near(Math.atan2(finalOffset[0], finalOffset[2]) - Math.atan2(firstOffset[0], firstOffset[2]), Math.PI / 12, 0.001);
  await click("Review");
  await click("Bent armrest");
  await click("Side by side");
  await page.getByLabel("Reference image", { exact: true }).waitFor();
  await page.getByLabel("Model render", { exact: true }).waitFor();
  await snapshot("comparison");
  const render = page.getByLabel("Model render", { exact: true });
  // Sample the outer edges on the armrest centreline in all three aligned
  // pictures. Normalize CSS screenshot pixels back into original drawing pixels.
  async function scanSpan(pane, sourceRow = 640 - 615 / 1.5) {
    const screenshot = await pane.locator("canvas").screenshot();
    return page.evaluate(
      async ({ png, row }) => {
        const image = new Image();
        image.src = "data:image/png;base64," + png;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        const y = Math.round((row * image.height) / 640);
        const line = ctx.getImageData(0, y, image.width, 1).data;
        const background = Array.from(line.slice(0, 3));
        let left = image.width,
          right = -1;
        for (let x = 0; x < image.width; x++) {
          if (background.some((c, i) => Math.abs(line[x * 4 + i] - c) > 48)) {
            left = Math.min(left, x);
            right = x;
          }
        }
        return ((right - left + 1) * 640) / image.width;
      },
      { png: screenshot.toString("base64"), row: sourceRow },
    );
  }
  const originalSpan = await scanSpan(page.getByLabel("Reference image", { exact: true }));
  const initialSpan = await scanSpan(render);
  async function silhouetteDifference(name) {
    await click("Silhouette difference");
    const overlay = page.locator('canvas[aria-label="Silhouette difference"]');
    await overlay.waitFor();
    // Read the displayed mask at source resolution, including the front-view
    // armrest band, without calling the app's difference renderer.
    const counts = await page.waitForFunction(() => {
      const canvas = document.querySelector('canvas[aria-label="Silhouette difference"]');
      if (!canvas || !canvas.width || !canvas.height) return false;
      const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      const tally = { originalOnly: 0, modelOnly: 0, overlap: 0, armMismatch: 0 };
      for (let i = 0; i < pixels.length; i += 4) {
        const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
        const original = r === 176 && g === 72 && b === 26;
        const model = r === 43 && g === 109 && b === 179;
        if (original) tally.originalOnly++;
        if (model) tally.modelOnly++;
        if (r === 75 && g === 80 && b === 84) tally.overlap++;
        const row = Math.floor(i / 4 / canvas.width) / canvas.height;
        if (row > 0.34 && row < 0.38 && (model || original)) tally.armMismatch++;
      }
      return tally.overlap ? tally : false;
    });
    await snapshot(name);
    await click("Side by side");
    return counts.jsonValue();
  }
  const originalDiff = await silhouetteDifference("difference-before");
  const committed = JSON.stringify((await data()).draft);
  await click("Suggest one correction");
  await button("Discard preview").waitFor();
  assert.equal(JSON.stringify((await data()).draft), committed);
  const previewSpan = await scanSpan(render);
  assert(
    Math.abs(previewSpan - originalSpan) <= 4 && originalSpan - initialSpan > 40,
    "Corrected front projection must match the hand-drawn armrest span",
  );
  await snapshot("preview");
  const correctedDiff = await silhouetteDifference("difference-after");
  assert(
    correctedDiff.armMismatch < originalDiff.armMismatch,
    "The corrected armrest should occupy more of the drawn silhouette",
  );
  await click("Discard preview");
  assert.equal(JSON.stringify((await data()).draft), committed);
  await click("Suggest one correction");
  // Compare captures directly. Browser screenshots include scrolling and focus
  // changes, but the two full-resolution render payloads use the same projection.
  await button("Discard preview").waitFor();
  assert(
    await page.evaluate(() => {
      const [, first, retried] = window.chairEvidence.requests;
      return first.images[1] === retried.images[1];
    }),
    "Discard must restore exactly the prior rendered pixels",
  );
  await click("Apply correction");
  const edited = await data();
  const changed = edited.draft.parts.find((p) => p.id === "armrest");
  assert.equal(changed.dimensions[0], 480);
  assert.equal(changed.tube.diameter, 24);
  assert.deepEqual(
    edited.draft.parts.filter((p) => p.id !== "armrest"),
    initial.draft.parts.filter((p) => p.id !== "armrest"),
  );
  assert.equal(edited.activeRevision, undefined);
  const after = await confirmedExport("after", 2);
  assert.deepEqual(before.otherParts, after.otherParts);
  near(after.outerSpan - before.outerSpan, 80, 1);
  for (const sample of [before, after]) {
    near(sample.diameterX, 24, 0.5);
    near(sample.diameterY, 24, 0.5);
  }
  near(before.diameterX, after.diameterX, 0.25);
  near(before.diameterY, after.diameterY, 0.25);
  const review = await page.evaluate(async () => {
    const { requests, original } = window.chairEvidence;
    const results = [];
    for (const { request, images } of requests.slice(1)) {
      const stats = [];
      for (const src of images) {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
        let ink = 0;
        const colors = new Set();
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] && Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < 200) ink++;
          colors.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
        }
        stats.push({ width: image.width, height: image.height, ink, colors: colors.size });
      }
      results.push({
        task: request.context.task,
        partId: request.context.selected.id,
        front: request.context.view.direction,
        sourceMatches: images[0] === original.front,
        distinct: images[0] !== images[1],
        images: stats,
      });
    }
    return results;
  });
  assert.equal(review.length, 2);
  for (const attempt of review) {
    assert.equal(attempt.task, "review_selected_part");
    assert.equal(attempt.partId, "armrest");
    assert.equal(attempt.front, "front");
    assert(attempt.sourceMatches && attempt.distinct);
    assert.equal(attempt.images.length, 2);
    assert.deepEqual(
      attempt.images.map((i) => [i.width, i.height]),
      [
        [640, 640],
        [640, 640],
      ],
    );
    assert(attempt.images.every((i) => i.ink > 500 && i.colors > 5));
  }
  const aiRevisions = (await data()).revisions.length;
  for (const [name, png] of Object.entries(await page.evaluate(() => window.chairEvidence.original))) {
    await writeFile(join(output, name + ".png"), Buffer.from(png.split(",")[1], "base64"));
  }
  // Run the same original drawings through the local image-derived path in a fresh document.
  await importAndCalibrate();
  await click("Fit a bent-tube chair to three views");
  await page.locator(".model-fit-result").getByRole("button", { name: "Apply", exact: true }).click();
  await click("Armrests");
  const fitted = await data();
  assert.equal(fitted.draft.unit, "mm");
  assert.equal(fitted.draft.parts.length, 4);
  const arm = fitted.draft.parts.find((p) => p.name === "Armrests");
  const fittedBefore = await confirmedExport("fitted-before", 1, arm.id);
  // Fixture dimensions come from the original drawings in chair.tsx. At a
  // 192-pixel mask resolution, each silhouette sample represents 5 mm.
  const originalEnvelope = [504, 806.5, 404];
  fittedBefore.envelope.forEach((dimension, i) => near(dimension, originalEnvelope[i], 7));
  await click("Review");
  await click("Armrests");
  await page.locator('summary[aria-label="Manual correction"]').click();
  const correction = page.getByRole("region", { name: "Review selected part" });
  const proposedSpan = 480; // Centreline span specified in the original drawing.
  assert(proposedSpan > arm.dimensions[0]);
  await correction
    .getByRole("combobox", { name: "Manual correction" })
    .selectOption({ label: "Centerline span X" });
  await correction.getByRole("spinbutton", { name: /New value/ }).fill(String(proposedSpan));
  await correction.getByRole("button", { name: "Preview change" }).click();
  await button("Apply correction").waitFor();
  assert.deepEqual((await data()).draft, fitted.draft);
  await snapshot("fitted-preview");
  await click("Apply correction");
  const fittedAfter = await confirmedExport("fitted-after", 2, arm.id);
  near(fittedAfter.outerSpan - fittedBefore.outerSpan, proposedSpan - arm.dimensions[0], 0.15);
  assert(
    Math.abs(fittedAfter.outerSpan - originalEnvelope[0]) <
      Math.abs(fittedBefore.outerSpan - originalEnvelope[0]),
  );
  near(fittedBefore.diameterX, arm.tube.diameter, 0.15);
  near(fittedBefore.diameterY, arm.tube.diameter, 0.15);
  near(fittedAfter.diameterX, fittedBefore.diameterX, 0.15);
  near(fittedAfter.diameterY, fittedBefore.diameterY, 0.15);
  assert.deepEqual(fittedAfter.otherParts, fittedBefore.otherParts);
  const localRequestCount = await page.evaluate(() => window.chairEvidence.requests.length);
  assert.equal(localRequestCount, 0);
  await snapshot("fitted-confirmed");
  const localRevisions = (await data()).revisions.length;
  // Two separate rails exercise pair selection and symmetric translation through
  // the normal calibrated width-review UI, with independent exported measurements.
  await importAndCalibrate("?armrests=pair");
  await requestChair(/Left armrest/);
  await click("Left armrest");
  const pairedIds = ["left-arm", "right-arm"];
  const pairedBefore = await confirmedExport("paired-before", 1, pairedIds);
  await click("Review");
  await click("Left armrest");
  await click("Armrest outer width");
  const widthPanel = page.getByRole("region", { name: "Armrest outer width" });
  await widthPanel.getByRole("combobox", { name: "First tube" }).selectOption({ label: "Left armrest" });
  await widthPanel.getByRole("combobox", { name: "Second tube" }).selectOption({ label: "Right armrest" });
  await widthPanel.getByRole("spinbutton", { name: "Band top (px)" }).fill("228");
  await widthPanel.getByRole("spinbutton", { name: "Band bottom (px)" }).fill("236");
  const pairedBaseline = await data();
  // The gauge extends below the guide; sample a clear row there so visible
  // measurement lines cannot be mistaken for the outside of a rail.
  const pairedSourceProjection = await scanSpan(page.getByLabel("Reference image", { exact: true }), 250);
  const initialProjection = await scanSpan(render, 250);
  const widthButton = (name) => widthPanel.getByRole("button", { name, exact: true });
  await widthButton("Ask AI about width").click();
  await widthPanel.getByRole("alert").waitFor();
  assert.equal(await widthButton("Apply correction").count(), 0);
  assert.deepEqual((await data()).draft, pairedBaseline.draft);
  await widthPanel.getByRole("spinbutton", { name: "Manufacturer width (mm)" }).fill("504");
  await widthPanel.getByRole("combobox", { name: "Width target" }).selectOption("manufacturer");
  await widthButton("Preview width correction").click();
  await widthButton("Apply correction").waitFor();
  assert.deepEqual((await data()).draft, pairedBaseline.draft);
  await widthButton("Discard preview").click();
  assert.deepEqual((await data()).draft, pairedBaseline.draft);
  await widthButton("Ask AI about width").click();
  const candidateRow = widthPanel.getByRole("row", { name: /Correction preview/ });
  await candidateRow.waitFor();
  const uiValues = async (row) =>
    (await row.getByRole("cell").allTextContents()).map((v) => Number.parseFloat(v));
  const [startWidth, startError] = await uiValues(widthPanel.getByRole("row", { name: /Current width/ }));
  const [proposedWidth, resultingError] = await uiValues(candidateRow);
  near(startWidth, 424, 0.05);
  near(startError, 80, 0.05);
  near(proposedWidth, 504, 2);
  assert(resultingError < startError);
  const previewProjection = await scanSpan(render, 250);
  assert(
    previewProjection > initialProjection + 40 && Math.abs(previewProjection - pairedSourceProjection) < 4,
    JSON.stringify({ initialProjection, previewProjection, pairedSourceProjection }),
  );
  assert.deepEqual((await data()).draft, pairedBaseline.draft);
  await snapshot("paired-preview");
  await widthButton("Apply correction").click();
  const appliedReview = (await data()).draft.armrestReview;
  assert.deepEqual(appliedReview.partIds, pairedIds);
  assert.equal(appliedReview.targetSource, "manufacturer");
  assert.equal(appliedReview.method, "ai");
  near(appliedReview.targetWidthMm, 504, 0.01);
  const pairedAfter = await confirmedExport("paired-after", 2, pairedIds);
  near(pairedBefore.outerSpan, 424, 0.05);
  near(pairedAfter.outerSpan, 504, 2);
  near(pairedAfter.rightCenter - pairedBefore.rightCenter, 40, 1);
  near(pairedAfter.leftCenter - pairedBefore.leftCenter, -40, 1);
  for (const sample of [pairedBefore, pairedAfter]) {
    for (const gauge of [sample.diameterX, sample.diameterY, ...sample.leftDiameter]) near(gauge, 24, 0.05);
  }
  assert.deepEqual(pairedBefore.otherParts, pairedAfter.otherParts);
  const pairedCalls = await page.evaluate(() =>
    window.chairEvidence.requests
      .filter((r) => r.request.context.task === "review_armrest_width")
      .map(({ request, images }) => ({
        ids: request.context.partIds,
        band: request.context.band,
        sourceMatches: images[0] === window.chairEvidence.original.front,
        renderDiffers: images[1] !== images[0],
        imageCount: images.length,
      })),
  );
  assert.equal(pairedCalls.length, 2);
  for (const call of pairedCalls) {
    assert.deepEqual(call.ids, pairedIds);
    assert.deepEqual(call.band, [228, 236]);
    assert(call.sourceMatches && call.renderDiffers && call.imageCount === 2);
  }
  await snapshot("paired-confirmed");
  assert.deepEqual(errors, []);
  const result = {
    browser: await browser.version(),
    provider: "deterministic native IPC fixture",
    initialRequest,
    camera: {
      horizontalRotationDegrees: (Math.atan2(finalOffset[0], finalOffset[2]) - Math.atan2(firstOffset[0], firstOffset[2])) * 180 / Math.PI,
      relativeDistance: Math.hypot(...finalOffset) / Math.hypot(...firstOffset),
      fieldOfViewDegrees: composedCamera.fov,
    },
    review,
    before,
    after,
    revisions: aiRevisions,
    frontSpanPixels: { original: originalSpan, initial: initialSpan, preview: previewSpan },
    difference: { before: originalDiff, after: correctedDiff },
    paired: {
      provider: "deterministic wire fixture",
      badProposalRejected: true,
      pairedSourceProjection,
      initialProjection,
      previewProjection,
      startWidth,
      startError,
      proposedWidth,
      resultingError,
      before: pairedBefore,
      after: pairedAfter,
      calls: pairedCalls,
    },
    offline: {
      providerCalls: localRequestCount,
      originalEnvelope,
      before: fittedBefore,
      after: fittedAfter,
      revisions: localRevisions,
    },
  };
  await rm(join(output, "failure.png"), { force: true });
  await writeFile(join(output, "results.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  if (page) {
    await page.screenshot({ path: join(output, "failure.png") }).catch(() => {});
    console.error(
      await page
        .locator("body")
        .innerText()
        .catch(() => ""),
    );
  }
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
