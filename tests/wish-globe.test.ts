import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import type { Browser, BrowserContext, Locator, Page } from "playwright";
import { createServer } from "vite";
import type { ViteDevServer } from "vite";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { wishes as catalog } from "../src/wishes";

interface Point {
  x: number;
  y: number;
}

interface PointerInput {
  press(point: Point): Promise<void>;
  move(point: Point): Promise<void>;
  release(): Promise<void>;
  activate(point: Point): Promise<void>;
}

function mouseInput(page: Page, steps: number): PointerInput {
  return {
    async press({ x, y }) {
      await page.mouse.move(x, y);
      await page.mouse.down();
    },
    move: ({ x, y }) => page.mouse.move(x, y, { steps }),
    release: () => page.mouse.up(),
    activate: ({ x, y }) => page.mouse.click(x, y),
  };
}

async function touchInput(page: Page): Promise<PointerInput> {
  const session = await page.context().newCDPSession(page);
  return {
    async press(point) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [point],
      });
    },
    async move(point) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [point],
      });
    },
    async release() {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    },
    activate: ({ x, y }) => page.touchscreen.tap(x, y),
  };
}

async function boundsOf(locator: Locator) {
  const bounds = await locator.boundingBox();
  if (!bounds) throw new Error(`Элемент вне видимой сцены: ${locator}`);
  return bounds;
}

let server: ViteDevServer | undefined;
let browser: Browser | undefined;
let fixtureUrl: string;

beforeAll(async () => {
  server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    configFile: false,
    plugins: [
      {
        name: "deterministic-wishes",
        transformIndexHtml(html, ctx) {
          return ctx.originalUrl?.includes("?fixture")
            ? html.replace("/src/main.ts", "/tests/fixtures/globe.ts")
            : html;
        },
      },
    ],
    server: { host: "127.0.0.1", port: 0, ws: false, watch: null },
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") {
    throw new Error("Vite не открыл HTTP-порт для тестовой страницы");
  }
  fixtureUrl = `http://127.0.0.1:${address.port}/?fixture`;
  browser = await chromium.launch();
});

afterAll(async () => {
  await Promise.all([browser?.close(), server?.close()]);
});

const desktop = { width: 1366, height: 768 };
const phone = { width: 390, height: 844 };

it("по умолчанию молчит, а после включения играет дольше приветственного звона", async () => {
  if (!browser) throw new Error("Chromium не запущен");
  const page = await browser.newPage();
  try {
    await page.addInitScript(() => {
      const contexts: AudioContext[] = [];
      const meters: AnalyserNode[] = [];
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = new Proxy(connect, {
        apply(target, source, args) {
          const ctx = source.context;
          if (ctx instanceof AudioContext && args[0] === ctx.destination) {
            const meter = ctx.createAnalyser();
            source.connect(meter);
            contexts.push(ctx);
            meters.push(meter);
          }
          return Reflect.apply(target, source, args);
        },
      });
      Object.assign(window, {
        audible: () =>
          meters.some((meter, i) => {
            if (contexts[i].state !== "running") return false;
            const samples = new Float32Array(meter.fftSize);
            meter.getFloatTimeDomainData(samples);
            return samples.some((value) => Math.abs(value) > 0.001);
          }),
      });
    });
    await page.goto(new URL("/", fixtureUrl).href);
    const sound = page.locator(".sound");
    await page.locator("main[data-mounted]").waitFor();
    const audible = () => page.evaluate<boolean>("window.audible()");
    expect(await sound.getAttribute("aria-pressed")).toBe("false");
    expect(await audible()).toBe(false);
    await sound.click();
    await expect.poll(audible).toBe(true);
    await page.waitForTimeout(2000);
    await expect.poll(audible, { timeout: 1300 }).toBe(true);
    await sound.click();
    await expect.poll(audible).toBe(false);
    expect(await sound.getAttribute("aria-pressed")).toBe("false");
  } finally {
    await page.close();
  }
}, 10000);

it.each(["globe.webp", "evergreen.webp"])(
  "ждёт %s перед первым захватом шара",
  async (file) => {
    if (!browser) throw new Error("Chromium не запущен");
    const page = await browser.newPage({ viewport: phone, hasTouch: true });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    try {
      await page.route("**/" + file, async (route) => {
        await gate;
        await route.continue();
      });
      await page.goto(new URL("/", fixtureUrl).href, {
        waitUntil: "domcontentloaded",
      });
      const loader = page.getByRole("status");
      const globe = page.locator(".glass");
      expect(await loader.isVisible()).toBe(true);
      expect(await globe.isEnabled()).toBe(false);
      await page.touchscreen.tap(195, 420);
      await page.keyboard.press("Enter");
      expect(await page.locator("main").getAttribute("data-phase")).toBe(
        "loading",
      );
      release();
      await loader.waitFor({ state: "hidden", timeout: 3000 });
      expect(await globe.isEnabled()).toBe(true);
      expect(
        await page
          .locator("main img")
          .evaluateAll((images) =>
            images.every(
              (img) => img instanceof HTMLImageElement && img.naturalWidth > 0,
            ),
          ),
      ).toBe(true);
      await globe.press("Enter");
      await page.getByTestId("wish").waitFor({ timeout: 2000 });
    } finally {
      release();
      await page.close();
    }
  },
);

it("после ошибки загрузки позволяет повторить попытку", async () => {
  if (!browser) throw new Error("Chromium не запущен");
  const page = await browser.newPage({ reducedMotion: "reduce" });
  try {
    let attempts = 0;
    await page.route("**/globe.webp", (route) => {
      attempts++;
      return attempts === 1 ? route.abort() : route.continue();
    });
    await page.goto(new URL("/", fixtureUrl).href);
    const retry = page.getByRole("button", { name: "Попробовать снова" });
    await retry.waitFor({ timeout: 2000 });
    expect(await page.locator(".glass").isEnabled()).toBe(false);
    await retry.click();
    await page.locator('main[data-phase="idle"]').waitFor({ timeout: 3000 });
    expect(attempts).toBe(2);
    expect(await page.locator(".glass").isEnabled()).toBe(true);
    expect(
      await page
        .locator(".glass img")
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    ).toBeGreaterThan(0);
  } finally {
    await page.close();
  }
});

it("содержит 1 810 разных пожеланий, включая 800 новых сочетаний и 10 цельных фраз", () => {
  expect(catalog).toHaveLength(1810);
  expect(new Set(catalog.map((text) => text.trim())).size).toBe(1810);
  expect(catalog.every((text) => /[!.]$/.test(text))).toBe(true);
  expect(catalog[1000]).toBe(
    "Пусть в новом году внутри тебя становится всё больше тишины.",
  );
  expect(catalog[1799]).toBe(
    "Желаю тебе целую россыпь моментов, когда просто быть — уже счастье.",
  );
  expect(catalog.at(-1)).toBe(
    "Пусть однажды ты обнаружишь целую вселенную внутри самого обычного мгновения.",
  );
});

it("помещает сцену в окно и позволяет открыть пожелание с клавиатуры", async () => {
  if (!browser) throw new Error("Chromium не запущен");
  const page = await browser.newPage({ reducedMotion: "reduce" });
  try {
    await page.goto(new URL("/", fixtureUrl).href);
    await page.evaluate(() => document.fonts.ready);
    const globe = page.locator(".glass");
    const scene = page.locator("main");
    await globe.click();
    expect(await scene.getAttribute("data-phase")).toBe("idle");
    await globe.press("Enter");
    const wish = page.getByTestId("wish");
    await wish.waitFor();
    expect(catalog).toContain(await wish.textContent());
    expect(
      await wish.evaluate((node) => ({
        focused: node === document.activeElement,
        outline: getComputedStyle(node).outlineStyle,
      })),
    ).toEqual({ focused: true, outline: "none" });
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [667, 375],
      [768, 1024],
      [1366, 768],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      const issues = await page.evaluate(() => {
        const problems: string[] = [];
        const { scrollHeight, scrollWidth } = document.documentElement;
        if (scrollHeight > innerHeight || scrollWidth > innerWidth)
          problems.push("прокрутка");
        for (const selector of [
          "header",
          ".glass",
          ".sound",
          ".gesture",
          ".wish",
        ]) {
          const box = document.querySelector(selector)!.getBoundingClientRect();
          if (
            box.left < 0 ||
            box.top < 0 ||
            box.right > innerWidth ||
            box.bottom > innerHeight
          )
            problems.push(selector);
        }
        return problems;
      });
      expect(issues, `${width}×${height}`).toEqual([]);
    }
    await page.keyboard.press("Space");
    await page.getByTestId("fireworks").waitFor();
    await page.locator('main[data-phase="idle"]').waitFor();
    expect(
      await globe.evaluate((node) => node === document.activeElement),
    ).toBe(true);
  } finally {
    await page.close();
  }
}, 15000);

describe.each([
  { device: "мышь", viewport: desktop, hasTouch: false, mouseSteps: 1 },
  { device: "тачпад", viewport: desktop, hasTouch: false, mouseSteps: 8 },
  { device: "сенсорный экран", viewport: phone, hasTouch: true, mouseSteps: 1 },
])("$device", ({ viewport, hasTouch, mouseSteps }) => {
  let context: BrowserContext | undefined;
  let page: Page;
  let input: PointerInput;

  beforeEach(async () => {
    if (!browser) throw new Error("Chromium не запущен");
    context = await browser.newContext({
      viewport,
      hasTouch,
      isMobile: hasTouch,
    });
    page = await context.newPage();
    const response = await page.goto(fixtureUrl);
    expect(response?.ok(), "Тестовая страница должна загружаться").toBe(true);
    await page
      .locator('[data-testid="wish-globe"][data-mounted="true"]')
      .waitFor();
    input = hasTouch ? await touchInput(page) : mouseInput(page, mouseSteps);
  });

  afterEach(async () => {
    await context?.close();
  });

  it("показывает пожелание после тряски, запускает салют и возвращает шар к новому циклу", async () => {
    const scene = page.getByTestId("wish-globe");
    const globe = page.getByTestId("globe");
    const mist = page.getByTestId("mist");
    const wish = page.getByTestId("wish");
    const fireworks = page.getByTestId("fireworks");

    async function shakeToWish(expectedText: string) {
      expect(await scene.getAttribute("data-phase")).toBe("idle");
      expect(await scene.getAttribute("data-snow")).toBe("falling");
      expect(await mist.isVisible()).toBe(false);
      expect(await wish.isVisible()).toBe(false);

      const start = await boundsOf(globe);
      const grip = {
        x: start.x + start.width / 2 - 12,
        y: start.y + start.height / 2 + 8,
      };
      await input.press(grip);
      expect(
        await scene.getAttribute("data-phase"),
        "Шар захвачен после нажатия",
      ).toBe("grabbed");

      for (const offset of [
        { x: 64, y: 6 },
        { x: -82, y: -13 },
        { x: 55, y: 22 },
      ]) {
        await input.move({ x: grip.x + offset.x, y: grip.y + offset.y });
        await expect
          .poll(
            async () => {
              const current = await boundsOf(globe);
              return Math.hypot(
                current.x -
                  Math.max(
                    0,
                    Math.min(viewport.width - start.width, start.x + offset.x),
                  ),
                current.y - start.y - offset.y,
              );
            },
            {
              message: "Шар следует за указателем и сохраняет точку захвата",
            },
          )
          .toBeLessThanOrEqual(3);
      }

      await expect.poll(() => scene.getAttribute("data-snow")).toBe("swirling");
      expect(await mist.isVisible()).toBe(true);
      expect(await wish.isVisible()).toBe(false);

      await input.release();
      expect(await scene.getAttribute("data-snow")).toBe("settling");
      await expect.poll(() => wish.isVisible(), { timeout: 2500 }).toBe(true);
      expect(await wish.textContent()).toBe(expectedText);
    }

    await shakeToWish(catalog[catalog.length - 1]);
    const card = await boundsOf(wish);
    await input.activate({
      x: card.x + card.width / 2,
      y: card.y + card.height / 2,
    });
    await expect
      .poll(() => fireworks.isVisible(), { timeout: 2500 })
      .toBe(true);
    expect(await wish.isVisible()).toBe(false);
    await expect
      .poll(() => scene.getAttribute("data-phase"), { timeout: 3000 })
      .toBe("idle");
    expect(await fireworks.isVisible()).toBe(false);

    await shakeToWish(catalog[0]);
  }, 15000);
});
