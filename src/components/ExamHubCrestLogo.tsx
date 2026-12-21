import React, { useId } from 'react';
import { useTheme } from '../contexts/ThemeContext';

interface ExamHubCrestLogoProps {
  size?: number;
  className?: string;
}

/**
 * Official Nigerian Exam Crest Emblem (JAMB · JUPEB · WAEC).
 * Reproduces the circular seal design (torch, laurel wreath, open book, ribbon banner)
 * while dynamically adapting to the active SciVerse accent palette & light/dark theme.
 */
export const ExamHubCrestLogo: React.FC<ExamHubCrestLogoProps> = ({
  size = 76,
  className = '',
}) => {
  const { isDark, accentPalette } = useTheme();
  const uid = useId().replace(/:/g, '');

  const ringBg = accentPalette.primaryLightMode || accentPalette.hover || accentPalette.primary;
  const innerBg = isDark ? '#07110B' : '#0B1D12';
  const strokeAccent = accentPalette.light || accentPalette.primary;
  const badgeGold = '#FACC15';
  const ribbonBg = '#FFFFFF';
  const ribbonText = '#0A0A0A';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ width: size, height: size, minWidth: size, minHeight: size, display: 'block' }}
      className={className}
      role="img"
      aria-label="JAMB JUPEB WAEC Crest Logo"
    >
      <defs>
        <path id={`topArc-${uid}`} d="M 18,62 A 42,42 0 1,1 102,62" />
        <path id={`botArc-${uid}`} d="M 16,66 A 45,45 0 0,0 104,66" />
        <radialGradient id={`crestGlow-${uid}`} cx="50%" cy="40%" r="55%">
          <stop offset="0%" stopColor={strokeAccent} stopOpacity="0.32" />
          <stop offset="100%" stopColor={innerBg} stopOpacity="1" />
        </radialGradient>
      </defs>

      {/* Outer Ring Border */}
      <circle cx="60" cy="58" r="53" fill={ringBg} stroke="#FFFFFF" strokeWidth="2.2" />
      <circle cx="60" cy="58" r="49" fill={ringBg} stroke={badgeGold} strokeWidth="0.9" strokeOpacity="0.7" />
      <circle cx="60" cy="58" r="35" fill={`url(#crestGlow-${uid})`} stroke="#FFFFFF" strokeWidth="1.6" />

      {/* Top Arched Text */}
      <text
        fill="#FFFFFF"
        fontSize="6.1"
        fontWeight="800"
        letterSpacing="0.55"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        <textPath href={`#topArc-${uid}`} startOffset="50%" textAnchor="middle">
          JOINT ADMISSIONS AND MATRIC BOARD
        </textPath>
      </text>

      {/* Side Stars */}
      <polygon points="22,57 23.4,59.8 26.5,60.2 24.2,62.3 24.8,65.4 22,63.9 19.2,65.4 19.8,62.3 17.5,60.2 20.6,59.8" fill="#FFFFFF" />
      <polygon points="98,57 99.4,59.8 102.5,60.2 100.2,62.3 100.8,65.4 98,63.9 95.2,65.4 95.8,62.3 93.5,60.2 96.6,59.8" fill="#FFFFFF" />

      {/* Laurel Wreath Left & Right */}
      <g stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" fill={strokeAccent} fillOpacity="0.85">
        <path d="M35 76 C29 66, 30 50, 41 40" fill="none" />
        <ellipse cx="32.5" cy="68" rx="3.4" ry="1.8" transform="rotate(-35 32.5 68)" />
        <ellipse cx="31.5" cy="60" rx="3.4" ry="1.8" transform="rotate(-18 31.5 60)" />
        <ellipse cx="33" cy="52" rx="3.4" ry="1.8" transform="rotate(0 33 52)" />
        <ellipse cx="36.5" cy="45" rx="3.2" ry="1.7" transform="rotate(20 36.5 45)" />

        <path d="M85 76 C91 66, 90 50, 79 40" fill="none" />
        <ellipse cx="87.5" cy="68" rx="3.4" ry="1.8" transform="rotate(35 87.5 68)" />
        <ellipse cx="88.5" cy="60" rx="3.4" ry="1.8" transform="rotate(18 88.5 60)" />
        <ellipse cx="87" cy="52" rx="3.4" ry="1.8" transform="rotate(0 87 52)" />
        <ellipse cx="83.5" cy="45" rx="3.2" ry="1.7" transform="rotate(-20 83.5 45)" />
      </g>

      {/* Torch of Knowledge */}
      <path d="M60 28 C63.5 32, 64 36.5, 60 39 C56 36.5, 56.5 32, 60 28 Z" fill="#F97316" />
      <path d="M60 31 C62 33.5, 62 36, 60 38 C58 36, 58 33.5, 60 31 Z" fill={badgeGold} />
      <path d="M56.5 39.5 H63.5 L62 45 H58 Z" fill="#E5E7EB" />

      {/* Center JAMB Wordmark */}
      <text
        x="60"
        y="59"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="13.5"
        fontWeight="900"
        letterSpacing="0.8"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        JAMB
      </text>

      {/* Open Book */}
      <path
        d="M42 66 Q51 62.5 60 66.5 Q69 62.5 78 66 L76.5 74.5 Q68 71.5 60 75 Q52 71.5 43.5 74.5 Z"
        fill="#FFFFFF"
        stroke={ringBg}
        strokeWidth="1.2"
      />
      <line x1="60" y1="66.5" x2="60" y2="75" stroke={ringBg} strokeWidth="1.3" />

      {/* Ribbon Banner for JUPEB & WAEC */}
      <path d="M22 80 L34 77 L34 89 L22 92 L26 86 Z" fill={ribbonBg} stroke={ringBg} strokeWidth="1.1" />
      <path d="M98 80 L86 77 L86 89 L98 92 L94 86 Z" fill={ribbonBg} stroke={ringBg} strokeWidth="1.1" />
      <rect x="31" y="75" width="58" height="19" rx="4.5" fill={ribbonBg} stroke={ringBg} strokeWidth="1.6" />
      <text
        x="60"
        y="84.2"
        textAnchor="middle"
        fill={ribbonText}
        fontSize="8.5"
        fontWeight="900"
        letterSpacing="0.5"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        JUPEB
      </text>
      <text
        x="60"
        y="91.8"
        textAnchor="middle"
        fill={ringBg}
        fontSize="6.7"
        fontWeight="900"
        letterSpacing="0.8"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        WAEC
      </text>

      {/* Bottom Gold Arc */}
      <path d="M 22,95 A 45,45 0 0,0 98,95" stroke={badgeGold} strokeWidth="7.5" strokeLinecap="round" fill="none" />
      <text
        fill="#111827"
        fontSize="4.9"
        fontWeight="900"
        letterSpacing="0.3"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        <textPath href={`#botArc-${uid}`} startOffset="50%" textAnchor="middle">
          WEST AFRICAN EXAMINATIONS COUNCIL
        </textPath>
      </text>
    </svg>
  );
};
