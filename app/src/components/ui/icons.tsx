type P = { className?: string };
const base = { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

export const Check = (p: P) => (<svg {...base} className={p.className}><path d="M3.5 8.5l3 3 6-7" /></svg>);
export const Cross = (p: P) => (<svg {...base} className={p.className}><path d="M4 4l8 8M12 4l-8 8" /></svg>);
export const Pause = (p: P) => (<svg {...base} className={p.className}><path d="M6 4v8M10 4v8" /></svg>);
export const Dash = (p: P) => (<svg {...base} className={p.className}><path d="M4 8h8" /></svg>);
export const Arrow = (p: P) => (<svg {...base} className={p.className}><path d="M5 11l6-6M6 5h5v5" /></svg>);
export const Spinner = (p: P) => (
  <svg {...base} className={`animate-spin ${p.className ?? ""}`}><path d="M8 2.5a5.5 5.5 0 1 1-5.5 5.5" /></svg>
);
/** The brand mark: a door. Sized by the caller. */
export const Door = (p: P) => (
  <svg {...base} className={p.className}><rect x="3.5" y="1.5" width="9" height="13" rx="0.5" /><path d="M10 8h.01" strokeWidth={2.5} /></svg>
);
