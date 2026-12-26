interface BrandLogoGoldProps {
  className?: string;
}

export function BrandLogoGold({ className = 'h-9 w-9' }: BrandLogoGoldProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="um-gold-base" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFD600" />
          <stop offset="55%" stopColor="#C7D400" />
          <stop offset="100%" stopColor="#8BC400" />
        </linearGradient>
        <linearGradient id="um-gold-layer" x1="10" y1="10" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#080A05" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#1A200C" stopOpacity="0.88" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="11" fill="url(#um-gold-base)" />
      <path d="M11 22.8L20 27.8L29 22.8L20 17.8L11 22.8Z" fill="#080A05" fillOpacity="0.32" />
      <path d="M11 17.6L20 22.6L29 17.6L20 12.6L11 17.6Z" fill="url(#um-gold-layer)" />
      <path d="M14 13.4L20 16.8L26 13.4L20 10L14 13.4Z" fill="#080A05" />
    </svg>
  );
}
