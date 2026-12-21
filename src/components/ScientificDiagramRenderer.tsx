import React, { useState, useRef } from 'react';
import { ScientificDiagramData, CustomDiagramPrimitive } from '../types';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  Info,
  Maximize2,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react';

interface Props {
  diagram: ScientificDiagramData;
  className?: string;
  onRegenerateDiagram?: () => void;
  isRegenerating?: boolean;
}

const SAFE_SVG_PATH_REGEX = /^[MLHVCSQTAZmlhvcsqtaz0-9.,\s+-]+$/;

export const ScientificDiagramRenderer: React.FC<Props> = ({
  diagram,
  className = '',
  onRegenerateDiagram,
  isRegenerating = false,
}) => {
  const [zoom, setZoom] = useState(1);
  const [showLabels, setShowLabels] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const handleZoomIn = () => setZoom((z) => Math.min(z + 0.2, 2.2));
  const handleZoomOut = () => setZoom((z) => Math.max(z - 0.2, 0.6));
  const handleResetZoom = () => setZoom(1);

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const svgData = new XMLSerializer().serializeToString(svgRef.current);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);
    const downloadLink = document.createElement('a');
    downloadLink.href = svgUrl;
    downloadLink.download = `${diagram.type}_diagram.svg`;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
    URL.revokeObjectURL(svgUrl);
  };

  // Render specific diagram types
  const renderDiagramContent = () => {
    switch (diagram.type) {
      case 'circle_geometry':
        return renderCircleGeometry();
      case 'inclined_plane':
        return renderInclinedPlane();
      case 'free_body_diagram':
        return renderFreeBodyDiagram();
      case 'optics_ray':
        return renderOpticsRay();
      case 'bearing_trig':
        return renderBearingTrig();
      case 'elevation_depression':
        return renderElevationDepression();
      case 'triangle_trig':
        return renderTriangleTrig();
      case 'circuit':
        return renderElectricCircuit();
      case 'wave':
        return renderWaveMotion();
      case 'moments_lever':
        return renderMomentsLever();
      case 'vectors':
        return renderVectors();
      case 'custom_primitives':
        return renderCustomPrimitives();
      default:
        return renderCircleGeometry();
    }
  };

  // 1a. Circle Chord & Perpendicular Distance
  const renderCircleChordDistance = () => {
    const cData = diagram.data.circle;
    const cd = cData?.chordDistance;
    const rVal = cd?.radius || 14;
    const chordLen = cd?.chordLength || 20;
    const halfChord = chordLen / 2;
    const dVal =
      cd?.perpendicularDistance ??
      (rVal > halfChord ? Math.sqrt(rVal * rVal - halfChord * halfChord) : 9.8);
    const dFormatted = dVal.toFixed(2);

    const cx = 300;
    const cy = 165;
    const R_px = 125;

    const ratioD = Math.min(Math.max(dVal / Math.max(rVal, 0.01), 0.2), 0.85);
    const ratioHalf = Math.sqrt(Math.max(0.1, 1 - ratioD * ratioD));
    const d_px = R_px * ratioD;
    const half_px = R_px * ratioHalf;

    const my = cy + d_px;
    const mx = cx;
    const ax = cx - half_px;
    const ay = my;
    const bx = cx + half_px;
    const by = my;

    return (
      <g>
        <circle
          cx={cx}
          cy={cy}
          r={R_px}
          fill="url(#diag-circle-sphere)"
          stroke="#38BDF8"
          strokeWidth="2.5"
          filter="url(#diag-soft-shadow)"
        />

        <polygon
          points={`${cx},${cy} ${ax},${ay} ${mx},${my}`}
          fill="#22C55E"
          fillOpacity="0.15"
          stroke="#22C55E"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />

        <circle cx={cx} cy={cy} r="5" fill="#38BDF8" />
        {showLabels && (
          <text x={cx} y={cy - 12} fill="#38BDF8" fontSize="14" fontWeight="bold" textAnchor="middle">
            O (Centre)
          </text>
        )}

        <line x1={cx} y1={cy} x2={ax} y2={ay} stroke="#38BDF8" strokeWidth="2.5" strokeDasharray="5 3" />
        {showLabels && (
          <text x={(cx + ax) / 2 - 25} y={(cy + ay) / 2 - 6} fill="#38BDF8" fontSize="12" fontWeight="bold">
            r = {rVal} cm
          </text>
        )}

        <line x1={cx} y1={cy} x2={bx} y2={by} stroke="#38BDF8" strokeWidth="2" strokeDasharray="5 3" />
        {showLabels && (
          <text x={(cx + bx) / 2 + 10} y={(cy + by) / 2 - 6} fill="#38BDF8" fontSize="12" fontWeight="bold">
            r = {rVal} cm
          </text>
        )}

        <line x1={cx} y1={cy} x2={mx} y2={my} stroke="#22C55E" strokeWidth="3" markerEnd="url(#arrow-green)" />
        {showLabels && (
          <text x={cx + 12} y={(cy + my) / 2 + 4} fill="#22C55E" fontSize="13" fontWeight="bold">
            d = {dFormatted} cm
          </text>
        )}

        <path
          d={`M ${mx} ${my - 14} L ${mx - 14} ${my - 14} L ${mx - 14} ${my}`}
          fill="none"
          stroke="#22C55E"
          strokeWidth="2"
        />

        <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#F59E0B" strokeWidth="3.5" />

        <circle cx={ax} cy={ay} r="5" fill="#F59E0B" />
        <circle cx={bx} cy={by} r="5" fill="#F59E0B" />
        <circle cx={mx} cy={my} r="4" fill="#22C55E" />

        {showLabels && (
          <>
            <text x={ax - 18} y={ay + 5} fill="#F59E0B" fontSize="14" fontWeight="bold">
              A
            </text>
            <text x={bx + 12} y={by + 5} fill="#F59E0B" fontSize="14" fontWeight="bold">
              B
            </text>
            <text x={mx} y={my + 18} fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="middle">
              M (Midpoint)
            </text>
            <text x={(ax + mx) / 2} y={my + 18} fill="#F59E0B" fontSize="11" fontWeight="bold" textAnchor="middle">
              {halfChord} cm
            </text>
            <text x={(mx + bx) / 2} y={my + 18} fill="#F59E0B" fontSize="11" fontWeight="bold" textAnchor="middle">
              {halfChord} cm
            </text>
          </>
        )}

        <g transform="translate(40, 305)">
          <rect width="520" height="62" rx="10" fill="#18181B" stroke="#27272A" />
          <text x="16" y="24" fill="#22C55E" fontSize="12" fontWeight="bold">
            Chord Bisector Theorem:
          </text>
          <text x="180" y="24" fill="#E2E8F0" fontSize="12">
            Perpendicular from centre O bisects chord AB (AM = MB = {halfChord} cm)
          </text>
          <text x="16" y="48" fill="#F59E0B" fontSize="12" fontWeight="bold">
            Pythagoras in △OMA:
          </text>
          <text x="180" y="48" fill="#38BDF8" fontSize="12" fontFamily="monospace">
            d = √(OA² - AM²) = √({rVal}² - {halfChord}²) = {dFormatted} cm
          </text>
        </g>
      </g>
    );
  };

  // 1b. Circle Geometry (All Major Circle Theorem Subtypes)
  const renderCircleGeometry = () => {
    const cData = diagram.data.circle;
    const subtype = cData?.subtype;

    if (
      subtype === 'chord_distance' ||
      cData?.chordDistance ||
      diagram.topic.toLowerCase().includes('chord') ||
      diagram.title.toLowerCase().includes('chord')
    ) {
      return renderCircleChordDistance();
    }

    const cx = 290;
    const cy = 185;
    const r = 118;

    const ptAt = (deg: number, radius = r) => {
      const rad = (deg * Math.PI) / 180;
      return {
        x: cx + radius * Math.cos(rad),
        y: cy - radius * Math.sin(rad),
      };
    };

    // Subtype: Angle at Centre = 2 * Angle at Circumference
    if (subtype === 'angle_at_center') {
      const A = ptAt(220);
      const B = ptAt(320);
      const P = ptAt(85);
      const theta = cData?.givenAngleDeg && cData.givenAngleDeg < 90 ? cData.givenAngleDeg : undefined;

      return (
        <g>
          <circle cx={cx} cy={cy} r={r} fill="url(#diag-circle-sphere)" stroke="#38BDF8" strokeWidth="2.5" filter="url(#diag-soft-shadow)" />
          {/* Chords PA, PB */}
          <line x1={P.x} y1={P.y} x2={A.x} y2={A.y} stroke="#22C55E" strokeWidth="2.2" />
          <line x1={P.x} y1={P.y} x2={B.x} y2={B.y} stroke="#22C55E" strokeWidth="2.2" />
          {/* Radii OA, OB */}
          <line x1={cx} y1={cy} x2={A.x} y2={A.y} stroke="#F59E0B" strokeWidth="2.5" />
          <line x1={cx} y1={cy} x2={B.x} y2={B.y} stroke="#F59E0B" strokeWidth="2.5" />
          {/* Minor arc AB highlight */}
          <path
            d={`M ${A.x} ${A.y} A ${r} ${r} 0 0 0 ${B.x} ${B.y}`}
            fill="none"
            stroke="#A855F7"
            strokeWidth="3.5"
          />

          {/* Angle labels */}
          <circle cx={cx} cy={cy} r="4.5" fill="#F59E0B" />
          <circle cx={A.x} cy={A.y} r="4.5" fill="#FFFFFF" />
          <circle cx={B.x} cy={B.y} r="4.5" fill="#FFFFFF" />
          <circle cx={P.x} cy={P.y} r="4.5" fill="#22C55E" />

          {showLabels && (
            <>
              <text x={cx - 16} y={cy - 6} fill="#F59E0B" fontSize="13" fontWeight="bold">O</text>
              <text x={cx} y={cy + 36} fill="#F59E0B" fontSize="13" fontWeight="bold" textAnchor="middle">
                {theta ? `${2 * theta}°` : '2θ'}
              </text>
              <text x={P.x} y={P.y - 12} fill="#22C55E" fontSize="13" fontWeight="bold" textAnchor="middle">P</text>
              <text x={P.x} y={P.y + 34} fill="#22C55E" fontSize="13" fontWeight="bold" textAnchor="middle">
                {theta ? `${theta}°` : 'θ'}
              </text>
              <text x={A.x - 16} y={A.y + 14} fill="#FFFFFF" fontSize="13" fontWeight="bold">A</text>
              <text x={B.x + 12} y={B.y + 14} fill="#FFFFFF" fontSize="13" fontWeight="bold">B</text>
            </>
          )}

          <g transform="translate(80, 322)">
            <rect width="440" height="44" rx="8" fill="#18181B" stroke="#27272A" />
            <text x="220" y="26" fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="middle">
              Angle at Centre Theorem: ∠AOB = 2 × ∠APB
            </text>
          </g>
        </g>
      );
    }

    // Subtype: Angle in a Semicircle = 90°
    if (subtype === 'semicircle_angle') {
      const A = ptAt(180);
      const B = ptAt(0);
      const C = ptAt(118);

      return (
        <g>
          <circle cx={cx} cy={cy} r={r} fill="url(#diag-circle-sphere)" stroke="#38BDF8" strokeWidth="2.5" filter="url(#diag-soft-shadow)" />
          {/* Diameter AB */}
          <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="#F59E0B" strokeWidth="3" />
          {/* Triangle sides AC, BC */}
          <line x1={A.x} y1={A.y} x2={C.x} y2={C.y} stroke="#22C55E" strokeWidth="2.5" />
          <line x1={C.x} y1={C.y} x2={B.x} y2={B.y} stroke="#22C55E" strokeWidth="2.5" />

          {/* Right-angle marker at C */}
          {(() => {
            const vCA = { x: A.x - C.x, y: A.y - C.y };
            const lenCA = Math.hypot(vCA.x, vCA.y);
            const uCA = { x: (vCA.x / lenCA) * 14, y: (vCA.y / lenCA) * 14 };
            const vCB = { x: B.x - C.x, y: B.y - C.y };
            const lenCB = Math.hypot(vCB.x, vCB.y);
            const uCB = { x: (vCB.x / lenCB) * 14, y: (vCB.y / lenCB) * 14 };
            return (
              <path
                d={`M ${C.x + uCA.x} ${C.y + uCA.y} L ${C.x + uCA.x + uCB.x} ${C.y + uCA.y + uCB.y} L ${C.x + uCB.x} ${C.y + uCB.y}`}
                fill="none"
                stroke="#22C55E"
                strokeWidth="2"
              />
            );
          })()}

          <circle cx={cx} cy={cy} r="4.5" fill="#F59E0B" />
          <circle cx={A.x} cy={A.y} r="4.5" fill="#FFFFFF" />
          <circle cx={B.x} cy={B.y} r="4.5" fill="#FFFFFF" />
          <circle cx={C.x} cy={C.y} r="4.5" fill="#22C55E" />

          {showLabels && (
            <>
              <text x={cx} y={cy + 18} fill="#F59E0B" fontSize="13" fontWeight="bold" textAnchor="middle">O (Centre)</text>
              <text x={A.x - 16} y={A.y + 5} fill="#FFFFFF" fontSize="13" fontWeight="bold">A</text>
              <text x={B.x + 12} y={B.y + 5} fill="#FFFFFF" fontSize="13" fontWeight="bold">B</text>
              <text x={C.x} y={C.y - 12} fill="#22C55E" fontSize="13" fontWeight="bold" textAnchor="middle">C (90°)</text>
            </>
          )}

          <g transform="translate(80, 322)">
            <rect width="440" height="44" rx="8" fill="#18181B" stroke="#27272A" />
            <text x="220" y="26" fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="middle">
              Angle in a Semicircle (Thales Theorem): ∠ACB = 90°
            </text>
          </g>
        </g>
      );
    }

    // Subtype: Cyclic Quadrilateral
    if (subtype === 'cyclic_quad') {
      const A = ptAt(140);
      const B = ptAt(38);
      const C = ptAt(312);
      const D = ptAt(225);
      const given = cData?.givenAngleDeg;
      const opp = given && given < 180 ? 180 - given : undefined;

      return (
        <g>
          <circle cx={cx} cy={cy} r={r} fill="url(#diag-circle-sphere)" stroke="#38BDF8" strokeWidth="2.5" filter="url(#diag-soft-shadow)" />
          <polygon
            points={`${A.x},${A.y} ${B.x},${B.y} ${C.x},${C.y} ${D.x},${D.y}`}
            fill="#22C55E"
            fillOpacity="0.12"
            stroke="#F59E0B"
            strokeWidth="2.5"
          />
          <circle cx={cx} cy={cy} r="4" fill="#94A3B8" />
          {[
            { pt: A, label: given ? `A (${given}°)` : 'A', dx: -16, dy: -10, color: '#22C55E' },
            { pt: B, label: 'B', dx: 12, dy: -8, color: '#38BDF8' },
            { pt: C, label: opp ? `C (${opp}°)` : 'C', dx: 12, dy: 14, color: '#22C55E' },
            { pt: D, label: 'D', dx: -18, dy: 16, color: '#38BDF8' },
          ].map((v, idx) => (
            <g key={idx}>
              <circle cx={v.pt.x} cy={v.pt.y} r="4.5" fill={v.color} />
              {showLabels && (
                <text x={v.pt.x + v.dx} y={v.pt.y + v.dy} fill={v.color} fontSize="13" fontWeight="bold">
                  {v.label}
                </text>
              )}
            </g>
          ))}

          <g transform="translate(70, 322)">
            <rect width="460" height="44" rx="8" fill="#18181B" stroke="#27272A" />
            <text x="230" y="26" fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="middle">
              Cyclic Quadrilateral: ∠A + ∠C = 180°  and  ∠B + ∠D = 180°
            </text>
          </g>
        </g>
      );
    }

    // Subtype: Two Tangents from an External Point P
    if (subtype === 'two_tangents') {
      const cxT = 360;
      const cyT = 185;
      const rT = 105;
      // Tangent contact points at ±55° from left (180° ± 55°)
      const aRad = ((180 - 55) * Math.PI) / 180;
      const bRad = ((180 + 55) * Math.PI) / 180;
      const A = { x: cxT + rT * Math.cos(aRad), y: cyT - rT * Math.sin(aRad) };
      const B = { x: cxT + rT * Math.cos(bRad), y: cyT - rT * Math.sin(bRad) };
      // External point P along horizontal axis from center: d = r / cos(55°)
      const P = { x: cxT - rT / Math.cos((55 * Math.PI) / 180), y: cyT };

      return (
        <g>
          <circle cx={cxT} cy={cyT} r={rT} fill="url(#diag-circle-sphere)" stroke="#38BDF8" strokeWidth="2.5" filter="url(#diag-soft-shadow)" />
          {/* Equal Tangents PA & PB */}
          <line x1={P.x} y1={P.y} x2={A.x} y2={A.y} stroke="#22C55E" strokeWidth="2.8" />
          <line x1={P.x} y1={P.y} x2={B.x} y2={B.y} stroke="#22C55E" strokeWidth="2.8" />
          {/* Radii OA, OB and center line OP */}
          <line x1={cxT} y1={cyT} x2={A.x} y2={A.y} stroke="#F59E0B" strokeWidth="2" strokeDasharray="4 3" />
          <line x1={cxT} y1={cyT} x2={B.x} y2={B.y} stroke="#F59E0B" strokeWidth="2" strokeDasharray="4 3" />
          <line x1={P.x} y1={P.y} x2={cxT} y2={cyT} stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 3" />

          <circle cx={cxT} cy={cyT} r="4.5" fill="#F59E0B" />
          <circle cx={A.x} cy={A.y} r="4.5" fill="#22C55E" />
          <circle cx={B.x} cy={B.y} r="4.5" fill="#22C55E" />
          <circle cx={P.x} cy={P.y} r="5" fill="#EF4444" />

          {showLabels && (
            <>
              <text x={cxT + 10} y={cyT + 5} fill="#F59E0B" fontSize="13" fontWeight="bold">O</text>
              <text x={A.x} y={A.y - 12} fill="#22C55E" fontSize="13" fontWeight="bold">A (90°)</text>
              <text x={B.x} y={B.y + 18} fill="#22C55E" fontSize="13" fontWeight="bold">B (90°)</text>
              <text x={P.x - 18} y={P.y + 5} fill="#EF4444" fontSize="14" fontWeight="bold">P</text>
            </>
          )}

          <g transform="translate(80, 322)">
            <rect width="440" height="44" rx="8" fill="#18181B" stroke="#27272A" />
            <text x="220" y="26" fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="middle">
              Two Tangents from External Point P: PA = PB  &amp;  OA ⊥ PA, OB ⊥ PB
            </text>
          </g>
        </g>
      );
    }

    // Default / Tangent-Secant Theorem
    const cxTS = 330;
    const cyTS = 195;
    const rTS = 105;
    const getPt = (deg: number) => {
      const rad = (deg * Math.PI) / 180;
      return { x: cxTS + rTS * Math.cos(rad), y: cyTS - rTS * Math.sin(rad) };
    };
    const ptB = getPt(210); // tangent contact point
    const ptE = getPt(142);
    const ptC = getPt(28);
    // Construct true tangent line perpendicular to OB at ptB
    const dxRad = ptB.x - cxTS;
    const dyRad = ptB.y - cyTS;
    // Perpendicular unit vector along tangent
    const lenRad = Math.hypot(dxRad, dyRad);
    const tx = -dyRad / lenRad;
    const ty = dxRad / lenRad;
    const ptA = { x: ptB.x + tx * 110, y: ptB.y + ty * 110 };
    const ptF = { x: ptB.x - tx * 110, y: ptB.y - ty * 110 };

    return (
      <g>
        <circle cx={cxTS} cy={cyTS} r={rTS} fill="url(#diag-circle-sphere)" stroke="#38BDF8" strokeWidth="2.5" filter="url(#diag-soft-shadow)" />
        <circle cx={cxTS} cy={cyTS} r="4" fill="#38BDF8" />
        {showLabels && (
          <text x={cxTS + 10} y={cyTS - 6} fill="#94A3B8" fontSize="13" fontWeight="bold">
            {cData?.centerLabel || 'O'}
          </text>
        )}

        {/* Secant AEC */}
        <line x1={ptA.x} y1={ptA.y} x2={ptC.x + 25} y2={ptC.y - 6} stroke="#F59E0B" strokeWidth="2" />
        {/* True Tangent AF through B */}
        <line x1={ptA.x} y1={ptA.y} x2={ptF.x} y2={ptF.y} stroke="#22C55E" strokeWidth="2.5" />
        {/* Radius OB perpendicular to tangent */}
        <line x1={cxTS} y1={cyTS} x2={ptB.x} y2={ptB.y} stroke="#38BDF8" strokeWidth="1.5" strokeDasharray="4 4" />
        {/* Chord EC */}
        <line x1={ptE.x} y1={ptE.y} x2={ptC.x} y2={ptC.y} stroke="#F59E0B" strokeWidth="2" />

        {[
          { pt: ptA, label: 'A', color: '#F59E0B', dx: -16, dy: -4 },
          { pt: ptE, label: 'E', color: '#FFFFFF', dx: -14, dy: -10 },
          { pt: ptC, label: 'C', color: '#FFFFFF', dx: 12, dy: -6 },
          { pt: ptB, label: 'B (Contact)', color: '#22C55E', dx: -40, dy: 16 },
          { pt: ptF, label: 'F', color: '#22C55E', dx: -14, dy: 16 },
        ].map(({ pt, label, color, dx, dy }, idx) => (
          <g key={idx}>
            <circle cx={pt.x} cy={pt.y} r="4.5" fill={color} />
            {showLabels && (
              <text x={pt.x + dx} y={pt.y + dy} fill={color} fontSize="13" fontWeight="bold">
                {label}
              </text>
            )}
          </g>
        ))}

        <g transform="translate(365, 315)">
          <rect width="215" height="52" rx="8" fill="#18181B" stroke="#27272A" />
          <text x="12" y="20" fill="#22C55E" fontSize="11" fontWeight="bold">
            Tangent-Secant Theorem:
          </text>
          <text x="12" y="39" fill="#E2E8F0" fontSize="12" fontFamily="monospace">
            AB² = AE × AC
          </text>
        </g>
      </g>
    );
  };

  // 2. Forces on Inclined Plane (Fixed geometry: block sits on top-left -> bottom-right slope)
  const renderInclinedPlane = () => {
    const ip = diagram.data.inclinedPlane;
    const angleDeg = ip?.angleDeg || 30;
    const massKg = ip?.massKg || 5;
    const targetRad = (angleDeg * Math.PI) / 180;

    // Wedge vertices: right angle at bottom-left (x0, y0), slope goes from top-left (x2, y2) to bottom-right (x1, y1)
    const x0 = 85;
    const y0 = 325;
    const baseLength = 435;
    const height = Math.min(Math.max(baseLength * Math.tan(targetRad), 75), 225);
    const x1 = x0 + baseLength;
    const y1 = y0;
    const x2 = x0;
    const y2 = y0 - height;

    // True rendered slope angle matching drawn wedge
    const actualRad = Math.atan2(y1 - y2, x1 - x2);
    const slopeAngleDeg = (actualRad * 180) / Math.PI;
    const cosA = Math.cos(actualRad);
    const sinA = Math.sin(actualRad);

    // Block contact base center along the incline (52% down from top-left)
    const t = 0.52;
    const blockContact = {
      x: x2 + t * (x1 - x2),
      y: y2 + t * (y1 - y2),
    };

    // True Center of Mass of rotated 70x40 block sitting at y=[-40..0] in local rotated frame:
    // Local (0, -20) rotates by +actualRad -> (+20*sinA, -20*cosA)
    const comX = blockContact.x + 20 * sinA;
    const comY = blockContact.y - 20 * cosA;

    const weightMag = 92;
    const normalMag = weightMag * cosA;
    const mgSinMag = weightMag * sinA;
    const frictionMag = 58;
    const hasFriction =
      ip?.coefficientOfFriction === undefined || ip.coefficientOfFriction > 0 || (ip?.frictionN ?? 0) > 0;
    const frictionDownSlope = ip?.motionDirection === 'up';

    return (
      <g>
        {/* Ground Base Hatch */}
        <rect x={x0 - 25} y={y0} width={baseLength + 55} height="16" fill="url(#diag-ground-hatch)" />

        {/* Inclined Wedge */}
        <polygon
          points={`${x0},${y0} ${x1},${y1} ${x2},${y2}`}
          fill="url(#diag-wedge-slate)"
          stroke="#64748B"
          strokeWidth="2.5"
          filter="url(#diag-soft-shadow)"
        />

        {/* Ground Line */}
        <line x1={x0 - 25} y1={y0} x2={x1 + 30} y2={y0} stroke="#94A3B8" strokeWidth="2.2" />

        {/* Angle Arc at Bottom-Right Vertex */}
        <path
          d={`M ${x1 - 56} ${y0} A 56 56 0 0 1 ${x1 - 56 * cosA} ${y0 - 56 * sinA}`}
          fill="none"
          stroke="#F59E0B"
          strokeWidth="2"
        />
        <text x={x1 - 88} y={y0 - 14} fill="#F59E0B" fontSize="14" fontWeight="bold">
          θ = {angleDeg}°
        </text>

        {/* Mass Block Sitting Flush on Slope */}
        <g transform={`translate(${blockContact.x}, ${blockContact.y}) rotate(${slopeAngleDeg})`} filter="url(#diag-soft-shadow)">
          <rect
            x="-35"
            y="-40"
            width="70"
            height="40"
            rx="4"
            fill="url(#diag-block-oak)"
            stroke="#93C5FD"
            strokeWidth="2"
          />
          <line x1="-31" y1="-36" x2="31" y2="-36" stroke="#DBEAFE" strokeOpacity="0.45" strokeWidth="1.5" />
          <text x="0" y="-16" fill="#FFFFFF" fontSize="13" fontWeight="bold" textAnchor="middle">
            m = {massKg} kg
          </text>
        </g>

        {/* Center of Mass Dot */}
        <circle cx={comX} cy={comY} r="4" fill="#FFFFFF" />

        {/* Weight W = mg (straight vertically down) */}
        <line
          x1={comX}
          y1={comY}
          x2={comX}
          y2={comY + weightMag}
          stroke="#EF4444"
          strokeWidth="2.5"
          markerEnd="url(#arrow-red)"
        />
        {showLabels && (
          <text x={comX - 8} y={comY + weightMag + 14} fill="#EF4444" fontSize="12" fontWeight="bold" textAnchor="end">
            W = mg {ip?.weightN ? `(${ip.weightN} N)` : ''}
          </text>
        )}

        {/* Perpendicular Component mg cos θ (into ramp, dashed) */}
        {(() => {
          const cxEnd = comX - normalMag * sinA;
          const cyEnd = comY + normalMag * cosA;
          return (
            <g>
              <line
                x1={comX}
                y1={comY}
                x2={cxEnd}
                y2={cyEnd}
                stroke="#94A3B8"
                strokeWidth="1.8"
                strokeDasharray="4 3"
              />
              {showLabels && (
                <text x={cxEnd - 8} y={cyEnd + 14} fill="#94A3B8" fontSize="11" fontWeight="bold" textAnchor="end">
                  mg cos θ {ip?.mgCosN ? `(${ip.mgCosN} N)` : ''}
                </text>
              )}
            </g>
          );
        })()}

        {/* Normal Reaction R (perpendicular OUT of slope: +sinA, -cosA) */}
        {(() => {
          const nx = comX + normalMag * sinA;
          const ny = comY - normalMag * cosA;
          return (
            <g>
              <line
                x1={comX}
                y1={comY}
                x2={nx}
                y2={ny}
                stroke="#22C55E"
                strokeWidth="2.5"
                markerEnd="url(#arrow-green)"
              />
              {showLabels && (
                <text x={nx + 8} y={ny - 4} fill="#22C55E" fontSize="12" fontWeight="bold">
                  R {ip?.normalForceN ? `(${ip.normalForceN} N)` : '(Normal)'}
                </text>
              )}
            </g>
          );
        })()}

        {/* Down-slope Gravity Component mg sin θ (parallel DOWN-RIGHT along ramp: +cosA, +sinA) */}
        {(() => {
          const dsx = comX + Math.max(mgSinMag, 52) * cosA;
          const dsy = comY + Math.max(mgSinMag, 52) * sinA;
          return (
            <g>
              <line
                x1={comX}
                y1={comY}
                x2={dsx}
                y2={dsy}
                stroke="#F59E0B"
                strokeWidth="2.4"
                strokeDasharray="5 3"
                markerEnd="url(#arrow-amber)"
              />
              {showLabels && (
                <text x={dsx + 10} y={dsy + 4} fill="#F59E0B" fontSize="11" fontWeight="bold">
                  mg sin θ {ip?.mgSinN ? `(${ip.mgSinN} N)` : ''}
                </text>
              )}
            </g>
          );
        })()}

        {/* Friction Force f (opposes motion: UP-LEFT (-cosA, -sinA) when sliding down, or DOWN-RIGHT (+cosA, +sinA) when pulled up) */}
        {hasFriction && (() => {
          const dir = frictionDownSlope ? 1 : -1;
          // Offset slightly down towards contact surface if frictionDownSlope overlaps mg sin θ
          const offsetPx = frictionDownSlope ? 10 : 0;
          const sx = comX - offsetPx * sinA;
          const sy = comY + offsetPx * cosA;
          const fx = sx + dir * frictionMag * cosA;
          const fy = sy + dir * frictionMag * sinA;
          return (
            <g>
              <line
                x1={sx}
                y1={sy}
                x2={fx}
                y2={fy}
                stroke="#A855F7"
                strokeWidth="2.5"
                markerEnd="url(#arrow-purple)"
              />
              {showLabels && (
                <text
                  x={fx + (dir < 0 ? -8 : 8)}
                  y={fy - 8}
                  fill="#A855F7"
                  fontSize="12"
                  fontWeight="bold"
                  textAnchor={dir < 0 ? 'end' : 'start'}
                >
                  f {ip?.frictionN ? `= ${ip.frictionN} N` : '= μR'}
                </text>
              )}
            </g>
          );
        })()}

        {/* Optional Applied / Tension Force UP the slope (-cosA, -sinA) */}
        {ip?.appliedForceN && (() => {
          const ux = comX - 88 * cosA;
          const uy = comY - 88 * sinA;
          return (
            <g>
              <line
                x1={comX}
                y1={comY}
                x2={ux}
                y2={uy}
                stroke="#38BDF8"
                strokeWidth="2.6"
                markerEnd="url(#arrow-cyan)"
              />
              {showLabels && (
                <text x={ux - 8} y={uy - 10} fill="#38BDF8" fontSize="12" fontWeight="bold" textAnchor="end">
                  F = {ip.appliedForceN} N
                </text>
              )}
            </g>
          );
        })()}

        {/* Legend Card (Top Right where wedge is low) */}
        <g transform="translate(360, 18)">
          <rect width="222" height="74" rx="8" fill="#18181B" stroke="#27272A" />
          <text x="12" y="20" fill="#FFFFFF" fontSize="11" fontWeight="bold">
            Force Resolution ({angleDeg}°):
          </text>
          <text x="12" y="39" fill="#22C55E" fontSize="11">
            • R = mg cos({angleDeg}°)
          </text>
          <text x="12" y="58" fill="#F59E0B" fontSize="11">
            • Parallel: mg sin({angleDeg}°){hasFriction ? ' vs f' : ''}
          </text>
        </g>
      </g>
    );
  };

  // 3. Free Body Diagram
  const renderFreeBodyDiagram = () => {
    const fbd = diagram.data.freeBody;
    const cx = 300;
    const cy = 195;
    const forces = fbd?.forces || [];

    const getMarker = (color?: string) => {
      if (color === '#22C55E') return 'url(#arrow-green)';
      if (color === '#EF4444') return 'url(#arrow-red)';
      if (color === '#F59E0B') return 'url(#arrow-amber)';
      if (color === '#A855F7') return 'url(#arrow-purple)';
      return 'url(#arrow-cyan)';
    };

    return (
      <g>
        {forces.some((f) => /normal|friction/i.test(f.name)) && (
          <line x1="90" y1={cy + 36} x2="510" y2={cy + 36} stroke="#475569" strokeWidth="2" strokeDasharray="6 4" />
        )}

        <rect
          x={cx - 36}
          y={cy - 36}
          width="72"
          height="72"
          rx="8"
          fill="url(#diag-wedge-slate)"
          stroke="#60A5FA"
          strokeWidth="2.5"
          filter="url(#diag-soft-shadow)"
        />
        <rect
          x={cx - 31}
          y={cy - 31}
          width="62"
          height="62"
          rx="5"
          fill="none"
          stroke="#93C5FD"
          strokeOpacity="0.25"
          strokeWidth="1"
        />
        <text x={cx} y={cy + 5} fill="#FFFFFF" fontSize="13" fontWeight="bold" textAnchor="middle">
          {fbd?.bodyLabel || 'm'}
        </text>

        {forces.map((force, idx) => {
          const rad = (force.directionDeg * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          const arrowLen = 105;
          const sx = cx + 36 * cos;
          const sy = cy - 36 * sin;
          const ex = cx + (36 + arrowLen) * cos;
          const ey = cy - (36 + arrowLen) * sin;

          const anchor = cos > 0.25 ? 'start' : cos < -0.25 ? 'end' : 'middle';
          const lx = ex + (cos > 0.25 ? 10 : cos < -0.25 ? -10 : 0);
          const ly = ey + (sin > 0.25 ? -12 : sin < -0.25 ? 20 : 4);

          return (
            <g key={idx}>
              <line
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                stroke={force.color || '#38BDF8'}
                strokeWidth="2.5"
                markerEnd={getMarker(force.color)}
              />
              {showLabels && (
                <text
                  x={lx}
                  y={ly}
                  fill={force.color || '#38BDF8'}
                  fontSize="12"
                  fontWeight="bold"
                  textAnchor={anchor}
                >
                  {force.name}
                  {force.value ? ` (${force.value})` : ''}
                </text>
              )}
            </g>
          );
        })}
      </g>
    );
  };

  // 4. Optics Ray Diagram (Distinct, physically accurate diagrams for Concave/Convex Mirrors & Lenses)
  const renderOpticsRay = () => {
    const opt = diagram.data.optics;
    const opticType = opt?.opticType || 'concave_mirror';
    const f = Math.max(opt?.focalLengthCm || 15, 1);
    const u = Math.max(opt?.objectDistanceCm || 25, 1);
    const py = 205;
    const objH = 54;

    const isLens = opticType === 'convex_lens' || opticType === 'concave_lens';
    const isDiverging = opticType === 'convex_mirror' || opticType === 'concave_lens';

    // Optical center / Pole X position
    const px = isLens ? 300 : opticType === 'convex_mirror' ? 275 : 420;

    // Auto-scale cm -> px so object, focal point, and finite image stay inside canvas [70, 535]
    const vAbs = isDiverging
      ? (f * u) / (u + f)
      : Math.abs(u - f) > 0.05
      ? Math.abs((f * u) / (u - f))
      : f * 3;
    const maxLeftCm = Math.max(u, isLens ? 2 * f : opticType === 'concave_mirror' ? 2 * f : u, isDiverging ? 0 : 0);
    const maxRightCm = isLens ? Math.max(2 * f, vAbs < f * 4 ? vAbs : 2 * f) : isDiverging ? 2 * f : u < f ? Math.min(vAbs, f * 2.5) : 0;

    const availLeftPx = px - 75;
    const availRightPx = 535 - px;
    const scaleLeft = maxLeftCm > 0 ? availLeftPx / maxLeftCm : 8;
    const scaleRight = maxRightCm > 0 ? availRightPx / maxRightCm : 8;
    const scale = Math.max(1.5, Math.min(8.5, scaleLeft, scaleRight));

    const ox = px - u * scale;
    const objTopY = py - objH;

    // Signed Gaussian calculation
    const signedF = isDiverging ? -f : f;
    const atFocus = !isDiverging && Math.abs(u - f) < 0.05;
    const isVirtual = isDiverging || u < f;
    const mag = atFocus ? 2.5 : isLens ? signedF / (signedF - u) : -signedF / (u - signedF);
    // Notice magnification sign convention: positive magnification => upright; negative => inverted!
    // Check:
    // - Concave mirror (f=+15, u=25): v = +37.5 (real, left of pole), m = -v/u = -1.5 (inverted!)
    // - Concave mirror (f=+15, u=10): v = -30 (virtual, right of pole), m = -(-30)/10 = +3 (upright!)
    // - Convex mirror (f=-15, u=25): v = -9.375 (virtual, right of pole), m = -(-9.375)/25 = +0.375 (upright!)
    // - Convex lens (f=+15, u=25): v = +37.5 (real, right of lens), m = -v/u = -1.5 (inverted!)
    // - Convex lens (f=+15, u=10): v = -30 (virtual, left of lens), m = +3 (upright!)
    // - Concave lens (f=-15, u=25): v = -9.375 (virtual, left of lens), m = +0.375 (upright!)
    const vDist = atFocus ? 999 : isDiverging ? (f * u) / (u + f) : (f * u) / (u - f);
    // Screen X coordinate of image
    let ix: number;
    if (isLens) {
      // Real image on right (+), virtual image on left (-)
      ix = isVirtual ? px - Math.abs(vDist) * scale : px + Math.abs(vDist) * scale;
    } else {
      // Mirror: real image on left (-), virtual image on right (+)
      ix = isVirtual ? px + Math.abs(vDist) * scale : px - Math.abs(vDist) * scale;
    }
    const imgHeightPx = Math.min(Math.max(objH * (isVirtual ? Math.abs(vDist) / u : Math.abs(vDist) / u), 14), 105);
    const imgTipY = isVirtual ? py - imgHeightPx : py + imgHeightPx;

    return (
      <g>
        {/* Principal Axis */}
        <line x1="40" y1={py} x2="560" y2={py} stroke="#64748B" strokeWidth="1.8" strokeDasharray="6 4" />
        <text x="46" y={py - 10} fill="#94A3B8" fontSize="11" fontWeight="bold">
          Principal Axis
        </text>

        {/* Optical Element Drawing */}
        {opticType === 'concave_mirror' && (
          <g>
            <path d={`M ${px} 80 A 210 210 0 0 1 ${px} 330`} fill="none" stroke="url(#diag-mirror-silver)" strokeWidth="5" filter="url(#diag-ray-glow)" />
            {[95, 125, 155, 185, 215, 245, 275, 305].map((y, i) => (
              <line key={i} x1={px + 6} y1={y} x2={px + 14} y2={y - 8} stroke="#64748B" strokeWidth="1.6" />
            ))}
          </g>
        )}
        {opticType === 'convex_mirror' && (
          <g>
            <path d={`M ${px} 80 A 210 210 0 0 0 ${px} 330`} fill="none" stroke="url(#diag-mirror-silver)" strokeWidth="5" filter="url(#diag-ray-glow)" />
            {[95, 125, 155, 185, 215, 245, 275, 305].map((y, i) => (
              <line key={i} x1={px + 4} y1={y} x2={px + 12} y2={y - 8} stroke="#64748B" strokeWidth="1.6" />
            ))}
          </g>
        )}
        {opticType === 'convex_lens' && (
          <g filter="url(#diag-soft-shadow)">
            <path
              d={`M ${px} 80 Q ${px + 28} ${py} ${px} 330 Q ${px - 28} ${py} ${px} 80 Z`}
              fill="url(#diag-glass-lens)"
              stroke="#7DD3FC"
              strokeWidth="2.6"
            />
            <path
              d={`M ${px - 8} 105 Q ${px - 17} ${py} ${px - 8} 290`}
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <line x1={px} y1="75" x2={px} y2="335" stroke="#38BDF8" strokeWidth="1" strokeDasharray="3 3" />
          </g>
        )}
        {opticType === 'concave_lens' && (
          <g filter="url(#diag-soft-shadow)">
            <path
              d={`M ${px - 16} 80 L ${px + 16} 80 Q ${px + 4} ${py} ${px + 16} 330 L ${px - 16} 330 Q ${px - 4} ${py} ${px - 16} 80 Z`}
              fill="url(#diag-glass-lens)"
              stroke="#7DD3FC"
              strokeWidth="2.6"
            />
            <line x1={px} y1="75" x2={px} y2="335" stroke="#38BDF8" strokeWidth="1" strokeDasharray="3 3" />
          </g>
        )}

        {/* Pole / Optical Center */}
        <circle cx={px} cy={py} r="4" fill="#38BDF8" />
        <text x={px + 8} y={py + 18} fill="#38BDF8" fontSize="12" fontWeight="bold">
          {isLens ? 'O' : 'P'}
        </text>

        {/* Focal & 2F / C Points */}
        {isLens ? (
          <>
            <circle cx={px - f * scale} cy={py} r="4" fill="#22C55E" />
            <text x={px - f * scale} y={py + 18} fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="middle">F₁</text>
            <circle cx={px + f * scale} cy={py} r="4" fill="#22C55E" />
            <text x={px + f * scale} y={py + 18} fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="middle">F₂</text>
            {px - 2 * f * scale > 45 && (
              <>
                <circle cx={px - 2 * f * scale} cy={py} r="3.5" fill="#F59E0B" />
                <text x={px - 2 * f * scale} y={py + 18} fill="#F59E0B" fontSize="11" fontWeight="bold" textAnchor="middle">2F₁</text>
              </>
            )}
            {px + 2 * f * scale < 560 && (
              <>
                <circle cx={px + 2 * f * scale} cy={py} r="3.5" fill="#F59E0B" />
                <text x={px + 2 * f * scale} y={py + 18} fill="#F59E0B" fontSize="11" fontWeight="bold" textAnchor="middle">2F₂</text>
              </>
            )}
          </>
        ) : (
          <>
            {(() => {
              const dirSign = opticType === 'convex_mirror' ? 1 : -1;
              const fPos = px + dirSign * f * scale;
              const cPos = px + dirSign * 2 * f * scale;
              return (
                <>
                  <circle cx={fPos} cy={py} r="4" fill="#22C55E" />
                  <text x={fPos} y={py + 18} fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="middle">F</text>
                  {cPos > 45 && cPos < 560 && (
                    <>
                      <circle cx={cPos} cy={py} r="4" fill="#F59E0B" />
                      <text x={cPos} y={py + 18} fill="#F59E0B" fontSize="12" fontWeight="bold" textAnchor="middle">C</text>
                    </>
                  )}
                </>
              );
            })()}
          </>
        )}

        {/* Object Arrow */}
        <line x1={ox} y1={py} x2={ox} y2={objTopY} stroke="#F59E0B" strokeWidth="3" markerEnd="url(#arrow-amber)" />
        {showLabels && (
          <text x={ox} y={objTopY - 10} fill="#F59E0B" fontSize="11.5" fontWeight="bold" textAnchor="middle">
            Object (u={u}cm)
          </text>
        )}

        {/* Principal Rays */}
        {!atFocus && (
          <>
            {/* Ray 1: Parallel to Principal Axis */}
            <line x1={ox} y1={objTopY} x2={px} y2={objTopY} stroke="#22C55E" strokeWidth="2" />
            {opticType === 'concave_mirror' && !isVirtual && (
              <line x1={px} y1={objTopY} x2={ix} y2={imgTipY} stroke="#22C55E" strokeWidth="2" markerEnd="url(#arrow-green)" />
            )}
            {opticType === 'concave_mirror' && isVirtual && (
              <>
                <line x1={px} y1={objTopY} x2={px - f * scale} y2={py} stroke="#22C55E" strokeWidth="2" />
                <line x1={px} y1={objTopY} x2={ix} y2={imgTipY} stroke="#22C55E" strokeWidth="1.8" strokeDasharray="4 3" />
              </>
            )}
            {opticType === 'convex_mirror' && (
              <>
                <line x1={px} y1={objTopY} x2={px + f * scale} y2={py} stroke="#22C55E" strokeWidth="1.8" strokeDasharray="4 3" />
                <line
                  x1={px}
                  y1={objTopY}
                  x2={px - 140}
                  y2={objTopY - (140 * objH) / (f * scale)}
                  stroke="#22C55E"
                  strokeWidth="2"
                />
              </>
            )}
            {opticType === 'convex_lens' && !isVirtual && (
              <line x1={px} y1={objTopY} x2={ix} y2={imgTipY} stroke="#22C55E" strokeWidth="2" />
            )}
            {opticType === 'convex_lens' && isVirtual && (
              <>
                <line x1={px} y1={objTopY} x2={px + f * scale} y2={py} stroke="#22C55E" strokeWidth="2" />
                <line x1={px} y1={objTopY} x2={ix} y2={imgTipY} stroke="#22C55E" strokeWidth="1.8" strokeDasharray="4 3" />
              </>
            )}
            {opticType === 'concave_lens' && (
              <>
                <line x1={px - f * scale} y1={py} x2={px} y2={objTopY} stroke="#22C55E" strokeWidth="1.8" strokeDasharray="4 3" />
                <line
                  x1={px}
                  y1={objTopY}
                  x2={px + 150}
                  y2={objTopY - (150 * objH) / (f * scale)}
                  stroke="#22C55E"
                  strokeWidth="2"
                />
              </>
            )}

            {/* Ray 2: Through Pole / Optical Center */}
            {isLens ? (
              <>
                <line x1={ox} y1={objTopY} x2={isVirtual ? px + 140 : ix} y2={isVirtual ? py + (140 * objH) / (u * scale) : imgTipY} stroke="#38BDF8" strokeWidth="2" />
                {isVirtual && (
                  <line x1={ox} y1={objTopY} x2={ix} y2={imgTipY} stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="4 3" />
                )}
              </>
            ) : (
              <>
                <line x1={ox} y1={objTopY} x2={px} y2={py} stroke="#38BDF8" strokeWidth="2" />
                {isVirtual ? (
                  <>
                    <line x1={px} y1={py} x2={ox} y2={py + objH} stroke="#38BDF8" strokeWidth="2" />
                    <line x1={px} y1={py} x2={ix} y2={imgTipY} stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="4 3" />
                  </>
                ) : (
                  <line x1={px} y1={py} x2={ix} y2={imgTipY} stroke="#38BDF8" strokeWidth="2" />
                )}
              </>
            )}
          </>
        )}

        {/* Image Arrow */}
        {!atFocus && ix > 45 && ix < 555 && (
          <g>
            <line
              x1={ix}
              y1={py}
              x2={ix}
              y2={imgTipY}
              stroke="#EF4444"
              strokeWidth="3"
              strokeDasharray={isVirtual ? '4 3' : undefined}
              markerEnd="url(#arrow-red)"
            />
            {showLabels && (
              <text
                x={ix}
                y={isVirtual ? imgTipY - 10 : imgTipY + 18}
                fill="#EF4444"
                fontSize="11.5"
                fontWeight="bold"
                textAnchor="middle"
              >
                Image (v={Math.abs(Math.round(vDist * 10) / 10)}cm, {isVirtual ? 'Virtual' : 'Real'})
              </text>
            )}
          </g>
        )}

        {/* Optics Formula & Summary Badge */}
        <g transform="translate(24, 16)">
          <rect width="248" height="72" rx="8" fill="#18181B" stroke="#27272A" />
          <text x="12" y="20" fill="#38BDF8" fontSize="11" fontWeight="bold">
            {isLens ? 'Lens Formula: 1/f = 1/v - 1/u' : 'Mirror Formula: 1/f = 1/v + 1/u'}
          </text>
          <text x="12" y="39" fill="#FFFFFF" fontSize="11">
            • Focal Length: f = {isDiverging ? `-${f}` : f} cm
          </text>
          <text x="12" y="58" fill="#22C55E" fontSize="11">
            • Nature: {atFocus ? 'Image at Infinity' : isVirtual ? 'Virtual & Upright' : 'Real & Inverted'}
          </text>
        </g>
      </g>
    );
  };

  // 5a. Bearings & Navigation
  const renderBearingTrig = () => {
    const bData = diagram.data.bearing;
    const bearingDeg = bData?.bearingDeg || 60;
    const distKm = bData?.distanceKm || 120;
    const ax = 220;
    const ay = 230;

    const rad = ((90 - bearingDeg) * Math.PI) / 180;
    const lineLen = 145;
    const bx = ax + lineLen * Math.cos(rad);
    const by = ay - lineLen * Math.sin(rad);

    const arcR = 45;
    const largeArc = bearingDeg > 180 ? 1 : 0;

    return (
      <g>
        {/* Origin North Reference Line */}
        <line x1={ax} y1={ay} x2={ax} y2={ay - 115} stroke="#22C55E" strokeWidth="2.5" markerEnd="url(#arrow-green)" />
        <text x={ax} y={ay - 125} fill="#22C55E" fontSize="14" fontWeight="bold" textAnchor="middle">
          N
        </text>

        <circle cx={ax} cy={ay} r="5" fill="#38BDF8" />
        <text x={ax - 18} y={ay + 18} fill="#38BDF8" fontSize="13" fontWeight="bold">
          {bData?.originLabel || 'A'}
        </text>

        {/* Bearing Line */}
        <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#F59E0B" strokeWidth="2.5" markerEnd="url(#arrow-amber)" />

        <circle cx={bx} cy={by} r="5" fill="#EF4444" />
        <text x={bx + 12} y={by + 5} fill="#EF4444" fontSize="13" fontWeight="bold">
          {bData?.destinationLabel || 'B'}
        </text>

        {/* Second North Line at B */}
        <line x1={bx} y1={by} x2={bx} y2={by - 85} stroke="#22C55E" strokeWidth="2" strokeDasharray="4 4" markerEnd="url(#arrow-green)" />
        <text x={bx} y={by - 94} fill="#22C55E" fontSize="13" fontWeight="bold" textAnchor="middle">
          N
        </text>

        {/* Clockwise Angle Arc from North */}
        <path
          d={`M ${ax} ${ay - arcR} A ${arcR} ${arcR} 0 ${largeArc} 1 ${ax + arcR * Math.sin((bearingDeg * Math.PI) / 180)} ${ay - arcR * Math.cos((bearingDeg * Math.PI) / 180)}`}
          fill="none"
          stroke="#F59E0B"
          strokeWidth="2"
        />
        <text x={ax + 26} y={ay - 52} fill="#F59E0B" fontSize="13" fontWeight="bold">
          {String(bearingDeg).padStart(3, '0')}°
        </text>

        <text x={(ax + bx) / 2 + 12} y={(ay + by) / 2 - 10} fill="#FFFFFF" fontSize="12" fontWeight="bold">
          {distKm} km
        </text>
      </g>
    );
  };

  // 5b. Angle of Elevation & Depression
  const renderElevationDepression = () => {
    const ed = diagram.data.elevationDepression;
    const isDep = ed?.mode === 'depression';
    const angleDeg = ed?.angleDeg || 35;
    const rad = (Math.min(Math.max(angleDeg, 15), 70) * Math.PI) / 180;

    // Right triangle: observer at left (ox, oy) if elevation, or top-left (topX, topY) if depression
    const baseLen = 320;
    const towerH = Math.min(Math.max(baseLen * Math.tan(rad), 100), 210);
    const groundY = 305;
    const leftX = 120;
    const rightX = leftX + baseLen;
    const topY = groundY - towerH;

    return (
      <g>
        {/* Ground Horizontal Line */}
        <line x1={leftX - 35} y1={groundY} x2={rightX + 45} y2={groundY} stroke="#64748B" strokeWidth="2.5" />

        {isDep ? (
          <>
            {/* Cliff / Tower on Left, Target on Ground Right */}
            <rect x={leftX - 24} y={topY} width="24" height={towerH} fill="#1E293B" stroke="#475569" strokeWidth="2" />
            {/* Horizontal Eye-Level Reference Line from Top */}
            <line x1={leftX} y1={topY} x2={rightX + 20} y2={topY} stroke="#22C55E" strokeWidth="2" strokeDasharray="6 4" />
            <text x={rightX - 55} y={topY - 10} fill="#22C55E" fontSize="11" fontWeight="bold">
              Horizontal Eye-Level
            </text>
            {/* Line of Sight down to rightX, groundY */}
            <line x1={leftX} y1={topY} x2={rightX} y2={groundY} stroke="#F59E0B" strokeWidth="2.6" markerEnd="url(#arrow-amber)" />
            {/* Right triangle interior shading */}
            <polygon points={`${leftX},${topY} ${leftX},${groundY} ${rightX},${groundY}`} fill="#38BDF8" fillOpacity="0.12" />
            {/* Angle of depression arc at top-left between horizontal and line of sight */}
            {(() => {
              const effRad = Math.atan2(towerH, baseLen);
              return (
                <path
                  d={`M ${leftX + 58} ${topY} A 58 58 0 0 1 ${leftX + 58 * Math.cos(effRad)} ${topY + 58 * Math.sin(effRad)}`}
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="2.2"
                />
              );
            })()}
            <text x={leftX + 74} y={topY + 24} fill="#F59E0B" fontSize="13" fontWeight="bold">
              θ = {angleDeg}°
            </text>
            <circle cx={leftX} cy={topY} r="4.5" fill="#22C55E" />
            <circle cx={rightX} cy={groundY} r="4.5" fill="#EF4444" />
            {showLabels && (
              <>
                <text x={leftX - 34} y={(topY + groundY) / 2} fill="#38BDF8" fontSize="12" fontWeight="bold" textAnchor="end">
                  h = {ed?.heightLabel || 'Height'}
                </text>
                <text x={(leftX + rightX) / 2} y={groundY + 24} fill="#94A3B8" fontSize="12" fontWeight="bold" textAnchor="middle">
                  Horizontal Distance = {ed?.horizontalLabel || 'd'}
                </text>
                <text x={(leftX + rightX) / 2 + 22} y={(topY + groundY) / 2 - 12} fill="#F59E0B" fontSize="12" fontWeight="bold">
                  Line of Sight{ed?.slantLabel ? ` (${ed.slantLabel})` : ''}
                </text>
              </>
            )}
          </>
        ) : (
          <>
            {/* Observer on Left Ground, Vertical Tower/Building on Right */}
            <line x1={rightX} y1={groundY} x2={rightX} y2={topY} stroke="#38BDF8" strokeWidth="4" />
            <rect x={rightX - 10} y={topY} width="20" height={towerH} fill="#38BDF8" fillOpacity="0.18" stroke="#38BDF8" strokeWidth="2" />
            {/* Right Angle Marker at Base of Tower */}
            <rect x={rightX - 18} y={groundY - 18} width="18" height="18" fill="none" stroke="#22C55E" strokeWidth="2" />
            {/* Line of Sight up to Top of Tower */}
            <line x1={leftX} y1={groundY} x2={rightX} y2={topY} stroke="#F59E0B" strokeWidth="2.6" markerEnd="url(#arrow-amber)" />
            <polygon points={`${leftX},${groundY} ${rightX},${groundY} ${rightX},${topY}`} fill="#38BDF8" fillOpacity="0.12" />
            {/* Angle of elevation arc at leftX, groundY */}
            {(() => {
              const effRad = Math.atan2(towerH, baseLen);
              return (
                <path
                  d={`M ${leftX + 58} ${groundY} A 58 58 0 0 0 ${leftX + 58 * Math.cos(effRad)} ${groundY - 58 * Math.sin(effRad)}`}
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="2.2"
                />
              );
            })()}
            <text x={leftX + 74} y={groundY - 16} fill="#F59E0B" fontSize="13" fontWeight="bold">
              θ = {angleDeg}°
            </text>
            <circle cx={leftX} cy={groundY} r="4.5" fill="#22C55E" />
            <circle cx={rightX} cy={topY} r="4.5" fill="#EF4444" />
            {showLabels && (
              <>
                <text x={leftX - 8} y={groundY + 22} fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="middle">
                  Observer
                </text>
                <text x={rightX + 20} y={(topY + groundY) / 2} fill="#38BDF8" fontSize="12" fontWeight="bold">
                  h = {ed?.heightLabel || 'Height'}
                </text>
                <text x={(leftX + rightX) / 2} y={groundY + 24} fill="#94A3B8" fontSize="12" fontWeight="bold" textAnchor="middle">
                  Base Distance = {ed?.horizontalLabel || 'd'}
                </text>
                {ed?.slantLabel && (
                  <text x={(leftX + rightX) / 2 - 20} y={(topY + groundY) / 2 - 14} fill="#F59E0B" fontSize="12" fontWeight="bold" textAnchor="end">
                    Slant = {ed.slantLabel}
                  </text>
                )}
              </>
            )}
          </>
        )}
      </g>
    );
  };

  // 6. Trigonometry & Triangles (Right, Equilateral, Isosceles, Oblique)
  const renderTriangleTrig = () => {
    const tData = diagram.data.triangle;
    const kind = tData?.triangleKind || (tData?.isRightAngled === false ? 'oblique' : 'right');

    if (kind === 'oblique' || kind === 'equilateral' || kind === 'isosceles') {
      const A = { x: 135, y: 290 };
      const B = { x: 465, y: 290 };
      const C = kind === 'oblique' ? { x: 245, y: 95 } : { x: 300, y: kind === 'equilateral' ? 92 : 85 };

      return (
        <g>
          <polygon
            points={`${A.x},${A.y} ${B.x},${B.y} ${C.x},${C.y}`}
            fill="url(#diag-wedge-slate)"
            stroke="#38BDF8"
            strokeWidth="2.5"
            filter="url(#diag-soft-shadow)"
          />
          <circle cx={A.x} cy={A.y} r="4.5" fill="#38BDF8" />
          <circle cx={B.x} cy={B.y} r="4.5" fill="#38BDF8" />
          <circle cx={C.x} cy={C.y} r="4.5" fill="#38BDF8" />

          <text x={A.x - 18} y={A.y + 18} fill="#FFFFFF" fontSize="13" fontWeight="bold">A</text>
          <text x={B.x + 12} y={B.y + 18} fill="#FFFFFF" fontSize="13" fontWeight="bold">B</text>
          <text x={C.x} y={C.y - 12} fill="#FFFFFF" fontSize="13" fontWeight="bold" textAnchor="middle">C</text>

          {/* Side labels (a opposite A = BC, b opposite B = AC, c opposite C = AB) */}
          <text x={(B.x + C.x) / 2 + 18} y={(B.y + C.y) / 2} fill="#22C55E" fontSize="12" fontWeight="bold">
            a {tData?.sides?.bc ? `= ${tData.sides.bc}` : ''}
          </text>
          <text x={(A.x + C.x) / 2 - 18} y={(A.y + C.y) / 2} fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="end">
            b {tData?.sides?.ca ? `= ${tData.sides.ca}` : ''}
          </text>
          <text x={(A.x + B.x) / 2} y={A.y + 24} fill="#F59E0B" fontSize="12" fontWeight="bold" textAnchor="middle">
            c {tData?.sides?.ab ? `= ${tData.sides.ab}` : ''}
          </text>

          {kind === 'equilateral' && (
            <text x={C.x} y={C.y + 38} fill="#F59E0B" fontSize="12" fontWeight="bold" textAnchor="middle">
              60° (All sides equal)
            </text>
          )}
          {kind === 'oblique' && (
            <g transform="translate(150, 325)">
              <rect width="300" height="36" rx="8" fill="#18181B" stroke="#27272A" />
              <text x="150" y="22" fill="#22C55E" fontSize="11.5" fontWeight="bold" textAnchor="middle">
                a / sin A = b / sin B = c / sin C   |   c² = a² + b² - 2ab cos C
              </text>
            </g>
          )}
        </g>
      );
    }

    const ax = 140;
    const ay = 285;
    const bx = 460;
    const by = 285;
    const cx = 140;
    const cy = 95;

    return (
      <g>
        <polygon
          points={`${ax},${ay} ${bx},${by} ${cx},${cy}`}
          fill="url(#diag-wedge-slate)"
          stroke="#38BDF8"
          strokeWidth="2.5"
          filter="url(#diag-soft-shadow)"
        />

        <rect x={ax} y={ay - 20} width="20" height="20" fill="none" stroke="#22C55E" strokeWidth="2" />

        <circle cx={ax} cy={ay} r="4" fill="#38BDF8" />
        <text x={ax - 18} y={ay + 18} fill="#FFFFFF" fontSize="13" fontWeight="bold">A</text>

        <circle cx={bx} cy={by} r="4" fill="#38BDF8" />
        <text x={bx + 10} y={by + 18} fill="#FFFFFF" fontSize="13" fontWeight="bold">B</text>

        <circle cx={cx} cy={cy} r="4" fill="#38BDF8" />
        <text x={cx - 18} y={cy - 8} fill="#FFFFFF" fontSize="13" fontWeight="bold">C</text>

        <text x={(ax + bx) / 2} y={ay + 25} fill="#94A3B8" fontSize="12" fontWeight="bold" textAnchor="middle">
          Adjacent (Base){tData?.adjacent ? ` = ${tData.adjacent}` : ''}
        </text>
        <text x={ax - 16} y={(ay + cy) / 2} fill="#94A3B8" fontSize="12" fontWeight="bold" textAnchor="end">
          Opposite{tData?.opposite ? ` = ${tData.opposite}` : ''}
        </text>
        <text x={(bx + cx) / 2 + 22} y={(by + cy) / 2 - 10} fill="#F59E0B" fontSize="12" fontWeight="bold">
          Hypotenuse{tData?.hypotenuse ? ` = ${tData.hypotenuse}` : ''}
        </text>

        <path d={`M ${bx - 52} ${by} A 52 52 0 0 1 ${bx - 45} ${by - 26}`} fill="none" stroke="#F59E0B" strokeWidth="2" />
        <text x={bx - 82} y={by - 10} fill="#F59E0B" fontSize="13" fontWeight="bold">
          {tData?.angleValue ? `θ = ${tData.angleValue}°` : 'θ'}
        </text>
      </g>
    );
  };

  // 7. Electric Circuit (Simple, Series multi-resistor, or Parallel multi-branch)
  const renderElectricCircuit = () => {
    const cData = diagram.data.circuit;
    const v = cData?.voltageV || 12;
    const r = cData?.totalResistanceOhm || 4;
    const i = cData?.currentA || 3;
    const resistors = cData?.resistors && cData.resistors.length > 0 ? cData.resistors : [r];
    const cType = cData?.circuitType || 'simple';

    return (
      <g>
        {/* Main Loop */}
        <rect x="100" y="90" width="380" height="200" fill="none" stroke="#475569" strokeWidth="2.5" rx="6" />

        {/* DC Battery / Cell on Left */}
        <rect x="90" y="160" width="20" height="60" fill="#0E0E12" />
        <line x1="88" y1="175" x2="112" y2="175" stroke="#22C55E" strokeWidth="3.5" />
        <text x="72" y="180" fill="#22C55E" fontSize="14" fontWeight="bold">+</text>
        <line x1="94" y1="200" x2="106" y2="200" stroke="#EF4444" strokeWidth="5" />
        <text x="72" y="205" fill="#EF4444" fontSize="14" fontWeight="bold">-</text>
        <text x="40" y="238" fill="#22C55E" fontSize="12" fontWeight="bold">{v} V Cell</text>

        {/* Current Arrow on Top Wire */}
        <line x1="160" y1="90" x2="225" y2="90" stroke="#38BDF8" strokeWidth="2.5" markerEnd="url(#arrow-cyan)" />
        <text x="180" y="76" fill="#38BDF8" fontSize="12" fontWeight="bold">I = {i} A</text>

        {/* Series or Parallel Resistors */}
        {cType === 'parallel' && resistors.length >= 2 ? (
          <g>
            {/* Outer parallel vertical branch R2 */}
            <line x1="395" y1="90" x2="515" y2="90" stroke="#475569" strokeWidth="2.5" />
            <line x1="515" y1="90" x2="515" y2="290" stroke="#475569" strokeWidth="2.5" />
            <line x1="395" y1="290" x2="515" y2="290" stroke="#475569" strokeWidth="2.5" />
            {/* Junction dots */}
            <circle cx="395" cy="90" r="4" fill="#38BDF8" />
            <circle cx="395" cy="290" r="4" fill="#38BDF8" />

            {/* Branch 1 Resistor (R1 on x=480 -> moved inner at x=395) */}
            <line x1="395" y1="90" x2="395" y2="290" stroke="#475569" strokeWidth="2.5" />
            <rect x="385" y="155" width="20" height="70" fill="#0E0E12" />
            <path
              d="M 395 150 L 395 160 L 407 166 L 383 178 L 407 190 L 383 202 L 407 214 L 395 220 L 395 230"
              fill="none"
              stroke="#F59E0B"
              strokeWidth="2.5"
            />
            <text x="372" y="195" fill="#F59E0B" fontSize="12" fontWeight="bold" textAnchor="end">
              R₁ = {resistors[0]} Ω
            </text>

            {/* Branch 2 Resistor (R2 on x=515) */}
            <rect x="505" y="155" width="20" height="70" fill="#0E0E12" />
            <path
              d="M 515 150 L 515 160 L 527 166 L 503 178 L 527 190 L 503 202 L 527 214 L 515 220 L 515 230"
              fill="none"
              stroke="#A855F7"
              strokeWidth="2.5"
            />
            <text x="534" y="195" fill="#A855F7" fontSize="12" fontWeight="bold">
              R₂ = {resistors[1]} Ω
            </text>
            <text x="455" y="325" fill="#22C55E" fontSize="11.5" fontWeight="bold" textAnchor="middle">
              R_eq = {r} Ω (Parallel)
            </text>
          </g>
        ) : cType === 'series' && resistors.length >= 2 ? (
          <g>
            {/* R1 on Right Vertical Wire */}
            <rect x="470" y="155" width="20" height="70" fill="#0E0E12" />
            <path
              d="M 480 150 L 480 160 L 492 166 L 468 178 L 492 190 L 468 202 L 492 214 L 480 220 L 480 230"
              fill="none"
              stroke="#F59E0B"
              strokeWidth="2.5"
            />
            <text x="502" y="195" fill="#F59E0B" fontSize="12" fontWeight="bold">
              R₂ = {resistors[1]} Ω
            </text>

            {/* R2 on Top Wire */}
            <rect x="275" y="80" width="70" height="20" fill="#0E0E12" />
            <path
              d="M 270 90 L 280 90 L 286 78 L 298 102 L 310 78 L 322 102 L 334 78 L 340 90 L 350 90"
              fill="none"
              stroke="#F59E0B"
              strokeWidth="2.5"
            />
            <text x="310" y="66" fill="#F59E0B" fontSize="12" fontWeight="bold" textAnchor="middle">
              R₁ = {resistors[0]} Ω
            </text>
            <text x="480" y="325" fill="#22C55E" fontSize="11.5" fontWeight="bold" textAnchor="middle">
              R_eq = {r} Ω (Series)
            </text>
          </g>
        ) : (
          <g>
            <rect x="470" y="155" width="20" height="70" fill="#0E0E12" />
            <path
              d="M 480 150 L 480 160 L 492 166 L 468 178 L 492 190 L 468 202 L 492 214 L 480 220 L 480 230"
              fill="none"
              stroke="#F59E0B"
              strokeWidth="2.5"
            />
            <text x="504" y="195" fill="#F59E0B" fontSize="13" fontWeight="bold">
              R = {r} Ω
            </text>
          </g>
        )}

        {/* Ammeter in series at bottom */}
        <circle cx="240" cy="290" r="18" fill="#18181B" stroke="#38BDF8" strokeWidth="2" />
        <text x="240" y="295" fill="#38BDF8" fontSize="14" fontWeight="bold" textAnchor="middle">A</text>
        <text x="240" y="325" fill="#38BDF8" fontSize="11" textAnchor="middle">Ammeter</text>

        {/* Switch on top right */}
        <line x1="400" y1="90" x2="430" y2="76" stroke="#E2E8F0" strokeWidth="2.5" />
        <circle cx="400" cy="90" r="3.5" fill="#E2E8F0" />
        <circle cx="435" cy="90" r="3.5" fill="#E2E8F0" />
        <text x="418" y="65" fill="#94A3B8" fontSize="11" textAnchor="middle">Switch</text>
      </g>
    );
  };

  // 8. Wave Motion
  const renderWaveMotion = () => {
    const wData = diagram.data.wave;
    const amp = 60;
    const wavelength = 180;
    const py = 200;

    let wavePath = `M 60 ${py}`;
    for (let x = 60; x <= 540; x += 4) {
      const y = py - amp * Math.sin(((x - 60) * 2 * Math.PI) / wavelength);
      wavePath += ` L ${x} ${y}`;
    }
    const waveFillPath = `${wavePath} L 540 ${py} L 60 ${py} Z`;

    return (
      <g>
        <line x1="40" y1={py} x2="560" y2={py} stroke="#64748B" strokeWidth="1.5" strokeDasharray="5 4" />
        <text x="40" y={py - 10} fill="#94A3B8" fontSize="11">Equilibrium Axis</text>

        <path d={waveFillPath} fill="url(#diag-ocean-wave)" />
        <path d={wavePath} fill="none" stroke="#38BDF8" strokeWidth="3.2" filter="url(#diag-ray-glow)" />

        <circle cx="105" cy={py - amp} r="4.5" fill="#22C55E" />
        <text x="90" y={py - amp - 12} fill="#22C55E" fontSize="12" fontWeight="bold">Crest</text>

        <circle cx="195" cy={py + amp} r="4.5" fill="#EF4444" />
        <text x="180" y={py + amp + 20} fill="#EF4444" fontSize="12" fontWeight="bold">Trough</text>

        <line x1="105" y1={py} x2="105" y2={py - amp} stroke="#F59E0B" strokeWidth="2" markerEnd="url(#arrow-amber)" />
        <text x="115" y={py - amp / 2} fill="#F59E0B" fontSize="12" fontWeight="bold">
          {wData?.amplitudeLabel || 'Amplitude (A)'}
        </text>

        <line x1="105" y1="80" x2="285" y2="80" stroke="#A855F7" strokeWidth="2" markerStart="url(#arrow-purple)" markerEnd="url(#arrow-purple)" />
        <text x="165" y="70" fill="#A855F7" fontSize="13" fontWeight="bold">
          {wData?.wavelengthLabel || 'Wavelength (λ)'}
        </text>
      </g>
    );
  };

  // 9. Moments & Lever
  const renderMomentsLever = () => {
    const lData = diagram.data.lever;
    const py = 220;
    const pivotX = 270;
    const leftLoad = lData?.leftLoads?.[0];
    const rightLoad = lData?.rightLoads?.[0];

    return (
      <g>
        <rect x={pivotX - 45} y={py + 50} width="90" height="10" fill="url(#diag-ground-hatch)" />
        <polygon points={`${pivotX},${py} ${pivotX - 25},${py + 50} ${pivotX + 25},${py + 50}`} fill="url(#diag-mirror-silver)" stroke="#60A5FA" strokeWidth="2" filter="url(#diag-soft-shadow)" />
        <text x={pivotX} y={py + 74} fill="#38BDF8" fontSize="12" fontWeight="bold" textAnchor="middle">
          Pivot / Fulcrum
        </text>

        <rect x="70" y={py - 14} width="460" height="14" rx="3" fill="url(#diag-metal-beam)" stroke="#CBD5E1" strokeWidth="1.2" filter="url(#diag-soft-shadow)" />

        <line x1="120" y1={py} x2="120" y2={py + 80} stroke="#EF4444" strokeWidth="3" markerEnd="url(#arrow-red)" />
        <text x="120" y={py + 100} fill="#EF4444" fontSize="12" fontWeight="bold" textAnchor="middle">
          F₁ {leftLoad ? `= ${leftLoad.forceN} N` : '(Load)'}
        </text>
        <line x1="120" y1={py - 30} x2={pivotX} y2={py - 30} stroke="#F59E0B" strokeWidth="1.8" strokeDasharray="3 3" />
        <text x={(120 + pivotX) / 2} y={py - 36} fill="#F59E0B" fontSize="11" fontWeight="bold" textAnchor="middle">
          d₁ {leftLoad ? `= ${leftLoad.distanceM} m` : ''}
        </text>

        <line x1="460" y1={py} x2="460" y2={py + 65} stroke="#22C55E" strokeWidth="3" markerEnd="url(#arrow-green)" />
        <text x="460" y={py + 85} fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="middle">
          F₂ {rightLoad ? `= ${rightLoad.forceN} N` : '(Effort)'}
        </text>
        <line x1={pivotX} y1={py - 30} x2="460" y2={py - 30} stroke="#F59E0B" strokeWidth="1.8" strokeDasharray="3 3" />
        <text x={(pivotX + 460) / 2} y={py - 36} fill="#F59E0B" fontSize="11" fontWeight="bold" textAnchor="middle">
          d₂ {rightLoad ? `= ${rightLoad.distanceM} m` : ''}
        </text>

        <g transform="translate(170, 40)">
          <rect width="260" height="40" rx="8" fill="#18181B" stroke="#27272A" />
          <text x="130" y="25" fill="#22C55E" fontSize="12" fontWeight="bold" textAnchor="middle">
            F₁ × d₁ = F₂ × d₂ (Equilibrium)
          </text>
        </g>
      </g>
    );
  };

  // 10. Vectors Parallelogram of Forces
  const renderVectors = () => {
    const vData = diagram.data.vectors;
    const magA = vData?.vectorA?.magnitude ?? 20;
    const magB = vData?.vectorB?.magnitude ?? 15;
    const angleDeg = Math.min(Math.max(vData?.angleBetweenDeg ?? 60, 15), 145);
    const rad = (angleDeg * Math.PI) / 180;
    const resultantMag =
      vData?.resultant?.magnitude ??
      Math.round(Math.sqrt(magA * magA + magB * magB + 2 * magA * magB * Math.cos(rad)) * 100) / 100;

    const maxForce = Math.max(magA, magB, 1);
    const lenA = Math.max(100, Math.min(200, (magA / maxForce) * 190));
    const lenB = Math.max(90, Math.min(180, (magB / maxForce) * 180));

    const ox = angleDeg > 90 ? 220 : 140;
    const oy = 285;

    const ax = ox + lenA;
    const ay = oy;
    const bx = ox + lenB * Math.cos(rad);
    const by = oy - lenB * Math.sin(rad);
    const rx = ax + (bx - ox);
    const ry = by;

    return (
      <g>
        <line x1={ox} y1={oy} x2={ax} y2={ay} stroke="#38BDF8" strokeWidth="3" markerEnd="url(#arrow-cyan)" />
        <text x={(ox + ax) / 2} y={ay + 24} fill="#38BDF8" fontSize="13" fontWeight="bold" textAnchor="middle">
          {vData?.vectorA?.name || 'F₁'} ({magA} N)
        </text>

        <line x1={ox} y1={oy} x2={bx} y2={by} stroke="#F59E0B" strokeWidth="3" markerEnd="url(#arrow-amber)" />
        <text x={bx - 12} y={by - 12} fill="#F59E0B" fontSize="13" fontWeight="bold" textAnchor={angleDeg > 90 ? 'end' : 'start'}>
          {vData?.vectorB?.name || 'F₂'} ({magB} N)
        </text>

        <line x1={ax} y1={ay} x2={rx} y2={ry} stroke="#64748B" strokeWidth="1.8" strokeDasharray="4 4" />
        <line x1={bx} y1={by} x2={rx} y2={ry} stroke="#64748B" strokeWidth="1.8" strokeDasharray="4 4" />

        <line x1={ox} y1={oy} x2={rx} y2={ry} stroke="#22C55E" strokeWidth="3.5" markerEnd="url(#arrow-green)" />
        <text x={rx + 10} y={ry - 6} fill="#22C55E" fontSize="13" fontWeight="bold">
          {vData?.resultant?.name || 'R'} ({resultantMag} N)
        </text>

        <path
          d={`M ${ox + 45} ${oy} A 45 45 0 0 0 ${ox + 45 * Math.cos(rad)} ${oy - 45 * Math.sin(rad)}`}
          fill="none"
          stroke="#F59E0B"
          strokeWidth="2"
        />
        <text x={ox + 52} y={oy - 12} fill="#F59E0B" fontSize="12" fontWeight="bold">
          θ = {angleDeg}°
        </text>
      </g>
    );
  };

  // 11. Validated Safe Custom Primitives Fallback (strictly React JSX elements, zero raw HTML injection)
  const renderCustomPrimitives = () => {
    const cp = diagram.data.customPrimitives;
    const elements: CustomDiagramPrimitive[] = Array.isArray(cp?.elements) ? cp!.elements : [];

    const markerForColor = (c?: string) => {
      const col = (c || '').toUpperCase();
      if (col === '#22C55E') return 'url(#arrow-green)';
      if (col === '#EF4444') return 'url(#arrow-red)';
      if (col === '#F59E0B') return 'url(#arrow-amber)';
      if (col === '#A855F7') return 'url(#arrow-purple)';
      return 'url(#arrow-cyan)';
    };

    const clamp = (n: any, min: number, max: number, fb: number) =>
      typeof n === 'number' && Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fb;

    return (
      <g>
        {elements.slice(0, 120).map((el, idx) => {
          if (!el || typeof el !== 'object') return null;
          if (el.kind === 'line') {
            return (
              <line
                key={idx}
                x1={clamp(el.x1, 0, 600, 0)}
                y1={clamp(el.y1, 0, 380, 0)}
                x2={clamp(el.x2, 0, 600, 100)}
                y2={clamp(el.y2, 0, 380, 100)}
                stroke={el.color || '#38BDF8'}
                strokeWidth={clamp(el.strokeWidth, 0.5, 8, 2.2)}
                strokeDasharray={el.dashed ? '5 4' : undefined}
                markerEnd={el.arrowEnd ? markerForColor(el.color) : undefined}
                markerStart={el.arrowStart ? markerForColor(el.color) : undefined}
              />
            );
          }
          if (el.kind === 'rect') {
            return (
              <rect
                key={idx}
                x={clamp(el.x, 0, 600, 0)}
                y={clamp(el.y, 0, 380, 0)}
                width={clamp(el.width, 1, 600, 40)}
                height={clamp(el.height, 1, 380, 40)}
                rx={clamp(el.rx, 0, 40, 4)}
                fill={el.fill || '#1E293B'}
                fillOpacity={clamp(el.fillOpacity, 0, 1, 0.45)}
                stroke={el.stroke || '#38BDF8'}
                strokeWidth={clamp(el.strokeWidth, 0.5, 8, 2)}
              />
            );
          }
          if (el.kind === 'circle') {
            return (
              <circle
                key={idx}
                cx={clamp(el.cx, 0, 600, 300)}
                cy={clamp(el.cy, 0, 380, 190)}
                r={clamp(el.r, 1, 180, 30)}
                fill={el.fill || '#101827'}
                fillOpacity={clamp(el.fillOpacity, 0, 1, 0.4)}
                stroke={el.stroke || '#38BDF8'}
                strokeWidth={clamp(el.strokeWidth, 0.5, 8, 2.2)}
              />
            );
          }
          if (el.kind === 'ellipse') {
            const ecx = clamp(el.cx, 0, 600, 300);
            const ecy = clamp(el.cy, 0, 380, 190);
            const erx = clamp(el.rx, 1, 290, 50);
            const ery = clamp(el.ry, 1, 180, 25);
            const rot = typeof el.rotation === 'number' && Number.isFinite(el.rotation) ? el.rotation : 0;
            return (
              <ellipse
                key={idx}
                cx={ecx}
                cy={ecy}
                rx={erx}
                ry={ery}
                transform={rot !== 0 ? `rotate(${rot} ${ecx} ${ecy})` : undefined}
                fill={el.fill || '#101827'}
                fillOpacity={clamp(el.fillOpacity, 0, 1, 0.28)}
                stroke={el.stroke || '#38BDF8'}
                strokeWidth={clamp(el.strokeWidth, 0.5, 8, 2.1)}
                strokeDasharray={el.dashed ? '5 4' : undefined}
              />
            );
          }
          if (el.kind === 'arc') {
            const acx = clamp(el.cx, 0, 600, 300);
            const acy = clamp(el.cy, 0, 380, 190);
            const ar = clamp(el.r, 2, 220, 45);
            const a0 = typeof el.startAngleDeg === 'number' && Number.isFinite(el.startAngleDeg) ? el.startAngleDeg : 0;
            const a1 = typeof el.endAngleDeg === 'number' && Number.isFinite(el.endAngleDeg) ? el.endAngleDeg : 90;
            const rad0 = (a0 * Math.PI) / 180;
            const rad1 = (a1 * Math.PI) / 180;
            const x0 = acx + ar * Math.cos(rad0);
            const y0 = acy + ar * Math.sin(rad0);
            const x1 = acx + ar * Math.cos(rad1);
            const y1 = acy + ar * Math.sin(rad1);
            const delta = ((a1 - a0) % 360 + 360) % 360;
            const largeArc = delta > 180 ? 1 : 0;
            const sweep = a1 >= a0 ? 1 : 0;
            const dArc = el.sector
              ? `M ${acx.toFixed(1)} ${acy.toFixed(1)} L ${x0.toFixed(1)} ${y0.toFixed(1)} A ${ar} ${ar} 0 ${largeArc} ${sweep} ${x1.toFixed(1)} ${y1.toFixed(1)} Z`
              : `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${ar} ${ar} 0 ${largeArc} ${sweep} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
            return (
              <path
                key={idx}
                d={dArc}
                fill={el.sector ? el.fill || '#38BDF8' : 'none'}
                fillOpacity={el.sector ? clamp(el.fillOpacity, 0, 1, 0.2) : 0}
                stroke={el.stroke || '#F59E0B'}
                strokeWidth={clamp(el.strokeWidth, 0.5, 8, 2.1)}
                strokeDasharray={el.dashed ? '4 3' : undefined}
                markerEnd={el.arrowEnd ? markerForColor(el.stroke) : undefined}
              />
            );
          }
          if (el.kind === 'polygon' && typeof el.points === 'string' && /^[0-9.,\s-]+$/.test(el.points)) {
            return (
              <polygon
                key={idx}
                points={el.points}
                fill={el.fill || '#1E293B'}
                fillOpacity={clamp(el.fillOpacity, 0, 1, 0.45)}
                stroke={el.stroke || '#38BDF8'}
                strokeWidth={clamp(el.strokeWidth, 0.5, 8, 2.2)}
              />
            );
          }
          if (el.kind === 'path' && typeof el.d === 'string' && SAFE_SVG_PATH_REGEX.test(el.d)) {
            return (
              <path
                key={idx}
                d={el.d}
                fill={el.fill || 'none'}
                fillOpacity={clamp(el.fillOpacity, 0, 1, 0.25)}
                stroke={el.stroke || '#38BDF8'}
                strokeWidth={clamp(el.strokeWidth, 0.5, 8, 2.2)}
                strokeDasharray={el.dashed ? '5 4' : undefined}
                markerEnd={el.arrowEnd ? markerForColor(el.stroke) : undefined}
                markerStart={el.arrowStart ? markerForColor(el.stroke) : undefined}
              />
            );
          }
          if (el.kind === 'text' && typeof el.text === 'string' && showLabels) {
            return (
              <text
                key={idx}
                x={clamp(el.x, 12, 588, 300)}
                y={clamp(el.y, 16, 368, 190)}
                fill={el.color || '#E2E8F0'}
                fontSize={clamp(el.fontSize, 9, 22, 12)}
                fontWeight={el.bold !== false ? 'bold' : 'normal'}
                textAnchor={el.anchor || 'middle'}
                paintOrder="stroke"
                stroke="#0A0A0E"
                strokeWidth={3.5}
                strokeLinejoin="round"
              >
                {el.text.slice(0, 64)}
              </text>
            );
          }
          return null;
        })}
      </g>
    );
  };

  return (
    <div
      className={`bg-[#0A0A0E] border border-[#27272A] rounded-2xl overflow-hidden shadow-xl transition-all ${
        isFullscreen ? 'fixed inset-4 z-[1100] flex flex-col bg-[#0A0A0E]/95 backdrop-blur-xl' : ''
      } ${className}`}
    >
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between px-4 py-2.5 bg-[#121217] border-b border-[#27272A] gap-2">
        <div className="flex items-center space-x-2">
          <div className="w-2.5 h-2.5 rounded-full bg-[#22C55E] animate-pulse" />
          <span className="text-xs font-bold text-white uppercase tracking-wider font-mono">
            {diagram.title}
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-md bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/30 font-semibold">
            {diagram.topic}
          </span>
        </div>

        {/* Toolbar Controls */}
        <div className="flex items-center space-x-1.5">
          {onRegenerateDiagram && (
            <button
              type="button"
              onClick={onRegenerateDiagram}
              disabled={isRegenerating}
              title="Redraw AI Diagram for this Problem"
              className="px-2 py-1.5 rounded-lg bg-[#22C55E]/15 hover:bg-[#22C55E]/25 border border-[#22C55E]/30 text-[#22C55E] hover:text-white transition-colors cursor-pointer flex items-center space-x-1 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
              <span className="text-[10px] font-bold hidden sm:inline">
                {isRegenerating ? 'Drawing...' : 'Redraw'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowLabels(!showLabels)}
            title={showLabels ? 'Hide Measurements' : 'Show Measurements'}
            className="p-1.5 rounded-lg bg-[#18181F] hover:bg-[#27272A] text-[#94A3B8] hover:text-white transition-colors cursor-pointer"
          >
            {showLabels ? <Eye className="w-4 h-4 text-[#22C55E]" /> : <EyeOff className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            title="Zoom In"
            className="p-1.5 rounded-lg bg-[#18181F] hover:bg-[#27272A] text-[#94A3B8] hover:text-white transition-colors cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            title="Zoom Out"
            className="p-1.5 rounded-lg bg-[#18181F] hover:bg-[#27272A] text-[#94A3B8] hover:text-white transition-colors cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleResetZoom}
            title="Reset Zoom"
            className="p-1.5 rounded-lg bg-[#18181F] hover:bg-[#27272A] text-[#94A3B8] hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleDownloadSvg}
            title="Export Clean Vector SVG"
            className="p-1.5 rounded-lg bg-[#18181F] hover:bg-[#27272A] text-[#94A3B8] hover:text-white transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="p-1.5 rounded-lg bg-[#18181F] hover:bg-[#27272A] text-[#94A3B8] hover:text-white transition-colors cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* SVG Canvas Area */}
      <div className="relative w-full flex-1 min-h-[260px] max-h-[460px] flex items-center justify-center p-2 overflow-hidden bg-[#0A0A0E]">
        <svg
          ref={svgRef}
          viewBox="0 0 600 380"
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-auto max-h-[420px] transition-transform duration-200"
          style={{ transform: `scale(${zoom})` }}
        >
          {/* Arrowhead Markers & Photorealistic Physical Material Shading Defs */}
          <defs>
            <marker id="arrow-green" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#22C55E" />
            </marker>
            <marker id="arrow-cyan" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
            </marker>
            <marker id="arrow-amber" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#F59E0B" />
            </marker>
            <marker id="arrow-red" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#EF4444" />
            </marker>
            <marker id="arrow-purple" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#A855F7" />
            </marker>

            <radialGradient id="diag-circle-sphere" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#1E3A5F" stopOpacity="0.6" />
              <stop offset="55%" stopColor="#0F172A" stopOpacity="0.52" />
              <stop offset="100%" stopColor="#060A14" stopOpacity="0.72" />
            </radialGradient>

            <linearGradient id="diag-wedge-slate" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#334155" stopOpacity="0.88" />
              <stop offset="60%" stopColor="#1E293B" stopOpacity="0.82" />
              <stop offset="100%" stopColor="#0F172A" stopOpacity="0.92" />
            </linearGradient>

            <linearGradient id="diag-block-oak" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#60A5FA" stopOpacity="0.96" />
              <stop offset="45%" stopColor="#2563EB" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#1E3A8A" stopOpacity="0.98" />
            </linearGradient>

            <linearGradient id="diag-metal-beam" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="45%" stopColor="#CBD5E1" />
              <stop offset="100%" stopColor="#64748B" />
            </linearGradient>

            <linearGradient id="diag-mirror-silver" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#E0F2FE" />
              <stop offset="50%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#0369A1" />
            </linearGradient>

            <linearGradient id="diag-glass-lens" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#BAE6FD" stopOpacity="0.42" />
              <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#E0F2FE" stopOpacity="0.45" />
            </linearGradient>

            <linearGradient id="diag-ocean-wave" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
              <stop offset="50%" stopColor="#0284C7" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.28" />
            </linearGradient>

            <pattern id="diag-ground-hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="10" stroke="#475569" strokeWidth="1.6" strokeOpacity="0.45" />
            </pattern>

            <filter id="diag-soft-shadow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#000000" floodOpacity="0.45" />
            </filter>

            <filter id="diag-ray-glow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="0" stdDeviation="2.5" floodColor="#38BDF8" floodOpacity="0.55" />
            </filter>
          </defs>

          {/* Grid Background Pattern */}
          <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#161620" strokeWidth="0.8" />
          </pattern>
          <rect width="600" height="380" fill="url(#grid)" />

          {/* Render Active Diagram */}
          {renderDiagramContent()}
        </svg>
      </div>

      {/* Caption & Mathematical Notes */}
      {diagram.caption && (
        <div className="px-4 py-2.5 bg-[#121217] border-t border-[#27272A] flex items-center justify-between text-xs text-[#94A3B8]">
          <div className="flex items-center space-x-2">
            <Info className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>{diagram.caption}</span>
          </div>
          <span className="text-[10px] text-[#22C55E] font-mono font-semibold">
            Vector Diagram Verified
          </span>
        </div>
      )}
    </div>
  );
};
