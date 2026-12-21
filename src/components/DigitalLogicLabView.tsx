import React, { useState, useMemo } from 'react';
import {
  Cpu,
  Binary,
  GitBranch,
  Lightbulb,
  RotateCcw,
  Calculator,
  ArrowRight,
  Check,
  Copy,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';

type LabMode = 'gates' | 'circuits' | 'bases';
type GateType = 'AND' | 'OR' | 'NOT' | 'NAND' | 'NOR' | 'XOR' | 'XNOR';
type CircuitPresetId = 'half_adder' | 'full_adder' | 'mux_2_1' | 'comparator' | 'cascade';

interface GateDefinition {
  id: GateType;
  name: string;
  formula: string;
  unary?: boolean;
  description: string;
  eval: (a: 0 | 1, b: 0 | 1) => 0 | 1;
}

const GATES: GateDefinition[] = [
  {
    id: 'AND',
    name: 'AND Gate',
    formula: 'Q = A · B',
    description: 'Output is HIGH (1) only when both inputs A and B are HIGH (1).',
    eval: (a, b) => (a === 1 && b === 1 ? 1 : 0),
  },
  {
    id: 'OR',
    name: 'OR Gate',
    formula: 'Q = A + B',
    description: 'Output is HIGH (1) when at least one input (A or B) is HIGH (1).',
    eval: (a, b) => (a === 1 || b === 1 ? 1 : 0),
  },
  {
    id: 'NOT',
    name: 'NOT (Inverter)',
    formula: 'Q = Ā',
    unary: true,
    description: 'Inverts the single input A: 0 becomes 1 and 1 becomes 0.',
    eval: (a) => (a === 1 ? 0 : 1),
  },
  {
    id: 'NAND',
    name: 'NAND Gate',
    formula: 'Q = (A · B)̅',
    description: 'Universal gate: output is LOW (0) only when both A and B are HIGH (1).',
    eval: (a, b) => (a === 1 && b === 1 ? 0 : 1),
  },
  {
    id: 'NOR',
    name: 'NOR Gate',
    formula: 'Q = (A + B)̅',
    description: 'Universal gate: output is HIGH (1) only when both A and B are LOW (0).',
    eval: (a, b) => (a === 1 || b === 1 ? 0 : 1),
  },
  {
    id: 'XOR',
    name: 'XOR Gate',
    formula: 'Q = A ⊕ B',
    description: 'Exclusive OR: output is HIGH (1) when inputs A and B are different.',
    eval: (a, b) => (a !== b ? 1 : 0),
  },
  {
    id: 'XNOR',
    name: 'XNOR Gate',
    formula: 'Q = (A ⊕ B)̅',
    description: 'Equivalence gate: output is HIGH (1) when inputs A and B are equal.',
    eval: (a, b) => (a === b ? 1 : 0),
  },
];

function evalGate(type: GateType, a: 0 | 1, b: 0 | 1): 0 | 1 {
  const found = GATES.find((g) => g.id === type);
  return found ? found.eval(a, b) : 0;
}

const GateShapeSvg: React.FC<{
  type: GateType;
  cx: number;
  cy: number;
  active: boolean;
  isDark: boolean;
}> = ({ type, cx, cy, active, isDark }) => {
  const stroke = active ? '#22C55E' : isDark ? '#94A3B8' : '#475569';
  const fill = active
    ? isDark
      ? 'rgba(34, 197, 94, 0.16)'
      : 'rgba(34, 197, 94, 0.12)'
    : isDark
      ? '#111827'
      : '#F8FAFC';

  // Gate box local width ~72, height ~52 centered around (cx, cy)
  const left = cx - 34;
  const top = cy - 26;
  const bottom = cy + 26;
  const right = cx + 32;

  const hasBubble = type === 'NOT' || type === 'NAND' || type === 'NOR' || type === 'XNOR';

  let path = '';
  if (type === 'AND' || type === 'NAND') {
    path = `M ${left} ${top} L ${cx + 2} ${top} A 26 26 0 0 1 ${cx + 2} ${bottom} L ${left} ${bottom} Z`;
  } else if (type === 'OR' || type === 'NOR' || type === 'XOR' || type === 'XNOR') {
    path = `M ${left + 4} ${top} Q ${cx - 12} ${cy} ${left + 4} ${bottom} Q ${cx + 12} ${bottom} ${right} ${cy} Q ${cx + 12} ${top} ${left + 4} ${top} Z`;
  } else if (type === 'NOT') {
    path = `M ${left + 4} ${top + 2} L ${right - 6} ${cy} L ${left + 4} ${bottom - 2} Z`;
  }

  return (
    <g>
      {(type === 'XOR' || type === 'XNOR') && (
        <path
          d={`M ${left - 5} ${top} Q ${cx - 21} ${cy} ${left - 5} ${bottom}`}
          fill="none"
          stroke={stroke}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      )}
      <path d={path} fill={fill} stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" />
      {hasBubble && (
        <circle
          cx={type === 'NOT' ? right - 1 : right + 5}
          cy={cy}
          r={5}
          fill={isDark ? '#0B0F17' : '#FFFFFF'}
          stroke={stroke}
          strokeWidth="2.6"
        />
      )}
      <text
        x={type === 'NOT' ? cx - 6 : cx - 1}
        y={cy + 4}
        textAnchor="middle"
        fontSize="11"
        fontWeight="700"
        fill={isDark ? '#E2E8F0' : '#0F172A'}
      >
        {type}
      </text>
    </g>
  );
};

export const DigitalLogicLabView: React.FC = () => {
  const { isDark } = useTheme();
  const [mode, setMode] = useState<LabMode>('gates');

  // Mode 1: Single Gate Simulator
  const [selectedGate, setSelectedGate] = useState<GateType>('AND');
  const [inputA, setInputA] = useState<0 | 1>(1);
  const [inputB, setInputB] = useState<0 | 1>(0);

  // Mode 2: Combinational Circuits & Cascade
  const [circuitPreset, setCircuitPreset] = useState<CircuitPresetId>('half_adder');
  const [cA, setCA] = useState<0 | 1>(1);
  const [cB, setCB] = useState<0 | 1>(1);
  const [cC, setCC] = useState<0 | 1>(0);
  const [cascadeGate1, setCascadeGate1] = useState<Exclude<GateType, 'NOT'>>('AND');
  const [cascadeGate2, setCascadeGate2] = useState<Exclude<GateType, 'NOT'>>('XOR');

  // Mode 3: Base Converter & 8-bit Bitwise Lab
  const [baseInput, setBaseInput] = useState<string>('42');
  const [inputRadix, setInputRadix] = useState<2 | 8 | 10 | 16>(10);
  const [bitOpA, setBitOpA] = useState<number>(170); // 10101010
  const [bitOpB, setBitOpB] = useState<number>(85);  // 01010101
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeGateDef = useMemo(
    () => GATES.find((g) => g.id === selectedGate) || GATES[0],
    [selectedGate]
  );

  const singleOutput = useMemo(
    () => activeGateDef.eval(inputA, inputB),
    [activeGateDef, inputA, inputB]
  );

  const singleTruthTable = useMemo(() => {
    if (activeGateDef.unary) {
      return ([0, 1] as const).map((a) => ({
        a,
        b: null as null,
        q: activeGateDef.eval(a, 0),
        isCurrent: a === inputA,
      }));
    }
    const rows: Array<{ a: 0 | 1; b: 0 | 1; q: 0 | 1; isCurrent: boolean }> = [];
    for (const a of [0, 1] as const) {
      for (const b of [0, 1] as const) {
        rows.push({
          a,
          b,
          q: activeGateDef.eval(a, b),
          isCurrent: a === inputA && b === inputB,
        });
      }
    }
    return rows;
  }, [activeGateDef, inputA, inputB]);

  // Combinational Circuit Evaluation
  const circuitResult = useMemo(() => {
    if (circuitPreset === 'half_adder') {
      const sum = evalGate('XOR', cA, cB);
      const carry = evalGate('AND', cA, cB);
      return {
        title: 'Half Adder (2-Input Binary Addition)',
        subtitle: 'Computes Sum = A ⊕ B and Carry = A · B',
        usesThirdInput: false,
        thirdLabel: 'Cin',
        outputs: [
          { label: 'SUM (S)', value: sum, expr: 'A ⊕ B' },
          { label: 'CARRY (C)', value: carry, expr: 'A · B' },
        ],
        intermediate: null,
        rows: [0, 1].flatMap((a) =>
          [0, 1].map((b) => {
            const bitA = a as 0 | 1;
            const bitB = b as 0 | 1;
            return {
              inputs: [bitA, bitB],
              outputs: [evalGate('XOR', bitA, bitB), evalGate('AND', bitA, bitB)],
              active: bitA === cA && bitB === cB,
            };
          })
        ),
        inputHeaders: ['A', 'B'],
        outputHeaders: ['SUM', 'CARRY'],
      };
    }

    if (circuitPreset === 'full_adder') {
      const s1 = evalGate('XOR', cA, cB);
      const sum = evalGate('XOR', s1, cC);
      const c1 = evalGate('AND', cA, cB);
      const c2 = evalGate('AND', s1, cC);
      const cout = evalGate('OR', c1, c2);
      return {
        title: 'Full Adder (3-Input Binary Addition)',
        subtitle: 'Adds A + B + Cin to produce Sum and Carry-Out (Cout)',
        usesThirdInput: true,
        thirdLabel: 'Cin',
        outputs: [
          { label: 'SUM (S)', value: sum, expr: '(A ⊕ B) ⊕ Cin' },
          { label: 'COUT', value: cout, expr: '(A·B) + Cin·(A⊕B)' },
        ],
        intermediate: `A ⊕ B = ${s1}, A·B = ${c1}`,
        rows: [0, 1].flatMap((a) =>
          [0, 1].flatMap((b) =>
            [0, 1].map((c) => {
              const bA = a as 0 | 1;
              const bB = b as 0 | 1;
              const bC = c as 0 | 1;
              const xs = evalGate('XOR', bA, bB);
              const s = evalGate('XOR', xs, bC);
              const co = evalGate('OR', evalGate('AND', bA, bB), evalGate('AND', xs, bC));
              return {
                inputs: [bA, bB, bC],
                outputs: [s, co],
                active: bA === cA && bB === cB && bC === cC,
              };
            })
          )
        ),
        inputHeaders: ['A', 'B', 'Cin'],
        outputHeaders: ['SUM', 'COUT'],
      };
    }

    if (circuitPreset === 'mux_2_1') {
      const y = cC === 0 ? cA : cB;
      return {
        title: '2-to-1 Multiplexer (Data Selector)',
        subtitle: 'Routes input A when Select S = 0, or routes input B when Select S = 1',
        usesThirdInput: true,
        thirdLabel: 'S (Select)',
        outputs: [{ label: 'Y (Output)', value: y, expr: '(A · S̅) + (B · S)' }],
        intermediate: `Selector S = ${cC} chooses Input ${cC === 0 ? 'A' : 'B'}`,
        rows: [0, 1].flatMap((a) =>
          [0, 1].flatMap((b) =>
            [0, 1].map((s) => {
              const bA = a as 0 | 1;
              const bB = b as 0 | 1;
              const bS = s as 0 | 1;
              return {
                inputs: [bA, bB, bS],
                outputs: [bS === 0 ? bA : bB],
                active: bA === cA && bB === cB && bS === cC,
              };
            })
          )
        ),
        inputHeaders: ['A', 'B', 'Sel'],
        outputHeaders: ['Y'],
      };
    }

    if (circuitPreset === 'comparator') {
      const gt: 0 | 1 = cA > cB ? 1 : 0;
      const eq: 0 | 1 = cA === cB ? 1 : 0;
      const lt: 0 | 1 = cA < cB ? 1 : 0;
      return {
        title: '1-Bit Magnitude Comparator',
        subtitle: 'Compares 1-bit binary numbers A and B for A > B, A = B, and A < B',
        usesThirdInput: false,
        thirdLabel: 'C',
        outputs: [
          { label: 'A > B', value: gt, expr: 'A · B̅' },
          { label: 'A = B', value: eq, expr: '(A ⊕ B)̅' },
          { label: 'A < B', value: lt, expr: 'Ā · B' },
        ],
        intermediate: null,
        rows: [0, 1].flatMap((a) =>
          [0, 1].map((b) => {
            const bA = a as 0 | 1;
            const bB = b as 0 | 1;
            return {
              inputs: [bA, bB],
              outputs: [bA > bB ? 1 : 0, bA === bB ? 1 : 0, bA < bB ? 1 : 0],
              active: bA === cA && bB === cB,
            };
          })
        ),
        inputHeaders: ['A', 'B'],
        outputHeaders: ['A>B', 'A=B', 'A<B'],
      };
    }

    // Custom 2-stage cascade: Stage 1 (A, B) -> M -> Stage 2 (M, C) -> Q
    const mid = evalGate(cascadeGate1, cA, cB);
    const out = evalGate(cascadeGate2, mid, cC);
    const symMap: Record<Exclude<GateType, 'NOT'>, string> = {
      AND: '·',
      OR: '+',
      NAND: '⊼',
      NOR: '⊽',
      XOR: '⊕',
      XNOR: '⊙',
    };
    return {
      title: 'Custom 2-Stage Logic Cascade',
      subtitle: `Stage 1: M = A ${symMap[cascadeGate1]} B  →  Stage 2: Q = M ${symMap[cascadeGate2]} C`,
      usesThirdInput: true,
      thirdLabel: 'C',
      outputs: [
        { label: `M (${cascadeGate1})`, value: mid, expr: `A ${symMap[cascadeGate1]} B` },
        { label: `Q (${cascadeGate2})`, value: out, expr: `(A ${symMap[cascadeGate1]} B) ${symMap[cascadeGate2]} C` },
      ],
      intermediate: `Intermediate wire M = ${mid}`,
      rows: [0, 1].flatMap((a) =>
        [0, 1].flatMap((b) =>
          [0, 1].map((c) => {
            const bA = a as 0 | 1;
            const bB = b as 0 | 1;
            const bC = c as 0 | 1;
            const m = evalGate(cascadeGate1, bA, bB);
            const q = evalGate(cascadeGate2, m, bC);
            return {
              inputs: [bA, bB, bC],
              outputs: [m, q],
              active: bA === cA && bB === cB && bC === cC,
            };
          })
        )
      ),
      inputHeaders: ['A', 'B', 'C'],
      outputHeaders: ['M', 'Q'],
    };
  }, [circuitPreset, cA, cB, cC, cascadeGate1, cascadeGate2]);

  // Number Base Converter Parsing & Division Steps
  const parsedBaseResult = useMemo(() => {
    const clean = baseInput.trim().toUpperCase();
    if (!clean) return { valid: false as const, decimal: 0, error: 'Enter a non-negative integer.' };

    const validators: Record<2 | 8 | 10 | 16, RegExp> = {
      2: /^[01]+$/,
      8: /^[0-7]+$/,
      10: /^[0-9]+$/,
      16: /^[0-9A-F]+$/,
    };
    if (!validators[inputRadix].test(clean)) {
      return {
        valid: false as const,
        decimal: 0,
        error: `Invalid base-${inputRadix} digits. Allowed: ${
          inputRadix === 2
            ? '0–1'
            : inputRadix === 8
              ? '0–7'
              : inputRadix === 10
                ? '0–9'
                : '0–9, A–F'
        }`,
      };
    }

    const dec = parseInt(clean, inputRadix);
    if (!Number.isSafeInteger(dec) || dec > 65535) {
      return {
        valid: false as const,
        decimal: 0,
        error: 'Enter a value up to 65,535 (16-bit unsigned limit) for clear step-by-step division.',
      };
    }

    const divSteps: Array<{ quotient: number; remainder: number; next: number }> = [];
    if (dec === 0) {
      divSteps.push({ quotient: 0, remainder: 0, next: 0 });
    } else {
      let cur = dec;
      while (cur > 0) {
        divSteps.push({
          quotient: cur,
          remainder: cur % 2,
          next: Math.floor(cur / 2),
        });
        cur = Math.floor(cur / 2);
      }
    }

    return {
      valid: true as const,
      decimal: dec,
      binary: dec.toString(2),
      binaryPadded: dec.toString(2).padStart(dec > 255 ? 16 : 8, '0'),
      octal: dec.toString(8),
      hex: dec.toString(16).toUpperCase(),
      divSteps,
      error: '',
    };
  }, [baseInput, inputRadix]);

  const bitOpsSummary = useMemo(() => {
    const a = Math.max(0, Math.min(255, Math.floor(bitOpA || 0)));
    const b = Math.max(0, Math.min(255, Math.floor(bitOpB || 0)));
    const fmt8 = (n: number) => (n & 0xff).toString(2).padStart(8, '0');
    return {
      a,
      b,
      aBin: fmt8(a),
      bBin: fmt8(b),
      andVal: a & b,
      orVal: a | b,
      xorVal: a ^ b,
      notAVal: (~a) & 0xff,
      twosCompA: ((~a) + 1) & 0xff,
    };
  }, [bitOpA, bitOpB]);

  const copyValue = (id: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1200);
  };

  const cardBg = isDark
    ? 'bg-[#0B0F17] border-[#1E2430] text-zinc-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subCardBg = isDark
    ? 'bg-[#111723] border-[#1E2736]'
    : 'bg-slate-50 border-slate-200';

  return (
    <div className="space-y-4">
      {/* Header & Mode Tabs */}
      <div className={`rounded-2xl border p-4 sm:p-5 ${cardBg}`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-display font-bold tracking-tight">
                Digital Logic Gates &amp; Binary Lab
              </h1>
              <p className={`text-xs sm:text-sm mt-0.5 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                Interactive logic gate simulator, combinational circuits, live truth tables, and binary/hex base conversion
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'gates' as LabMode, label: 'Logic Gates', icon: Cpu },
              { id: 'circuits' as LabMode, label: 'Circuits & Adders', icon: GitBranch },
              { id: 'bases' as LabMode, label: 'Binary & Bases', icon: Binary },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                    active
                      ? 'bg-[#22C55E] text-[#051109] border-[#22C55E] shadow-sm'
                      : isDark
                        ? 'bg-[#121722] text-zinc-300 border-[#242C3D] hover:border-emerald-500/40'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* MODE 1: INTERACTIVE LOGIC GATES */}
      {mode === 'gates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Gate Selector + Interactive Schematic */}
          <div className={`lg:col-span-7 rounded-2xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
            <div className="flex flex-wrap gap-1.5">
              {GATES.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGate(g.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                    selectedGate === g.id
                      ? 'bg-sky-500 text-slate-950 border-sky-400'
                      : isDark
                        ? 'bg-[#121722] text-zinc-300 border-[#242C3D] hover:border-sky-500/40'
                        : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  {g.id}
                </button>
              ))}
            </div>

            <div className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${subCardBg}`}>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold">{activeGateDef.name}</span>
                  <span className="text-xs font-mono font-semibold text-sky-400">
                    {activeGateDef.formula}
                  </span>
                </div>
                <p className={`text-xs mt-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                  {activeGateDef.description}
                </p>
              </div>
            </div>

            {/* Interactive SVG Gate Circuit */}
            <div
              className={`rounded-2xl border p-4 ${
                isDark ? 'bg-[#070A10] border-[#1D2534]' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <svg viewBox="0 0 520 220" className="w-full h-auto max-h-[250px]" role="img" aria-label={`${activeGateDef.name} interactive schematic`}>
                {/* Wire A */}
                <path
                  d={activeGateDef.unary ? 'M 106 110 L 222 110' : 'M 106 72 L 170 72 L 170 96 L 224 96'}
                  fill="none"
                  stroke={inputA === 1 ? '#22C55E' : isDark ? '#475569' : '#94A3B8'}
                  strokeWidth={inputA === 1 ? 3.4 : 2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Wire B */}
                {!activeGateDef.unary && (
                  <path
                    d="M 106 148 L 170 148 L 170 124 L 224 124"
                    fill="none"
                    stroke={inputB === 1 ? '#22C55E' : isDark ? '#475569' : '#94A3B8'}
                    strokeWidth={inputB === 1 ? 3.4 : 2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {/* Output Wire */}
                <path
                  d="M 294 110 L 408 110"
                  fill="none"
                  stroke={singleOutput === 1 ? '#22C55E' : isDark ? '#475569' : '#94A3B8'}
                  strokeWidth={singleOutput === 1 ? 3.8 : 2.2}
                  strokeLinecap="round"
                />

                {/* Clickable Input Switch A */}
                <g
                  className="cursor-pointer"
                  onClick={() => setInputA((prev) => (prev === 1 ? 0 : 1))}
                >
                  <rect
                    x="26"
                    y={activeGateDef.unary ? 88 : 50}
                    width="80"
                    height="44"
                    rx="10"
                    fill={inputA === 1 ? 'rgba(34, 197, 94, 0.18)' : isDark ? '#111723' : '#FFFFFF'}
                    stroke={inputA === 1 ? '#22C55E' : isDark ? '#334155' : '#CBD5E1'}
                    strokeWidth="2"
                  />
                  <text
                    x="66"
                    y={activeGateDef.unary ? 106 : 68}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="600"
                    fill={isDark ? '#94A3B8' : '#475569'}
                  >
                    INPUT A
                  </text>
                  <text
                    x="66"
                    y={activeGateDef.unary ? 124 : 86}
                    textAnchor="middle"
                    fontSize="15"
                    fontWeight="800"
                    fill={inputA === 1 ? '#22C55E' : isDark ? '#E2E8F0' : '#0F172A'}
                  >
                    {inputA} ({inputA === 1 ? 'HIGH' : 'LOW'})
                  </text>
                </g>

                {/* Clickable Input Switch B */}
                {!activeGateDef.unary && (
                  <g
                    className="cursor-pointer"
                    onClick={() => setInputB((prev) => (prev === 1 ? 0 : 1))}
                  >
                    <rect
                      x="26"
                      y="126"
                      width="80"
                      height="44"
                      rx="10"
                      fill={inputB === 1 ? 'rgba(34, 197, 94, 0.18)' : isDark ? '#111723' : '#FFFFFF'}
                      stroke={inputB === 1 ? '#22C55E' : isDark ? '#334155' : '#CBD5E1'}
                      strokeWidth="2"
                    />
                    <text
                      x="66"
                      y="144"
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="600"
                      fill={isDark ? '#94A3B8' : '#475569'}
                    >
                      INPUT B
                    </text>
                    <text
                      x="66"
                      y="162"
                      textAnchor="middle"
                      fontSize="15"
                      fontWeight="800"
                      fill={inputB === 1 ? '#22C55E' : isDark ? '#E2E8F0' : '#0F172A'}
                    >
                      {inputB} ({inputB === 1 ? 'HIGH' : 'LOW'})
                    </text>
                  </g>
                )}

                {/* Logic Gate Symbol */}
                <GateShapeSvg
                  type={selectedGate}
                  cx={256}
                  cy={110}
                  active={singleOutput === 1}
                  isDark={isDark}
                />

                {/* Output LED Indicator */}
                <g>
                  <circle
                    cx="444"
                    cy="110"
                    r="30"
                    fill={
                      singleOutput === 1
                        ? 'rgba(34, 197, 94, 0.22)'
                        : isDark
                          ? '#111723'
                          : '#F1F5F9'
                    }
                    stroke={singleOutput === 1 ? '#22C55E' : isDark ? '#334155' : '#CBD5E1'}
                    strokeWidth="2.5"
                  />
                  <text
                    x="444"
                    y="105"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill={isDark ? '#94A3B8' : '#475569'}
                  >
                    OUTPUT Q
                  </text>
                  <text
                    x="444"
                    y="125"
                    textAnchor="middle"
                    fontSize="18"
                    fontWeight="800"
                    fill={singleOutput === 1 ? '#22C55E' : isDark ? '#94A3B8' : '#64748B'}
                  >
                    {singleOutput}
                  </text>
                </g>
              </svg>

              {/* Accessible Quick Toggle Controls */}
              <div className="mt-3 pt-3 border-t border-slate-200/15 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInputA((v) => (v === 1 ? 0 : 1))}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      inputA === 1
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                        : isDark
                          ? 'bg-[#121722] text-zinc-300 border-[#263042]'
                          : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Toggle A: {inputA}
                  </button>

                  {!activeGateDef.unary && (
                    <button
                      type="button"
                      onClick={() => setInputB((v) => (v === 1 ? 0 : 1))}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        inputB === 1
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                          : isDark
                            ? 'bg-[#121722] text-zinc-300 border-[#263042]'
                            : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Toggle B: {inputB}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs font-mono">
                  <Lightbulb
                    className={`w-4 h-4 ${
                      singleOutput === 1 ? 'text-emerald-400' : 'text-zinc-500'
                    }`}
                  />
                  <span>
                    Q = <strong className={singleOutput === 1 ? 'text-emerald-400' : ''}>{singleOutput}</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Live Truth Table */}
          <div className={`lg:col-span-5 rounded-2xl border p-4 sm:p-5 space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Live Truth Table ({selectedGate})</h2>
              <span className="text-xs font-mono text-sky-400">{activeGateDef.formula}</span>
            </div>
            <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
              Click any row to inject those inputs into the gate schematic.
            </p>

            <div className="overflow-hidden rounded-xl border border-slate-200/15">
              <table className="w-full text-center text-xs sm:text-sm">
                <thead className={isDark ? 'bg-[#121722] text-zinc-300' : 'bg-slate-100 text-slate-700'}>
                  <tr>
                    <th className="py-2.5 px-3 font-bold">A</th>
                    {!activeGateDef.unary && <th className="py-2.5 px-3 font-bold">B</th>}
                    <th className="py-2.5 px-3 font-bold text-emerald-400">Output Q</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/10 font-mono">
                  {singleTruthTable.map((row, idx) => (
                    <tr
                      key={idx}
                      onClick={() => {
                        setInputA(row.a);
                        if (row.b !== null) setInputB(row.b);
                      }}
                      className={`cursor-pointer transition-colors ${
                        row.isCurrent
                          ? isDark
                            ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                            : 'bg-emerald-50 text-emerald-800 font-bold'
                          : isDark
                            ? 'hover:bg-[#141B29]'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-3">{row.a}</td>
                      {!activeGateDef.unary && <td className="py-2.5 px-3">{row.b}</td>}
                      <td
                        className={`py-2.5 px-3 font-bold ${
                          row.q === 1 ? 'text-emerald-400' : isDark ? 'text-zinc-400' : 'text-slate-500'
                        }`}
                      >
                        {row.q}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={`rounded-xl border p-3 text-xs space-y-1.5 ${subCardBg}`}>
              <p className="font-semibold text-sky-400">Exam Quick Fact</p>
              <p className={isDark ? 'text-zinc-300' : 'text-slate-700'}>
                {selectedGate === 'NAND' || selectedGate === 'NOR'
                  ? `${selectedGate} is a Universal Gate — every Boolean function (AND, OR, NOT, XOR) can be constructed using only ${selectedGate} gates.`
                  : selectedGate === 'XOR'
                    ? 'XOR is the core Sum gate inside binary Half-Adders and Full-Adders (1 + 1 = 0 with carry 1).'
                    : selectedGate === 'AND'
                      ? 'AND computes the Carry bit in binary addition and masks bits in CPU registers.'
                      : `Boolean algebra identity: ${activeGateDef.formula} evaluates directly from logic states 0 (FALSE) and 1 (TRUE).`}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: COMBINATIONAL CIRCUITS & ADDERS */}
      {mode === 'circuits' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'half_adder' as CircuitPresetId, label: 'Half Adder' },
                { id: 'full_adder' as CircuitPresetId, label: 'Full Adder' },
                { id: 'mux_2_1' as CircuitPresetId, label: '2:1 Multiplexer' },
                { id: 'comparator' as CircuitPresetId, label: '1-Bit Comparator' },
                { id: 'cascade' as CircuitPresetId, label: 'Custom 2-Gate Cascade' },
              ].map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setCircuitPreset(preset.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                    circuitPreset === preset.id
                      ? 'bg-sky-500 text-slate-950 border-sky-400 font-bold'
                      : isDark
                        ? 'bg-[#121722] text-zinc-300 border-[#242C3D] hover:border-sky-500/40'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className={`rounded-xl border p-3.5 ${subCardBg}`}>
              <h2 className="text-sm font-bold">{circuitResult.title}</h2>
              <p className={`text-xs mt-1 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                {circuitResult.subtitle}
              </p>
            </div>

            {circuitPreset === 'cascade' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs space-y-1">
                  <span className="font-semibold block">Stage 1 Gate (A, B → M)</span>
                  <select
                    value={cascadeGate1}
                    onChange={(e) => setCascadeGate1(e.target.value as Exclude<GateType, 'NOT'>)}
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                      isDark
                        ? 'bg-[#121722] border-[#263042] text-zinc-100'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  >
                    {(['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'] as const).map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs space-y-1">
                  <span className="font-semibold block">Stage 2 Gate (M, C → Q)</span>
                  <select
                    value={cascadeGate2}
                    onChange={(e) => setCascadeGate2(e.target.value as Exclude<GateType, 'NOT'>)}
                    className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                      isDark
                        ? 'bg-[#121722] border-[#263042] text-zinc-100'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  >
                    {(['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'] as const).map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            {/* Input Controls */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Circuit Inputs
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setCA((v) => (v === 1 ? 0 : 1))}
                  className={`flex-1 min-w-[95px] py-3 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    cA === 1
                      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                      : isDark
                        ? 'bg-[#121722] text-zinc-300 border-[#263042]'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  A = {cA}
                </button>
                <button
                  type="button"
                  onClick={() => setCB((v) => (v === 1 ? 0 : 1))}
                  className={`flex-1 min-w-[95px] py-3 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    cB === 1
                      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                      : isDark
                        ? 'bg-[#121722] text-zinc-300 border-[#263042]'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  B = {cB}
                </button>
                {circuitResult.usesThirdInput && (
                  <button
                    type="button"
                    onClick={() => setCC((v) => (v === 1 ? 0 : 1))}
                    className={`flex-1 min-w-[95px] py-3 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      cC === 1
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                        : isDark
                          ? 'bg-[#121722] text-zinc-300 border-[#263042]'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {circuitResult.thirdLabel} = {cC}
                  </button>
                )}
              </div>
            </div>

            {circuitResult.intermediate && (
              <div className="text-xs font-mono text-sky-400 px-1">
                Signal Trace: {circuitResult.intermediate}
              </div>
            )}

            {/* Live Circuit Outputs */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Live Outputs
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {circuitResult.outputs.map((out) => (
                  <div
                    key={out.label}
                    className={`rounded-xl border p-3.5 text-center transition-all ${
                      out.value === 1
                        ? 'bg-emerald-500/15 border-emerald-500/45'
                        : subCardBg
                    }`}
                  >
                    <div className="text-xs font-bold">{out.label}</div>
                    <div
                      className={`text-2xl font-mono font-extrabold my-1 ${
                        out.value === 1 ? 'text-emerald-400' : isDark ? 'text-zinc-400' : 'text-slate-500'
                      }`}
                    >
                      {out.value}
                    </div>
                    <div className={`text-[11px] font-mono ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                      {out.expr}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Complete Truth Table */}
          <div className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 space-y-3 ${cardBg}`}>
            <h2 className="text-sm font-bold">Complete Circuit Truth Table</h2>
            <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
              Select any row below to test those exact input signals.
            </p>
            <div className="overflow-x-auto rounded-xl border border-slate-200/15">
              <table className="w-full text-center text-xs sm:text-sm">
                <thead className={isDark ? 'bg-[#121722] text-zinc-300' : 'bg-slate-100 text-slate-700'}>
                  <tr>
                    {circuitResult.inputHeaders.map((h) => (
                      <th key={h} className="py-2.5 px-2.5 font-bold">{h}</th>
                    ))}
                    {circuitResult.outputHeaders.map((h) => (
                      <th key={h} className="py-2.5 px-2.5 font-bold text-emerald-400">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/10 font-mono">
                  {circuitResult.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      onClick={() => {
                        setCA(row.inputs[0]);
                        setCB(row.inputs[1]);
                        if (row.inputs.length > 2) setCC(row.inputs[2]);
                      }}
                      className={`cursor-pointer transition-colors ${
                        row.active
                          ? isDark
                            ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                            : 'bg-emerald-50 text-emerald-800 font-bold'
                          : isDark
                            ? 'hover:bg-[#141B29]'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      {row.inputs.map((val, iIdx) => (
                        <td key={iIdx} className="py-2 px-2.5">{val}</td>
                      ))}
                      {row.outputs.map((val, oIdx) => (
                        <td
                          key={oIdx}
                          className={`py-2 px-2.5 font-bold ${
                            val === 1 ? 'text-emerald-400' : isDark ? 'text-zinc-400' : 'text-slate-500'
                          }`}
                        >
                          {val}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODE 3: BINARY / HEX / OCTAL BASE CONVERTER & 8-BIT BITWISE LAB */}
      {mode === 'bases' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Calculator className="w-4 h-4 text-sky-400" />
                Number Base Converter (Bases 2, 8, 10, 16)
              </h2>
              <button
                type="button"
                onClick={() => {
                  setInputRadix(10);
                  setBaseInput('42');
                }}
                className={`text-xs px-2.5 py-1 rounded-lg border flex items-center gap-1 cursor-pointer ${
                  isDark ? 'border-[#263042] text-zinc-300 hover:bg-[#161D2B]' : 'border-slate-200 text-slate-600'
                }`}
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {[
                { r: 10 as const, label: 'Decimal (10)' },
                { r: 2 as const, label: 'Binary (2)' },
                { r: 16 as const, label: 'Hex (16)' },
                { r: 8 as const, label: 'Octal (8)' },
              ].map((b) => (
                <button
                  key={b.r}
                  type="button"
                  onClick={() => {
                    if (parsedBaseResult.valid) {
                      const d = parsedBaseResult.decimal;
                      setBaseInput(
                        b.r === 16 ? d.toString(16).toUpperCase() : d.toString(b.r)
                      );
                    }
                    setInputRadix(b.r);
                  }}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                    inputRadix === b.r
                      ? 'bg-sky-500 text-slate-950 border-sky-400 font-bold'
                      : isDark
                        ? 'bg-[#121722] text-zinc-300 border-[#242C3D]'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={baseInput}
              onChange={(e) => setBaseInput(e.target.value)}
              placeholder={`Enter base-${inputRadix} number...`}
              aria-label="Number to convert"
              className={`w-full px-3.5 py-2.5 rounded-xl border text-base font-mono font-bold outline-none focus:ring-2 focus:ring-sky-500/50 ${
                isDark
                  ? 'bg-[#070A10] border-[#263042] text-white'
                  : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />

            {!parsedBaseResult.valid ? (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
                {parsedBaseResult.error}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { id: 'dec', label: 'Decimal (Base 10)', value: String(parsedBaseResult.decimal) },
                    { id: 'bin', label: 'Binary (Base 2)', value: parsedBaseResult.binary },
                    { id: 'hex', label: 'Hexadecimal (Base 16)', value: `0x${parsedBaseResult.hex}` },
                    { id: 'oct', label: 'Octal (Base 8)', value: parsedBaseResult.octal },
                  ].map((item) => (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${subCardBg}`}
                    >
                      <div className="min-w-0">
                        <div className={`text-[11px] font-semibold ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                          {item.label}
                        </div>
                        <div className="text-sm font-mono font-bold truncate">{item.value}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyValue(item.id, item.value)}
                        className={`p-1.5 rounded-lg border cursor-pointer shrink-0 ${
                          isDark ? 'border-[#263042] text-zinc-400 hover:text-white' : 'border-slate-200 text-slate-500'
                        }`}
                        title="Copy value"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>

                {/* Worked Repeated Division by 2 */}
                <div className={`rounded-xl border p-3.5 space-y-2 ${subCardBg}`}>
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>Repeated Division by 2 (Decimal {parsedBaseResult.decimal} → Binary)</span>
                    <span className="font-mono text-emerald-400">{parsedBaseResult.binary}₂</span>
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1 font-mono text-xs">
                    {parsedBaseResult.divSteps.map((st, idx) => (
                      <div key={idx} className="flex items-center justify-between py-0.5 border-b border-slate-500/10 last:border-0">
                        <span>{st.quotient} ÷ 2 = {st.next}</span>
                        <span className="text-sky-400 font-bold">rem {st.remainder}</span>
                      </div>
                    ))}
                  </div>
                  <p className={`text-[11px] flex items-center gap-1 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                    <ArrowRight className="w-3 h-3 text-emerald-400" />
                    Read remainders from bottom to top: <strong className="font-mono">{parsedBaseResult.binary}</strong>
                  </p>
                </div>
              </>
            )}
          </div>

          {/* 8-Bit Bitwise & Two's Complement Lab */}
          <div className={`lg:col-span-6 rounded-2xl border p-4 sm:p-5 space-y-4 ${cardBg}`}>
            <h2 className="text-sm font-bold">8-Bit Bitwise &amp; Two’s Complement Lab</h2>
            <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
              Test 8-bit unsigned integers (0–255) to inspect bitwise masking and Two’s Complement negation.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-semibold block">Byte A (0–255)</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={bitOpA}
                  onChange={(e) => setBitOpA(Number(e.target.value))}
                  className={`w-full px-3 py-2 rounded-xl border font-mono font-bold ${
                    isDark ? 'bg-[#070A10] border-[#263042] text-white' : 'bg-slate-50 border-slate-300'
                  }`}
                />
                <span className="block font-mono text-[11px] text-sky-400">{bitOpsSummary.aBin}</span>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-semibold block">Byte B (0–255)</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={bitOpB}
                  onChange={(e) => setBitOpB(Number(e.target.value))}
                  className={`w-full px-3 py-2 rounded-xl border font-mono font-bold ${
                    isDark ? 'bg-[#070A10] border-[#263042] text-white' : 'bg-slate-50 border-slate-300'
                  }`}
                />
                <span className="block font-mono text-[11px] text-sky-400">{bitOpsSummary.bBin}</span>
              </label>
            </div>

            <div className="space-y-2 font-mono text-xs">
              {[
                { op: 'A AND B (A & B)', val: bitOpsSummary.andVal },
                { op: 'A OR B (A | B)', val: bitOpsSummary.orVal },
                { op: 'A XOR B (A ^ B)', val: bitOpsSummary.xorVal },
                { op: '1’s Complement (~A)', val: bitOpsSummary.notAVal },
                { op: '2’s Complement (-A)', val: bitOpsSummary.twosCompA },
              ].map((row) => (
                <div
                  key={row.op}
                  className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${subCardBg}`}
                >
                  <span className="font-sans font-semibold">{row.op}</span>
                  <div className="text-right">
                    <span className="text-emerald-400 font-bold">
                      {row.val.toString(2).padStart(8, '0')}
                    </span>
                    <span className={`ml-2.5 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                      ({row.val})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
