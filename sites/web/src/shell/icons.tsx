import * as React from "react";

type IconProps = React.SVGProps<SVGSVGElement>;

const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  focusable: false,
};

export const SearchIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

export const SunIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

export const MoonIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
  </svg>
);

export const MenuIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

export const CloseIcon = (p: IconProps) => (
  <svg {...base} {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const ArrowUpRight = (p: IconProps) => (
  <svg {...base} strokeWidth={2} {...p}>
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);

export const ArrowRight = (p: IconProps) => (
  <svg {...base} {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

export const GitHubIcon = (p: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden
    focusable={false}
    {...p}
  >
    <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.26-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.3 2.75-1.02 2.75-1.02.55 1.37.2 2.38.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
  </svg>
);

/** The Editora ribbon E, from the official brand assets (not recoloured). */
export function EditoraMark(p: IconProps) {
  const id = React.useId().replace(/:/g, "");
  const g = (name: string) => `${id}-${name}`;
  return (
    <svg viewBox="12 14 166 173" aria-hidden focusable={false} {...p}>
      <defs>
        <linearGradient
          id={g("a")}
          x1="18"
          y1="62"
          x2="67"
          y2="17"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#255CFF" />
          <stop offset="1" stopColor="#12A8FF" />
        </linearGradient>
        <linearGradient
          id={g("b")}
          x1="54"
          y1="18"
          x2="174"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#1B7DFF" />
          <stop offset="1" stopColor="#0878EA" />
        </linearGradient>
        <linearGradient
          id={g("c")}
          x1="16"
          y1="61"
          x2="57"
          y2="146"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#1557F4" />
          <stop offset="1" stopColor="#4C44F2" />
        </linearGradient>
        <linearGradient
          id={g("d")}
          x1="57"
          y1="118"
          x2="101"
          y2="84"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#3E5EF7" />
          <stop offset="1" stopColor="#36B9F8" />
        </linearGradient>
        <linearGradient
          id={g("e")}
          x1="59"
          y1="86"
          x2="151"
          y2="114"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#6273F2" />
          <stop offset="1" stopColor="#765DE8" />
        </linearGradient>
        <linearGradient
          id={g("f")}
          x1="18"
          y1="157"
          x2="86"
          y2="156"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#5F4AF3" />
          <stop offset="0.55" stopColor="#6E55EF" />
          <stop offset="1" stopColor="#7A43D6" />
        </linearGradient>
        <linearGradient
          id={g("h")}
          x1="57"
          y1="154"
          x2="174"
          y2="183"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#37A8CA" />
          <stop offset="0.35" stopColor="#14B9A8" />
          <stop offset="1" stopColor="#2EC38D" />
        </linearGradient>
      </defs>
      <path d="M17 61 L62 18 H103 L57 62 H17 Z" fill={`url(#${g("a")})`} />
      <path
        d="M62 18 H174 L145 46 H64 C60.2 46 57 49.2 57 53 V62 L103 18 Z"
        fill={`url(#${g("b")})`}
      />
      <path d="M17 61 H57 V118 L17 145 Z" fill={`url(#${g("c")})`} />
      <path
        d="M57 85 H103 L74 114 H57 Z"
        fill={`url(#${g("d")})`}
        opacity="0.92"
      />
      <path d="M84 85 H151 L122 114 H58 Z" fill={`url(#${g("e")})`} />
      <path
        d="M17 156 L57 118 L57 154 L86 154 L56 183 L37 183 Z"
        fill={`url(#${g("f")})`}
      />
      <path d="M57 154 H174 L145 183 H37 L66 154 Z" fill={`url(#${g("h")})`} />
    </svg>
  );
}
