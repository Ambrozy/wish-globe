import { afterEach, expect, it, vi } from "vitest";
import { snowfall } from "../src/effects";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("при тряске снег разлетается во все стороны и отскакивает от стекла, затем оседает", () => {
  let seed = 42;
  vi.spyOn(Math, "random").mockImplementation(() => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
  let render: FrameRequestCallback;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    render = callback;
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
    },
  );
  vi.stubGlobal("window", {
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
  });
  let points: { x: number; y: number; distance: number }[] = [];
  let maxExtent = 0;
  const context = {
    scale() {},
    clearRect() {},
    beginPath() {},
    fill() {},
    arc(x: number, y: number, radius: number) {
      const distance = Math.hypot(x - 0.5, y - 0.493);
      maxExtent = Math.max(maxExtent, distance + radius);
      points.push({ x, y, distance });
    },
  };
  const stir = snowfall({
    clientWidth: 400,
    getContext: () => context,
  } as unknown as HTMLCanvasElement);
  let now = performance.now();
  function frame() {
    points = [];
    now += 1000 / 60;
    render(now);
    return points;
  }

  expect(frame()).toHaveLength(55);
  stir(60, 0);
  let older = frame();
  let previous = frame();
  const directions = [0, 0, 0, 0];
  let rebounds = 0;
  let largestStep = 0;
  for (let tick = 1; tick <= 90; tick++) {
    if (tick % 10 === 0) stir(tick % 20 ? -80 : 80, 0);
    const current = frame();
    expect(current).toHaveLength(600);
    current.forEach(({ x, y, distance }, i) => {
      const dx = x - previous[i].x;
      const dy = y - previous[i].y;
      largestStep = Math.max(largestStep, Math.hypot(dx, dy));
      if (tick > 30) directions[Number(dx > 0) + 2 * Number(dy > 0)]++;
      const peak = previous[i].distance;
      if (peak > 0.46 && peak > older[i].distance && peak > distance)
        rebounds++;
    });
    older = previous;
    previous = current;
  }
  expect(maxExtent).toBeLessThanOrEqual(0.482001);
  expect(largestStep).toBeLessThan(0.06);
  expect(rebounds).toBeGreaterThan(0);
  expect(Math.min(...directions)).toBeGreaterThan(600 * 60 * 0.1);
  for (let tick = 0; tick < 300; tick++) frame();
  expect(points).toHaveLength(55);
});
