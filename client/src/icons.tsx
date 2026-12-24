// Sistema de ícones do ResenhaCast — SVG outline, stroke = currentColor.
// Todos compartilham a mesma linguagem: 24x24, cantos arredondados, traço 2.

import type { ReactNode, SVGProps } from "react";

interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

function I({ size = 20, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IcMic = (p: IconProps) => (
  <I {...p}>
    <rect x="9" y="2.5" width="6" height="11.5" rx="3" />
    <path d="M5 11v1a7 7 0 0 0 14 0v-1" />
    <path d="M12 19v2.5" />
  </I>
);
export const IcMicOff = (p: IconProps) => (
  <I {...p}>
    <path d="M15 9.5V5.5a3 3 0 0 0-6 0v1" />
    <path d="M9 9.5V11a3 3 0 0 0 5.1 2.1" />
    <path d="M5 11v1a7 7 0 0 0 11.4 5.4M19 11v1c0 .6-.1 1.2-.3 1.8" />
    <path d="M12 19v2.5" />
    <path d="M4 4l16 16" />
  </I>
);

export const IcCam = (p: IconProps) => (
  <I {...p}>
    <rect x="2.5" y="6" width="13" height="12" rx="2.5" />
    <path d="M15.5 10.5 21 7.5v9l-5.5-3" />
  </I>
);

export const IcCamOff = (p: IconProps) => (
  <I {...p}>
    <path d="M8 6h5a2.5 2.5 0 0 1 2.5 2.5v1.5L21 7.5v9l-2-1.1" />
    <path d="M15.5 15.5V16a2 2 0 0 1-2 2H5a2.5 2.5 0 0 1-2.5-2.5v-7A2.5 2.5 0 0 1 5 6" />
    <path d="M4 4l16 16" />
  </I>
);

export const IcScreen = (p: IconProps) => (
  <I {...p}>
    <rect x="2.5" y="3.5" width="19" height="13.5" rx="2" />
    <path d="M8 21h8M12 17v4" />
  </I>
);

export const IcScreenOff = (p: IconProps) => (
  <I {...p}>
    <path d="M7 3.5h12.5a2 2 0 0 1 2 2V15" />
    <path d="M17 17H4.5a2 2 0 0 1-2-2V5.5" />
    <path d="M8 21h8M12 17v4" />
    <path d="M3 3l18 18" />
  </I>
);

export const IcMusic = (p: IconProps) => (
  <I {...p}>
    <path d="M9 18V5.5L21 3.5V16" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="16" r="3" />
  </I>
);

export const IcUsers = (p: IconProps) => (
  <I {...p}>
    <circle cx="9" cy="7.5" r="3.5" />
    <path d="M2.5 20.5v-1.5a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1.5" />
    <path d="M16 4.5a3.5 3.5 0 0 1 0 6.5" />
    <path d="M18.5 14.2a5 5 0 0 1 3 4.8v1.5" />
  </I>
);

export const IcChat = (p: IconProps) => (
  <I {...p}>
    <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-2.9-.3-4-1L3 20.5 4.5 16A8.5 8.5 0 1 1 21 11.5z" />
  </I>
);

export const IcVolume = (p: IconProps) => (
  <I {...p}>
    <path d="M11 5 6.5 9H3v6h3.5L11 19V5z" />
    <path d="M15 8.5a5 5 0 0 1 0 7" />
    <path d="M18 5.5a9.5 9.5 0 0 1 0 13" />
  </I>
);

export const IcVolumeOff = (p: IconProps) => (
  <I {...p}>
    <path d="M11 5 6.5 9H3v6h3.5L11 19V5z" />
    <path d="M16 9.5l5 5M21 9.5l-5 5" />
  </I>
);

export const IcSettings = (p: IconProps) => (
  <I {...p}>
    {/* engrenagem clássica: coroa dentada + miolo */}
    <path d="M10.7 3h2.6l.5 2.2a7 7 0 0 1 1.9.8l2.1-1.1 1.8 1.8-1.1 2.1a7 7 0 0 1 .8 1.9l2.2.5v2.6l-2.2.5a7 7 0 0 1-.8 1.9l1.1 2.1-1.8 1.8-2.1-1.1a7 7 0 0 1-1.9.8l-.5 2.2h-2.6l-.5-2.2a7 7 0 0 1-1.9-.8l-2.1 1.1-1.8-1.8 1.1-2.1a7 7 0 0 1-.8-1.9L3 13.3v-2.6l2.2-.5a7 7 0 0 1 .8-1.9L4.9 6.2l1.8-1.8 2.1 1.1a7 7 0 0 1 1.9-.8z" />
    <circle cx="12" cy="12" r="3" />
  </I>
);

export const IcLeave = (p: IconProps) => (
  <I {...p}>
    <path d="M9 21H5.5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2H9" />
    <path d="M16 16.5 20.5 12 16 7.5" />
    <path d="M20.5 12H9" />
  </I>
);

export const IcPin = (p: IconProps) => (
  <I {...p}>
    <path d="M9 4h6l-.7 6.2 2.7 3.3H7l2.7-3.3z" />
    <path d="M12 13.5V21" />
  </I>
);

export const IcExpand = (p: IconProps) => (
  <I {...p}>
    <path d="M8.5 3H5a2 2 0 0 0-2 2v3.5M15.5 3H19a2 2 0 0 1 2 2v3.5M8.5 21H5a2 2 0 0 1-2-2v-3.5M15.5 21H19a2 2 0 0 0 2-2v-3.5" />
  </I>
);

export const IcGrid = (p: IconProps) => (
  <I {...p}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
  </I>
);

export const IcFoco = (p: IconProps) => (
  <I {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M15.5 4v16" />
  </I>
);

export const IcMore = (p: IconProps) => (
  <I {...p}>
    <circle cx="12" cy="5" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="12" cy="19" r="1.2" fill="currentColor" stroke="none" />
  </I>
);

export const IcCinema = (p: IconProps) => (
  <I {...p}>
    <rect x="3" y="3.5" width="18" height="11.5" rx="2" />
    <path d="M4.5 19.5h4M10 19.5h4M15.5 19.5h4" />
  </I>
);

export const IcCopy = (p: IconProps) => (
  <I {...p}>
    <rect x="9" y="9" width="11.5" height="11.5" rx="2" />
    <path d="M4.5 15V5a2 2 0 0 1 2-2h10" />
  </I>
);

export const IcLink = (p: IconProps) => (
  <I {...p}>
    <path d="M10.5 13.5a4.5 4.5 0 0 0 6.8.5l2.6-2.6a4.5 4.5 0 0 0-6.4-6.4L12 6.5" />
    <path d="M13.5 10.5a4.5 4.5 0 0 0-6.8-.5l-2.6 2.6a4.5 4.5 0 0 0 6.4 6.4L12 17.5" />
  </I>
);

export const IcClose = (p: IconProps) => (
  <I {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </I>
);

export const IcCrown = (p: IconProps) => (
  <I {...p}>
    <path d="M4 17.5 3 7.5l4.8 3.7L12 5l4.2 6.2L21 7.5l-1 10z" />
    <path d="M4.5 20.5h15" />
  </I>
);

export const IcStar = (p: IconProps) => (
  <I {...p}>
    <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
  </I>
);

export const IcKick = (p: IconProps) => (
  <I {...p}>
    <circle cx="9" cy="7.5" r="3.5" />
    <path d="M2.5 20.5v-1.5a5 5 0 0 1 5-5h3a5 5 0 0 1 4.2 2.3" />
    <path d="M16.5 16.5l5 5M21.5 16.5l-5 5" />
  </I>
);

export const IcDice = (p: IconProps) => (
  <I {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" />
    <circle cx="8.5" cy="8.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="8.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="8.5" cy="15.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="15.5" r="1.1" fill="currentColor" stroke="none" />
  </I>
);

export const IcPhoto = (p: IconProps) => (
  <I {...p}>
    <rect x="3" y="5.5" width="18" height="14" rx="2.5" />
    <path d="M8.5 5.5 10 3h4l1.5 2.5" />
    <circle cx="12" cy="12.5" r="3.2" />
  </I>
);

export const IcSend = (p: IconProps) => (
  <I {...p}>
    <path d="M21 3 10.5 13.5" />
    <path d="M21 3l-6.5 18-3-7.5L4 10.5z" />
  </I>
);

export const IcReaction = (p: IconProps) => (
  <I {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8.5 14a4.5 4.5 0 0 0 7 0" />
    <circle cx="9" cy="9.5" r="0.4" fill="currentColor" />
    <circle cx="15" cy="9.5" r="0.4" fill="currentColor" />
  </I>
);

export const IcSun = (p: IconProps) => (
  <I {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19" />
  </I>
);

export const IcMoon = (p: IconProps) => (
  <I {...p}>
    <path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5a7 7 0 0 0 9.7 9.7z" />
  </I>
);

export const IcContrast = (p: IconProps) => (
  <I {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" stroke="none" />
  </I>
);

export const IcStop = (p: IconProps) => (
  <I {...p}>
    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" />
  </I>
);

export const IcAlert = (p: IconProps) => (
  <I {...p}>
    <path d="M12 3 2.5 20h19z" />
    <path d="M12 9.5V14" />
    <circle cx="12" cy="17" r="0.4" fill="currentColor" />
  </I>
);

export const IcRadio = (p: IconProps) => (
  <I {...p}>
    <rect x="3" y="6.5" width="18" height="14.5" rx="3" />
    <path d="M7.5 6.5V4.5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v2" />
    <circle cx="9.2" cy="11.2" r=".95" fill="currentColor" stroke="none" />
    <circle cx="14.8" cy="11.2" r=".95" fill="currentColor" stroke="none" />
    <path d="M7 16.5h4.5M7 18.5h4.5M14.5 16.5h2.5" />
  </I>
);

export const IcSearch = (p: IconProps) => (
  <I {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </I>
);

export const IcHeadphones = (p: IconProps) => (
  <I {...p}>
    <path d="M3.5 14v-2a8.5 8.5 0 0 1 17 0v2" />
    <rect x="3" y="13" width="4.5" height="7" rx="2" />
    <rect x="16.5" y="13" width="4.5" height="7" rx="2" />
  </I>
);

export const IcHeadphonesOff = (p: IconProps) => (
  <I {...p}>
    <path d="M8.5 4.3A8.5 8.5 0 0 1 20.5 12v2" />
    <path d="M3.5 14v-2c0-2 .7-3.8 1.8-5.3" />
    <rect x="3" y="13" width="4.5" height="7" rx="2" />
    <path d="M16.5 16.5v1.5a2 2 0 0 0 2 2h.5a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2h-.5" />
    <path d="M3.5 3.5l17 17" />
  </I>
);

export const IcBroadcast = (p: IconProps) => (
  <I {...p}>
    <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
    <path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M5.5 5.5a9.2 9.2 0 0 0 0 13M18.5 5.5a9.2 9.2 0 0 1 0 13" />
  </I>
);

export const IcGamepad = (p: IconProps) => (
  <I {...p}>
    <rect x="2.5" y="7" width="19" height="10" rx="4" />
    <path d="M7.5 10v4M5.5 12h4" />
    <circle cx="15.5" cy="10.8" r=".8" fill="currentColor" stroke="none" />
    <circle cx="17.5" cy="13.2" r=".8" fill="currentColor" stroke="none" />
  </I>
);

export const IcEye = (p: IconProps) => (
  <I {...p}>
    <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
    <circle cx="12" cy="12" r="2.5" />
  </I>
);

export const IcChevronDown = (p: IconProps) => (
  <I {...p}>
    <path d="m6 9 6 6 6-6" />
  </I>
);

export const IcFolder = (p: IconProps) => (
  <I {...p}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </I>
);

export const IcSparkles = (p: IconProps) => (
  <I {...p}>
    <path d="m12 3 1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z" />
    <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" />
  </I>
);

export const IcMinimize = (p: IconProps) => (
  <I {...p}>
    <path d="M4 14h5v5M20 14h-5v5M4 10h5V5M20 10h-5V5" />
  </I>
);

export const IcPip = (p: IconProps) => (
  <I {...p}>
    <rect x="3" y="4" width="18" height="15" rx="2.5" />
    <rect x="11.5" y="10.5" width="7.5" height="5.5" rx="1.2" fill="currentColor" stroke="none" />
  </I>
);

export const IcReply = (p: IconProps) => (
  <I {...p}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v4" />
  </I>
);

export const IcFilm = (p: IconProps) => (
  <I {...p}>
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <path d="M6 4v16M18 4v16M2 9h4m12 0h4M2 15h4m12 0h4M10 9l5 3-5 3z" />
  </I>
);
export const IcTheater = (p: IconProps) => (
  <I {...p}>
    <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
    <path d="M6 15.5h12" />
  </I>
);

export const IcAlienCore = (p: IconProps) => (
  <I {...p}>
    <path d="M12 2.5 20.5 7.2v9.6L12 21.5 3.5 16.8V7.2z" />
    <path d="M8 10.2c1.2-.8 2.4-.5 3.2.7-.8 1.2-2 1.5-3.2.7z" fill="currentColor" stroke="none" />
    <path d="M16 10.2c-1.2-.8-2.4-.5-3.2.7.8 1.2 2 1.5 3.2.7z" fill="currentColor" stroke="none" />
    <path d="M9.5 15.5h5" />
  </I>
);

export const IcUser = (p: IconProps) => (
  <I {...p}>
    <circle cx="12" cy="8" r="3.6" />
    <path d="M5 20v-1.2a5.5 5.5 0 0 1 5.5-5.5h3A5.5 5.5 0 0 1 19 18.8V20" />
  </I>
);

export const IcUserPlus = (p: IconProps) => (
  <I {...p}>
    <circle cx="9.5" cy="7.5" r="3.4" />
    <path d="M3 20v-1.2a5.2 5.2 0 0 1 5.2-5.2h2.6a5.2 5.2 0 0 1 5.2 5.2V20" />
    <path d="M19 8v6M16 11h6" />
  </I>
);

export const IcUserCheck = (p: IconProps) => (
  <I {...p}>
    <circle cx="9.5" cy="7.5" r="3.4" />
    <path d="M3 20v-1.2a5.2 5.2 0 0 1 5.2-5.2h2.6a5.2 5.2 0 0 1 5.2 5.2V20" />
    <path d="m16.5 11.5 2 2 3.5-4" />
  </I>
);

export const IcPlus = (p: IconProps) => (
  <I {...p}>
    <path d="M12 5v14M5 12h14" />
  </I>
);

export const IcEdit = (p: IconProps) => (
  <I {...p}>
    <path d="M4 20h4.2L19.5 8.7a2 2 0 0 0 0-2.8l-1.4-1.4a2 2 0 0 0-2.8 0L4 15.8V20z" />
    <path d="m13.5 6.5 4 4" />
  </I>
);

export const IcBan = (p: IconProps) => (
  <I {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="m6.2 6.2 11.6 11.6" />
  </I>
);

export const IcAt = (p: IconProps) => (
  <I {...p}>
    <circle cx="12" cy="12" r="3.5" />
    <path d="M15.5 12v1a2.5 2.5 0 0 0 5 0v-1a8.5 8.5 0 1 0-3.4 6.8" />
  </I>
);

export const IcPhoneOff = (p: IconProps) => (
  <I {...p}>
    <path d="M3.5 13.8c4.8-4.2 12.2-4.2 17 0l1.2 1.2a1.5 1.5 0 0 1 0 2.1l-1.8 1.5a1.5 1.5 0 0 1-2.1-.1l-1.6-1.4a1.4 1.4 0 0 0-1-.4H8.8a1.4 1.4 0 0 0-1 .4L6.2 18.5a1.5 1.5 0 0 1-2.1.1l-1.8-1.5a1.5 1.5 0 0 1 0-2.1z" />
  </I>
);

export const IcNoiseWave = (p: IconProps) => (
  <I {...p}>
    <path d="M4 10v4M8 6.5v11M12 4v16M16 6.5v11M20 10v4" />
  </I>
);

export const IcSignal = (p: IconProps) => (
  <I {...p}>
    <path d="M4 19v-3M9 19v-6M14 19v-9M19 19V6" />
  </I>
);

export const IcBell = (p: IconProps) => (
  <I {...p}>
    <path d="M18 8.5a6 6 0 0 0-12 0c0 7-3 8.5-3 8.5h18s-3-1.5-3-8.5" />
    <path d="M10.3 20.5a2 2 0 0 0 3.4 0" />
  </I>
);

export const IcPalette = (p: IconProps) => (
  <I {...p}>
    <path d="M12 3a9 9 0 1 0 0 18 1.8 1.8 0 0 0 1.8-1.8c0-.5-.2-.9-.5-1.2-.3-.3-.4-.7-.4-1.2a1.8 1.8 0 0 1 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z" />
    <circle cx="8" cy="10" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="11.5" cy="7.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="9.5" r="1.1" fill="currentColor" stroke="none" />
  </I>
);

export const IcCheck = (p: IconProps) => (
  <I {...p}>
    <path d="M5 12.5 9.5 17 19 7.5" />
  </I>
);

export const IcTrash = (p: IconProps) => (
  <I {...p}>
    <path d="M4.5 6.5h15" />
    <path d="M9.5 6.5V4.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2" />
    <path d="M6.5 6.5l1 13a1.5 1.5 0 0 0 1.5 1.5h6a1.5 1.5 0 0 0 1.5-1.5l1-13" />
    <path d="M10 10.5v6M14 10.5v6" />
  </I>
);

export const IcSoundpad = (p: IconProps) => (
  <I {...p}>
    <rect x="3" y="2.5" width="13" height="19" rx="3" />
    <circle cx="9.5" cy="14" r="3.4" />
    <path d="M8 6.5h3M19 9v6m3-4v2" />
  </I>
);

export const IcDesktop = (p: IconProps) => (
  <I {...p}>
    <rect x="3" y="4" width="18" height="12.5" rx="2" />
    <path d="M8.5 20h7M12 16.5V20" />
  </I>
);

export const IcDownloadArrow = (p: IconProps) => (
  <I {...p}>
    <path d="M12 4v11.5" />
    <path d="m7.5 11.5 4.5 4.5 4.5-4.5" />
    <path d="M5 19.5h14" />
  </I>
);

export const IcRefresh = (p: IconProps) => (
  <I {...p}>
    <path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4" />
    <path d="M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4" />
  </I>
);
