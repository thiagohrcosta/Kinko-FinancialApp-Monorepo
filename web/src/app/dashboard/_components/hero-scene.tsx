"use client";

import Image from "next/image";
import { useRef, type CSSProperties, type ReactNode } from "react";

/*
 * The dashboard's hero: a layered scene behind the greeting.
 *   back   Mount Fuji and drifting mist (moves least)
 *   middle a sakura sprig
 *   front  a sakura branch swaying from the top-right corner (moves most)
 *   air    petals falling across the top of the page
 * Layers follow the pointer at different depths (parallax). The art is cut from the
 * design references (public/art). Motion stops with prefers-reduced-motion (globals.css).
 */

type Petal = {
  src: string;
  left: string;
  top: string;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  fall: number;
  spin: number;
  opacity: number;
};

const PETAL_ART = ["petal-1", "petal-2", "petal-3", "petal-4", "petal-5", "petal-6"];

// Fixed values (not Math.random) so the server and client render the same markup.
const PETALS: Petal[] = [
  [78, -4, 18, 13, 0, -520, 230, 620, 0.95],
  [88, 6, 14, 15, 2.5, -640, 210, -480, 0.85],
  [64, -8, 16, 12, 4.2, -460, 250, 540, 0.9],
  [96, 12, 12, 17, 1.1, -760, 190, 700, 0.8],
  [72, 2, 20, 14, 6.3, -580, 240, -620, 0.95],
  [83, -10, 13, 16, 8.1, -700, 260, 480, 0.75],
  [58, 4, 11, 18, 3.4, -420, 220, -540, 0.7],
  [91, -2, 17, 13, 9.6, -600, 230, 660, 0.9],
  [69, 10, 10, 19, 11.2, -520, 200, -700, 0.65],
  [99, 0, 15, 15, 5.7, -820, 250, 520, 0.85],
  [52, -6, 12, 17, 12.8, -380, 240, 600, 0.7],
  [80, 8, 14, 14, 7.4, -660, 210, -560, 0.8],
].map(([left, top, size, duration, delay, drift, fall, spin, opacity], i) => ({
  src: `/art/${PETAL_ART[i % PETAL_ART.length]}.png`,
  left: `${left}%`,
  top: `${top}%`,
  size,
  duration,
  delay,
  drift,
  fall,
  spin,
  opacity,
}));

function depth(n: number): CSSProperties {
  return {
    transform: `translate3d(calc(var(--px, 0) * ${n}px), calc(var(--py, 0) * ${n * 0.6}px), 0)`,
    transition: "transform 600ms cubic-bezier(0.2, 0.7, 0.2, 1)",
  };
}

export function HeroScene({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const frame = useRef(0);

  function onPointerMove(e: React.PointerEvent<HTMLElement>) {
    if (e.pointerType !== "mouse") return;
    const el = ref.current;
    if (!el) return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--px", (((clientX - r.left) / r.width) * 2 - 1).toFixed(3));
      el.style.setProperty("--py", (((clientY - r.top) / r.height) * 2 - 1).toFixed(3));
    });
  }

  function onPointerLeave() {
    ref.current?.style.setProperty("--px", "0");
    ref.current?.style.setProperty("--py", "0");
  }

  return (
    <section
      ref={ref}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className="animate-rise relative isolate overflow-hidden rounded-3xl border border-sakura-100 bg-gradient-to-br from-white via-sakura to-sakura-100"
    >
      {/* Sky glow and the sun behind the mountain */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-24 right-[18%] size-72 rounded-full bg-[radial-gradient(circle,rgba(255,170,180,0.55),transparent_65%)]" />
        <div className="bg-seigaiha absolute inset-x-0 bottom-0 h-16 opacity-25 [mask-image:linear-gradient(to_top,black,transparent)]" />
      </div>

      {/* Back: Mount Fuji with mist */}
      <div aria-hidden className="pointer-events-none absolute right-[22%] bottom-0 -z-10 hidden w-[460px] md:block" style={depth(6)}>
        <Image src="/art/fuji.png" alt="" width={394} height={118} className="animate-fade h-auto w-full opacity-90" />
        <div className="animate-mist absolute inset-x-[-10%] bottom-1 h-10 rounded-full bg-white/70 blur-xl" />
      </div>

      {/* Middle: a sprig rising from the bottom right */}
      <div aria-hidden className="pointer-events-none absolute right-2 bottom-[-12px] -z-10 hidden w-[92px] lg:block" style={depth(12)}>
        <Image src="/art/sakura-sprig.png" alt="" width={101} height={128} className="animate-sway-soft h-auto w-full" />
      </div>

      {/* Front: the branch swaying from the top-right corner */}
      <div aria-hidden className="pointer-events-none absolute -top-3 -right-6 -z-10 w-[300px] sm:w-[440px] lg:w-[520px]" style={depth(18)}>
        <Image src="/art/sakura-branch.png" alt="" width={491} height={210} className="animate-sway h-auto w-full drop-shadow-[0_6px_10px_rgba(208,28,28,0.12)]" loading="eager" fetchPriority="high" />
      </div>

      {/* Air: petals drifting across the top */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={depth(26)}>
        {PETALS.map((p, i) => (
          <span
            key={i}
            className="petal absolute block [perspective:200px]"
            style={
              {
                left: p.left,
                top: p.top,
                width: p.size,
                "--petal-duration": `${p.duration}s`,
                "--petal-delay": `-${p.delay}s`,
                "--petal-drift": `${p.drift}px`,
                "--petal-fall": `${p.fall}px`,
                "--petal-spin": `${p.spin}deg`,
                "--petal-opacity": p.opacity,
              } as CSSProperties
            }
          >
            <Image src={p.src} alt="" width={36} height={36} className="h-auto w-full" />
          </span>
        ))}
      </div>

      <div className="relative flex min-h-[220px] flex-col justify-center px-6 py-8 sm:px-10 lg:min-h-[260px]">{children}</div>
    </section>
  );
}
