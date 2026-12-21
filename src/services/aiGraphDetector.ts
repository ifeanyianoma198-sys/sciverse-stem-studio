import { AiGraphData, StepSolution } from '../types';

/**
 * Accurately detects the physical entity from problem text (e.g. Plane, Stone, Car, Ball, Rocket, Train)
 */
export function detectSimulationObjectLabel(text: string): string {
  const lower = text.toLowerCase();
  if (
    lower.includes('plane') ||
    lower.includes('airplane') ||
    lower.includes('aeroplane') ||
    lower.includes('jet') ||
    lower.includes('aircraft') ||
    lower.includes('airliner') ||
    lower.includes('flight') ||
    lower.includes('runway') ||
    lower.includes('take off') ||
    lower.includes('takeoff') ||
    lower.includes('aviation') ||
    lower.includes('flying') ||
    lower.includes('pilot')
  ) {
    return 'Plane';
  }
  if (
    lower.includes('stone') ||
    lower.includes('rock') ||
    lower.includes('pebble') ||
    lower.includes('cliff') ||
    lower.includes('boulder') ||
    lower.includes('dropped') ||
    lower.includes('height of') ||
    lower.includes('falls from') ||
    lower.includes('free fall') ||
    lower.includes('freefall') ||
    lower.includes('thrown vertically') ||
    lower.includes('tower') ||
    lower.includes('plummet')
  ) {
    return 'Stone';
  }
  if (
    lower.includes('rocket') ||
    lower.includes('missile') ||
    lower.includes('spacecraft') ||
    lower.includes('shuttle') ||
    lower.includes('launch') ||
    lower.includes('thrust') ||
    lower.includes('booster') ||
    lower.includes('propulsion')
  ) {
    return 'Rocket';
  }
  if (
    lower.includes('train') ||
    lower.includes('locomotive') ||
    lower.includes('rail') ||
    lower.includes('railway') ||
    lower.includes('railroad') ||
    lower.includes('station') ||
    lower.includes('carriage') ||
    lower.includes('subway') ||
    lower.includes('metro')
  ) {
    return 'Train';
  }
  if (
    lower.includes('bicycle') ||
    lower.includes('bike') ||
    lower.includes('cyclist') ||
    lower.includes('cycling') ||
    lower.includes('cycle') ||
    lower.includes('pedal')
  ) {
    return 'Bicycle';
  }
  if (
    lower.includes('runner') ||
    lower.includes('sprinter') ||
    lower.includes('athlete') ||
    lower.includes('running') ||
    lower.includes('man running') ||
    lower.includes('person running') ||
    lower.includes('sprint') ||
    lower.includes('jogger') ||
    lower.includes('jogging') ||
    lower.includes('marathon')
  ) {
    return 'Runner';
  }
  if (
    lower.includes('boat') ||
    lower.includes('ship') ||
    lower.includes('canoe') ||
    lower.includes('ferry') ||
    lower.includes('vessel') ||
    lower.includes('submarine') ||
    lower.includes('sailing') ||
    lower.includes('sail') ||
    lower.includes('kayak')
  ) {
    return 'Boat';
  }
  if (
    lower.includes('ball') ||
    lower.includes('football') ||
    lower.includes('basketball') ||
    lower.includes('tennis') ||
    lower.includes('cricket') ||
    lower.includes('sphere') ||
    lower.includes('cannonball') ||
    lower.includes('bullet') ||
    lower.includes('projectile') ||
    lower.includes('kicked')
  ) {
    return 'Ball';
  }
  if (
    lower.includes('car') ||
    lower.includes('truck') ||
    lower.includes('bus') ||
    lower.includes('automobile') ||
    lower.includes('lorry') ||
    lower.includes('van') ||
    lower.includes('driver') ||
    lower.includes('vehicle') ||
    lower.includes('motorist') ||
    lower.includes('sedan')
  ) {
    return 'Car';
  }
  return 'Car';
}

/**
 * Intelligent Graph Detector & Synthesizer
 * Ensures every problem involving kinematics, functions, trajectories, calculus,
 * or curves receives a rich, interactive, animated simulation graph.
 */
export function detectAndEnhanceGraphs(
  solution: StepSolution,
  prompt?: string
): AiGraphData[] {
  const primaryParts = [
    prompt,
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
      : `${primaryParts} ${(solution.steps || []).slice(0, 2).join(' ')}`
  ).toLowerCase();

  const combinedText = `
    ${solution.title || ''} 
    ${solution.subCategory || ''} 
    ${solution.category || ''} 
    ${solution.problemStatement || ''} 
    ${solution.formula || ''} 
    ${solution.finalAnswer || ''} 
    ${prompt || ''} 
    ${(solution.steps || []).join(' ')}
    ${(solution.givenValues || []).map((g) => `${g.name} ${g.symbol}`).join(' ')}
  `.toLowerCase();

  const detectedObjectLabel = detectSimulationObjectLabel(combinedText);

  const hasExplicitPlotRequest =
    /\b(velocity-time|displacement-time|acceleration-time|speed-time|distance-time|height-time|v-t\s+graph|s-t\s+graph|a-t\s+graph|plot\s+(?:the\s+|a\s+)?(?:graph|curve|function|trajectory|parabola)|draw\s+(?:the\s+|a\s+)?(?:graph|curve)|sketch\s+(?:the\s+|a\s+)?(?:graph|curve)|cartesian|x-axis|y-axis|coordinate\s+plane|linear\s+graph|straight\s+line\s+graph|analyze\s+and\s+plot|plot\s+y\s*=|sketch\s+y\s*=|draw\s+y\s*=)\b/i.test(
      questionScope
    );

  // CRITICAL SANITY CHECK:
  // If the problem is a geometric/physical diagram question (circle theorem, triangle, incline,
  // forces/FBD, optics, circuit, lever, bearing) or chemistry/linear-algebra problem and does NOT
  // explicitly ask for a Cartesian/kinematics graph, DO NOT generate or retain hallucinated graphs.
  const isDiagramOrNonGraphDomain =
    /\b(circle\s+theorem|chord|radius\s+of\s+(?:a|the)\s+circle|diameter\s+of\s+(?:a|the)\s+circle|tangent\s+to\s+(?:the|a)\s+circle|secant|cyclic\s+quad|perpendicular\s+distance|centre\s+o|center\s+o|inscribed\s+angle|subtended|semicircle|triangle|inclined\s*plane|incline|optics|lens|mirror|fulcrum|lever|circuit|resistor|ohm|free[\s-]body|fbd|normal\s+reaction|parallelogram\s+of\s+forces|enthalpy|molarity|stoichiometry|titration|ph\s+of|electron\s+configuration|hybridization|eigenvalue|matrix|determinant)\b/i.test(
      questionScope
    );
  const isExplicitGraph = hasExplicitPlotRequest;

  if (isDiagramOrNonGraphDomain && !isExplicitGraph) {
    solution.graphs = [];
    return [];
  }

  const hasKinematicsMotionSignal =
    /\b(velocity-time|velocity\s+time|displacement-time|acceleration-time|speed-time|distance-time|v-t\s+graph|s-t\s+graph|a-t\s+graph|kinematics|rectilinear\s+motion)\b/i.test(
      questionScope
    ) ||
    (/\b(accelerat(?:e|es|ed|ing|ion)|decelerat(?:e|es|ed|ing|ion)|retard(?:ation|ed|s)?|uniform\s+velocity|uniform\s+speed|constant\s+velocity|constant\s+speed|from\s+rest|to\s+rest|brought\s+to\s+rest|initial\s+velocity|final\s+velocity)\b/i.test(
      questionScope
    ) &&
      /\b(velocity|speed|time|second|seconds|sec|distance|displacement|rest|m\/s|ms-1|km\/h|car|train|bus|plane|aeroplane|airplane|rocket|runner|cyclist|bicycle|boat|body|particle|object)\b/i.test(
        questionScope
      )) ||
    /\b(thrown\s+vertically|vertically\s+upward|vertically\s+downward|dropped\s+from|free\s*fall|freefall)\b/i.test(
      questionScope
    );

  const hasProjectileSignal =
    /\b(projectile|trajectory|launch\s+angle|angle\s+of\s+projection|projected\s+(?:at|with|horizontally)|horizontal\s+range)\b/i.test(
      questionScope
    ) ||
    (/\b(angle|°|deg|degree)\b/i.test(questionScope) &&
      /\b(horizontal|velocity|speed)\b/i.test(questionScope) &&
      /\b(range|maximum\s+height|time\s+of\s+flight|kicked|fired|thrown|launched)\b/i.test(questionScope));

  const hasWaveOrShmSignal =
    /\b(harmonic\s+motion|shm|simple\s+pendulum|pendulum\s+oscillat|spring-mass|oscillat(?:e|es|ing|ion)|sinusoidal|standing\s+wave|progressive\s+wave)\b/i.test(
      questionScope
    );

  // Check if question asks for or depicts a plottable graph or moving physics simulation
  const hasGenuineGraphSignal =
    isExplicitGraph ||
    hasKinematicsMotionSignal ||
    hasProjectileSignal ||
    hasWaveOrShmSignal ||
    /\b(parabola|turning\s+point|vertex\s+of\s+the\s+curve|area\s+under\s+the\s+curve)\b/i.test(questionScope);

  // If Gemini returned graphs, normalize/validate them when the question genuinely warrants a graph
  if (Array.isArray(solution.graphs) && solution.graphs.length > 0) {
    if (!hasGenuineGraphSignal) {
      solution.graphs = [];
      return [];
    }

    const validNormalized = solution.graphs
      .filter((g: any) => {
        if (!g || typeof g !== 'object') return false;
        const curves = Array.isArray(g.curves) ? g.curves : [];
        return curves.some(
          (c: any) =>
            c &&
            ((typeof c.fnExpression === 'string' && c.fnExpression.trim().length > 0) ||
              (Array.isArray(c.segments) && c.segments.length > 0) ||
              (Array.isArray(c.points) && c.points.length > 0))
        );
      })
      .map((g: any, idx: number): AiGraphData => {
        const rawX = g.xAxis && typeof g.xAxis === 'object' ? g.xAxis : {};
        const rawY = g.yAxis && typeof g.yAxis === 'object' ? g.yAxis : {};
        const xMin = Number.isFinite(Number(rawX.min)) ? Number(rawX.min) : 0;
        const rawXMax = Number.isFinite(Number(rawX.max)) ? Number(rawX.max) : xMin + 10;
        const xMax = rawXMax > xMin ? rawXMax : xMin + 10;

        const yMin = Number.isFinite(Number(rawY.min)) ? Number(rawY.min) : -10;
        const rawYMax = Number.isFinite(Number(rawY.max)) ? Number(rawY.max) : yMin + 20;
        const yMax = rawYMax > yMin ? rawYMax : yMin + 20;

        const simulation =
          g.simulation && typeof g.simulation === 'object'
            ? {
                ...g.simulation,
                hasSimulation: g.simulation.hasSimulation ?? true,
                duration:
                  Number.isFinite(Number(g.simulation.duration)) && Number(g.simulation.duration) > 0
                    ? Number(g.simulation.duration)
                    : Math.max(xMax - xMin, 10),
                objectLabel: g.simulation.objectLabel || detectedObjectLabel,
              }
            : {
                hasSimulation: true,
                type: (g.graphType === 'projectile_motion' ? 'projectile_2d' : 'motion_1d') as
                  | 'projectile_2d'
                  | 'motion_1d',
                duration: Math.max(xMax - xMin, 10),
                objectLabel: detectedObjectLabel,
              };

        return {
          ...g,
          id: g.id || `ai_graph_${idx + 1}`,
          title: g.title || 'Interactive Mathematical & Physics Graph',
          category: g.category || 'general',
          graphType: g.graphType || 'custom',
          xAxis: {
            label: rawX.label || 'x',
            unit: rawX.unit,
            min: xMin,
            max: xMax,
            step: Number.isFinite(Number(rawX.step)) && Number(rawX.step) > 0 ? Number(rawX.step) : undefined,
          },
          yAxis: {
            label: rawY.label || 'y',
            unit: rawY.unit,
            min: yMin,
            max: yMax,
            step: Number.isFinite(Number(rawY.step)) && Number(rawY.step) > 0 ? Number(rawY.step) : undefined,
          },
          curves: g.curves,
          simulation,
        };
      });

    if (validNormalized.length > 0) {
      solution.graphs = validNormalized;
      return validNormalized;
    }
    // Fall through to deterministic procedural generators if Gemini graphs had missing/empty curves
    solution.graphs = [];
  }

  const graphs: AiGraphData[] = [];

  // Helper: extract numeric value of a given quantity or fallback
  const getGiven = (symbol: string, fallback: number): number => {
    const found = solution.givenValues?.find(
      (g) => g.symbol.toLowerCase() === symbol.toLowerCase() || g.name.toLowerCase().includes(symbol.toLowerCase())
    );
    if (found) {
      const parsed = parseFloat(String(found.value).replace(/[^0-9.-]/g, ''));
      if (Number.isFinite(parsed)) return parsed;
    }
    // Also try regex in text
    const re = new RegExp(`\\b${symbol}\\s*=\\s*(-?[0-9]+(?:\\.[0-9]+)?)`, 'i');
    const match = combinedText.match(re);
    if (match) {
      const val = parseFloat(match[1]);
      if (Number.isFinite(val)) return val;
    }
    return fallback;
  };

  const getOptionalGiven = (symbols: string[]): number | null => {
    for (const sym of symbols) {
      const found = solution.givenValues?.find(
        (g) =>
          g.symbol.toLowerCase() === sym.toLowerCase() ||
          g.name.toLowerCase().includes(sym.toLowerCase())
      );
      if (found) {
        const parsed = parseFloat(String(found.value).replace(/[^0-9.-]/g, ''));
        if (Number.isFinite(parsed)) return parsed;
      }
    }
    for (const sym of symbols) {
      const re = new RegExp(`\\b${sym}\\s*=\\s*(-?[0-9]+(?:\\.[0-9]+)?)`, 'i');
      const match = combinedText.match(re);
      if (match) {
        const val = parseFloat(match[1]);
        if (Number.isFinite(val)) return val;
      }
    }
    return null;
  };

  // 1. VERTICAL FREE FALL / THROWN VERTICALLY UPWARD MOTION
  if (
    /\b(thrown\s+vertically|vertically\s+upward|vertically\s+downward|dropped\s+from|free\s*fall|freefall)\b/i.test(
      questionScope
    ) &&
    !hasProjectileSignal
  ) {
    const isDropped = /\b(dropped\s+from|falls\s+from|from\s+rest|released\s+from)\b/i.test(questionScope);
    const g = Math.abs(getOptionalGiven(['g', 'gravity']) ?? 9.8);
    const velMatch = combinedText.match(/(?:velocity|speed)\s*(?:of|=)?\s*(\d+(?:\.\d+)?)\s*(?:m\/s|ms-1)/i);
    const u = isDropped ? 0 : (getOptionalGiven(['u', 'initial velocity', 'v0']) ?? (velMatch ? parseFloat(velMatch[1]) : 20));
    const heightMatch = combinedText.match(/(?:height|tower|cliff|building)\s*(?:of|=)?\s*(\d+(?:\.\d+)?)\s*(?:m|metres|meters)\b/i);
    const h0 = isDropped ? (getOptionalGiven(['h', 'height', 's']) ?? (heightMatch ? parseFloat(heightMatch[1]) : 80)) : 0;

    const totalTime = isDropped
      ? Math.sqrt((2 * Math.max(h0, 5)) / g)
      : Math.max((2 * Math.max(u, 5)) / g, 2);
    const maxHeight = isDropped ? h0 : (u * u) / (2 * g);
    const vImpact = isDropped ? g * totalTime : u;

    graphs.push({
      id: 'graph_vertical_motion',
      title: isDropped ? 'Free-Fall Height vs Time y(t)' : 'Vertical Motion Height vs Time y(t)',
      category: 'physics',
      graphType: 'displacement_time',
      xAxis: {
        label: 'Time t',
        unit: 's',
        min: 0,
        max: Number((totalTime * 1.15).toFixed(2)),
        step: Math.max(Number((totalTime / 5).toFixed(1)), 0.5),
      },
      yAxis: {
        label: 'Height y',
        unit: 'm',
        min: 0,
        max: Math.ceil(maxHeight * 1.25),
        step: Math.max(Math.ceil(maxHeight / 5), 2),
      },
      curves: [
        {
          id: 'height_curve',
          label: 'Height y(t)',
          color: '#22C55E',
          equationText: isDropped
            ? `y(t) = ${h0.toFixed(1)} - 0.5(${g})t²`
            : `y(t) = ${u.toFixed(1)}t - 0.5(${g})t²`,
          fnExpression: isDropped
            ? `Math.max(0, ${h0} - 0.5 * ${g} * t * t)`
            : `Math.max(0, ${u} * t - 0.5 * ${g} * t * t)`,
        },
      ],
      keyPoints: isDropped
        ? [
            { x: 0, y: h0, label: `Drop Height (${h0.toFixed(1)}m)`, type: 'max' },
            { x: totalTime, y: 0, label: `Impact (${totalTime.toFixed(2)}s)`, type: 'root' },
          ]
        : [
            { x: 0, y: 0, label: 'Launch (0s, 0m)', type: 'intercept' },
            { x: totalTime / 2, y: maxHeight, label: `Apex (${maxHeight.toFixed(1)}m)`, type: 'max' },
            { x: totalTime, y: 0, label: `Return (${totalTime.toFixed(2)}s)`, type: 'root' },
          ],
      featuresExplanation: {
        gradientMeaning: 'Instantaneous slope dy/dt gives vertical velocity v(t). At the highest point, dy/dt = 0.',
        areaMeaning: 'Downward gravitational acceleration g = -9.8 m/s² creates the parabolic curve.',
        physicalInterpretation: isDropped
          ? `Object falls ${h0.toFixed(1)} m in ${totalTime.toFixed(2)} s, reaching impact speed ${vImpact.toFixed(1)} m/s.`
          : `Reaches peak altitude ${maxHeight.toFixed(1)} m at t = ${(totalTime / 2).toFixed(2)} s and returns at ${totalTime.toFixed(2)} s.`,
      },
      simulation: {
        hasSimulation: true,
        type: 'projectile_2d',
        duration: totalTime,
        objectLabel: detectedObjectLabel === 'Car' ? 'Stone' : detectedObjectLabel,
        parameters: { u, g, h0, maxHeight, totalTime },
      },
    });

    graphs.push({
      id: 'graph_vertical_vt',
      title: 'Vertical Velocity-Time Graph v(t)',
      category: 'physics',
      graphType: 'velocity_time',
      xAxis: {
        label: 'Time t',
        unit: 's',
        min: 0,
        max: Number((totalTime * 1.15).toFixed(2)),
        step: Math.max(Number((totalTime / 5).toFixed(1)), 0.5),
      },
      yAxis: {
        label: 'Velocity v',
        unit: 'm/s',
        min: isDropped ? -Math.ceil(vImpact * 1.2) : -Math.ceil(u * 1.2),
        max: isDropped ? 5 : Math.ceil(u * 1.2),
        step: Math.max(Math.ceil(Math.max(u, vImpact) / 4), 2),
      },
      curves: [
        {
          id: 'vt_vertical',
          label: 'Velocity v(t)',
          color: '#38BDF8',
          equationText: isDropped ? `v(t) = -${g}t` : `v(t) = ${u} - ${g}t`,
          fnExpression: isDropped ? `-${g} * t` : `${u} - ${g} * t`,
        },
      ],
      keyPoints: isDropped
        ? [{ x: totalTime, y: -vImpact, label: `Impact v = -${vImpact.toFixed(1)} m/s`, type: 'min' }]
        : [
            { x: 0, y: u, label: `Launch u = ${u} m/s`, type: 'intercept' },
            { x: totalTime / 2, y: 0, label: `Apex v = 0 (${(totalTime / 2).toFixed(2)}s)`, type: 'root' },
          ],
      featuresExplanation: {
        gradientMeaning: `Constant downward slope dv/dt = -g = -${g} m/s².`,
        areaMeaning: 'Area between velocity line and time axis equals vertical displacement.',
      },
      simulation: {
        hasSimulation: true,
        type: 'motion_1d',
        duration: totalTime,
        objectLabel: detectedObjectLabel === 'Car' ? 'Stone' : detectedObjectLabel,
      },
    });

    return graphs;
  }

  // 2. VELOCITY-TIME & 1D KINEMATICS GRAPH ($v-t$ and $s-t$)
  if (hasKinematicsMotionSignal && !hasProjectileSignal) {
    // A. Multi-stage journey (e.g. Accelerates to 30 m/s in 10s, constant for 20s, decelerates to rest in 10s)
    const isMultiStage =
      (combinedText.includes('constant') ||
        combinedText.includes('cruis') ||
        combinedText.includes('uniform velocity') ||
        combinedText.includes('uniform speed')) &&
      (combinedText.includes('deceler') || combinedText.includes('retard') || combinedText.includes('trapez') || combinedText.includes('slowing down'));

    if (isMultiStage) {
      // Extract vMax (e.g. 30 m/s)
      const vMatch =
        combinedText.match(/(?:velocity of|speed of|velocity to|speed to|to a velocity of|to a speed of|to)\s*(\d+(?:\.\d+)?)\s*(?:m\/s|ms-1|km\/h)/i) ||
        combinedText.match(/(\d+(?:\.\d+)?)\s*(?:m\/s|ms-1)/i);
      const vMax = vMatch ? parseFloat(vMatch[1]) : getGiven('v', 30);

      // Extract time intervals:
      const timeMatches = [...combinedText.matchAll(/(\d+(?:\.\d+)?)\s*(?:seconds|second|sec|s\b)/gi)].map((m) =>
        parseFloat(m[1])
      );
      let t1 = 10;
      let t2 = 20;
      let t3 = 10;
      if (timeMatches.length >= 3) {
        t1 = timeMatches[0];
        t2 = timeMatches[1];
        t3 = timeMatches[2];
      } else if (timeMatches.length === 2) {
        t1 = timeMatches[0];
        t2 = timeMatches[1];
        t3 = 10;
      }

      const totalTime = t1 + t2 + t3;
      const accel = vMax / (t1 || 1);
      const decel = vMax / (t3 || 1);
      const s1 = 0.5 * t1 * vMax;
      const s2 = t2 * vMax;
      const s3 = 0.5 * t3 * vMax;
      const totalDistance = s1 + s2 + s3;
      const vAvg = totalDistance / (totalTime || 1);

      graphs.push({
        id: 'graph_vt_trapezoid',
        title: 'Trapezoidal Velocity-Time Graph (v-t)',
        category: 'physics',
        graphType: 'velocity_time',
        xAxis: {
          label: 'Time',
          unit: 's',
          min: 0,
          max: Math.ceil(totalTime * 1.15),
          step: Math.max(Math.floor(totalTime / 8), 5),
        },
        yAxis: {
          label: 'Velocity',
          unit: 'm/s',
          min: 0,
          max: Math.ceil(vMax * 1.25),
          step: Math.max(Math.floor(vMax / 5), 5),
        },
        curves: [
          {
            id: 'v_trapezoid',
            label: 'Velocity v(t)',
            color: '#22C55E',
            equationText: `a=${accel.toFixed(1)}m/s², v=${vMax}m/s, decel=${decel.toFixed(1)}m/s²`,
            type: 'piecewise',
            segments: [
              {
                t0: 0,
                t1: t1,
                fn: `${accel} * t`,
                label: `Acceleration: a = ${accel.toFixed(1)} m/s²`,
              },
              {
                t0: t1,
                t1: t1 + t2,
                fn: `${vMax}`,
                label: `Constant Speed: v = ${vMax} m/s`,
              },
              {
                t0: t1 + t2,
                t1: totalTime,
                fn: `${vMax} - ${decel} * (t - ${t1 + t2})`,
                label: `Deceleration: d = ${decel.toFixed(1)} m/s²`,
              },
            ],
            shadedArea: {
              fromX: 0,
              toX: totalTime,
              label: `Area = Total Distance s = ${totalDistance.toFixed(0)} m`,
              color: '#22C55E',
            },
          },
        ],
        keyPoints: [
          { x: 0, y: 0, label: 'Start from Rest (0s, 0m/s)', type: 'intercept' },
          { x: t1, y: vMax, label: `Top of Acceleration (${t1}s, ${vMax}m/s) [a = ${accel.toFixed(1)}m/s²]`, type: 'critical' },
          { x: t1 + t2, y: vMax, label: `Start Deceleration (${t1 + t2}s, ${vMax}m/s)`, type: 'critical' },
          { x: totalTime, y: 0, label: `Brought to Rest (${totalTime}s, 0m/s) [Decel = ${decel.toFixed(1)}m/s²]`, type: 'root' },
        ],
        featuresExplanation: {
          gradientMeaning: `Stage 1 slope = Acceleration a = ${accel.toFixed(2)} m/s². Stage 3 slope = Deceleration = ${decel.toFixed(2)} m/s² (slope = -${decel.toFixed(2)} m/s²).`,
          areaMeaning: `Area of Trapezium = 1/2 * (parallel sides) * height = 1/2 * (${t2} + ${totalTime}) * ${vMax} = ${totalDistance.toFixed(1)} m (Total Distance).`,
          interceptsMeaning: `Starts from rest at origin (0, 0), returns to zero velocity at t = ${totalTime} s.`,
          physicalInterpretation: `Average velocity = Total Distance / Total Time = ${totalDistance.toFixed(1)} m / ${totalTime} s = ${vAvg.toFixed(2)} m/s.`,
        },
        simulation: {
          hasSimulation: true,
          type: 'motion_1d',
          duration: totalTime,
          objectLabel: detectedObjectLabel,
          parameters: { vMax, t1, t2, t3, totalTime, totalDistance, accel, decel, vAvg },
        },
      });

      // Companion Displacement-Time Graph (s-t)
      graphs.push({
        id: 'graph_st_trapezoid',
        title: 'Displacement-Time Graph (s-t)',
        category: 'physics',
        graphType: 'displacement_time',
        xAxis: {
          label: 'Time',
          unit: 's',
          min: 0,
          max: Math.ceil(totalTime * 1.15),
          step: Math.max(Math.floor(totalTime / 8), 5),
        },
        yAxis: {
          label: 'Displacement',
          unit: 'm',
          min: 0,
          max: Math.ceil(totalDistance * 1.2),
          step: Math.max(Math.floor(totalDistance / 6), 50),
        },
        curves: [
          {
            id: 's_trapezoid',
            label: 'Displacement s(t)',
            color: '#38BDF8',
            type: 'piecewise',
            segments: [
              {
                t0: 0,
                t1: t1,
                fn: `0.5 * ${accel} * t * t`,
                label: `Parabolic acceleration: 0 to ${s1.toFixed(0)} m`,
              },
              {
                t0: t1,
                t1: t1 + t2,
                fn: `${s1} + ${vMax} * (t - ${t1})`,
                label: `Linear cruise: ${s1.toFixed(0)} to ${(s1 + s2).toFixed(0)} m`,
              },
              {
                t0: t1 + t2,
                t1: totalTime,
                fn: `${s1 + s2} + ${vMax} * (t - ${t1 + t2}) - 0.5 * ${decel} * (t - ${t1 + t2}) * (t - ${t1 + t2})`,
                label: `Deceleration curve: ${(s1 + s2).toFixed(0)} to ${totalDistance.toFixed(0)} m`,
              },
            ],
          },
        ],
        keyPoints: [
          { x: 0, y: 0, label: 'Origin (0m)', type: 'intercept' },
          { x: t1, y: s1, label: `Stage 1 End (${s1.toFixed(0)}m)`, type: 'critical' },
          { x: t1 + t2, y: s1 + s2, label: `Stage 2 End (${(s1 + s2).toFixed(0)}m)`, type: 'critical' },
          { x: totalTime, y: totalDistance, label: `Total Distance (${totalDistance.toFixed(0)}m)`, type: 'max' },
        ],
        featuresExplanation: {
          gradientMeaning: 'Instantaneous slope ds/dt represents velocity at that exact second.',
          physicalInterpretation: `Reaches total displacement of ${totalDistance.toFixed(1)} m after ${totalTime} seconds.`,
        },
        simulation: {
          hasSimulation: true,
          type: 'motion_1d',
          duration: totalTime,
          objectLabel: detectedObjectLabel,
        },
      });

      return graphs;
    }

    // B. Standard single-stage uniform acceleration, deceleration, or constant-speed motion
    const isDecel = /\b(deceler|retard|brought\s+to\s+rest|comes\s+to\s+rest|to\s+a\s+stop|slows\s+down)\b/i.test(combinedText);
    const startsFromRest = /\bfrom\s+rest\b/i.test(questionScope);
    const endsAtRest = /\b(?:to\s+rest|comes\s+to\s+rest|brought\s+to\s+rest|to\s+a\s+stop|stops)\b/i.test(questionScope);

    let uOpt = startsFromRest ? 0 : getOptionalGiven(['u', 'v0', 'initial velocity', 'initial speed']);
    let vOpt = endsAtRest ? 0 : getOptionalGiven(['v', 'final velocity', 'final speed']);
    let aOpt = getOptionalGiven(['a', 'acceleration', 'deceleration', 'retardation']);
    let tOpt = getOptionalGiven(['t', 'time']);
    const sOpt = getOptionalGiven(['s', 'distance', 'displacement']);

    // Regex fallbacks from raw text if givenValues missed them
    if (tOpt === null) {
      const tm = combinedText.match(/(?:for|in|after)\s*(\d+(?:\.\d+)?)\s*(?:seconds|second|sec|s\b)/i);
      if (tm) tOpt = parseFloat(tm[1]);
    }
    if (aOpt === null) {
      const am = combinedText.match(/(?:acceleration|deceleration|retardation)\s*(?:of|at|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:m\/s\^?2|m\/s²|ms-2)/i) ||
        combinedText.match(/(-?\d+(?:\.\d+)?)\s*(?:m\/s\^?2|m\/s²|ms-2)/i);
      if (am) aOpt = parseFloat(am[1]);
    }
    if (aOpt !== null && isDecel && aOpt > 0 && !/\bacceleration\b/i.test(questionScope)) {
      aOpt = -aOpt;
    }
    if (uOpt === null && vOpt === null) {
      const vMatches = [...combinedText.matchAll(/(\d+(?:\.\d+)?)\s*(?:m\/s|ms-1)/gi)].map((m) => parseFloat(m[1]));
      if (vMatches.length >= 1) {
        if (endsAtRest) uOpt = vMatches[0];
        else if (startsFromRest) vOpt = vMatches[0];
        else if (vMatches.length >= 2) {
          uOpt = vMatches[0];
          vOpt = vMatches[1];
        } else {
          uOpt = vMatches[0];
        }
      }
    }

    let u = uOpt ?? 0;
    let tMax = tOpt ?? 10;
    let a = aOpt ?? 2;

    if (uOpt !== null && vOpt !== null && tOpt !== null && aOpt === null) {
      tMax = Math.max(tOpt, 1);
      a = (vOpt - uOpt) / tMax;
    } else if (uOpt !== null && vOpt !== null && aOpt !== null && aOpt !== 0 && tOpt === null) {
      a = aOpt;
      tMax = Math.max(Math.abs((vOpt - uOpt) / a), 1);
      if ((vOpt - uOpt) / tMax < 0 && a > 0) a = -a;
    } else if (uOpt !== null && vOpt !== null && sOpt !== null && tOpt === null && uOpt + vOpt > 0) {
      tMax = Math.max((2 * sOpt) / (uOpt + vOpt), 1);
      a = (vOpt - uOpt) / tMax;
    } else if (uOpt !== null && tOpt !== null && aOpt !== null) {
      u = uOpt;
      tMax = Math.max(tOpt, 1);
      a = aOpt;
    } else if (endsAtRest && uOpt !== null && tOpt !== null) {
      u = uOpt;
      tMax = Math.max(tOpt, 1);
      a = -u / tMax;
    }

    if (!Number.isFinite(tMax) || tMax <= 0) tMax = 10;
    if (tMax > 600) tMax = 60; // keep real-time simulation duration responsive

    const vEnd = u + a * tMax;
    const vPeak = Math.max(u, vEnd, 5);
    const vBottom = Math.min(u, vEnd, 0);
    const totalS = Math.max(u * tMax + 0.5 * a * tMax * tMax, 0);

    graphs.push({
      id: 'graph_vt',
      title: 'Velocity-Time Graph (v-t)',
      category: 'physics',
      graphType: 'velocity_time',
      xAxis: { label: 'Time', unit: 's', min: 0, max: Number((tMax * 1.15).toFixed(2)), step: Math.max(Number((tMax / 5).toFixed(1)), 1) },
      yAxis: {
        label: 'Velocity',
        unit: 'm/s',
        min: vBottom < 0 ? Math.floor(vBottom * 1.2) : 0,
        max: Math.ceil(vPeak * 1.25),
        step: Math.max(Math.ceil(vPeak / 5), 2),
      },
      curves: [
        {
          id: 'v_curve',
          label: 'Velocity v(t)',
          color: '#22C55E',
          equationText: `v(t) = ${u.toFixed(1)} ${a >= 0 ? '+' : '-'} ${Math.abs(a).toFixed(2)}t`,
          fnExpression: `${u} + (${a}) * t`,
          shadedArea: {
            fromX: 0,
            toX: tMax,
            label: `Displacement s = ${totalS.toFixed(1)} m`,
            color: '#22C55E',
          },
        },
      ],
      keyPoints: [
        { x: 0, y: u, label: `Initial u = ${u.toFixed(1)} m/s`, type: 'intercept' },
        { x: tMax, y: vEnd, label: `Final v = ${vEnd.toFixed(1)} m/s`, type: 'critical' },
      ],
      featuresExplanation: {
        gradientMeaning: `The slope represents constant ${a >= 0 ? 'acceleration' : 'deceleration'}: a = dv/dt = ${a.toFixed(2)} m/s².`,
        areaMeaning: `The shaded area under the curve equals the displacement: s = ∫ v dt = ${totalS.toFixed(1)} m.`,
        interceptsMeaning: `Starts at (0 s, ${u.toFixed(1)} m/s) and reaches ${vEnd.toFixed(1)} m/s at t = ${tMax.toFixed(1)} s.`,
        physicalInterpretation:
          a >= 0
            ? 'Linear upward slope indicates uniform positive acceleration while covering increasing distance each second.'
            : 'Linear downward slope indicates uniform deceleration (braking) until reaching final speed.',
      },
      simulation: {
        hasSimulation: true,
        type: 'motion_1d',
        duration: tMax,
        objectLabel: detectedObjectLabel,
        parameters: { u, a, tMax },
      },
    });

    // Companion Displacement-Time graph
    graphs.push({
      id: 'graph_st',
      title: 'Displacement-Time Graph (s-t)',
      category: 'physics',
      graphType: 'displacement_time',
      xAxis: { label: 'Time', unit: 's', min: 0, max: Number((tMax * 1.15).toFixed(2)), step: Math.max(Number((tMax / 5).toFixed(1)), 1) },
      yAxis: { label: 'Displacement', unit: 'm', min: 0, max: Math.max(Math.ceil(totalS * 1.25), 20), step: Math.max(Math.ceil(totalS / 5), 5) },
      curves: [
        {
          id: 's_curve',
          label: 'Displacement s(t)',
          color: '#38BDF8',
          equationText: `s(t) = ${u.toFixed(1)}t + 0.5(${a.toFixed(2)})t²`,
          fnExpression: `${u} * t + 0.5 * (${a}) * t * t`,
        },
      ],
      keyPoints: [
        { x: 0, y: 0, label: 'Start (0s, 0m)', type: 'intercept' },
        { x: tMax, y: totalS, label: `Total s = ${totalS.toFixed(1)} m`, type: 'max' },
      ],
      featuresExplanation: {
        gradientMeaning: 'The instantaneous slope ds/dt equals the velocity v at that exact moment.',
        physicalInterpretation: `Covers ${totalS.toFixed(1)} m over ${tMax.toFixed(1)} seconds.`,
      },
      simulation: {
        hasSimulation: true,
        type: 'motion_1d',
        duration: tMax,
        objectLabel: detectedObjectLabel,
      },
    });

    return graphs;
  }

  // 3. PROJECTILE MOTION GRAPH
  if (hasProjectileSignal) {
    const velMatch = combinedText.match(/(\d+(?:\.\d+)?)\s*(?:m\/s|ms-1)/i);
    const angleMatch = combinedText.match(/(\d+(?:\.\d+)?)\s*(?:°|deg|degree)/i);
    const u = getOptionalGiven(['u', 'initial velocity', 'v', 'speed']) ?? (velMatch ? parseFloat(velMatch[1]) : 25);
    const thetaDeg = Math.min(Math.max(getOptionalGiven(['theta', 'θ', 'angle']) ?? (angleMatch ? parseFloat(angleMatch[1]) : 45), 5), 85);
    const theta = (thetaDeg * Math.PI) / 180;
    const g = Math.abs(getOptionalGiven(['g']) ?? 9.8);

    const ux = u * Math.cos(theta);
    const uy = u * Math.sin(theta);
    const flightTime = (2 * uy) / g;
    const maxHeight = (uy * uy) / (2 * g);
    const range = Math.max(ux * flightTime, 5);

    graphs.push({
      id: 'graph_projectile',
      title: `Projectile Trajectory y(x) [θ = ${thetaDeg}°]`,
      category: 'physics',
      graphType: 'projectile_motion',
      xAxis: { label: 'Horizontal Distance x', unit: 'm', min: 0, max: Math.max(range * 1.15, 10), step: Math.max(range / 5, 2) },
      yAxis: { label: 'Vertical Altitude y', unit: 'm', min: 0, max: Math.max(maxHeight * 1.3, 10), step: Math.max(maxHeight / 4, 2) },
      curves: [
        {
          id: 'traj',
          label: 'Parabolic Trajectory',
          color: '#F59E0B',
          equationText: `y(x) = x·tan(${thetaDeg}°) - (g·x²)/(2·u²·cos²(${thetaDeg}°))`,
          fnExpression: `Math.tan(${theta}) * x - (${g} * x * x) / (2 * ${u} * ${u} * Math.cos(${theta}) * Math.cos(${theta}))`,
        },
      ],
      keyPoints: [
        { x: 0, y: 0, label: 'Launch Origin', type: 'intercept' },
        { x: range / 2, y: maxHeight, label: `Apex (H_max = ${maxHeight.toFixed(1)}m)`, type: 'max' },
        { x: range, y: 0, label: `Landing (Range = ${range.toFixed(1)}m)`, type: 'root' },
      ],
      featuresExplanation: {
        gradientMeaning: 'The slope dy/dx at any point represents the tangent direction of the instantaneous velocity vector.',
        areaMeaning: 'Area under the trajectory represents the spatial domain integral.',
        physicalInterpretation: `Symmetric parabola with maximum height ${maxHeight.toFixed(1)} m at x = ${(range / 2).toFixed(1)} m, returning to ground at ${range.toFixed(1)} m after ${flightTime.toFixed(2)} seconds of flight.`,
      },
      simulation: {
        hasSimulation: true,
        type: 'projectile_2d',
        duration: range,
        objectLabel: detectedObjectLabel === 'Car' ? 'Ball' : detectedObjectLabel,
        parameters: { u, thetaDeg, g, flightTime, range, maxHeight },
      },
    });
    return graphs;
  }

  // 4. SIMPLE HARMONIC MOTION (SHM) / WAVE OSCILLATION GRAPH
  if (hasWaveOrShmSignal) {
    const A = getGiven('A', getGiven('amplitude', 5));
    const T = getGiven('T', getGiven('period', 4));
    const omega = (2 * Math.PI) / T;

    graphs.push({
      id: 'graph_shm',
      title: 'Simple Harmonic Motion: x(t) = A·cos(ωt)',
      category: 'physics',
      graphType: 'shm',
      xAxis: { label: 'Time t', unit: 's', min: 0, max: T * 2.5, step: T / 2 },
      yAxis: { label: 'Displacement x', unit: 'm', min: -A * 1.3, max: A * 1.3, step: A / 2 },
      curves: [
        {
          id: 'shm_x',
          label: 'Position x(t)',
          color: '#38BDF8',
          equationText: `x(t) = ${A}·cos(${omega.toFixed(2)}t)`,
          fnExpression: `${A} * Math.cos(${omega} * t)`,
        },
        {
          id: 'shm_v',
          label: 'Velocity v(t) / ω',
          color: '#22C55E',
          dashed: true,
          equationText: `v(t) = -${(A * omega).toFixed(1)}·sin(${omega.toFixed(2)}t)`,
          fnExpression: `-${A} * Math.sin(${omega} * t)`,
        },
      ],
      keyPoints: [
        { x: 0, y: A, label: 'Positive Amplitude (+A)', type: 'max' },
        { x: T / 2, y: -A, label: 'Negative Amplitude (-A)', type: 'min' },
        { x: T / 4, y: 0, label: 'Equilibrium Crossing', type: 'root' },
      ],
      featuresExplanation: {
        gradientMeaning: 'Gradient of position x(t) yields instantaneous velocity v = dx/dt. Velocity leads displacement by 90° phase.',
        areaMeaning: 'Integral of displacement yields impulse/position accumulation.',
        physicalInterpretation: `Sinusoidal oscillation with period T = ${T.toFixed(2)} s and amplitude A = ${A.toFixed(1)} m. Potential energy is maximal at peaks, while kinetic energy is maximal at zero crossings.`,
      },
      simulation: {
        hasSimulation: true,
        type: 'shm_oscillator',
        duration: T * 2,
        parameters: { A, T, omega },
      },
    });
    return graphs;
  }

  // 4. MATHEMATICS: QUADRATIC FUNCTION GRAPH (ONLY when plotting/parabola/vertex graphing is requested and equation in x is present)
  if (
    (/\b(plot|sketch|draw|graph|parabola|vertex|axis\s+of\s+symmetry)\b/i.test(questionScope) &&
      /\b(quadratic|parabola|x²|x\^2)\b/i.test(questionScope) &&
      /[+-]?\s*\d*\s*x(?:²|\^2)\s*[+-]\s*\d*\s*x\s*[+-]\s*\d+/i.test(questionScope))
  ) {
    // Attempt extracting a, b, c from questionScope e.g. "-2x² + 8x - 3"
    let a = 1;
    let b = -4;
    let c = 3;

    const quadMatch = questionScope.match(/([+-]?\s*\d*)\s*x(?:²|\^2)\s*([+-]\s*\d*)\s*x\s*([+-]\s*\d+)/);
    if (quadMatch) {
      const parsedA = quadMatch[1].replace(/\s/g, '');
      const parsedB = quadMatch[2].replace(/\s/g, '');
      const parsedC = quadMatch[3].replace(/\s/g, '');
      a = parsedA === '' || parsedA === '+' ? 1 : parsedA === '-' ? -1 : parseFloat(parsedA) || 1;
      b = parsedB === '+' ? 1 : parsedB === '-' ? -1 : parseFloat(parsedB) || -4;
      c = parseFloat(parsedC) || 3;
    }

    const disc = b * b - 4 * a * c;
    const vertexX = -b / (2 * a);
    const vertexY = a * vertexX * vertexX + b * vertexX + c;

    const keyPoints: any[] = [
      { x: vertexX, y: vertexY, label: `Vertex (${vertexX.toFixed(2)}, ${vertexY.toFixed(2)})`, type: 'vertex' },
      { x: 0, y: c, label: `Y-Intercept (0, ${c})`, type: 'intercept' },
    ];

    if (disc >= 0) {
      const r1 = (-b + Math.sqrt(disc)) / (2 * a);
      const r2 = (-b - Math.sqrt(disc)) / (2 * a);
      keyPoints.push({ x: r1, y: 0, label: `Root x₁ = ${r1.toFixed(2)}`, type: 'root' });
      keyPoints.push({ x: r2, y: 0, label: `Root x₂ = ${r2.toFixed(2)}`, type: 'root' });
    }

    const xSpan = Math.max(Math.abs(vertexX) + 4, 6);

    graphs.push({
      id: 'graph_quad',
      title: `Quadratic Curve y = ${a}x² ${b >= 0 ? '+' : ''}${b}x ${c >= 0 ? '+' : ''}${c}`,
      category: 'mathematics',
      graphType: 'quadratic',
      xAxis: { label: 'x', min: vertexX - xSpan, max: vertexX + xSpan, step: 2 },
      yAxis: { label: 'y', min: Math.min(vertexY - 5, -10), max: Math.max(vertexY + 20, 20), step: 5 },
      curves: [
        {
          id: 'quad_curve',
          label: `f(x) = ${a}x² ${b >= 0 ? '+' : ''}${b}x ${c >= 0 ? '+' : ''}${c}`,
          color: '#22C55E',
          equationText: `y = ${a}x² ${b >= 0 ? '+' : ''}${b}x ${c >= 0 ? '+' : ''}${c}`,
          fnExpression: `${a} * x * x + ${b} * x + ${c}`,
        },
      ],
      keyPoints,
      featuresExplanation: {
        gradientMeaning: `Derivative slope dy/dx = ${2 * a}x ${b >= 0 ? '+' : ''}${b}. Slopes to zero at the vertex x = ${vertexX.toFixed(2)}.`,
        areaMeaning: `Definite integral ∫ (${a}x² + ${b}x + ${c}) dx represents area bounded under the curve.`,
        interceptsMeaning: `Discriminant Δ = b² - 4ac = ${disc.toFixed(1)}. ${disc > 0 ? 'Two distinct real roots' : disc === 0 ? 'One repeated real root' : 'No real roots (does not intersect x-axis)'}.`,
        physicalInterpretation: `${a > 0 ? 'Upward-opening parabola (minimum at vertex)' : 'Downward-opening parabola (maximum at vertex)'}.`,
      },
      simulation: {
        hasSimulation: true,
        type: 'curve_tracing',
        duration: xSpan * 2,
      },
    });

    return graphs;
  }

  // 5. TRIGONOMETRIC GRAPHS (ONLY when explicitly asked to plot/sketch/draw a trig function graph)
  if (
    /\b(plot|sketch|draw)\s+(?:the\s+)?(?:graph|curve|wave)\b/i.test(questionScope) &&
    /\b(sin\s*\(|cos\s*\(|tan\s*\(|trigonometr)/i.test(questionScope)
  ) {
    graphs.push({
      id: 'graph_trig',
      title: 'Trigonometric Wave: y = sin(x) & y = cos(x)',
      category: 'mathematics',
      graphType: 'trigonometric',
      xAxis: { label: 'x (radians)', min: 0, max: 2 * Math.PI, step: Math.PI / 4 },
      yAxis: { label: 'y', min: -1.5, max: 1.5, step: 0.5 },
      curves: [
        {
          id: 'trig_sin',
          label: 'y = sin(x)',
          color: '#22C55E',
          equationText: 'y = sin(x)',
          fnExpression: 'Math.sin(x)',
        },
        {
          id: 'trig_cos',
          label: 'y = cos(x)',
          color: '#38BDF8',
          dashed: true,
          equationText: 'y = cos(x)',
          fnExpression: 'Math.cos(x)',
        },
      ],
      keyPoints: [
        { x: Math.PI / 2, y: 1, label: 'sin Crest (π/2, 1)', type: 'max' },
        { x: (3 * Math.PI) / 2, y: -1, label: 'sin Trough (3π/2, -1)', type: 'min' },
      ],
      featuresExplanation: {
        gradientMeaning: 'd/dx [sin(x)] = cos(x). Derivative of sine is identically cosine, exhibiting a 90° (π/2) phase advance.',
        areaMeaning: '∫ from 0 to π of sin(x) dx = 2.0 (standard half-cycle area).',
      },
      simulation: {
        hasSimulation: true,
        type: 'wave_propagation',
        duration: 2 * Math.PI,
      },
    });
    return graphs;
  }

  // 6. LINEAR / STRAIGHT-LINE GRAPH (ONLY when explicitly plotting a line y = mx + c)
  if (
    /\b(plot|sketch|draw)\s+(?:the\s+)?(?:linear\s+|straight\s+line\s+)?graph\b/i.test(questionScope) &&
    /y\s*=\s*[+-]?\s*\d*\.?\d*\s*x\s*(?:[+-]\s*\d+\.?\d*)?/i.test(questionScope)
  ) {
    let m = 2;
    let c = 1;
    const lineMatch = questionScope.match(/y\s*=\s*([+-]?\s*\d*\.?\d*)\s*x\s*([+-]\s*\d+\.?\d*)?/i);
    if (lineMatch) {
      const rawM = (lineMatch[1] || '').replace(/\s/g, '');
      const rawC = (lineMatch[2] || '').replace(/\s/g, '');
      m = rawM === '' || rawM === '+' ? 1 : rawM === '-' ? -1 : parseFloat(rawM) || 2;
      c = rawC ? parseFloat(rawC) : 0;
    }

    const xInt = m !== 0 ? -c / m : 0;
    const xRange = Math.max(Math.abs(xInt) + 6, 8);

    graphs.push({
      id: 'graph_linear',
      title: `Straight Line Graph: y = ${m}x ${c >= 0 ? '+' : ''}${c}`,
      category: 'mathematics',
      graphType: 'linear',
      xAxis: { label: 'x', min: -xRange, max: xRange, step: 2 },
      yAxis: {
        label: 'y',
        min: Math.min(-xRange * Math.abs(m) + c, -10),
        max: Math.max(xRange * Math.abs(m) + c, 10),
        step: 5,
      },
      curves: [
        {
          id: 'linear_line',
          label: `y = ${m}x ${c >= 0 ? '+' : ''}${c}`,
          color: '#22C55E',
          equationText: `y = ${m}x ${c >= 0 ? '+' : ''}${c}`,
          fnExpression: `${m} * x + ${c}`,
        },
      ],
      keyPoints: [
        { x: 0, y: c, label: `Y-Intercept (0, ${c})`, type: 'intercept' },
        ...(m !== 0 ? [{ x: xInt, y: 0, label: `X-Intercept (${xInt.toFixed(2)}, 0)`, type: 'root' as const }] : []),
      ],
      featuresExplanation: {
        gradientMeaning: `The constant slope (gradient) is m = Δy/Δx = ${m}. Every 1 unit increase in x causes a ${m} unit change in y.`,
        interceptsMeaning: `Crosses y-axis at (0, ${c}) and x-axis at (${xInt.toFixed(2)}, 0).`,
        physicalInterpretation: `${m > 0 ? 'Positive upward slope' : m < 0 ? 'Negative downward slope' : 'Horizontal line'} with constant rate of change.`,
      },
      simulation: {
        hasSimulation: true,
        type: 'curve_tracing',
        duration: xRange * 2,
      },
    });
    return graphs;
  }

  // 7. CARTESIAN CIRCLE GRAPH IN COORDINATE GEOMETRY (x² + y² = r²) when explicitly graphing
  if (
    /\b(plot|sketch|draw|graph)\b/i.test(questionScope) &&
    (questionScope.includes('x² + y²') || questionScope.includes('x^2 + y^2'))
  ) {
    let r = 5;
    const rMatch = questionScope.match(/(?:x²\s*\+\s*y²|x\^2\s*\+\s*y\^2)\s*=\s*(\d+)/i);
    if (rMatch && rMatch[1]) {
      const rSq = parseFloat(rMatch[1]);
      if (rSq > 0) r = Math.sqrt(rSq);
    }
    const rVal = Math.round(r * 10) / 10;
    const span = Math.ceil(rVal * 1.3);

    graphs.push({
      id: 'graph_circle_cartesian',
      title: `Cartesian Circle Graph: x² + y² = ${(rVal * rVal).toFixed(0)} (Radius r = ${rVal})`,
      category: 'mathematics',
      graphType: 'conic',
      xAxis: { label: 'x', min: -span, max: span, step: 2 },
      yAxis: { label: 'y', min: -span, max: span, step: 2 },
      curves: [
        {
          id: 'circle_top',
          label: `Upper Semicircle y = +√(${rVal * rVal} - x²)`,
          color: '#38BDF8',
          equationText: `y = +\\sqrt{${(rVal * rVal).toFixed(0)} - x^2}`,
          fnExpression: `Math.sqrt(Math.max(0, ${rVal * rVal} - x * x))`,
        },
        {
          id: 'circle_bottom',
          label: `Lower Semicircle y = -√(${rVal * rVal} - x²)`,
          color: '#38BDF8',
          dashed: true,
          equationText: `y = -\\sqrt{${(rVal * rVal).toFixed(0)} - x^2}`,
          fnExpression: `-Math.sqrt(Math.max(0, ${rVal * rVal} - x * x))`,
        },
      ],
      keyPoints: [
        { x: 0, y: 0, label: 'Center (0, 0)', type: 'intercept' },
        { x: rVal, y: 0, label: `Right (${rVal}, 0)`, type: 'intercept' },
        { x: -rVal, y: 0, label: `Left (-${rVal}, 0)`, type: 'intercept' },
        { x: 0, y: rVal, label: `Top (0, ${rVal})`, type: 'max' },
        { x: 0, y: -rVal, label: `Bottom (0, -${rVal})`, type: 'min' },
      ],
      featuresExplanation: {
        gradientMeaning: 'Slope of tangent to the circle at (x, y) is dy/dx = -x/y (perpendicular to radius vector).',
        areaMeaning: `Enclosed area = πr² = ${(Math.PI * rVal * rVal).toFixed(2)} square units. Circumference = 2πr = ${(2 * Math.PI * rVal).toFixed(2)} units.`,
        interceptsMeaning: `X-intercepts at (±${rVal}, 0), Y-intercepts at (0, ±${rVal}).`,
        physicalInterpretation: `Locus of all points equidistant (r = ${rVal}) from the origin (0, 0) on the 2D Cartesian plane.`,
      },
      simulation: {
        hasSimulation: true,
        type: 'curve_tracing',
        duration: span * 2,
      },
    });
    return graphs;
  }

  return graphs;
}
