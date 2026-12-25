import type { ReactNode } from "react";

function Icon({ children, filled = false }: { children: ReactNode; filled?: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const PlayIcon = () => (
  <Icon filled>
    <path d="M6 4.2v11.6a.8.8 0 0 0 1.2.7l9.2-5.8a.8.8 0 0 0 0-1.4L7.200 3.5a.8.8 0 0 0-1.200.7Z" />
  </Icon>
);

export const StopIcon = () => (
  <Icon filled>
    <rect x="5" y="5" width="10" height="10" rx="1.5" />
  </Icon>
);

export const SimilarIcon = () => (
  <Icon>
    <circle className="icon-left" cx="7.5" cy="10" r="4.5" />
    <circle className="icon-right" cx="12.5" cy="10" r="4.5" />
  </Icon>
);

export const DownloadIcon = () => (
  <Icon>
    <path className="icon-arrow" d="M10 3v9.5M6 9l4 4 4-4" />
    <path d="M4 16.5h12" />
  </Icon>
);

export const CheckIcon = () => (
  <Icon>
    <path className="icon-check" pathLength="1" d="m4.5 10.5 3.5 3.5 7.5-8" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon>
    <path d="m5 5 10 10M15 5 5 15" />
  </Icon>
);

export const PlusIcon = () => (
  <Icon>
    <path d="M10 4v12M4 10h12" />
  </Icon>
);

export const FileIcon = () => (
  <Icon>
    <path d="M3 10h1.500M7 6v8M10 3.500v13M13 7v6M15.500 10H17" />
  </Icon>
);

export const TrashIcon = () => (
  <Icon>
    <path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.600L14 6" />
  </Icon>
);

export const VolumeIcon = ({ volume }: { volume: number }) => (
  <Icon>
    <path d="M3 8v4h2.5L9 15V5L5.5 8H3Z" />
    {volume === 0 ? (
      <path d="m12.5 8 4 4M16.5 8l-4 4" />
    ) : (
      <>
        <path d="M11.5 7.5a3.5 3.5 0 0 1 0 5" />
        <path
          className="icon-wave"
          data-on={volume > 1 / 3 || undefined}
          d="M13.5 5.5a6 6 0 0 1 0 9"
        />
        <path
          className="icon-wave"
          data-on={volume > 2 / 3 || undefined}
          d="M15.5 3.5a8.5 8.5 0 0 1 0 13"
        />
      </>
    )}
  </Icon>
);
