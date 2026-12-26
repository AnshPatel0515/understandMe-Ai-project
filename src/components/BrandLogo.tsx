interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-8 w-8' }: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="um-grad-base" x1="4" y1="6" x2="36" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6655E8" />
          <stop offset="100%" stopColor="#8B7CF6" />
        </linearGradient>
        <linearGradient id="um-grad-front" x1="8" y1="8" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
          <stop offset="100%" stopColor="#F0EEFE" stopOpacity="0.78" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="11" fill="url(#um-grad-base)" />
      <path
        d="M11 22.5L20 27.5L29 22.5L20 17.5L11 22.5Z"
        fill="#20243A"
        fillOpacity="0.28"
      />
      <path
        d="M11 17.5L20 22.5L29 17.5L20 12.5L11 17.5Z"
        fill="url(#um-grad-front)"
      />
      <path
        d="M14 13.5L20 16.9L26 13.5L20 10.1L14 13.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
