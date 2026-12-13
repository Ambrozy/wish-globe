const fullTurn = Math.PI * 2;
const between = (a: number, b: number) => a + Math.random() * (b - a);

function brush(canvas: HTMLCanvasElement, maxPixels: number) {
  const size = Math.min(
    maxPixels,
    Math.ceil(canvas.clientWidth * window.devicePixelRatio),
  );
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  context.scale(size, size);
  return context;
}

const centerX = 0.5;
const centerY = 0.493;
const glassRadius = 0.482;
const snowLine = 0.88;

function flake(initial: boolean) {
  const x = between(0.04, 0.96);
  const radius = Math.sqrt(0.47 ** 2 - (x - 0.5) ** 2);
  const top = 0.49 - radius;
  return {
    x,
    y: initial ? between(top, Math.min(0.85, 0.49 + radius)) : top,
    speed: between(0.026, 0.073),
    size: between(0.0015, 0.005),
    angle: between(0, fullTurn),
    spin: between(3, 7) * (Math.random() < 0.5 ? -1 : 1),
    dx: 0,
    dy: 0,
  };
}

// Positions and velocities are measured in globe diameters and seconds.
function bounce(p: ReturnType<typeof flake>, distance: number) {
  const radius = glassRadius - p.size;
  if (distance > radius) {
    const nx = (p.x - centerX) / distance;
    const ny = (p.y - centerY) / distance;
    const outward = Math.max(0, p.dx * nx + p.dy * ny);
    const rebound = between(0.68, 0.9);
    const correction = (distance - radius) * (1 + rebound);
    p.x -= correction * nx;
    p.y -= correction * ny;
    // Reflect the normal component and keep motion along the glass.
    p.dx -= (1 + rebound) * outward * nx;
    p.dy -= (1 + rebound) * outward * ny;
  }
  const floor = snowLine - p.size;
  if (p.y > floor) {
    p.y = floor - (p.y - floor) * 0.7;
    p.dy = -Math.abs(p.dy) * between(0.6, 0.85);
  }
}

export function snowfall(canvas: HTMLCanvasElement) {
  const restingCount = 55;
  const shakenCount = 600;
  const reducedShakenCount = 255;
  let context = brush(canvas, 900);
  const gentle = window.matchMedia("(prefers-reduced-motion: reduce)");
  const particles = Array.from({ length: shakenCount }, () => flake(true));
  let last = performance.now();
  let active = restingCount;
  let turbulence = 0;
  let travel = 0;
  let motionX = 0;
  let motionY = 0;
  const resize = new ResizeObserver(() => {
    context = brush(canvas, 900);
  });
  resize.observe(canvas);

  function frame(now: number) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.04, (now - last) / 1000);
    if (gentle.matches && dt < 0.033) return;
    last = now;
    const intensity = gentle.matches ? 0.48 : 1;
    const impulse = Math.min(1, travel / 45);
    if (travel > 0) {
      const limit = gentle.matches ? reducedShakenCount : shakenCount;
      for (let i = active; i < limit; i++) {
        const p = particles[i];
        p.x = between(0.25, 0.75);
        p.y = between(0.67, 0.86);
        const speed = between(0.68, 1.9) * intensity;
        p.dx = Math.cos(p.angle) * speed;
        p.dy = Math.sin(p.angle) * speed;
      }
      active = limit;
      turbulence = 1;
    } else turbulence *= Math.exp(-dt * 2.8);
    const storm = turbulence > 0.1;
    const inertia = travel ? (0.3 * impulse * intensity) / travel : 0;
    const scatter = 0.43 * Math.sqrt(impulse) * intensity;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = "white";
    const decay = Math.exp(-dt * (3.2 - 2.3 * turbulence));
    const wind = dt * 3.3 * turbulence * intensity;
    const maxSpeed = 2.1 * intensity;
    for (let i = 0; i < active; i++) {
      const p = particles[i];
      p.angle += dt * (1.65 + turbulence * p.spin);
      const breeze = Math.sin(p.angle);
      p.dx *= decay;
      p.dy *= decay;
      if (storm) {
        p.dx += wind * breeze;
        p.dy += wind * Math.cos(p.angle);
        if (travel > 0) {
          p.dx += between(-scatter, scatter) - motionX * inertia;
          p.dy += between(-scatter, scatter) - motionY * inertia;
        }
        const speedSquared = p.dx * p.dx + p.dy * p.dy;
        if (speedSquared > maxSpeed * maxSpeed) {
          const scale = maxSpeed / Math.sqrt(speedSquared);
          p.dx *= scale;
          p.dy *= scale;
        }
      }
      p.x += dt * (breeze * 0.017 + p.dx);
      const fall = p.speed + (i >= restingCount ? 0.22 : 0);
      p.y += dt * (p.dy + fall * (1 - turbulence));
      const distance = Math.hypot(p.x - centerX, p.y - centerY);
      if (storm) {
        bounce(p, distance);
      } else if (distance > glassRadius || p.y > snowLine) {
        if (i >= restingCount) {
          active--;
          particles[i] = particles[active];
          particles[active] = p;
          i--;
          continue;
        }
        Object.assign(p, flake(false));
      }
      const edgeFade = Math.max(
        0,
        Math.min(0.9, (glassRadius - distance) * 25, (snowLine - p.y) * 15),
      );
      context.globalAlpha =
        Math.max(edgeFade, turbulence * 0.8) * (0.8 + 0.2 * breeze);
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, fullTurn);
      context.fill();
    }
    travel = motionX = motionY = 0;
  }
  requestAnimationFrame(frame);
  return (dx: number, dy: number) => {
    // Apply all input once per frame, even on high-frequency pointers.
    travel += Math.hypot(dx, dy);
    motionX += dx;
    motionY += dy;
  };
}

// Trails fade along their trajectories, leaving a few slowly falling embers.
export function celebrate(canvas: HTMLCanvasElement, finish: () => void) {
  const context = brush(canvas, 1280);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sparks = Array.from({ length: reduced ? 45 : 230 }, (_, i) => {
    const angle = between(0, fullTurn);
    const speed = between(0.11, 0.53) * (reduced ? 0.4 : 1);
    return {
      dx: speed * Math.cos(angle),
      dy: speed * Math.sin(angle),
      start: i < 160 ? 0 : between(0.1, 0.27),
      life: between(0.6, 1.6),
      width: between(0.0008, 0.0028),
      color: ["#fffde2", "#ffdc91", "#ffb647", "#ffd9ac"][i % 4],
    };
  });
  const start = performance.now();
  const x = 0.5,
    y = 0.5;
  const glow = document.createElement("canvas");
  glow.width = glow.height = 32;
  const tip = glow.getContext("2d")!;
  const light = tip.createRadialGradient(16, 16, 0, 16, 16, 16);
  light.addColorStop(0, "#ffffec");
  light.addColorStop(0.16, "#ffe391");
  light.addColorStop(0.4, "#ff9d3644");
  light.addColorStop(1, "#ff7b1900");
  tip.fillStyle = light;
  tip.fillRect(0, 0, 32, 32);
  const flash = context.createRadialGradient(x, y, 0, x, y, 0.17);
  flash.addColorStop(0, "#fffadd");
  flash.addColorStop(0.2, "#ffbc53a0");
  flash.addColorStop(1, "#ff9b3000");
  context.lineCap = "round";
  context.globalCompositeOperation = "lighter";
  function frame(now: number) {
    const elapsed = (now - start) / 1000;
    context.clearRect(0, 0, 1, 1);
    if (elapsed > 1.85) {
      finish();
      return;
    }
    context.globalAlpha = Math.max(0, 1 - elapsed * 3);
    context.fillStyle = flash;
    context.fillRect(0, 0, 1, 1);
    for (const p of sparks) {
      const t = elapsed - p.start;
      if (t <= 0 || t > p.life) continue;
      const remaining = 1 - t / p.life;
      const d = 0.84 * (1 - Math.exp(-t * 3));
      const tail = Math.max(0, t - 0.08 * remaining);
      const previous = 0.84 * (1 - Math.exp(-tail * 3));
      context.globalAlpha =
        remaining ** 0.55 * (0.81 + 0.19 * Math.sin(p.life * 50 + t * 27));
      const headX = x + p.dx * d,
        headY = y + p.dy * d + t * t * 0.08;
      context.lineWidth = p.width;
      context.strokeStyle = p.color;
      context.beginPath();
      context.moveTo(
        x + p.dx * previous,
        y + p.dy * previous + tail * tail * 0.08,
      );
      context.lineTo(headX, headY);
      context.stroke();
      const size = p.width * 8;
      context.drawImage(glow, headX - size / 2, headY - size / 2, size, size);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
