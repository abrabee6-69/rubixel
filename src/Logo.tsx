export function LogoMark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="lx-ring" x1="6" y1="8" x2="42" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#a855f7" />
          <stop offset="0.45" stopColor="#ec4899" />
          <stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
        <linearGradient id="lx-r" x1="14" y1="10" x2="34" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="0.35" stopColor="#a855f7" />
          <stop offset="0.68" stopColor="#ec4899" />
          <stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
        <linearGradient id="lx-s1" x1="8.5" y1="2.5" x2="13.5" y2="7.5" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#c026d3" />
        </linearGradient>
        <linearGradient id="lx-s2" x1="2.5" y1="8.5" x2="7.5" y2="13.5" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#3b82f6" />
          <stop offset="1" stopColor="#a855f7" />
        </linearGradient>
        <linearGradient id="lx-s3" x1="8.5" y1="8.5" x2="13.5" y2="13.5" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ec4899" />
          <stop offset="1" stopColor="#f43f5e" />
        </linearGradient>
        <linearGradient id="lx-s4" x1="4" y1="14.5" x2="7.6" y2="18.1" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fbbf24" />
          <stop offset="1" stopColor="#f97316" />
        </linearGradient>
        <filter id="lx-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <g filter="url(#lx-glow)">
        <path
          d="M4.68 18.82A20 20 0 1 1 6.68 34"
          stroke="url(#lx-ring)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M15 13.5V37M15 14.5h9.5a7.5 7.5 0 0 1 0 15H15M24 29l9 9.5"
          stroke="url(#lx-r)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      <rect x="8.5" y="1.6" width="5" height="5" rx="1.6" fill="url(#lx-s1)" />
      <rect x="1.8" y="7.6" width="5" height="5" rx="1.6" fill="url(#lx-s2)" />
      <rect x="7.6" y="8.2" width="4.8" height="5" rx="1.6" fill="url(#lx-s3)" />
      <rect x="3" y="13.9" width="3.5" height="3.6" rx="1.1" fill="url(#lx-s4)" />

      <path d="M19.4 17.6 27 22l-7.6 4.4z" fill="#fff" />
    </svg>
  );
}
