import React from 'react';

interface Props {
  className?: string;
}

export const SciVerseLogoMark: React.FC<Props> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <ellipse
      cx="32"
      cy="32"
      rx="24"
      ry="10"
      transform="rotate(-32 32 32)"
      stroke="#06B6D4"
      strokeWidth="2.8"
    />
    <ellipse
      cx="32"
      cy="32"
      rx="24"
      ry="10"
      transform="rotate(32 32 32)"
      stroke="#22C55E"
      strokeWidth="3"
    />
    <circle cx="50" cy="20" r="3" fill="#38BDF8" />
    <circle cx="14" cy="44" r="3" fill="#4ADE80" />
    <circle cx="32" cy="32" r="12" fill="#22C55E" />
    <path
      d="M36.5 27C33.5 25.5 27.5 26.2 27.5 29.4C27.5 32.6 37 31.4 37 34.8C37 38 31 38.6 27.2 36.8"
      stroke="#FFFFFF"
      strokeWidth="2.7"
      strokeLinecap="round"
    />
  </svg>
);
