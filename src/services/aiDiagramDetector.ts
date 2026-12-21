import { StepSolution, ScientificDiagramData, ScientificDiagramType, CustomDiagramPrimitive } from '../types';

function isValidCustomPrimitiveElement(el: any): boolean {
  if (!el || typeof el !== 'object' || typeof el.kind !== 'string') return false;
  switch (el.kind) {
    case 'line':
      return Number.isFinite(el.x1) && Number.isFinite(el.y1) && Number.isFinite(el.x2) && Number.isFinite(el.y2);
    case 'rect':
      return Number.isFinite(el.x) && Number.isFinite(el.y) && Number.isFinite(el.width) && Number.isFinite(el.height);
    case 'circle':
      return Number.isFinite(el.cx) && Number.isFinite(el.cy) && Number.isFinite(el.r);
    case 'ellipse':
      return Number.isFinite(el.cx) && Number.isFinite(el.cy) && Number.isFinite(el.rx) && Number.isFinite(el.ry);
    case 'arc':
      return Number.isFinite(el.cx) && Number.isFinite(el.cy) && Number.isFinite(el.r);
    case 'polygon':
      return typeof el.points === 'string' && el.points.trim().length >= 5;
    case 'path':
      return typeof el.d === 'string' && el.d.trim().length >= 4;
    case 'text':
      return Number.isFinite(el.x) && Number.isFinite(el.y) && typeof el.text === 'string' && el.text.trim().length > 0;
    default:
      return false;
  }
}

export function isValidCustomPrimitivesDiagram(diag: ScientificDiagramData | undefined | null): boolean {
  if (!diag || diag.type !== 'custom_primitives' || !diag.data?.customPrimitives) return false;
  const elements = diag.data.customPrimitives.elements;
  if (!Array.isArray(elements)) return false;
  const validCount = elements.filter(isValidCustomPrimitiveElement).length;
  return validCount >= 3;
}

/**
 * Intelligent Diagram Detector & Procedural Synthesizer
 *
 * 1. Preserves valid AI-drawn `custom_primitives` diagrams tailored to the exact question
 *    (across Mathematics, Geometry/Mensuration, Physics, and Chemistry).
 * 2. Synthesizes precision parametric diagrams for core exam topics (Circle Theorems,
 *    Inclined Planes, FBD, Ray Optics, Bearings, Elevation/Depression, Triangles,
 *    Electric Circuits, Waves, Moments/Levers, Vectors, 3D Solids, Pendulums, Pulleys, Venn).
 */
export function detectAndGenerateDiagram(
  solution: StepSolution,
  promptText?: string
): ScientificDiagramData | null {
  const primaryParts = [
    promptText,
    solution.problemStatement,
    solution.title,
    solution.whatIsRequired,
    solution.subCategory,
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  const questionScope = (
    primaryParts.length >= 6
      ? primaryParts
      : `${primaryParts} ${(solution.steps || []).slice(0, 3).join(' ')}`
  ).toLowerCase();

  const valueScope = [
    promptText,
    solution.problemStatement,
    solution.title,
    (solution.givenValues || []).map((g) => `${g.name} ${g.symbol} = ${g.value} ${g.unit || ''}`).join(' '),
    solution.finalAnswer,
    solution.formula,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const extractNumber = (pattern: RegExp, defaultValue: number, text = valueScope): number => {
    const match = text.match(pattern);
    if (match) {
      for (let i = 1; i < match.length; i++) {
        if (match[i]) {
          const val = parseFloat(match[i]);
          if (Number.isFinite(val)) return val;
        }
      }
    }
    return defaultValue;
  };

  const extractOptionalNumber = (pattern: RegExp, text = valueScope): number | null => {
    const match = text.match(pattern);
    if (match) {
      for (let i = 1; i < match.length; i++) {
        if (match[i]) {
          const val = parseFloat(match[i]);
          if (Number.isFinite(val)) return val;
        }
      }
    }
    return null;
  };

  const hasRichAiCustomDiagram =
    isValidCustomPrimitivesDiagram(solution.diagram) &&
    (solution.diagram?.data?.customPrimitives?.elements?.length ?? 0) >= 4;

  // 0a. EXPLICIT GRAPH DISAMBIGUATION (skip procedural diagrams for pure plotting unless AI deliberately drew custom setup)
  const isExplicitGraph =
    /\b(velocity-time|displacement-time|acceleration-time|speed-time|distance-time|v-t\s+graph|s-t\s+graph|a-t\s+graph|plot\s+the\s+graph|draw\s+(?:the\s+)?graph|sketch\s+(?:the\s+)?graph|curve\s+tracing)\b/i.test(
      questionScope
    ) ||
    (/\b(y\s*=|f\(x\)\s*=)\b/i.test(questionScope) && /\b(graph|plot|sketch|vertex|parabola)\b/i.test(questionScope));

  if (isExplicitGraph && !hasRichAiCustomDiagram) {
    return null;
  }

  const hasValidExistingData = (diag: ScientificDiagramData | undefined): boolean => {
    if (!diag || !diag.type || !diag.data) return false;
    switch (diag.type) {
      case 'circle_geometry':
        return Boolean(diag.data.circle);
      case 'inclined_plane':
        return Boolean(diag.data.inclinedPlane);
      case 'free_body_diagram':
        return Boolean(diag.data.freeBody && Array.isArray(diag.data.freeBody.forces) && diag.data.freeBody.forces.length > 0);
      case 'optics_ray':
        return Boolean(diag.data.optics);
      case 'bearing_trig':
        return Boolean(diag.data.bearing);
      case 'elevation_depression':
        return Boolean(diag.data.elevationDepression);
      case 'triangle_trig':
        return Boolean(diag.data.triangle);
      case 'circuit':
        return Boolean(diag.data.circuit);
      case 'wave':
        return Boolean(diag.data.wave);
      case 'moments_lever':
        return Boolean(diag.data.lever);
      case 'vectors':
        return Boolean(diag.data.vectors);
      case 'custom_primitives':
        return isValidCustomPrimitivesDiagram(diag);
      default:
        return false;
    }
  };

  // Identify specialized multi-body/solid/chemistry topics where AI custom drawings are more faithful than generic FBD/triangle fallbacks
  const isSpecializedCustomVisual =
    /\b(cone|cylinder|frustum|sphere|hemisphere|pyramid|prism|cuboid|trapezium|sector\s+of\s+a\s+circle|pendulum|pulley|atwood|hydraulic|bohr|electron\s+shell|orbital|enthalpy|activation\s+energy|exothermic|endothermic|electrolysis|galvanic|electrolytic|titration|burette|venn\s+diagram|probability\s+tree|tree\s+diagram|glass\s+block|triangular\s+prism|refraction\s+through)\b/i.test(
      questionScope
    );

  // If the AI already generated a detailed problem-specific custom_primitives drawing for any specialized/chemistry/math visual, preserve it immediately
  if (hasRichAiCustomDiagram && isSpecializedCustomVisual) {
    return solution.diagram!;
  }

  let detectedDiagram: ScientificDiagramData | null = null;

  // 1. CIRCLE GEOMETRY (Chords, tangents, secants, cyclic quadrilaterals, circle theorems)
  const isCircleGeometry =
    (/\b(circle|circles)\b/i.test(questionScope) &&
      /\b(theorem|chord|chords|secant|secants|tangent\s+to\s+(?:the|a)\s+circle|tangents?\s+(?:from|at)|cyclic|inscribed|subtend|subtends|subtended|circumference|angle\s+at\s+(?:the\s+)?cent(?:er|re)|angle\s+in\s+a\s+semicircle|point\s+of\s+contact|alternate\s+segment|perpendicular\s+distance)\b/i.test(
        questionScope
      ) &&
      !/\b(x\^2\s*\+\s*y\^2|x²\s*\+\s*y²|equation\s+of\s+(?:the|a)\s+circle)\b/i.test(questionScope)) ||
    /\b(circle\s+theorems?|circle\s+geometry|cyclic\s+quadrilateral|tangent[\s-]secant)\b/i.test(questionScope);

  if (isCircleGeometry) {
    const givenAngleDeg = extractOptionalNumber(/\b([0-9]{1,3}(?:\.[0-9]+)?)\s*(?:°|deg|degrees?)\b/i) ?? undefined;

    const isChordPerpendicular =
      /\b(chord|chords)\b/i.test(questionScope) &&
      /\b(perpendicular|distance|bisect|bisects|cent(?:re|er)|length\s+of\s+(?:the\s+)?chord)\b/i.test(
        questionScope
      );
    const isAngleAtCenter =
      /\b(angle\s+at\s+(?:the\s+)?cent(?:er|re)|twice\s+the\s+angle|subtend(?:s|ed)?\s+(?:an\s+angle\s+)?at\s+(?:the\s+)?cent(?:er|re))\b/i.test(
        questionScope
      );
    const isSemicircle =
      /\b(angle\s+in\s+a\s+semicircle|subtended\s+by\s+(?:a|the)\s+diameter|diameter\s+subtends)\b/i.test(questionScope);
    const isCyclicQuad =
      /\b(cyclic\s+quadrilateral|four\s+(?:vertices|points)\s+on\s+(?:a|the)\s+circle|opposite\s+angles\s+(?:of\s+a\s+cyclic|sum\s+to\s+180))\b/i.test(
        questionScope
      );
    const isTwoTangents =
      /\b(two\s+tangents|tangents?\s+(?:are\s+)?drawn\s+from\s+(?:an\s+)?external\s+point|equal\s+tangents)\b/i.test(
        questionScope
      );

    if (isChordPerpendicular) {
      const r = extractNumber(/(?:radius(?:\s+of)?|r\s*=)\s*([0-9.]+)\s*(?:cm|m)?/i, 14);
      const chordL = extractNumber(
        /(?:chord(?:\s+[a-z]{1,2})?(?:\s+of|\s+is|\s+has\s+length)?|length(?:\s+of)?)\s*([0-9.]+)\s*(?:cm|m)?/i,
        20
      );
      const halfL = chordL / 2;
      const d = r > halfL ? Math.round(Math.sqrt(r * r - halfL * halfL) * 100) / 100 : 0;

      detectedDiagram = {
        id: `circle_chord_${Date.now()}`,
        type: 'circle_geometry',
        title: `Circle Chord & Perpendicular Distance (r = ${r} cm, AB = ${chordL} cm)`,
        topic: 'Circle Theorems & Chords',
        caption: `Perpendicular from centre O bisects chord AB at M. By Pythagoras: d = √(${r}² - ${halfL}²) = ${d} cm.`,
        data: {
          circle: {
            subtype: 'chord_distance',
            centerLabel: 'O',
            radius: r,
            chordDistance: {
              radius: r,
              chordLength: chordL,
              perpendicularDistance: d,
              chordLabel: 'AB',
              midpointLabel: 'M',
              centerLabel: 'O',
              unit: 'cm',
            },
            theoremsApplied: [
              `The perpendicular from the centre of a circle to a chord bisects the chord (AM = MB = ${halfL} cm).`,
              `Pythagorean theorem in △OMA: OA² = OM² + AM² ⇒ d = √(${r}² - ${halfL}²) = ${d} cm.`,
            ],
          },
        },
      };
    } else if (isAngleAtCenter) {
      detectedDiagram = {
        id: `circle_center_${Date.now()}`,
        type: 'circle_geometry',
        title: 'Angle at the Centre Theorem',
        topic: 'Circle Theorems',
        caption: 'The angle subtended at the centre O is twice the angle subtended at any point P on the circumference (∠AOB = 2·∠APB).',
        data: {
          circle: {
            subtype: 'angle_at_center',
            centerLabel: 'O',
            givenAngleDeg,
            theoremsApplied: ['Angle at the centre = 2 × Angle at the circumference (∠AOB = 2θ)'],
          },
        },
      };
    } else if (isSemicircle) {
      detectedDiagram = {
        id: `circle_semicircle_${Date.now()}`,
        type: 'circle_geometry',
        title: 'Angle in a Semicircle (Thales Theorem)',
        topic: 'Circle Theorems',
        caption: 'An angle subtended at the circumference by a diameter AB is always a right angle (∠ACB = 90°).',
        data: {
          circle: {
            subtype: 'semicircle_angle',
            centerLabel: 'O',
            givenAngleDeg,
            theoremsApplied: ['Angle in a semicircle = 90° (Diameter AB subtends 90° at C)'],
          },
        },
      };
    } else if (isCyclicQuad) {
      detectedDiagram = {
        id: `circle_cyclic_${Date.now()}`,
        type: 'circle_geometry',
        title: 'Cyclic Quadrilateral Theorem',
        topic: 'Circle Theorems',
        caption: 'Opposite angles of a cyclic quadrilateral ABCD inscribed in a circle are supplementary (∠A + ∠C = 180°, ∠B + ∠D = 180°).',
        data: {
          circle: {
            subtype: 'cyclic_quad',
            centerLabel: 'O',
            givenAngleDeg,
            theoremsApplied: ['Opposite angles of a cyclic quadrilateral sum to 180°'],
          },
        },
      };
    } else if (isTwoTangents) {
      detectedDiagram = {
        id: `circle_twotangents_${Date.now()}`,
        type: 'circle_geometry',
        title: 'Two Tangents from an External Point',
        topic: 'Circle Theorems',
        caption: 'Tangents PA and PB drawn from external point P to a circle are equal in length (PA = PB) and perpendicular to radii OA, OB.',
        data: {
          circle: {
            subtype: 'two_tangents',
            centerLabel: 'O',
            givenAngleDeg,
            theoremsApplied: ['PA = PB (Equal tangents from external point)', 'OA ⊥ PA and OB ⊥ PB (90°)'],
          },
        },
      };
    } else {
      detectedDiagram = {
        id: `circle_${Date.now()}`,
        type: 'circle_geometry',
        title: 'Circle Geometry & Tangent-Secant Theorem',
        topic: 'Circle Theorems',
        caption: 'Circle geometry illustrating tangent-secant relationship (AB² = AE · AC) and radius-tangent perpendicularity.',
        data: {
          circle: {
            subtype: 'tangent_secant',
            centerLabel: 'O',
            radius: 110,
            givenAngleDeg,
            tangents: [{ from: 'A', pointOfContact: 'B', to: 'F', label: 'AF (Tangent)' }],
            secants: [{ from: 'A', through: ['E', 'C'], label: 'AEC (Secant)' }],
            theoremsApplied: [
              'Tangent-Secant Theorem: AB² = AE · AC',
              'Radius is perpendicular to tangent at point of contact',
            ],
          },
        },
      };
    }
  }

  // 2. INCLINED PLANE & FORCES ON A RAMP
  if (
    !detectedDiagram &&
    /\b(inclined\s*plane|(?:rough|smooth|frictionless)\s+incline|incline\s+of\s+[0-9]|angle\s+of\s+inclination|inclined\s+at\s+[0-9]|on\s+(?:an?|the)\s+incline|on\s+(?:a|the)\s+ramp|(?:up|down)\s+(?:a|the)\s+(?:ramp|incline)|plane\s+inclined\s+at)\b/i.test(
      questionScope
    )
  ) {
    const angleDeg = extractNumber(/(?:inclined\s+at|incline\s+of|angle(?:\s+of\s+inclination)?(?:\s+is|\s+of|=)?)\s*([0-9.]+)\s*(?:deg|degrees?|°)?/i, 30);
    const g = /\bg\s*=\s*10(?:\.0+)?\b/i.test(valueScope) ? 10 : 9.8;
    const explicitWeightN = extractOptionalNumber(/\bweight(?:\s+of|\s*=|\s+is)?\s*([0-9.]+)\s*n\b/i);
    const massKg =
      extractOptionalNumber(/(?:mass(?:\s+of)?|block\s+of|body\s+of|box\s+of)\s*([0-9.]+)\s*kg\b/i) ??
      extractOptionalNumber(/\b([0-9.]+)\s*kg\b/i) ??
      (explicitWeightN !== null ? Math.round((explicitWeightN / g) * 100) / 100 : 5);
    const mu =
      /\bsmooth|frictionless\b/i.test(questionScope)
        ? 0
        : extractNumber(/(?:coefficient\s+of\s+(?:static\s+|kinetic\s+)?friction|μ|mu)\s*(?:is|=|of)?\s*([0-9.]+)/i, 0.25);

    const rad = (angleDeg * Math.PI) / 180;
    const weightN = explicitWeightN ?? Math.round(massKg * g * 10) / 10;
    const normalForceN = Math.round(weightN * Math.cos(rad) * 10) / 10;
    const mgCosN = normalForceN;
    const mgSinN = Math.round(weightN * Math.sin(rad) * 10) / 10;
    const frictionN = Math.round(mu * normalForceN * 10) / 10;
    const appliedForceN = extractOptionalNumber(/(?:applied\s+force|pull(?:ed|ing)?\s+(?:up|with)|push(?:ed|ing)?\s+(?:up|with)|tension|force\s+of)\s*([0-9.]+)\s*n\b/i) ?? undefined;
    const motionDirection = /\b(pull(?:ed|ing)?\s+up|push(?:ed|ing)?\s+up|sliding\s+up|moving\s+up|up\s+(?:the\s+)?(?:incline|ramp|plane))\b/i.test(questionScope)
      ? 'up'
      : 'down';

    detectedDiagram = {
      id: `incline_${Date.now()}`,
      type: 'inclined_plane',
      title: `Forces on Inclined Plane (${angleDeg}°)`,
      topic: "Newton's Laws & Inclined Plane",
      caption: `Free-body resolution on ${angleDeg}° incline: W = ${weightN} N, Normal R = ${normalForceN} N, mg sin θ = ${mgSinN} N${mu > 0 ? `, Friction f = ${frictionN} N` : ' (Smooth plane)'}.`,
      data: {
        inclinedPlane: {
          angleDeg,
          massKg,
          weightN,
          normalForceN,
          mgSinN,
          mgCosN,
          frictionN,
          appliedForceN,
          coefficientOfFriction: mu,
          motionDirection,
          showComponents: true,
        },
      },
    };
  }

  // 3. OPTICS & RAY DIAGRAMS
  if (
    !detectedDiagram &&
    /\b(concave\s+mirror|convex\s+mirror|spherical\s+mirror|converging\s+lens|diverging\s+lens|convex\s+lens|concave\s+lens|focal\s+length|ray\s+diagram|principal\s+focus|cent(?:er|re)\s+of\s+curvature|lens\s+formula|mirror\s+formula|magnification\s+of\s+(?:the\s+)?(?:lens|mirror))\b/i.test(
      questionScope
    )
  ) {
    const isLens = /\b(lens|converging\s+lens|diverging\s+lens)\b/i.test(questionScope);
    const isConvex = /\b(convex|converging)\b/i.test(questionScope);
    const f = extractNumber(/focal\s+length(?:\s+of|\s+is|=)?\s*([0-9.]+)\s*(?:cm|m|mm)?/i, 15);
    const u = extractNumber(/object(?:\s+distance|\s+placed\s+at|\s+is\s+at)?\s*(?:=)?\s*([0-9.]+)\s*(?:cm|m|mm)?/i, 25);
    const ho = extractNumber(/(?:height\s+of\s+object|object\s+of\s+height)\s*([0-9.]+)\s*(?:cm|m|mm)?/i, 5);

    let opticType: 'concave_mirror' | 'convex_mirror' | 'convex_lens' | 'concave_lens' = 'concave_mirror';
    if (isLens) {
      opticType = isConvex ? 'convex_lens' : 'concave_lens';
    } else {
      opticType = isConvex ? 'convex_mirror' : 'concave_mirror';
    }

    const isDiverging = opticType === 'convex_mirror' || opticType === 'concave_lens';
    const signedF = isDiverging ? -Math.abs(f) : Math.abs(f);
    // Cartesian / Gaussian focal computation for magnitude of |v|
    const vAbs = isDiverging
      ? Math.round(((Math.abs(f) * u) / (u + Math.abs(f))) * 10) / 10
      : u !== Math.abs(f)
      ? Math.round(Math.abs((signedF * u) / (u - Math.abs(f))) * 10) / 10
      : 999;
    const isVirtual = isDiverging || u < Math.abs(f);

    detectedDiagram = {
      id: `optics_${Date.now()}`,
      type: 'optics_ray',
      title: `${opticType.replace('_', ' ').toUpperCase()} Ray Diagram`,
      topic: 'Geometric Optics',
      caption: `${opticType.replace('_', ' ')} ray diagram: f = ${Math.abs(f)} cm, u = ${u} cm, |v| = ${vAbs} cm (${isVirtual ? 'Virtual & Upright' : 'Real & Inverted'}).`,
      data: {
        optics: {
          opticType,
          focalLengthCm: Math.abs(f),
          objectDistanceCm: u,
          objectHeightCm: ho,
          imageDistanceCm: vAbs,
          imageNature: isVirtual ? 'Virtual & Upright' : 'Real & Inverted',
          showRays: true,
        },
      },
    };
  }

  // 4a. ANGLE OF ELEVATION & DEPRESSION (Right-triangle line of sight, cliff, tower, building, ladder)
  if (
    !detectedDiagram &&
    /\b(angle\s+of\s+(?:elevation|depression)|top\s+of\s+(?:a|the)\s+(?:tower|cliff|building|pole|tree|mast|lighthouse).*\b(?:angle|degrees?|°)|shadow\s+of\s+(?:a|the)\s+(?:tower|pole|tree|building)|ladder\s+leaning)\b/i.test(
      questionScope
    )
  ) {
    const isDepression = /\bdepression\b/i.test(questionScope);
    const angleDeg =
      extractOptionalNumber(/(?:angle(?:\s+of\s+(?:elevation|depression))?[^.?!]{0,40}?)\b([0-9.]+)\s*(?:deg|degrees?|°)/i) ??
      extractNumber(/\b([0-9.]+)\s*(?:deg|degrees?|°)\b/i, 35);
    const heightVal = extractOptionalNumber(/(?:height(?:\s+of)?|tower(?:\s+is|\s+of)?|cliff(?:\s+is|\s+of)?|building(?:\s+is|\s+of)?|tree(?:\s+is|\s+of)?)\s*([0-9.]+)\s*(?:m|cm|ft)?\b/i);
    const horizVal = extractOptionalNumber(/(?:distance(?:\s+of)?|shadow(?:\s+of)?|foot\s+of\s+the\s+(?:tower|cliff|building|ladder|wall)\s+(?:is|at)|point\s+)\s*([0-9.]+)\s*(?:m|cm|ft)?\b/i);
    const slantVal = extractOptionalNumber(/(?:ladder(?:\s+of|\s+is)?|string(?:\s+of|\s+is)?|line\s+of\s+sight)\s*([0-9.]+)\s*(?:m|cm|ft)?\b/i);

    detectedDiagram = {
      id: `elev_${Date.now()}`,
      type: 'elevation_depression',
      title: `Angle of ${isDepression ? 'Depression' : 'Elevation'} (${angleDeg}°)`,
      topic: 'Trigonometry & Heights',
      caption: `${isDepression ? 'Line of sight drops θ below horizontal eye-level' : 'Line of sight rises θ above horizontal'}: θ = ${angleDeg}°.`,
      data: {
        elevationDepression: {
          mode: isDepression ? 'depression' : 'elevation',
          angleDeg,
          heightLabel: heightVal !== null ? `${heightVal} m` : 'h',
          horizontalLabel: horizVal !== null ? `${horizVal} m` : 'd',
          slantLabel: slantVal !== null ? `${slantVal} m` : undefined,
        },
      },
    };
  }

  // 4b. BEARINGS & NAVIGATION (True North 3-figure compass bearings)
  if (
    !detectedDiagram &&
    /\b(true\s+bearing|compass\s+bearing|back\s+bearing|three-figure\s+bearing|3-figure\s+bearing|bearing\s+of\s+[a-z0-9]|degrees?\s+(?:clockwise\s+)?from\s+(?:true\s+)?north|due\s+(?:north|south)\b.*\bdue\s+(?:east|west))\b/i.test(
      questionScope
    ) &&
    !/\bball\s+bearing\b/i.test(questionScope)
  ) {
    const bearingDeg = extractNumber(/(?:bearing(?:\s+of)?|from\s+north(?:\s+of)?)\s*([0-9]{1,3})/i, 60);
    const distanceKm = extractNumber(/(?:distance(?:\s+of)?|sails?|travels?|walks?|flies?)\s*([0-9.]+)\s*(?:km|m|miles)/i, 120);

    detectedDiagram = {
      id: `bearing_${Date.now()}`,
      type: 'bearing_trig',
      title: `Bearing & Navigation (${String(bearingDeg).padStart(3, '0')}°)`,
      topic: 'Trigonometry & Bearings',
      caption: `3-figure bearing of ${String(bearingDeg).padStart(3, '0')}° measured clockwise from True North.`,
      data: {
        bearing: {
          originLabel: 'A',
          destinationLabel: 'B',
          bearingDeg,
          distanceKm,
        },
      },
    };
  }

  // 5. TRIANGLES & GEOMETRIC TRIGONOMETRY (Right, Equilateral, Isosceles, Oblique / Sine & Cosine Rule)
  if (
    !detectedDiagram &&
    /\b(right-angled\s+triangle|right\s+triangle|hypotenuse|soh\s*cah\s*toa|pythagoras(?:'s)?\s+theorem|pythagorean\s+theorem|sine\s+rule|cosine\s+rule|law\s+of\s+sines|law\s+of\s+cosines|(?:sides?|angles?|area)\s+of\s+(?:a|an|the)\s+triangle|isosceles\s+triangle|equilateral\s+triangle|triangle\s+abc)\b/i.test(
      questionScope
    ) &&
    !/\b(circle|sphere|inclined\s*plane|cone|cylinder|prism|pyramid|frustum)\b/i.test(questionScope)
  ) {
    const isEquilateral = /\bequilateral\b/i.test(questionScope);
    const isIsosceles = /\bisosceles\b/i.test(questionScope);
    const isOblique =
      !isEquilateral &&
      !isIsosceles &&
      /\b(sine\s+rule|cosine\s+rule|law\s+of\s+sines|law\s+of\s+cosines|obtuse|non-right)\b/i.test(questionScope);
    const triangleKind = isEquilateral ? 'equilateral' : isIsosceles ? 'isosceles' : isOblique ? 'oblique' : 'right';

    const opp = extractOptionalNumber(/\bopposite\s*(?:side)?\s*(?:is|=|of)?\s*([0-9.]+)\s*(?:cm|m)?\b/i);
    const adj = extractOptionalNumber(/\b(?:adjacent|base)\s*(?:side)?\s*(?:is|=|of)?\s*([0-9.]+)\s*(?:cm|m)?\b/i);
    const hyp = extractOptionalNumber(/\bhypotenuse\s*(?:is|=|of)?\s*([0-9.]+)\s*(?:cm|m)?\b/i);
    const sideA = extractOptionalNumber(/\bside\s+a\s*=\s*([0-9.]+)/i) ?? extractOptionalNumber(/\ba\s*=\s*([0-9.]+)\s*(?:cm|m)\b/i);
    const sideB = extractOptionalNumber(/\bside\s+b\s*=\s*([0-9.]+)/i) ?? extractOptionalNumber(/\bb\s*=\s*([0-9.]+)\s*(?:cm|m)\b/i);
    const sideC = extractOptionalNumber(/\bside\s+c\s*=\s*([0-9.]+)/i) ?? extractOptionalNumber(/\bc\s*=\s*([0-9.]+)\s*(?:cm|m)\b/i);
    const angleVal = extractOptionalNumber(/\b([0-9]{1,3}(?:\.[0-9]+)?)\s*(?:°|deg|degrees?)\b/i) ?? undefined;

    detectedDiagram = {
      id: `trig_${Date.now()}`,
      type: 'triangle_trig',
      title:
        triangleKind === 'right'
          ? 'Right-Angled Triangle Trigonometry'
          : triangleKind === 'equilateral'
          ? 'Equilateral Triangle'
          : triangleKind === 'isosceles'
          ? 'Isosceles Triangle'
          : 'Triangle Trigonometry (Sine / Cosine Rule)',
      topic: 'Trigonometry & Geometry',
      caption:
        triangleKind === 'right'
          ? 'Right triangle: sin θ = Opp/Hyp, cos θ = Adj/Hyp, tan θ = Opp/Adj.'
          : triangleKind === 'oblique'
          ? 'Oblique triangle △ABC: a/sin A = b/sin B = c/sin C; c² = a² + b² - 2ab cos C.'
          : `${triangleKind.charAt(0).toUpperCase() + triangleKind.slice(1)} triangle geometry diagram.`,
      data: {
        triangle: {
          vertices: ['A', 'B', 'C'],
          triangleKind,
          isRightAngled: triangleKind === 'right',
          rightAngleVertex: triangleKind === 'right' ? 'A' : undefined,
          angleValue: angleVal,
          opposite: opp !== null ? `${opp}` : undefined,
          adjacent: adj !== null ? `${adj}` : undefined,
          hypotenuse: hyp !== null ? `${hyp}` : undefined,
          sides: {
            bc: sideA !== null ? `${sideA}` : undefined,
            ca: sideB !== null ? `${sideB}` : undefined,
            ab: sideC !== null ? `${sideC}` : undefined,
          },
        },
      },
    };
  }

  // 6. ELECTRIC CIRCUITS
  if (
    !detectedDiagram &&
    /\b(electric(?:al)?\s+circuit|ohm'?s\s+law|resistors?\s+(?:of\s+[0-9.]+\s*(?:ohm|ohms|Ω)|in\s+(?:series|parallel))|(?:connected|arranged|wired)\s+in\s+(?:series|parallel)|(?:series|parallel)\s+circuit|cell\s+of\s+emf|internal\s+resistance|ammeter|voltmeter|potential\s+difference\s+(?:across|of).*(?:resistor|ohm|Ω))\b/i.test(
      questionScope
    ) &&
    !/\b(air\s+resistance|taylor\s+series|maclaurin|fourier|parallel\s+lines)\b/i.test(questionScope)
  ) {
    const vOpt = extractOptionalNumber(/(?:emf(?:\s+of)?|voltage(?:\s+of)?|pd(?:\s+of)?|potential\s+difference(?:\s+of)?|battery(?:\s+of)?)\s*([0-9.]+)\s*v\b/i)
      ?? extractOptionalNumber(/\b([0-9.]+)\s*v(?:\s+(?:cell|battery|supply|source))\b/i);
    const ohmMatches = [...valueScope.matchAll(/([0-9.]+)\s*(?:ohm|ohms|Ω)\b/gi)]
      .map((m) => parseFloat(m[1]))
      .filter((n) => Number.isFinite(n) && n > 0);
    const iOpt = extractOptionalNumber(/(?:current(?:\s+of)?)\s*([0-9.]+)\s*a\b/i)
      ?? extractOptionalNumber(/\b([0-9.]+)\s*a(?:mp(?:ere)?s?)?\s*(?:current|flows)\b/i);

    const circuitType: 'series' | 'parallel' | 'simple' = /\bparallel\b/i.test(questionScope)
      ? 'parallel'
      : /\bseries\b/i.test(questionScope) || ohmMatches.length >= 2
      ? 'series'
      : 'simple';

    let resistors = ohmMatches.slice(0, 3);
    let r = resistors[0] ?? 4;
    if (resistors.length >= 2) {
      r =
        circuitType === 'parallel'
          ? Math.round((1 / resistors.reduce((acc, rv) => acc + 1 / rv, 0)) * 100) / 100
          : Math.round(resistors.reduce((acc, rv) => acc + rv, 0) * 100) / 100;
    }

    let v = vOpt ?? 12;
    let currentA = iOpt ?? Math.round((v / (r || 1)) * 100) / 100;
    if (vOpt !== null && iOpt !== null && ohmMatches.length === 0 && iOpt > 0) {
      r = Math.round((vOpt / iOpt) * 100) / 100;
      resistors = [r];
    } else if (iOpt !== null && ohmMatches.length > 0 && vOpt === null) {
      v = Math.round(iOpt * r * 100) / 100;
    }

    detectedDiagram = {
      id: `circuit_${Date.now()}`,
      type: 'circuit',
      title: `DC Electric Circuit (${circuitType.toUpperCase()})`,
      topic: 'Current Electricity',
      caption: `Ohm's Law: V = IR. Source: ${v} V, Equivalent Resistance: ${r} Ω, Current: ${currentA} A.`,
      data: {
        circuit: {
          voltageV: v,
          totalResistanceOhm: r,
          resistors: resistors.length > 0 ? resistors : [r],
          currentA,
          circuitType,
          components: [
            { id: 'cell1', type: 'cell', label: `${v}V Cell`, position: 'left' },
            { id: 'r1', type: 'resistor', label: `${r}Ω Resistor`, position: 'right' },
            { id: 'a1', type: 'ammeter', label: 'Ammeter', position: 'bottom' },
            { id: 'sw1', type: 'switch', label: 'Switch', position: 'top' },
          ],
        },
      },
    };
  }

  // 7. MECHANICAL WAVES
  if (
    !detectedDiagram &&
    /\b(transverse\s+wave|longitudinal\s+wave|progressive\s+wave|standing\s+wave|crest\s+and\s+trough|wave\s+diagram|wave\s+profile|sinusoidal\s+wave)\b/i.test(
      questionScope
    )
  ) {
    const amp = extractNumber(/amplitude(?:\s+of|\s+is|=)?\s*([0-9.]+)\s*(?:m|cm)/i, 2);
    const wavelength = extractNumber(/wavelength(?:\s+of|\s+is|=)?\s*([0-9.]+)\s*(?:m|cm)/i, 4);

    detectedDiagram = {
      id: `wave_${Date.now()}`,
      type: 'wave',
      title: 'Transverse Wave Diagram',
      topic: 'Waves & Oscillations',
      caption: `Wave anatomy: Amplitude A = ${amp} m, Wavelength λ = ${wavelength} m (v = fλ).`,
      data: {
        wave: {
          waveType: 'transverse',
          amplitude: amp,
          wavelength,
          crestLabel: 'Crest',
          troughLabel: 'Trough',
          wavelengthLabel: `λ = ${wavelength} m`,
          amplitudeLabel: `A = ${amp} m`,
        },
      },
    };
  }

  // 8. MOMENTS & LEVERS
  if (
    !detectedDiagram &&
    /\b(principle\s+of\s+moments|moment\s+of\s+(?:a\s+)?force|clockwise\s+moments?|anticlockwise\s+moments?|counter-clockwise\s+moments?|fulcrum|knife\s+edge|uniform\s+(?:metre|meter)\s*rule|seesaw|balanced\s+horizontally|lever\s+arm)\b/i.test(
      questionScope
    )
  ) {
    const forceMatches = [...valueScope.matchAll(/([0-9.]+)\s*n\b/gi)].map((m) => parseFloat(m[1]));
    const distMatches = [...valueScope.matchAll(/([0-9.]+)\s*(?:m|cm)\b/gi)].map((m) => parseFloat(m[1]));
    const f1 = forceMatches[0] || 30;
    const f2 = forceMatches[1] || 15;
    const d1 = distMatches[0] || 0.6;
    const d2 = distMatches[1] || (f2 > 0 ? Math.round(((f1 * d1) / f2) * 100) / 100 : 1.2);

    detectedDiagram = {
      id: `lever_${Date.now()}`,
      type: 'moments_lever',
      title: 'Principle of Moments & Lever',
      topic: 'Rotational Equilibrium',
      caption: `Sum of clockwise moments = Sum of anticlockwise moments about the fulcrum (F₁·d₁ = F₂·d₂).`,
      data: {
        lever: {
          lengthM: Math.max(d1 + d2, 2.0),
          pivotPosM: d1,
          leftLoads: [{ forceN: f1, distanceM: d1, label: `${f1} N` }],
          rightLoads: [{ forceN: f2, distanceM: d2, label: `${f2} N` }],
          isEquilibrium: true,
        },
      },
    };
  }

  // 9. VECTORS & PARALLELOGRAM OF FORCES
  if (
    !detectedDiagram &&
    /\b(parallelogram\s+of\s+forces|triangle\s+of\s+forces|resultant\s+(?:of\s+two\s+forces|force)|two\s+forces\s+(?:of|acting)|forces?\s+of\s+[0-9.]+\s*n\s+and\s+[0-9.]+\s*n|acting\s+at\s+(?:an\s+angle\s+of|right\s+angles)|concurrent\s+forces|equilibrant)\b/i.test(
      questionScope
    ) &&
    !/\b(dot\s+product|cross\s+product|unit\s+vector|eigenvector|kinematics)\b/i.test(questionScope)
  ) {
    const forceVals = [...valueScope.matchAll(/([0-9.]+)\s*n\b/gi)].map((m) => parseFloat(m[1]));
    const magA = forceVals[0] || 20;
    const magB = forceVals[1] || 15;
    const angleBetween = /\bright\s+angles?|perpendicular\b/i.test(questionScope)
      ? 90
      : extractNumber(/(?:at\s+an\s+angle\s+of|angle\s+between(?:\s+them)?(?:\s+is|\s+of)?)\s*([0-9.]+)\s*(?:deg|degrees?|°)?/i, 60);

    const rad = (angleBetween * Math.PI) / 180;
    const resultantMag = Math.round(Math.sqrt(magA * magA + magB * magB + 2 * magA * magB * Math.cos(rad)) * 100) / 100;

    detectedDiagram = {
      id: `vectors_${Date.now()}`,
      type: 'vectors',
      title: `Parallelogram of Forces (θ = ${angleBetween}°)`,
      topic: 'Vectors & Equilibrium',
      caption: `Resultant R = √(${magA}² + ${magB}² + 2·${magA}·${magB}·cos(${angleBetween}°)) = ${resultantMag} N.`,
      data: {
        vectors: {
          vectorA: { name: 'F₁', magnitude: magA, angleDeg: 0 },
          vectorB: { name: 'F₂', magnitude: magB, angleDeg: angleBetween },
          resultant: { name: 'R', magnitude: resultantMag, angleDeg: angleBetween / 2 },
          angleBetweenDeg: angleBetween,
        },
      },
    };
  }

  // 10. FORCES & FREE BODY DIAGRAM (FBD)
  const isForceDiagramQuestion =
    /\b(free[\s-]body|fbd|normal\s+(?:reaction|force)|forces?\s+acting\s+on|equilibrium\s+of\s+forces|tension\s+in\s+(?:the\s+|a\s+)?(?:string|rope|cable|wire|cord)|frictional\s+force|coefficient\s+of\s+(?:static\s+|kinetic\s+|sliding\s+)?friction|applied\s+force|horizontal\s+force|net\s+force|upward\s+force|downward\s+force|pull(?:ed|ing|s)?\s+(?:across|along|with|by)\s+(?:a\s+)?(?:rough|smooth|horizontal|floor|surface|force)|push(?:ed|ing|es)?\s+(?:across|along|with|by)\s+(?:a\s+)?(?:rough|smooth|horizontal|floor|surface|force)|newton(?:'s)?\s+second\s+law)\b/i.test(
      questionScope
    ) ||
    (/\bforce\b/i.test(questionScope) &&
      /\b(mass|kg|block|box|crate|body|object|elevator|lift|pulley|friction|tension|normal|acceleration|m\/s|accelerate)\b/i.test(
        questionScope
      ));

  if (
    !detectedDiagram &&
    isForceDiagramQuestion &&
    !isSpecializedCustomVisual &&
    !/\b(chemistry|stoichiometry|molar|enthalpy)\b/i.test(questionScope)
  ) {
    const g = /\bg\s*=\s*10(?:\.0+)?\b/i.test(valueScope) ? 10 : 9.8;
    const massKg =
      extractOptionalNumber(/(?:mass(?:\s+of)?|block\s+of|box\s+of|crate\s+of|body\s+of)\s*([0-9.]+)\s*kg\b/i) ??
      extractOptionalNumber(/\b([0-9.]+)\s*kg\b/i);

    const appliedForce =
      extractOptionalNumber(/(?:applied\s+force|horizontal\s+force|pulls?(?:\s+with)?|push(?:es|ed)?(?:\s+with)?|force\s+of)\s*(?:=|:)?\s*([0-9.]+)\s*n\b/i) ??
      extractOptionalNumber(/\b([0-9.]+)\s*n\s*(?:force|horizontal|pull|push)\b/i);

    const tensionForce = extractOptionalNumber(/\btension(?:\s+in\s+(?:the\s+)?(?:string|rope|cable|wire))?(?:\s+of|\s+is|=)?\s*([0-9.]+)\s*n\b/i);
    const mu = extractOptionalNumber(/(?:coefficient\s+of\s+(?:static\s+|kinetic\s+)?friction|μ|mu)\s*(?:is|=|of)?\s*([0-9.]+)/i);
    const explicitFriction = extractOptionalNumber(/\b(?:frictional?\s+force|friction|resistive\s+force|resistance)\s*(?:of|is|=)?\s*([0-9.]+)\s*n\b/i);

    const weightN = massKg !== null ? Math.round(massKg * g * 10) / 10 : null;
    const frictionN = explicitFriction ?? (mu !== null && weightN !== null ? Math.round(mu * weightN * 10) / 10 : null);
    const isVerticalSuspension =
      /\b(hangs?|suspended|rope|string|cable|elevator|lift)\b/i.test(questionScope) &&
      appliedForce === null &&
      frictionN === null;

    const forces: NonNullable<ScientificDiagramData['data']['freeBody']>['forces'] = [];

    if (isVerticalSuspension) {
      const tVal = tensionForce ?? weightN;
      forces.push({
        name: 'Tension (T)',
        value: tVal !== null ? `${tVal} N` : undefined,
        directionDeg: 90,
        color: '#22C55E',
      });
      forces.push({
        name: 'Weight (W)',
        value: weightN !== null ? `${weightN} N` : undefined,
        directionDeg: 270,
        color: '#EF4444',
      });
    } else {
      if (weightN !== null || /\b(normal|weight|rough|friction|floor|table|surface)\b/i.test(questionScope)) {
        forces.push({
          name: 'Normal (N)',
          value: weightN !== null ? `${weightN} N` : undefined,
          directionDeg: 90,
          color: '#22C55E',
        });
        forces.push({
          name: 'Weight (mg)',
          value: weightN !== null ? `${weightN} N` : undefined,
          directionDeg: 270,
          color: '#EF4444',
        });
      }

      const driveForce = appliedForce ?? tensionForce;
      if (driveForce !== null || /\b(force|pull|push|applied|net\s+force|accelerate)\b/i.test(questionScope)) {
        forces.push({
          name: tensionForce !== null && appliedForce === null ? 'Tension (T)' : 'Applied (F)',
          value: driveForce !== null ? `${driveForce} N` : undefined,
          directionDeg: 0,
          color: '#38BDF8',
        });
      }

      if (frictionN !== null || /\b(friction|rough|resistive|mu|μ)\b/i.test(questionScope)) {
        forces.push({
          name: 'Friction (f)',
          value: frictionN !== null ? `${frictionN} N` : undefined,
          directionDeg: 180,
          color: '#F59E0B',
        });
      }
    }

    if (forces.length > 0) {
      detectedDiagram = {
        id: `fbd_${Date.now()}`,
        type: 'free_body_diagram',
        title: `Free Body Diagram${massKg !== null ? ` (m = ${massKg} kg)` : ''}`,
        topic: "Newton's Laws & Forces",
        caption: `Force vector diagram acting on ${massKg !== null ? `${massKg} kg body` : 'the body'}: ${forces
          .map((f) => `${f.name}${f.value ? ` = ${f.value}` : ''}`)
          .join(', ')}.`,
        data: {
          freeBody: {
            bodyLabel: massKg !== null ? `${massKg} kg` : 'm',
            massKg: massKg ?? undefined,
            forces,
          },
        },
      };
    }
  }

  // 11. VALIDATED AI CUSTOM VECTOR PRIMITIVES (always prefer accurate AI problem-specific drawing before fallback generators!)
  if (isValidCustomPrimitivesDiagram(solution.diagram)) {
    // Only let our deterministic domain engine override if we matched a specific specialized engine AND AI didn't already draw a rich custom diagram
    if (!detectedDiagram || hasRichAiCustomDiagram) {
      return solution.diagram!;
    }
  }

  // 12. PARAMETRIC MENSURATION / PENDULUM / PULLEY / VENN GENERATORS (when AI didn't supply custom_primitives)
  if (!detectedDiagram) {
    // 12a. Right Circular Cone
    if (/\b(?:right\s+circular\s+)?cone\b/i.test(questionScope) && !/\bfrustum\b/i.test(questionScope)) {
      const r = extractOptionalNumber(/(?:base\s+radius|radius(?:\s+of)?|r\s*=)\s*([0-9.]+)\s*(?:cm|m)?/i);
      const h = extractOptionalNumber(/(?:vertical\s+height|height(?:\s+of)?|h\s*=)\s*([0-9.]+)\s*(?:cm|m)?/i);
      const l = extractOptionalNumber(/(?:slant\s+height(?:\s+of)?|l\s*=)\s*([0-9.]+)\s*(?:cm|m)?/i) ??
        (r !== null && h !== null ? Math.round(Math.sqrt(r * r + h * h) * 100) / 100 : null);
      const elements: CustomDiagramPrimitive[] = [
        { kind: 'polygon', points: '300,60 190,285 410,285', fill: '#38BDF8', fillOpacity: 0.14, stroke: '#38BDF8', strokeWidth: 2.5 },
        { kind: 'ellipse', cx: 300, cy: 285, rx: 110, ry: 28, fill: '#0F172A', fillOpacity: 0.45, stroke: '#38BDF8', strokeWidth: 2.4 },
        { kind: 'line', x1: 300, y1: 60, x2: 300, y2: 285, color: '#22C55E', strokeWidth: 2.2, dashed: true },
        { kind: 'line', x1: 300, y1: 285, x2: 410, y2: 285, color: '#F59E0B', strokeWidth: 2.5 },
        { kind: 'path', d: 'M 300 271 L 314 271 L 314 285', stroke: '#22C55E', strokeWidth: 1.8 },
        { kind: 'circle', cx: 300, cy: 60, r: 4, fill: '#38BDF8', fillOpacity: 1, stroke: '#FFFFFF', strokeWidth: 1.5 },
        { kind: 'circle', cx: 300, cy: 285, r: 4, fill: '#22C55E', fillOpacity: 1, stroke: '#FFFFFF', strokeWidth: 1.5 },
        { kind: 'text', x: 300, y: 44, text: 'Apex (V)', color: '#E2E8F0', fontSize: 13 },
        { kind: 'text', x: 266, y: 185, text: h !== null ? `h = ${h}` : 'h (height)', color: '#22C55E', fontSize: 13 },
        { kind: 'text', x: 356, y: 307, text: r !== null ? `r = ${r}` : 'r (radius)', color: '#F59E0B', fontSize: 13 },
        { kind: 'text', x: 378, y: 165, text: l !== null ? `l = ${l}` : 'l (slant)', color: '#38BDF8', fontSize: 13 },
        { kind: 'text', x: 300, y: 352, text: 'l² = r² + h²   |   V = ⅓πr²h   |   CSA = πrl', color: '#94A3B8', fontSize: 12 },
      ];
      return {
        id: `cone_${Date.now()}`,
        type: 'custom_primitives',
        title: 'Right Circular Cone Geometry',
        topic: 'Mensuration & 3D Geometry',
        caption: `Right circular cone showing vertical height h, base radius r, and slant height l = √(r² + h²).`,
        data: { customPrimitives: { viewBoxWidth: 600, viewBoxHeight: 380, elements } },
      };
    }

    // 12b. Right Circular Cylinder
    if (/\bcylinder\b/i.test(questionScope)) {
      const r = extractOptionalNumber(/(?:radius(?:\s+of)?|r\s*=)\s*([0-9.]+)\s*(?:cm|m)?/i);
      const h = extractOptionalNumber(/(?:height(?:\s+of)?|length(?:\s+of)?|h\s*=)\s*([0-9.]+)\s*(?:cm|m)?/i);
      const elements: CustomDiagramPrimitive[] = [
        { kind: 'rect', x: 205, y: 95, width: 190, height: 190, rx: 0, fill: '#38BDF8', fillOpacity: 0.14, stroke: '#38BDF8', strokeWidth: 2 },
        { kind: 'ellipse', cx: 300, cy: 95, rx: 95, ry: 26, fill: '#1E3A5F', fillOpacity: 0.5, stroke: '#38BDF8', strokeWidth: 2.5 },
        { kind: 'ellipse', cx: 300, cy: 285, rx: 95, ry: 26, fill: '#0F172A', fillOpacity: 0.55, stroke: '#38BDF8', strokeWidth: 2.5 },
        { kind: 'line', x1: 300, y1: 95, x2: 395, y2: 95, color: '#F59E0B', strokeWidth: 2.5 },
        { kind: 'line', x1: 425, y1: 95, x2: 425, y2: 285, color: '#22C55E', strokeWidth: 2.2, arrowEnd: true, arrowStart: true },
        { kind: 'circle', cx: 300, cy: 95, r: 4, fill: '#F59E0B', fillOpacity: 1, stroke: '#FFFFFF', strokeWidth: 1.5 },
        { kind: 'text', x: 348, y: 80, text: r !== null ? `r = ${r}` : 'r (radius)', color: '#F59E0B', fontSize: 13 },
        { kind: 'text', x: 470, y: 195, text: h !== null ? `h = ${h}` : 'h (height)', color: '#22C55E', fontSize: 13 },
        { kind: 'text', x: 300, y: 350, text: 'V = πr²h   |   CSA = 2πrh   |   TSA = 2πr(r + h)', color: '#94A3B8', fontSize: 12 },
      ];
      return {
        id: `cylinder_${Date.now()}`,
        type: 'custom_primitives',
        title: 'Right Circular Cylinder Geometry',
        topic: 'Mensuration & 3D Geometry',
        caption: 'Cylinder showing cross-sectional radius r and perpendicular height h.',
        data: { customPrimitives: { viewBoxWidth: 600, viewBoxHeight: 380, elements } },
      };
    }

    // 12c. Sphere / Hemisphere
    if (/\b(?:sphere|hemisphere)\b/i.test(questionScope) && !/\b(?:earth|planet|atmosphere)\b/i.test(questionScope)) {
      const isHemi = /\bhemisphere\b/i.test(questionScope);
      const r = extractOptionalNumber(/(?:radius(?:\s+of)?|r\s*=)\s*([0-9.]+)\s*(?:cm|m)?/i);
      const elements: CustomDiagramPrimitive[] = isHemi
        ? [
            { kind: 'arc', cx: 300, cy: 235, r: 120, startAngleDeg: 180, endAngleDeg: 360, sector: true, fill: '#38BDF8', fillOpacity: 0.16, stroke: '#38BDF8', strokeWidth: 2.5 },
            { kind: 'ellipse', cx: 300, cy: 235, rx: 120, ry: 30, fill: '#1E3A5F', fillOpacity: 0.45, stroke: '#38BDF8', strokeWidth: 2.3 },
            { kind: 'line', x1: 300, y1: 235, x2: 420, y2: 235, color: '#F59E0B', strokeWidth: 2.5 },
            { kind: 'circle', cx: 300, cy: 235, r: 4, fill: '#F59E0B', fillOpacity: 1, stroke: '#FFFFFF', strokeWidth: 1.5 },
            { kind: 'text', x: 360, y: 220, text: r !== null ? `r = ${r}` : 'r (radius)', color: '#F59E0B', fontSize: 13 },
            { kind: 'text', x: 300, y: 332, text: 'V = ⅔πr³   |   Curved SA = 2πr²   |   Total SA = 3πr²', color: '#94A3B8', fontSize: 12 },
          ]
        : [
            { kind: 'circle', cx: 300, cy: 180, r: 112, fill: '#38BDF8', fillOpacity: 0.15, stroke: '#38BDF8', strokeWidth: 2.5 },
            { kind: 'ellipse', cx: 300, cy: 180, rx: 112, ry: 28, fill: 'none', stroke: '#38BDF8', strokeWidth: 1.6, dashed: true },
            { kind: 'line', x1: 300, y1: 180, x2: 412, y2: 180, color: '#F59E0B', strokeWidth: 2.6, arrowEnd: true },
            { kind: 'circle', cx: 300, cy: 180, r: 4.5, fill: '#F59E0B', fillOpacity: 1, stroke: '#FFFFFF', strokeWidth: 1.5 },
            { kind: 'text', x: 286, y: 174, text: 'O', color: '#E2E8F0', fontSize: 13 },
            { kind: 'text', x: 356, y: 165, text: r !== null ? `r = ${r}` : 'r (radius)', color: '#F59E0B', fontSize: 13 },
            { kind: 'text', x: 300, y: 342, text: 'Volume V = (4/3)πr³   |   Surface Area A = 4πr²', color: '#94A3B8', fontSize: 12 },
          ];
      return {
        id: `sphere_${Date.now()}`,
        type: 'custom_primitives',
        title: isHemi ? 'Hemisphere Geometry' : 'Sphere Geometry',
        topic: 'Mensuration & 3D Geometry',
        caption: `${isHemi ? 'Hemisphere' : 'Sphere'} of radius ${r ?? 'r'}.`,
        data: { customPrimitives: { viewBoxWidth: 600, viewBoxHeight: 380, elements } },
      };
    }

    // 12d. Simple Pendulum
    if (/\b(?:simple\s+)?pendulum\b/i.test(questionScope)) {
      const len = extractOptionalNumber(/(?:length(?:\s+of)?|l\s*=)\s*([0-9.]+)\s*(?:m|cm)?/i);
      const elements: CustomDiagramPrimitive[] = [
        { kind: 'line', x1: 190, y1: 45, x2: 410, y2: 45, color: '#94A3B8', strokeWidth: 4 },
        { kind: 'line', x1: 300, y1: 45, x2: 300, y2: 290, color: '#64748B', strokeWidth: 1.6, dashed: true },
        { kind: 'line', x1: 300, y1: 45, x2: 415, y2: 245, color: '#38BDF8', strokeWidth: 2.5 },
        { kind: 'arc', cx: 300, cy: 45, r: 58, startAngleDeg: 60, endAngleDeg: 90, stroke: '#F59E0B', strokeWidth: 2.2 },
        { kind: 'circle', cx: 300, cy: 276, r: 16, fill: '#475569', fillOpacity: 0.35, stroke: '#64748B', strokeWidth: 1.6 },
        { kind: 'circle', cx: 415, cy: 245, r: 18, fill: '#38BDF8', fillOpacity: 0.75, stroke: '#BAE6FD', strokeWidth: 2.2 },
        { kind: 'line', x1: 415, y1: 263, x2: 415, y2: 332, color: '#EF4444', strokeWidth: 2.6, arrowEnd: true },
        { kind: 'line', x1: 407, y1: 230, x2: 372, y2: 170, color: '#22C55E', strokeWidth: 2.6, arrowEnd: true },
        { kind: 'text', x: 325, y: 118, text: 'θ', color: '#F59E0B', fontSize: 13 },
        { kind: 'text', x: 382, y: 132, text: len !== null ? `L = ${len} m` : 'L (length)', color: '#38BDF8', fontSize: 13 },
        { kind: 'text', x: 350, y: 172, text: 'T (Tension)', color: '#22C55E', fontSize: 12 },
        { kind: 'text', x: 446, y: 318, text: 'mg', color: '#EF4444', fontSize: 13 },
        { kind: 'text', x: 300, y: 298, text: 'Equilibrium', color: '#94A3B8', fontSize: 11 },
        { kind: 'text', x: 240, y: 356, text: 'Period T = 2π√(L/g)', color: '#94A3B8', fontSize: 12 },
      ];
      return {
        id: `pendulum_${Date.now()}`,
        type: 'custom_primitives',
        title: 'Simple Pendulum Force & Oscillation Diagram',
        topic: 'Oscillations & SHM',
        caption: 'Simple pendulum of length L oscillating about mean equilibrium position with restoring force mg sin θ.',
        data: { customPrimitives: { viewBoxWidth: 600, viewBoxHeight: 380, elements } },
      };
    }

    // 12e. Pulley / Atwood Machine
    if (/\b(?:pulley|atwood)\b/i.test(questionScope)) {
      const mMatches = [...valueScope.matchAll(/([0-9.]+)\s*kg\b/gi)].map((m) => parseFloat(m[1]));
      const m1 = mMatches[0];
      const m2 = mMatches[1];
      const elements: CustomDiagramPrimitive[] = [
        { kind: 'line', x1: 210, y1: 38, x2: 390, y2: 38, color: '#94A3B8', strokeWidth: 4 },
        { kind: 'line', x1: 300, y1: 38, x2: 300, y2: 95, color: '#94A3B8', strokeWidth: 3 },
        { kind: 'circle', cx: 300, cy: 95, r: 34, fill: '#1E293B', fillOpacity: 0.85, stroke: '#38BDF8', strokeWidth: 2.8 },
        { kind: 'circle', cx: 300, cy: 95, r: 6, fill: '#94A3B8', fillOpacity: 1, stroke: '#FFFFFF', strokeWidth: 1.5 },
        { kind: 'line', x1: 266, y1: 95, x2: 266, y2: 210, color: '#22C55E', strokeWidth: 2.4 },
        { kind: 'line', x1: 334, y1: 95, x2: 334, y2: 245, color: '#22C55E', strokeWidth: 2.4 },
        { kind: 'rect', x: 242, y: 210, width: 48, height: 42, rx: 5, fill: '#2563EB', fillOpacity: 0.75, stroke: '#60A5FA', strokeWidth: 2 },
        { kind: 'rect', x: 310, y: 245, width: 48, height: 46, rx: 5, fill: '#2563EB', fillOpacity: 0.75, stroke: '#60A5FA', strokeWidth: 2 },
        { kind: 'line', x1: 266, y1: 210, x2: 266, y2: 162, color: '#22C55E', strokeWidth: 2.5, arrowEnd: true },
        { kind: 'line', x1: 334, y1: 245, x2: 334, y2: 192, color: '#22C55E', strokeWidth: 2.5, arrowEnd: true },
        { kind: 'line', x1: 266, y1: 252, x2: 266, y2: 305, color: '#EF4444', strokeWidth: 2.5, arrowEnd: true },
        { kind: 'line', x1: 334, y1: 291, x2: 334, y2: 345, color: '#EF4444', strokeWidth: 2.5, arrowEnd: true },
        { kind: 'text', x: 266, y: 236, text: m1 ? `${m1} kg` : 'm₁', color: '#FFFFFF', fontSize: 12 },
        { kind: 'text', x: 334, y: 273, text: m2 ? `${m2} kg` : 'm₂', color: '#FFFFFF', fontSize: 12 },
        { kind: 'text', x: 246, y: 176, text: 'T', color: '#22C55E', fontSize: 13 },
        { kind: 'text', x: 352, y: 205, text: 'T', color: '#22C55E', fontSize: 13 },
        { kind: 'text', x: 266, y: 325, text: 'm₁g', color: '#EF4444', fontSize: 12 },
        { kind: 'text', x: 334, y: 363, text: 'm₂g', color: '#EF4444', fontSize: 12 },
      ];
      return {
        id: `pulley_${Date.now()}`,
        type: 'custom_primitives',
        title: 'Pulley System & Tension Forces',
        topic: "Newton's Laws & Pulleys",
        caption: 'Tension T acts upward along both strings while weights m₁g and m₂g act downward.',
        data: { customPrimitives: { viewBoxWidth: 600, viewBoxHeight: 380, elements } },
      };
    }

    // 12f. Venn Diagram
    if (/\bvenn\s+diagram\b/i.test(questionScope)) {
      const elements: CustomDiagramPrimitive[] = [
        { kind: 'rect', x: 90, y: 55, width: 420, height: 265, rx: 12, fill: '#0F172A', fillOpacity: 0.45, stroke: '#64748B', strokeWidth: 2 },
        { kind: 'circle', cx: 245, cy: 190, r: 95, fill: '#38BDF8', fillOpacity: 0.18, stroke: '#38BDF8', strokeWidth: 2.5 },
        { kind: 'circle', cx: 355, cy: 190, r: 95, fill: '#22C55E', fillOpacity: 0.18, stroke: '#22C55E', strokeWidth: 2.5 },
        { kind: 'text', x: 112, y: 80, text: 'U (Universal)', color: '#94A3B8', fontSize: 12, anchor: 'start' },
        { kind: 'text', x: 195, y: 120, text: 'Set A', color: '#38BDF8', fontSize: 14 },
        { kind: 'text', x: 405, y: 120, text: 'Set B', color: '#22C55E', fontSize: 14 },
        { kind: 'text', x: 300, y: 194, text: 'A ∩ B', color: '#F59E0B', fontSize: 14 },
        { kind: 'text', x: 195, y: 194, text: 'Only A', color: '#BAE6FD', fontSize: 12 },
        { kind: 'text', x: 405, y: 194, text: 'Only B', color: '#86EFAC', fontSize: 12 },
        { kind: 'text', x: 300, y: 348, text: 'n(A ∪ B) = n(A) + n(B) − n(A ∩ B)', color: '#94A3B8', fontSize: 12 },
      ];
      return {
        id: `venn_${Date.now()}`,
        type: 'custom_primitives',
        title: 'Two-Set Venn Diagram',
        topic: 'Set Theory',
        caption: 'Venn diagram illustrating Set A, Set B, intersection (A ∩ B), and union inside universal set U.',
        data: { customPrimitives: { viewBoxWidth: 600, viewBoxHeight: 380, elements } },
      };
    }
  }

  // Final check for remaining exclusions ONLY when no procedural diagram matched AND no custom_primitives existed
  if (!detectedDiagram) {
    return null;
  }

  const allowedTypes: Set<ScientificDiagramType> = new Set([detectedDiagram.type]);
  if (solution.diagram && allowedTypes.has(solution.diagram.type) && hasValidExistingData(solution.diagram)) {
    return detectedDiagram;
  }

  return detectedDiagram;
}
