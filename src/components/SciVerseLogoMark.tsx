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
      rx="26"
      ry="11"
      transform="rotate(0 32 32)"
      stroke="#20CF67"
      strokeWidth="2.8"
    />
    <ellipse
      cx="32"
      cy="32"
      rx="26"
      ry="11"
      transform="rotate(60 32 32)"
      stroke="#20CF67"
      strokeWidth="2.8"
    />
    <ellipse
      cx="32"
      cy="32"
      rx="26"
      ry="11"
      transform="rotate(-60 32 32)"
      stroke="#20CF67"
      strokeWidth="2.8"
    />
    <path
      d="M32 22L17 28.5L32 35L47 28.5L32 22Z"
      fill="#FFFFFF"
    />
    <path
      d="M22 31.5V39C22 42 26.5 44 32 44C37.5 44 42 42 42 39V31.5L32 36L22 31.5Z"
      fill="#FFFFFF"
    />
  </svg>
);
