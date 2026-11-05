// 线性图标（24×24，1.8 描边）
import type { JSX } from 'preact';

const S = (props: { children: JSX.Element | JSX.Element[] }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {props.children}
  </svg>
);

export const IconToday = () => (
  <S>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" />
  </S>
);
export const IconTasks = () => (
  <S>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    <path d="M8 12.2l2.6 2.6L16 9.4" />
  </S>
);
export const IconNotes = () => (
  <S>
    <path d="M6 3.5h8.5L19 8v11.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" />
    <path d="M14 3.5V8h5M8.5 12.5h7M8.5 16h5" />
  </S>
);
export const IconReview = () => (
  <S>
    <path d="M3.5 20.5h17" />
    <path d="M6.5 16.5v-5M11.5 16.5V7M16.5 16.5v-8" />
  </S>
);
export const IconMe = () => (
  <S>
    <circle cx="12" cy="8.5" r="4" />
    <path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
  </S>
);
export const IconLeft = () => (
  <S>
    <path d="M15 5l-7 7 7 7" />
  </S>
);
export const IconRight = () => (
  <S>
    <path d="M9 5l7 7-7 7" />
  </S>
);
export const IconPlus = () => (
  <S>
    <path d="M12 5v14M5 12h14" />
  </S>
);
export const IconCheck = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
export const IconX = () => (
  <S>
    <path d="M6 6l12 12M18 6L6 18" />
  </S>
);
export const IconTrash = () => (
  <S>
    <path d="M4.5 6.5h15M9.5 6.5V4.5h5v2M6.5 6.5l1 13h9l1-13" />
  </S>
);
export const IconSync = () => (
  <S>
    <path d="M20 11a8 8 0 0 0-14.3-4.3L4 8.5M4 13a8 8 0 0 0 14.3 4.3L20 15.5" />
    <path d="M4 4v4.5h4.5M20 20v-4.5h-4.5" />
  </S>
);
export const IconCloud = () => (
  <S>
    <path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.6 4.5 4.5 0 0 0 7 18.5z" />
  </S>
);
export const IconOffline = () => (
  <S>
    <path d="M7 18.5h10.5a4 4 0 0 0 1.6-.33M20.5 15a4 4 0 0 0-2.4-4.45A6 6 0 0 0 9 6.3M6.6 9.6A4.5 4.5 0 0 0 7 18.5M3 3l18 18" />
  </S>
);
export const IconAlert = () => (
  <S>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5v.01" />
  </S>
);
export const IconCopy = () => (
  <S>
    <rect x="8.5" y="8.5" width="12" height="12" rx="2.5" />
    <path d="M15.5 8.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h3.5" />
  </S>
);
export const IconEye = () => (
  <S>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </S>
);
export const IconPen = () => (
  <S>
    <path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5 4 20z" />
  </S>
);
export const IconSearch = () => (
  <S>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M20 20l-4.2-4.2" />
  </S>
);
export const IconSettings = () => (
  <S>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </S>
);
export const IconDownload = () => (
  <S>
    <path d="M12 4v11M7 10.5l5 5 5-5M4.5 20h15" />
  </S>
);
