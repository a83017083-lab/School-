import React from 'react';

/**
 * SchoolLogo — a circular "seal" emblem for GBSSS No. 2 Uttam Nagar.
 * Built as pure SVG so it stays crisp at any size and can be reused as the
 * page watermark (low-opacity, unglowing) or the full glowing header mark.
 *
 * Props:
 *   size    - px, default 96
 *   glow    - boolean, adds the animated academic glow ring (header use)
 *   variant - 'mark' (full color) | 'watermark' (faint, for backgrounds)
 */
export default function SchoolLogo({ size = 96, glow = true, variant = 'mark' }) {
  const isWatermark = variant === 'watermark';
  const strokeColor = isWatermark ? 'var(--chalk-grey)' : 'var(--marigold)';
  const textColor = isWatermark ? 'var(--chalk-grey)' : 'var(--ink-navy)';
  const opacity = isWatermark ? 0.06 : 1;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      role="img"
      aria-label="GBSSS No. 2 Uttam Nagar seal"
      style={{ opacity, filter: glow && !isWatermark ? 'drop-shadow(0 0 14px rgba(242,169,59,0.55))' : 'none' }}
    >
      <defs>
        <linearGradient id="sealGradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--ink-navy)" />
          <stop offset="100%" stopColor="#1C2E5E" />
        </linearGradient>
        <path id="sealTextPath" d="M 100,100 m -78,0 a 78,78 0 1,1 156,0 a 78,78 0 1,1 -156,0" />
      </defs>

      {/* Outer academic-tech border: dashed ring + tick marks like an instrument bezel */}
      <circle cx="100" cy="100" r="96" fill="none" stroke={strokeColor} strokeWidth="1.5" strokeDasharray="2 6" />
      {Array.from({ length: 36 }).map((_, i) => {
        const angle = (i * 10 * Math.PI) / 180;
        const x1 = 100 + 90 * Math.cos(angle);
        const y1 = 100 + 90 * Math.sin(angle);
        const x2 = 100 + (i % 3 === 0 ? 84 : 87) * Math.cos(angle);
        const y2 = 100 + (i % 3 === 0 ? 84 : 87) * Math.sin(angle);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={strokeColor} strokeWidth="1" />;
      })}

      {/* Core disc */}
      <circle cx="100" cy="100" r="78" fill="url(#sealGradient)" stroke={strokeColor} strokeWidth="3" />

      {/* Curved school name around the ring */}
      <text fill={isWatermark ? strokeColor : 'var(--marigold)'} fontSize="11" fontFamily="var(--font-display)" letterSpacing="2">
        <textPath href="#sealTextPath" startOffset="2%">
          GBSSS NO. 2 UTTAM NAGAR • EST. FOR EXCELLENCE •
        </textPath>
      </text>

      {/* Central initials + small ashoka-style eight-point star (abstract, non-official) */}
      <g transform="translate(100,100)">
        <polygon
          points="0,-22 5,-7 20,-7 8,3 12,18 0,9 -12,18 -8,3 -20,-7 -5,-7"
          fill="var(--marigold)"
          opacity={isWatermark ? 0.5 : 0.9}
        />
        <text y="42" textAnchor="middle" fill={textColor} fontFamily="var(--font-display)" fontWeight="700" fontSize="22">
          GO SCHOOL
        </text>
      </g>
    </svg>
  );
}
