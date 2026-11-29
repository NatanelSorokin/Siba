import { useEffect, useMemo, useRef } from 'react';

const BRAND_DOTS = ['var(--color-brand-400)', 'var(--color-sun-400)', 'var(--color-lagoon-400)'];

/** Small seeded PRNG so the dot layout is stable between renders and builds. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Parallax depth layers, by dot size within this field's own range (0 = smallest,
 * 1 = largest), each about a third of the dots: how many pixels a layer moves per
 * pixel scrolled. Big dots rush up past the page (close), mid dots follow a little
 * faster, small dots lag and drift down (far away).
 */
const LAYERS = [
  { minSize: 0.45, speed: -0.45 },
  { minSize: 0.12, speed: -0.2 },
  { minSize: 0, speed: 0.15 },
];

type Dot = { key: string; cx: string; cy: string; r: number; fill: string; delay: number };

type ConfettiProps = {
  count?: number;
  seed?: number;
  minRadius?: number;
  maxRadius?: number;
  colors?: string[];
  /** Stagger the dots in on mount (used once, in the hero). */
  animate?: boolean;
  /**
   * Move the dots in depth layers as the page scrolls. The SVG must not clip
   * (overflow-visible), and a parent should clip and fade instead.
   */
  parallax?: boolean;
  /** Parallax strength: 1 = full, less for a thin strip of dots. */
  depth?: number;
  /** How far past each edge extra dots are scattered, as a share of the box's height. */
  bleed?: number;
  className?: string;
};

/**
 * The scattered polka-dot confetti from the logo, drawn as SVG.
 * Positions are percentages, so it fills any box without stretching the dots.
 */
export default function Confetti({
  count = 48,
  seed = 7,
  minRadius = 2,
  maxRadius = 9,
  colors = BRAND_DOTS,
  animate = false,
  parallax = false,
  depth = 1,
  bleed = 0.5,
  className = '',
}: ConfettiProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  const dots = useMemo(() => {
    const scatter = (n: number, s: number, from: number, to: number, prefix: string): Dot[] => {
      const rand = seeded(s);
      return Array.from({ length: n }, (_, i) => ({
        key: `${prefix}${i}`,
        cx: `${(rand() * 100).toFixed(2)}%`,
        cy: `${(from + rand() * (to - from)).toFixed(2)}%`,
        // square the random value so most dots are small, a few are large
        r: +(minRadius + rand() ** 2 * (maxRadius - minRadius)).toFixed(1),
        fill: colors[Math.floor(rand() * colors.length)],
        delay: Math.round(rand() * 700),
      }));
    };
    const visible = scatter(count, seed, 0, 100, '');
    if (!parallax) return visible;
    // Extra dots past both edges, so layers that move in never leave a bare strip.
    const extra = Math.round(count * bleed);
    return [...visible, ...scatter(extra, seed + 1, 100, 100 + bleed * 100, 'b'), ...scatter(extra, seed + 2, -bleed * 100, 0, 't')];
  }, [count, seed, minRadius, maxRadius, colors, parallax, bleed]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!parallax || !svg) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;

    const update = () => {
      frame = 0;
      const still = reduceMotion.matches || document.documentElement.classList.contains('a11y-no-motion');
      const rect = svg.getBoundingClientRect();
      // Only while the confetti is on screen; it stays where it was once scrolled away.
      if (!still && (rect.bottom < 0 || rect.top > window.innerHeight)) return;
      // Scroll distance from the point where the dots sit as drawn: with the box centred on
      // screen, or as near as the page can scroll (the top for the hero, the bottom for
      // the footer). Negative before that point, so the dots move both ways and never drift far.
      const centred = rect.top + window.scrollY + rect.height / 2 - window.innerHeight / 2;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const scrolled = window.scrollY - Math.min(Math.max(0, centred), maxScroll);
      svg.style.setProperty('--scrolled', still ? '0' : scrolled.toFixed(1));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    reduceMotion.addEventListener('change', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      reduceMotion.removeEventListener('change', onScroll);
    };
  }, [parallax]);

  const circle = (d: Dot) => (
    <circle
      key={d.key}
      cx={d.cx}
      cy={d.cy}
      r={d.r}
      fill={d.fill}
      className={animate ? 'confetti-dot' : undefined}
      style={animate ? { animationDelay: `${d.delay}ms` } : undefined}
    />
  );

  return (
    <svg ref={svgRef} aria-hidden="true" focusable="false" className={className} width="100%" height="100%">
      {parallax
        ? LAYERS.map((layer, i) => (
            <g key={layer.speed} className="confetti-layer" style={{ transform: `translate3d(0, calc(var(--scrolled, 0) * ${layer.speed * depth}px), 0)` }}>
              {dots
                .filter((d) => {
                  const size = maxRadius > minRadius ? (d.r - minRadius) / (maxRadius - minRadius) : 0;
                  return size >= layer.minSize && (i === 0 || size < LAYERS[i - 1].minSize);
                })
                .map(circle)}
            </g>
          ))
        : dots.map(circle)}
    </svg>
  );
}
