import { useId } from "react";
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 18, ...props }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    ...props,
  };
}

export const LogoMark = ({ size = 26 }: { size?: number }) => {
  // Same geometry and colours as icon-source.svg (the source for every packaged
  // icon), so the in-app mark and the taskbar/homescreen icon cannot drift.
  // The flat teal rect is a fallback: without it a renderer that drops the
  // gradient paints nothing and the mark reads as black.
  const gradientId = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="8" fill="#5fd4d3" />
      <rect x="1" y="1" width="30" height="30" rx="8" fill={`url(#${gradientId})`} />
      <path
        d="M16 7.5v11m0 0 4.4-4.4M16 18.5l-4.4-4.4M8.5 24h15"
        stroke="#07110d"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient
          id={gradientId}
          x1="4"
          y1="3"
          x2="28"
          y2="29"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#6ee7b7" />
          <stop offset="1" stopColor="#38bdf8" />
        </linearGradient>
      </defs>
    </svg>
  );
};

export const LinkIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M10 13a5 5 0 0 0 7.1 0l2.4-2.4a5 5 0 0 0-7.1-7.1L11 4.9" />
    <path d="M14 11a5 5 0 0 0-7.1 0l-2.4 2.4a5 5 0 0 0 7.1 7.1l1.4-1.4" />
  </svg>
);


export const SunIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6" />
  </svg>
);

export const MoonIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.5 6.5 0 0 0 9.8 9.8z" />
  </svg>
);

export const DownloadIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </svg>
);

export const QueueIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M4 6h16M4 12h16M4 18h10" />
  </svg>
);

export const SettingsIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </svg>
);

export const PauseIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <rect x="7" y="5" width="3.5" height="14" rx="1" />
    <rect x="13.5" y="5" width="3.5" height="14" rx="1" />
  </svg>
);

export const PlayIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M7 4.5v15l13-7.5-13-7.5Z" />
  </svg>
);

export const CloseIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const RetryIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />
  </svg>
);

export const CheckIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M4.5 12.5 9 17l10.5-10.5" />
  </svg>
);

export const FolderIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
  </svg>
);

export const RefreshIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />
  </svg>
);

export const ChevronIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export const AlertIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M12 9v4m0 4h.01M10.3 3.9 2.7 17a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
  </svg>
);

export const FilmIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" />
  </svg>
);

export const MusicIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3ZM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3Z" />
  </svg>
);

export const SparkIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1M7.7 16.3l-2.1 2.1" />
  </svg>
);

export const ShieldIcon = (p: IconProps) => (
  <svg {...base(p)} aria-hidden>
    <path d="M12 3 5 6v5c0 4.4 3 8.3 7 10 4-1.7 7-5.6 7-10V6l-7-3Z" />
    <path d="m9.5 12 1.8 1.8L15 10" />
  </svg>
);
