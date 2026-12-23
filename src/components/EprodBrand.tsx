interface EprodBrandProps {
  className?: string;
}

export function EprodMark({ className = 'h-7 w-7' }: EprodBrandProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 120 120"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="eprod-m-main" x1="16" y1="104" x2="104" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5B21B6" />
          <stop offset="40%" stopColor="#2563EB" />
          <stop offset="78%" stopColor="#0EA5E9" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
        <linearGradient id="eprod-m-spine" x1="14" y1="106" x2="36" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6D28D9" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
        <linearGradient id="eprod-m-arrow" x1="28" y1="96" x2="90" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="55%" stopColor="#0284C7" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>

      <path
        d="M17 26C17 19 23 14 31 14H33V82H29C22.5 82 18 86.2 18 91.5C18 96.8 22.5 101 28 101C31 101 33.8 99.6 35.8 97.4L44.5 88.7H102V94C102 101.2 96.2 106 89 106H28C20.2 106 17 100.2 17 92V26Z"
        fill="url(#eprod-m-spine)"
      />
      <circle cx="28" cy="91.5" r="3.6" fill="var(--bg-surface, #FFFFFF)" />

      <path
        d="M39 20H102V37H53V49H74L67 56L53 70V84H102V94C102 100.8 96.5 106 89.5 106H46L58 94H52.5L39 81V20Z"
        fill="url(#eprod-m-main)"
      />

      <path
        d="M25.5 94L66.5 53L73.5 60L32.5 101C30.2 103.3 26.5 103 24.7 100.5C23.3 98.5 23.7 95.8 25.5 94Z"
        fill="var(--bg-surface, #FFFFFF)"
      />

      <path
        d="M28.5 95.5L68.5 55.5L60.5 47.5L88.5 42.5L83.5 70.5L75.5 62.5L35.5 102.5C33.6 104.4 30.4 104.4 28.5 102.5C26.6 100.6 26.6 97.4 28.5 95.5Z"
        fill="url(#eprod-m-arrow)"
      />

      <g stroke="#E0F7FA" strokeWidth="1.8" strokeLinecap="round" opacity="0.85">
        <line x1="45" y1="22.5" x2="45" y2="29" />
        <line x1="51" y1="22.5" x2="51" y2="26.5" />
        <line x1="57" y1="22.5" x2="57" y2="29" />
        <line x1="63" y1="22.5" x2="63" y2="26.5" />
        <line x1="69" y1="22.5" x2="69" y2="29" />
        <line x1="75" y1="22.5" x2="75" y2="26.5" />
        <line x1="81" y1="22.5" x2="81" y2="29" />
        <line x1="87" y1="22.5" x2="87" y2="26.5" />
        <line x1="93" y1="22.5" x2="93" y2="29" />
      </g>
    </svg>
  );
}

export function EprodWordmark({ className = 'h-7 w-auto' }: EprodBrandProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 430 112"
      fill="none"
      className={className}
      role="img"
      aria-label="EPROD - Engineering Progress Drawing"
    >
      <defs>
        <linearGradient id="eprod-w-main" x1="12" y1="98" x2="96" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5B21B6" />
          <stop offset="40%" stopColor="#2563EB" />
          <stop offset="78%" stopColor="#0EA5E9" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
        <linearGradient id="eprod-w-spine" x1="10" y1="100" x2="32" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6D28D9" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
        <linearGradient id="eprod-w-arrow" x1="24" y1="90" x2="84" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="55%" stopColor="#0284C7" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
        <linearGradient id="eprod-w-leaf" x1="305" y1="78" x2="346" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#6D28D9" />
        </linearGradient>
      </defs>

      {/* Left Icon E (Blueprint Roll + Ruler + Progress Arrow) */}
      <g transform="translate(0, -4)">
        <path
          d="M15 26C15 19 21 14 29 14H31V80H27C20.5 80 16 84.2 16 89.5C16 94.8 20.5 99 26 99C29 99 31.8 97.6 33.8 95.4L42.5 86.7H98V92C98 99.2 92.2 104 85 104H26C18.2 104 15 98.2 15 90V26Z"
          fill="url(#eprod-w-spine)"
        />
        <circle cx="26" cy="89.5" r="3.4" fill="var(--bg-surface, #FFFFFF)" />

        <path
          d="M37 20H98V36H51V48H71L64 55L51 68V82H98V92C98 98.8 92.5 104 85.5 104H44L56 92H50.5L37 79V20Z"
          fill="url(#eprod-w-main)"
        />

        <path
          d="M23.5 92L63.5 52L70.5 59L30.5 99C28.2 101.3 24.5 101 22.7 98.5C21.3 96.5 21.7 93.8 23.5 92Z"
          fill="var(--bg-surface, #FFFFFF)"
        />

        <path
          d="M26.5 93.5L65.5 54.5L57.5 46.5L85 41.5L80 69L72 61L33 100C31.1 101.9 28.4 101.9 26.5 100C24.6 98.1 24.6 95.4 26.5 93.5Z"
          fill="url(#eprod-w-arrow)"
        />

        <g stroke="#E0F7FA" strokeWidth="1.7" strokeLinecap="round" opacity="0.85">
          <line x1="43" y1="22.5" x2="43" y2="28.5" />
          <line x1="49" y1="22.5" x2="49" y2="26.2" />
          <line x1="55" y1="22.5" x2="55" y2="28.5" />
          <line x1="61" y1="22.5" x2="61" y2="26.2" />
          <line x1="67" y1="22.5" x2="67" y2="28.5" />
          <line x1="73" y1="22.5" x2="73" y2="26.2" />
          <line x1="79" y1="22.5" x2="79" y2="28.5" />
          <line x1="85" y1="22.5" x2="85" y2="26.2" />
          <line x1="91" y1="22.5" x2="91" y2="28.5" />
        </g>
      </g>

      {/* P (with angled serif bottom cut) */}
      <path
        d="M120 18H161C177.5 18 188 27.5 188 43C188 58.5 177.5 68 161 68H137V88.5L120 98V18ZM137 32.5V53.5H158.5C166.5 53.5 171 49.5 171 43C171 36.5 166.5 32.5 158.5 32.5H137Z"
        className="fill-[#071428] dark:fill-slate-100"
      />

      {/* R (with angled serif bottom cut) */}
      <path
        d="M198 18H240C256.5 18 267 27 267 42C267 53 261 60.5 250.5 64L270 94H250L233 66.5H215V88.5L198 98V18ZM215 32.5V52.5H237.5C245.5 52.5 250 48.8 250 42.5C250 36.2 245.5 32.5 237.5 32.5H215Z"
        className="fill-[#071428] dark:fill-slate-100"
      />

      {/* O (sliced diagonally with sleek inner gradient blade/nib) */}
      <g>
        <path
          d="M287 82.5C279.8 75.5 276 66.2 276 55.5C276 34 292.5 17 315.5 17C326.5 17 336 20.8 343 27.5L331.5 39C327.3 35 321.8 32.5 315.5 32.5C302.2 32.5 293.5 42 293.5 55.5C293.5 61.5 295.5 67 299 71L287 82.5Z"
          className="fill-[#071428] dark:fill-slate-100"
        />
        <path
          d="M349.5 34.5C354.5 40.8 357 48.2 357 56.5C357 78 340.5 95 317.5 95C308 95 299.5 92 292.8 87L304.2 75.5C308.2 78.2 312.8 79.5 317.5 79.5C330.8 79.5 339.5 70 339.5 56.5C339.5 51.8 338.2 47.5 335.8 43.8L349.5 34.5Z"
          className="fill-[#071428] dark:fill-slate-100"
        />
        <path
          d="M300 78C304 61 317 44 345 27C337 52 323 68 300 78Z"
          fill="url(#eprod-w-leaf)"
        />
      </g>

      {/* D */}
      <path
        d="M366 18H396C418.5 18 430 33 430 56C430 79 418.5 94 396 94H366V18ZM383 32.5V79.5H395.5C407.5 79.5 413 70.5 413 56C413 41.5 407.5 32.5 395.5 32.5H383Z"
        className="fill-[#071428] dark:fill-slate-100"
      />
    </svg>
  );
}
