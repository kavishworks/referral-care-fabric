// Minimal inline SVG icon set (Lightning-style line icons). No emoji.

type P = { size?: number; color?: string };
const base = (size: number) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none",
  stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const });

export const IconCase = ({ size = 16 }: P) => (
  <svg {...base(size)}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>
);
export const IconShield = ({ size = 16 }: P) => (
  <svg {...base(size)}><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></svg>
);
export const IconCalendar = ({ size = 16 }: P) => (
  <svg {...base(size)}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 9h18M8 3v4M16 3v4" /></svg>
);
export const IconHeart = ({ size = 16 }: P) => (
  <svg {...base(size)}><path d="M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.5-7 10-7 10z" /></svg>
);
export const IconDoc = ({ size = 16 }: P) => (
  <svg {...base(size)}><path d="M6 2h8l4 4v16H6z" /><path d="M14 2v4h4M9 13h6M9 17h6" /></svg>
);
export const IconFlask = ({ size = 16 }: P) => (
  <svg {...base(size)}><path d="M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3" /></svg>
);
export const IconBolt = ({ size = 16 }: P) => (
  <svg {...base(size)}><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></svg>
);
export const IconArrowR = ({ size = 16 }: P) => (
  <svg {...base(size)}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);
export const IconArrowL = ({ size = 16 }: P) => (
  <svg {...base(size)}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
);
export const IconBrain = ({ size = 16 }: P) => (
  <svg {...base(size)}><path d="M9 4a3 3 0 00-3 3 3 3 0 00-1 5 3 3 0 002 4 3 3 0 005 1V4.5A2.5 2.5 0 009 4z" /><path d="M15 4a3 3 0 013 3 3 3 0 011 5 3 3 0 01-2 4 3 3 0 01-5 1" /></svg>
);
export const IconCheck = ({ size = 16 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M8 12l3 3 5-6" /></svg>
);
export const IconStop = ({ size = 16 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M9 9l6 6M15 9l-6 6" /></svg>
);
export const IconHub = ({ size = 16 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="3" /><circle cx="12" cy="4" r="2" /><circle cx="5" cy="18" r="2" /><circle cx="19" cy="18" r="2" /><path d="M12 7v2M10.5 13.5L6.5 16.5M13.5 13.5l4 3" /></svg>
);
export const IconUser = ({ size = 16 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 4-6 8-6s8 2 8 6" /></svg>
);
export const IconChevron = ({ size = 16 }: P) => (
  <svg {...base(size)}><path d="M9 6l6 6-6 6" /></svg>
);
