/* SVG ikonlar — tek viewBox (24×24), tek stroke ağırlığı, emoji yok.
   currentColor kullanır ki renk token'dan gelsin. */

type P = { className?: string };
const s = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const ArrowRight = ({ className = "size-5" }: P) => (
  <svg {...s} className={className}>
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </svg>
);

export const Check = ({ className = "size-4" }: P) => (
  <svg {...s} strokeWidth={2.6} className={className}>
    <path d="m4 12.5 5 5L20 6.5" />
  </svg>
);

export const Search = ({ className = "size-5" }: P) => (
  <svg {...s} className={className}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

export const Mail = ({ className = "size-[18px]" }: P) => (
  <svg {...s} className={className}>
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <path d="m2 7 10 6 10-6" />
  </svg>
);

export const Phone = ({ className = "size-[18px]" }: P) => (
  <svg {...s} className={className}>
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
  </svg>
);

export const Pin = ({ className = "size-[18px]" }: P) => (
  <svg {...s} className={className}>
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

export const ChevronDown = ({ className = "size-5" }: P) => (
  <svg {...s} className={className}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export const Menu = ({ className = "size-6" }: P) => (
  <svg {...s} className={className}>
    <path d="M4 7h16" />
    <path d="M4 12h16" />
    <path d="M4 17h16" />
  </svg>
);

export const Close = ({ className = "size-6" }: P) => (
  <svg {...s} className={className}>
    <path d="M6 6 18 18" />
    <path d="M18 6 6 18" />
  </svg>
);
