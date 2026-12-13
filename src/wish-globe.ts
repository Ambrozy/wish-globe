import { celebrate, snowfall } from "./effects";
import { chimes } from "./sound";

export interface WishGlobeOptions {
  wishes: readonly string[];
  random?: () => number;
}

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

export function mountWishGlobe(root: HTMLElement, options: WishGlobeOptions) {
  const loader = document.querySelector<HTMLElement>(".loader")!;
  const message = loader.querySelector("p")!;
  const retry = loader.querySelector("button")!;
  const loadingText = message.textContent;
  const images = Array.from(root.querySelectorAll("img"));

  async function load() {
    message.textContent = loadingText;
    retry.hidden = true;
    try {
      await Promise.all(images.map((image) => image.decode()));
    } catch {
      message.textContent = "Не удалось загрузить шар";
      retry.hidden = false;
      return;
    }

    root.dataset.phase = "idle";
    if (
      performance.now() > 180 &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      await loader.animate([{ opacity: 1 }, { opacity: 0 }], 280).finished;
    }
    loader.remove();
    root.inert = false;
    root.querySelector<HTMLButtonElement>(".glass")!.disabled = false;
    startGlobe(root, options);
  }

  retry.addEventListener("click", () => {
    for (const image of images) {
      if (image.complete && !image.naturalWidth) {
        image.setAttribute("src", image.src);
      }
    }
    void load();
  });
  void load();
}

function startGlobe(
  root: HTMLElement,
  { wishes, random = Math.random }: WishGlobeOptions,
) {
  const globe = root.querySelector<HTMLElement>(".globe")!;
  const glass = root.querySelector<HTMLButtonElement>(".glass")!;
  const mist = root.querySelector<HTMLElement>(".mist")!;
  const wish = root.querySelector<HTMLButtonElement>(".wish")!;
  const hint = root.querySelector<HTMLElement>("#hint")!;
  const fireworks = root.querySelector<HTMLCanvasElement>(".fireworks")!;
  const stir = snowfall(root.querySelector<HTMLCanvasElement>(".snow")!);
  const play = chimes(root.querySelector<HTMLButtonElement>(".sound")!);
  const instruction = hint.textContent;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let settleTimer = 0;
  let grip:
    | {
        id: number;
        x: number;
        y: number;
        lastX: number;
        lastY: number;
        bounds: DOMRect;
        distance: number;
        shaken: boolean;
      }
    | undefined;

  function reset() {
    clearTimeout(settleTimer);
    root.dataset.phase = "idle";
    root.dataset.snow = "falling";
    glass.disabled = false;
    mist.hidden = fireworks.hidden = wish.hidden = true;
    wish.textContent = "";
    hint.textContent = instruction;
  }

  function reveal() {
    root.dataset.phase = "revealing";
    root.dataset.snow = "settling";
    settleTimer = window.setTimeout(() => {
      root.dataset.snow = "falling";
    }, 4500);
    glass.disabled = true;
    mist.hidden = false;
    const message = wishes[Math.floor(random() * wishes.length)];
    play([523.25, 659.25, 784, 1046.5]);
    window.setTimeout(
      () => {
        root.dataset.phase = "wish";
        wish.textContent = message;
        wish.hidden = false;
        hint.textContent = "Нажми на пожелание для салюта";
        wish.focus({ preventScroll: true });
      },
      reduced.matches ? 30 : 480,
    );
  }

  function release(cancelled: boolean) {
    if (!grip) return;
    const { id, shaken } = grip;
    grip = undefined;
    if (glass.hasPointerCapture(id)) glass.releasePointerCapture(id);
    globe.style.transition = reduced.matches
      ? "none"
      : "transform .44s cubic-bezier(.22,1.34,.46,1)";
    globe.style.transform = "";
    glass.style.transform = "";
    if (shaken && !cancelled) reveal();
    else {
      reset();
      if (!cancelled) hint.textContent = "Зажми шар и покачай его";
    }
  }

  glass.addEventListener("pointerdown", (event) => {
    if (root.dataset.phase !== "idle" || !event.isPrimary || event.button !== 0)
      return;
    globe.style.transition = "none";
    glass.setPointerCapture(event.pointerId);
    const { clientX: x, clientY: y } = event;
    grip = {
      id: event.pointerId,
      x,
      y,
      lastX: x,
      lastY: y,
      bounds: globe.getBoundingClientRect(),
      distance: 0,
      shaken: false,
    };
    root.dataset.phase = "grabbed";
    hint.textContent = "Покачай шар из стороны в сторону";
  });

  glass.addEventListener("pointermove", (event) => {
    if (!grip || event.pointerId !== grip.id) return;
    const { clientX: x, clientY: y } = event;
    const dx = x - grip.lastX;
    const dy = y - grip.lastY;
    grip.lastX = x;
    grip.lastY = y;
    grip.distance += Math.hypot(dx, dy);
    const box = grip.bounds;
    const horizontal = clamp(x - grip.x, -box.left, innerWidth - box.right);
    const vertical = clamp(y - grip.y, -box.top, innerHeight - box.bottom);
    globe.style.transform = `translate3d(${horizontal}px,${vertical}px,0)`;
    if (!reduced.matches)
      glass.style.transform = `rotate(${clamp(horizontal * 0.045, -6, 6)}deg)`;
    if (!grip.shaken && grip.distance > Math.min(35, box.width * 0.11)) {
      grip.shaken = true;
      mist.hidden = false;
      root.dataset.snow = "swirling";
      hint.textContent = "Теперь отпусти шар";
    }
    if (grip.shaken) stir(dx, dy);
  });

  glass.addEventListener("pointerup", (event) => {
    if (event.pointerId === grip?.id) release(false);
  });
  for (const type of ["lostpointercapture", "pointercancel"] as const) {
    glass.addEventListener(type, (event) => {
      if (event.pointerId === grip?.id) release(true);
    });
  }
  window.addEventListener("blur", () => release(true));
  window.addEventListener("resize", () => release(true));

  // Keyboard and assistive activation of the native button.
  glass.addEventListener("click", (event) => {
    if (event.detail !== 0 || root.dataset.phase !== "idle") return;
    stir(42, -10);
    reveal();
  });

  wish.addEventListener("click", (event) => {
    if (root.dataset.phase !== "wish") return;
    const fromKeyboard = event.detail === 0;
    root.dataset.phase = "closing";
    hint.textContent = "С Новым годом!";
    window.setTimeout(
      () => {
        root.dataset.phase = "fireworks";
        mist.hidden = wish.hidden = true;
        fireworks.hidden = false;
        play([784, 1046.5, 1318.5, 1568]);
        celebrate(fireworks, () => {
          reset();
          if (fromKeyboard) glass.focus({ preventScroll: true });
        });
      },
      reduced.matches ? 0 : 300,
    );
  });
  root.dataset.mounted = "true";
}
