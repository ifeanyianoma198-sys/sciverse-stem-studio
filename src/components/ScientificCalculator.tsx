import React, { useState, useEffect, useRef } from 'react';
import {
  AngleMode,
  evaluateExpression,
  formatNum,
  formatDMS,
  formatEngineering,
  getClassWizFormats,
  primeFactorization,
} from '../services/mathEngine';
import { StepSolutionCard } from './StepSolutionCard';
import { StepSolution, HistoryItem } from '../types';
import { saveToHistory, getHistory } from '../services/historyStorage';
import { useAppLanguage } from '../contexts/LanguageContext';
import { StemArcadePanel } from './StemArcadePanel';
import {
  History,
  Delete,
  Sparkles,
  Palette,
  Settings,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  X,
  Compass,
  Calculator,
} from 'lucide-react';

interface Props {
  onOpenHistory?: () => void;
  onOpenSearch?: () => void;
  onNavigateTab?: (tab: string) => void;
}

type LcdMenuMode = 'none' | 'home' | 'catalog' | 'format' | 'vars' | 'const' | 'conv';
type CatalogCategory = 'calculus' | 'prob' | 'number' | 'hyperbolic' | 'coord';

const CASIO_CONSTANTS = [
  { id: 'c', label: 'c (Speed of light)', val: '299792458' },
  { id: 'g', label: 'g (Std gravity)', val: '9.80665' },
  { id: 'G', label: 'G (Grav const)', val: '6.6743e-11' },
  { id: 'h', label: 'h (Planck)', val: '6.62607e-34' },
  { id: 'Na', label: 'Nₐ (Avogadro)', val: '6.02214e23' },
  { id: 'R', label: 'R (Gas const)', val: '8.31446' },
  { id: 'k', label: 'k (Boltzmann)', val: '1.38065e-23' },
  { id: 'e_q', label: 'e (Elem charge)', val: '1.60218e-19' },
  { id: 'eps0', label: 'ε₀ (Permittivity)', val: '8.85419e-12' },
  { id: 'me', label: 'mₑ (Electron mass)', val: '9.10938e-31' },
];

const CASIO_CONVERSIONS = [
  { id: 'kmh_ms', label: 'km/h → m/s', factor: '* (1000 / 3600)' },
  { id: 'ms_kmh', label: 'm/s → km/h', factor: '* 3.6' },
  { id: 'in_cm', label: 'inch → cm', factor: '* 2.54' },
  { id: 'cm_in', label: 'cm → inch', factor: '/ 2.54' },
  { id: 'mi_km', label: 'mile → km', factor: '* 1.609344' },
  { id: 'atm_pa', label: 'atm → kPa', factor: '* 101.325' },
  { id: 'cal_j', label: 'cal → J', factor: '* 4.184' },
  { id: 'ev_j', label: 'eV → J', factor: '* 1.60218e-19' },
];

const SMART_TOKENS = [
  'asinh(',
  'acosh(',
  'atanh(',
  'sinh(',
  'cosh(',
  'tanh(',
  'asin(',
  'acos(',
  'atan(',
  'acot(',
  'sin(',
  'cos(',
  'tan(',
  'cot(',
  'integrate(',
  'd/dx(',
  'log_(',
  'nthRoot(',
  'RanInt(',
  'PreAns',
  'floor(',
  'ceil(',
  'sqrt(',
  'cbrt(',
  'abs(',
  'gcd(',
  'lcm(',
  'nPr(',
  'nCr(',
  'Pol(',
  'Rec(',
  'log(',
  'ln(',
  'Ran#',
  'Ans',
  'mod ',
  ' × 10^',
  'ˣ√(',
  '³√(',
  '√(',
  'Σ(',
  '∏(',
  '∫(',
  ' + ',
  ' − ',
  ' × ',
  ' ÷ ',
];

export const ScientificCalculator: React.FC<Props> = ({
  onOpenHistory,
  onOpenSearch,
  onNavigateTab,
}) => {
  const { t } = useAppLanguage();

  // Core Expression & Cursor State
  const [expression, setExpression] = useState<string>('');
  const [cursorPos, setCursorPos] = useState<number>(0);
  const [previousExpression, setPreviousExpression] = useState<string>('');
  const [lastResultStr, setLastResultStr] = useState<string>('');
  const [lastNumericResult, setLastNumericResult] = useState<number | null>(null);
  const [formatBadge, setFormatBadge] = useState<string>('DEC');
  const [formatIndex, setFormatIndex] = useState<number>(0);
  const [engStep, setEngStep] = useState<number | null>(null);
  const [coordSecondary, setCoordSecondary] = useState<string>('');

  // Casio Hardware Modes & Registers
  const [angleMode, setAngleMode] = useState<AngleMode>('deg');
  const [fixDigits, setFixDigits] = useState<number | null>(null); // null = NORM
  const [isShift, setIsShift] = useState<boolean>(false);
  const [isAlpha, setIsAlpha] = useState<boolean>(false);
  const [isHyp, setIsHyp] = useState<boolean>(false);
  const [isStoPending, setIsStoPending] = useState<boolean>(false);

  const [variables, setVariables] = useState<Record<string, number>>({
    A: 0,
    B: 0,
    C: 0,
    D: 0,
    E: 0,
    F: 0,
    M: 0,
    x: 0,
    y: 0,
    Ans: 0,
    PreAns: 0,
  });

  // LCD Overlay Menus & Solution State
  const [lcdMenu, setLcdMenu] = useState<LcdMenuMode>('none');
  const [catalogCat, setCatalogCat] = useState<CatalogCategory>('calculus');
  const [previewResult, setPreviewResult] = useState<string>('');
  const [lastSolution, setLastSolution] = useState<StepSolution | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recentHistory, setRecentHistory] = useState<HistoryItem[]>([]);
  const [historyCount, setHistoryCount] = useState<number>(0);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const [mobileSheet, setMobileSheet] = useState<'none' | 'steps' | 'history'>('none');
  const [desktopRightTab, setDesktopRightTab] = useState<'arcade' | 'steps'>('arcade');

  const cursorAnchorRef = useRef<HTMLSpanElement>(null);

  const formatDisplayVal = (n: number): string => {
    if (fixDigits !== null && isFinite(n)) {
      return n.toFixed(fixDigits);
    }
    return formatNum(n, 9);
  };

  const formatMathDisplay = (expr: string): string => {
    if (!expr) return '';
    return expr
      .replace(/\*/g, '×')
      .replace(/\blog_\(/g, 'logBase(')
      .replace(/\^2\b/g, '²')
      .replace(/\^3\b/g, '³')
      .replace(/\^\(-1\)/g, '⁻¹')
      .replace(/\bpi\b/gi, 'π');
  };

  const formatMathResult = (val: string): string => {
    if (!val) return '';
    return val
      .replace(/-Infinity/gi, '−∞')
      .replace(/\bInfinity\b/gi, '∞')
      .replace(/^-/, '−');
  };

  const refreshHistory = () => {
    try {
      const all = getHistory();
      setHistoryCount(all.length);
      setRecentHistory(all.slice(0, 6));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshHistory();
    window.addEventListener('smartsolve_history_changed', refreshHistory);
    return () => {
      window.removeEventListener('smartsolve_history_changed', refreshHistory);
    };
  }, []);

  useEffect(() => {
    cursorAnchorRef.current?.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
  }, [cursorPos, expression]);

  // Live preview evaluation
  useEffect(() => {
    if (!expression.trim()) {
      setPreviewResult('');
      setErrorMsg(null);
      return;
    }
    try {
      const res = evaluateExpression(expression, angleMode, variables);
      setPreviewResult(formatDisplayVal(res.result));
      setErrorMsg(null);
    } catch {
      setPreviewResult('');
    }
  }, [expression, angleMode, fixDigits, variables]);

  const triggerHaptic = () => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(6);
      } catch {
        // ignore
      }
    }
  };

  // Clear modifiers after key action
  const resetModifiers = () => {
    setIsShift(false);
    setIsAlpha(false);
    setIsHyp(false);
  };

  // Store numeric value into register A-F, M, x, y
  const storeVariable = (varName: string) => {
    let valToStore = lastNumericResult;
    if (valToStore === null && expression.trim()) {
      try {
        valToStore = evaluateExpression(expression, angleMode, variables).result;
      } catch {
        valToStore = null;
      }
    }
    if (valToStore === null || isNaN(valToStore)) {
      setErrorMsg('No valid value to store');
      setIsStoPending(false);
      return;
    }
    setVariables((prev) => ({ ...prev, [varName]: valToStore! }));
    setPreviousExpression(`${formatDisplayVal(valToStore)} → ${varName}`);
    setLastResultStr(formatDisplayVal(valToStore));
    setLastNumericResult(valToStore);
    setFormatBadge(`STO ${varName}`);
    setIsStoPending(false);
    setLcdMenu('none');
    resetModifiers();
  };

  // Insert token at exact cursor position
  const handleInsert = (token: string) => {
    triggerHaptic();
    setErrorMsg(null);
    setLcdMenu('none');

    // If STO is armed and token is a variable letter, store directly
    if (isStoPending && ['A', 'B', 'C', 'D', 'E', 'F', 'M', 'x', 'y'].includes(token)) {
      storeVariable(token);
      return;
    }

    // Casio UX: if cursor is right after evaluating an expression and user presses an operator, chain onto Ans
    let targetExpr = expression;
    let targetCursor = cursorPos;
    const isBinaryOp = [' + ', ' − ', ' × ', ' ÷ ', '^', ' mod ', 'P', 'C'].includes(token);
    if (
      !targetExpr &&
      lastNumericResult !== null &&
      isBinaryOp
    ) {
      targetExpr = 'Ans';
      targetCursor = 3;
    }

    const before = targetExpr.slice(0, targetCursor);
    const after = targetExpr.slice(targetCursor);
    const nextExpr = before + token + after;
    setExpression(nextExpr);
    setCursorPos(targetCursor + token.length);
    resetModifiers();
  };

  // Smart token backspace at cursor position (Casio Natural V.P.A.M. behavior)
  const handleDeleteAtCursor = () => {
    triggerHaptic();
    setErrorMsg(null);
    if (lcdMenu !== 'none') {
      setLcdMenu('none');
      return;
    }
    if (cursorPos <= 0) return;

    const before = expression.slice(0, cursorPos);
    const after = expression.slice(cursorPos);

    for (const tok of SMART_TOKENS) {
      if (before.endsWith(tok)) {
        const nextBefore = before.slice(0, -tok.length);
        setExpression(nextBefore + after);
        setCursorPos(nextBefore.length);
        return;
      }
    }

    const nextBefore = before.slice(0, -1);
    setExpression(nextBefore + after);
    setCursorPos(nextBefore.length);
  };

  const handleClear = () => {
    triggerHaptic();
    if (isShift) {
      // SHIFT + AC = Clear Variables & History Cursor
      setVariables((prev) => ({ ...prev, A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, M: 0, x: 0, y: 0 }));
    }
    setExpression('');
    setCursorPos(0);
    setPreviousExpression('');
    setLastResultStr('');
    setLastNumericResult(null);
    setPreviewResult('');
    setCoordSecondary('');
    setErrorMsg(null);
    setFormatBadge('DEC');
    setFormatIndex(0);
    setEngStep(null);
    setIsStoPending(false);
    setLcdMenu('none');
    setHistoryCursor(-1);
    resetModifiers();
  };

  // Execute calculation (= / EXE / OK)
  const handleCalculate = () => {
    triggerHaptic();
    if (lcdMenu !== 'none') {
      setLcdMenu('none');
      return;
    }

    const raw = expression.trim();
    if (!raw) {
      // Pressing = on empty input repeats last expression if available
      if (previousExpression && !previousExpression.includes('→')) {
        setExpression(previousExpression);
        setCursorPos(previousExpression.length);
      }
      return;
    }

    try {
      // Check if expression is an equation with `=` (SOLVE behavior)
      if (raw.includes('=') && !raw.includes('==')) {
        const [lhs, rhs] = raw.split('=');
        if (lhs && rhs) {
          const f = (xVal: number) =>
            evaluateExpression(`(${lhs}) - (${rhs})`, angleMode, { ...variables, x: xVal, X: xVal }).result;
          let xGuess = variables.x || 1;
          for (let iter = 0; iter < 50; iter++) {
            const fx = f(xGuess);
            if (Math.abs(fx) < 1e-10) break;
            const h = 1e-6;
            const dfx = (f(xGuess + h) - f(xGuess - h)) / (2 * h);
            if (Math.abs(dfx) < 1e-12) break;
            xGuess = xGuess - fx / dfx;
          }
          const finalVal = Math.abs(xGuess) < 1e-11 ? 0 : xGuess;
          const finalStr = formatDisplayVal(finalVal);
          setVariables((prev) => ({
            ...prev,
            x: finalVal,
            PreAns: prev.Ans,
            Ans: finalVal,
          }));
          setPreviousExpression(raw);
          setLastNumericResult(finalVal);
          setLastResultStr(`x = ${finalStr}`);
          setFormatBadge('SOLVE');
          setCoordSecondary(`L − R = ${formatNum(f(finalVal), 8)}`);
          setErrorMsg(null);
          setExpression('');
          setCursorPos(0);

          const sol: StepSolution = {
            title: 'Casio Numerical Equation Solve',
            category: 'Scientific',
            problemStatement: raw,
            formula: 'Newton-Raphson Iteration: xₙ₊₁ = xₙ − f(xₙ)/f′(xₙ)',
            substitution: `${lhs} − (${rhs}) = 0`,
            steps: [
              `Equation: ${raw}`,
              `Solved numerically for x`,
              `Root: x = ${finalStr}`,
              `Verification residual: ${formatNum(f(finalVal), 10)}`,
            ],
            finalAnswer: `x = ${finalStr}`,
          };
          setLastSolution(sol);
          saveToHistory(sol);
          resetModifiers();
          return;
        }
      }

      const evalRes = evaluateExpression(raw, angleMode, variables);
      const val = evalRes.result;
      const finalStr = formatDisplayVal(val);

      // Update Ans, PreAns, and x/y if Pol/Rec was run
      setVariables((prev) => ({
        ...prev,
        PreAns: prev.Ans,
        Ans: val,
        ...(evalRes.coordPair
          ? { x: evalRes.coordPair.valA, y: evalRes.coordPair.valB }
          : {}),
      }));

      setPreviousExpression(raw);
      setLastNumericResult(val);
      setFormatIndex(0);
      setEngStep(null);

      if (evalRes.coordPair) {
        const p = evalRes.coordPair;
        setLastResultStr(`${p.labelA} = ${formatNum(p.valA, 6)}`);
        setCoordSecondary(`${p.labelB} = ${formatNum(p.valB, 6)}`);
        setFormatBadge(p.labelA === 'r' ? 'POL' : 'REC');
      } else {
        // Default Casio exact display if a clean fraction/π/surd exists, otherwise decimal
        const formats = getClassWizFormats(val, angleMode);
        const exact = formats.find((f) => f.label !== 'Decimal' && f.label !== 'DMS (°′″)' && f.label !== 'Mixed');
        if (exact && !raw.includes('.')) {
          setLastResultStr(exact.value);
          setFormatBadge(exact.label.toUpperCase());
          const idx = formats.findIndex((f) => f.value === exact.value);
          setFormatIndex(idx >= 0 ? idx : 0);
        } else {
          setLastResultStr(finalStr);
          setFormatBadge('DEC');
          const idx = formats.findIndex((f) => f.label === 'Decimal');
          setFormatIndex(idx >= 0 ? idx : 0);
        }
        setCoordSecondary('');
      }

      const solution: StepSolution = {
        title: 'Casio ClassWiz Calculation',
        category: 'Scientific',
        problemStatement: raw,
        formula: 'BODMAS / Natural V.P.A.M. Evaluation',
        substitution: raw,
        steps: [
          `Input: ${raw}`,
          `Angle Unit: ${angleMode.toUpperCase()}`,
          ...evalRes.steps.filter((s) => !s.startsWith('Original') && !s.startsWith('Angle')),
        ],
        finalAnswer: finalStr,
      };

      setLastSolution(solution);
      saveToHistory(solution);
      setDesktopRightTab('steps');
      setExpression('');
      setCursorPos(0);
      setErrorMsg(null);
      setHistoryCursor(-1);
      resetModifiers();
    } catch (err: any) {
      setErrorMsg(err.message || 'Syntax ERROR');
    }
  };

  // Directional D-Pad Navigation (True Casio ClassWiz Cursor + History Replay!)
  const handleDpad = (direction: 'up' | 'down' | 'left' | 'right' | 'center') => {
    triggerHaptic();

    if (direction === 'center') {
      handleCalculate();
      return;
    }

    if (direction === 'left') {
      if (!expression && previousExpression && !previousExpression.includes('→')) {
        setExpression(previousExpression);
        setCursorPos(previousExpression.length);
        return;
      }
      setCursorPos((pos) => Math.max(0, pos - 1));
      return;
    }

    if (direction === 'right') {
      if (!expression && previousExpression && !previousExpression.includes('→')) {
        setExpression(previousExpression);
        setCursorPos(0);
        return;
      }
      setCursorPos((pos) => Math.min(expression.length, pos + 1));
      return;
    }

    const all = getHistory();
    if (direction === 'up') {
      if (all.length === 0) return;
      const nextIdx = Math.min(all.length - 1, historyCursor + 1);
      setHistoryCursor(nextIdx);
      const item = all[nextIdx];
      if (item) {
        const loaded = item.problemStatement || item.finalAnswer;
        setExpression(loaded);
        setCursorPos(loaded.length);
      }
      return;
    }

    if (direction === 'down') {
      if (historyCursor <= 0) {
        setHistoryCursor(-1);
        setExpression('');
        setCursorPos(0);
        return;
      }
      const prevIdx = historyCursor - 1;
      setHistoryCursor(prevIdx);
      const item = all[prevIdx];
      if (item) {
        const loaded = item.problemStatement || item.finalAnswer;
        setExpression(loaded);
        setCursorPos(loaded.length);
      }
    }
  };

  // Casio S⇔D / FORMAT toggle
  const handleFormatCycle = () => {
    triggerHaptic();
    if (lastNumericResult === null) {
      if (expression.trim()) {
        handleCalculate();
      }
      return;
    }
    const formats = getClassWizFormats(lastNumericResult, angleMode);
    if (formats.length === 0) return;
    const nextIdx = (formatIndex + 1) % formats.length;
    setFormatIndex(nextIdx);
    setEngStep(null);
    setLastResultStr(formats[nextIdx].value);
    setFormatBadge(formats[nextIdx].label.toUpperCase());
    resetModifiers();
  };

  // Casio ENG / SHIFT+ENG (←) engineering exponent cycling
  const handleEngKey = () => {
    triggerHaptic();
    if (isAlpha) {
      handleInsert('cot(');
      return;
    }
    if (isShift && !expression.trim() && lastNumericResult === null) {
      handleInsert('i');
      return;
    }
    if (lastNumericResult !== null && !expression.trim()) {
      const nextStep = engStep === null ? 0 : isShift ? engStep - 1 : engStep + 1;
      setEngStep(nextStep);
      setLastResultStr(formatEngineering(lastNumericResult, nextStep));
      setFormatBadge('ENG');
      resetModifiers();
      return;
    }
    handleInsert(' × 10^');
  };

  // Casio ° ′ ″ / SHIFT+FACT
  const handleDmsOrFact = () => {
    triggerHaptic();
    if (isAlpha) {
      handleInsert('B');
      return;
    }
    if (isShift) {
      const target = lastNumericResult ?? (previewResult ? parseFloat(previewResult) : null);
      if (target !== null && isFinite(target)) {
        const factored = primeFactorization(target);
        setLastNumericResult(target);
        setLastResultStr(factored);
        setFormatBadge('FACT');
        resetModifiers();
        return;
      }
    }
    if (lastNumericResult !== null && !expression.trim()) {
      if (formatBadge === 'DMS') {
        setLastResultStr(formatDisplayVal(lastNumericResult));
        setFormatBadge('DEC');
      } else {
        setLastResultStr(formatDMS(lastNumericResult));
        setFormatBadge('DMS');
      }
      resetModifiers();
      return;
    }
    handleInsert('°');
  };

  // Memory M+ / M-
  const handleMemoryPlusMinus = () => {
    triggerHaptic();
    if (isAlpha) {
      handleInsert('M');
      return;
    }
    let val = lastNumericResult;
    if (expression.trim()) {
      try {
        val = evaluateExpression(expression, angleMode, variables).result;
      } catch {
        val = null;
      }
    }
    if (val === null || isNaN(val)) return;
    const delta = isShift ? -val : val;
    setVariables((prev) => ({ ...prev, M: prev.M + delta }));
    setPreviousExpression(isShift ? `M − ${formatNum(val)}` : `M + ${formatNum(val)}`);
    setLastResultStr(formatDisplayVal(variables.M + delta));
    setFormatBadge('MEM M');
    resetModifiers();
  };

  // Physical Keyboard Support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key >= '0' && e.key <= '9') handleInsert(e.key);
      else if (e.key === '.') handleInsert('.');
      else if (e.key === '+') handleInsert(' + ');
      else if (e.key === '-') handleInsert(' − ');
      else if (e.key === '*') handleInsert(' × ');
      else if (e.key === '/') {
        e.preventDefault();
        handleInsert(' ÷ ');
      } else if (e.key === '^') handleInsert('^');
      else if (e.key === '(' || e.key === ')') handleInsert(e.key);
      else if (e.key === '%') handleInsert('%');
      else if (e.key === ',') handleInsert(', ');
      else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        handleCalculate();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteAtCursor();
      } else if (e.key === 'Escape') {
        handleClear();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleDpad('left');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleDpad('right');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleDpad('up');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleDpad('down');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const cycleAngleMode = () => {
    triggerHaptic();
    setAngleMode((prev) => (prev === 'deg' ? 'rad' : prev === 'rad' ? 'grad' : 'deg'));
  };

  const handleOpenMathTool = (tab: string) => {
    setLcdMenu('none');
    onNavigateTab?.(tab);
  };

  const currentFormats =
    lastNumericResult !== null ? getClassWizFormats(lastNumericResult, angleMode) : [];

  const renderExpressionWithCursor = () => {
    const leftText = formatMathDisplay(expression.slice(0, cursorPos));
    const rightText = formatMathDisplay(expression.slice(cursorPos));
    return (
      <div className="flex items-center whitespace-nowrap font-mono text-[13px] sm:text-[15px] font-bold text-[#0F1612] tracking-tight overflow-x-auto scrollbar-none">
        <span>{leftText}</span>
        <span
          ref={cursorAnchorRef}
          className="inline-block w-[2px] h-4 bg-[#7C3AED] animate-pulse mx-[0.5px] shrink-0 rounded-full"
        />
        <span>{rightText}</span>
      </div>
    );
  };

  const hasNonZeroM = Math.abs(variables.M) > 1e-12;

  return (
    <div className="w-full max-w-5xl mx-auto px-1 sm:px-2 pb-2 select-none">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-center gap-4">
        {/* =========================================================
            COMPACT CASIO fx-991CW CLASSWIZ HARDWARE CHASSIS
            Fits comfortably in a single viewport without scrolling
            ========================================================= */}
        <div
          className="w-full max-w-[356px] sm:max-w-[372px] mx-auto lg:mx-0 shrink-0 rounded-[22px] p-2.5 sm:p-3 border border-[#323843] relative overflow-hidden"
          style={{
            backgroundColor: '#14161A',
            backgroundImage:
              'radial-gradient(#262B33 0.8px, transparent 0.8px), radial-gradient(#262B33 0.8px, #14161A 0.8px)',
            backgroundSize: '8px 8px',
            backgroundPosition: '0 0, 4px 4px',
            boxShadow: '0 20px 45px -12px rgba(0, 0, 0, 0.85), inset 0 1px 1px rgba(255, 255, 255, 0.1)',
          }}
        >
          {/* Top Brand + Solar Cell + Status Strip */}
          <div className="flex items-center justify-between px-1.5 mb-1 text-[9px] font-mono font-bold tracking-wider">
            <div className="flex items-center gap-1.5">
              <span className="text-zinc-200 font-black tracking-widest">CASIO</span>
              <span className="text-[8px] text-zinc-400">fx-991CW</span>
              <span className="text-[7px] px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                CLASSWIZ
              </span>
            </div>
            {/* Authentic Solar Panel Strip */}
            <div
              className="w-16 h-3 rounded border border-[#2C313A] grid grid-cols-4 overflow-hidden"
              style={{ backgroundColor: '#2A1D1B' }}
              title="Two Way Power"
            >
              <div className="border-r border-[#473430]" />
              <div className="border-r border-[#473430]" />
              <div className="border-r border-[#473430]" />
              <div />
            </div>
          </div>

          {/* LCD Status Indicators */}
          <div className="flex items-center justify-between text-[9px] font-mono px-1.5 mb-1 font-bold">
            <div className="flex items-center gap-1.5">
              <span className={isShift ? 'px-1 rounded bg-[#FBBF24] text-black' : 'text-zinc-600'}>
                S
              </span>
              <span className={isAlpha ? 'px-1 rounded bg-[#A855F7] text-white' : 'text-zinc-600'}>
                A
              </span>
              <span className={isStoPending ? 'px-1 rounded bg-emerald-400 text-black' : 'text-zinc-600'}>
                STO
              </span>
              <span className={isHyp ? 'text-sky-400' : 'text-zinc-600'}>HYP</span>
              <span className={hasNonZeroM ? 'text-emerald-400' : 'text-zinc-600'}>M</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={cycleAngleMode}
                className="px-1.5 py-0.2 rounded bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/30 hover:bg-[#22C55E]/25 cursor-pointer"
                title="Cycle Angle Unit (DEG / RAD / GRAD)"
              >
                {angleMode === 'deg' ? 'D' : angleMode === 'rad' ? 'R' : 'G'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setFixDigits((prev) => (prev === null ? 2 : prev === 2 ? 4 : prev === 4 ? 6 : null))
                }
                className="text-zinc-300 hover:text-white cursor-pointer"
                title="Cycle Decimal Precision (NORM / FIX2 / FIX4 / FIX6)"
              >
                {fixDigits === null ? 'NORM' : `FIX${fixDigits}`}
              </button>
              <span className="text-zinc-400">MATH</span>
            </div>
          </div>

          {/* =========================================================
              NATURAL V.P.A.M. DOT-MATRIX LCD DISPLAY (78px-84px compact)
              Also renders ClassWiz HOME / CATALOG / FORMAT / CONST / VAR overlays
              ========================================================= */}
          <div
            className="rounded-xl px-2.5 py-1.5 mb-1.5 relative overflow-hidden border border-[#84998A] flex flex-col justify-between h-[82px] sm:h-[86px]"
            style={{
              backgroundColor: '#C5D8CD',
              boxShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.35), 0 1px 2px rgba(255,255,255,0.08)',
            }}
          >
            {lcdMenu === 'none' ? (
              <>
                {/* Top Line: Previous Expression / STO Prompt / Error */}
                <div className="flex items-center justify-between font-mono text-[10px] sm:text-[11px] text-[#223027] min-h-[16px]">
                  {isStoPending ? (
                    <span className="font-black text-[#0F5132] animate-pulse">
                      STO → Tap variable [A–F, M, x, y]
                    </span>
                  ) : errorMsg ? (
                    <span className="font-bold text-rose-700 truncate">{errorMsg}</span>
                  ) : (
                    <span className="truncate opacity-80">
                      {previousExpression ? formatMathDisplay(previousExpression) : ''}
                    </span>
                  )}
                  <span className="text-[8px] font-bold px-1 rounded bg-[#18221C]/10 text-[#18221C] shrink-0 ml-1">
                    {formatBadge}
                  </span>
                </div>

                {/* Middle Line: Active Input Expression with Blinking Cursor */}
                <div className="min-h-[22px] flex items-center">{renderExpressionWithCursor()}</div>

                {/* Bottom Line: Evaluated Result + Live Preview + Coord Y/θ */}
                <div className="flex items-center justify-between pt-0.5 border-t border-[#9EB2A4]/70 min-h-[24px] font-mono">
                  <span className="text-[10px] font-semibold text-[#1A4D31] truncate mr-2">
                    {coordSecondary
                      ? coordSecondary
                      : previewResult && expression
                      ? `= ${formatMathResult(previewResult)}`
                      : ''}
                  </span>
                  <span className="text-base sm:text-lg font-black text-[#0A100D] truncate text-right">
                    {lastResultStr ? formatMathResult(lastResultStr) : ''}
                  </span>
                </div>
              </>
            ) : (
              /* Interactive ClassWiz LCD Sub-Menus */
              <div className="h-full flex flex-col justify-between text-[#0E1612] font-mono">
                <div className="flex items-center justify-between border-b border-[#8AA092] pb-0.5 text-[10px] font-black">
                  <span>
                    {lcdMenu === 'home' && 'HOME · MODE & LABS'}
                    {lcdMenu === 'catalog' && 'CATALOG · FUNCTIONS'}
                    {lcdMenu === 'format' && 'FORMAT · DISPLAY'}
                    {lcdMenu === 'vars' && 'VARIABLES (TAP TO INSERT)'}
                    {lcdMenu === 'const' && 'SCIENTIFIC CONSTANTS'}
                    {lcdMenu === 'conv' && 'UNIT CONVERSIONS'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLcdMenu('none')}
                    className="px-1 rounded bg-[#1A261F]/15 hover:bg-[#1A261F]/25 text-[9px] cursor-pointer"
                  >
                    ESC ✕
                  </button>
                </div>

                {/* Menu Body */}
                <div className="flex-1 overflow-y-auto scrollbar-none py-0.5 text-[10px]">
                  {lcdMenu === 'home' && (
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setAngleMode('deg');
                          setLcdMenu('none');
                        }}
                        className={`px-1 py-0.5 rounded font-bold cursor-pointer ${
                          angleMode === 'deg' ? 'bg-[#12261C] text-white' : 'bg-black/10'
                        }`}
                      >
                        1:DEG
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAngleMode('rad');
                          setLcdMenu('none');
                        }}
                        className={`px-1 py-0.5 rounded font-bold cursor-pointer ${
                          angleMode === 'rad' ? 'bg-[#12261C] text-white' : 'bg-black/10'
                        }`}
                      >
                        2:RAD
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAngleMode('grad');
                          setLcdMenu('none');
                        }}
                        className={`px-1 py-0.5 rounded font-bold cursor-pointer ${
                          angleMode === 'grad' ? 'bg-[#12261C] text-white' : 'bg-black/10'
                        }`}
                      >
                        3:GRAD
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenMathTool('equation')}
                        className="px-1 py-0.5 rounded bg-black/10 hover:bg-black/20 font-bold cursor-pointer"
                      >
                        4:Eqn/Sim
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenMathTool('matrix_lab')}
                        className="px-1 py-0.5 rounded bg-black/10 hover:bg-black/20 font-bold cursor-pointer"
                      >
                        5:Matrix
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenMathTool('statistics_lab')}
                        className="px-1 py-0.5 rounded bg-black/10 hover:bg-black/20 font-bold cursor-pointer"
                      >
                        6:Stats
                      </button>
                    </div>
                  )}

                  {lcdMenu === 'catalog' && (
                    <div className="space-y-1">
                      <div className="flex gap-1 overflow-x-auto scrollbar-none">
                        {(
                          [
                            ['calculus', 'Calc'],
                            ['prob', 'Prob'],
                            ['number', 'Num'],
                            ['hyperbolic', 'Hyp'],
                            ['coord', 'Coord'],
                          ] as Array<[CatalogCategory, string]>
                        ).map(([cat, lbl]) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setCatalogCat(cat)}
                            className={`px-1.5 py-0.2 rounded font-bold cursor-pointer ${
                              catalogCat === cat ? 'bg-[#12261C] text-white' : 'bg-black/10'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {catalogCat === 'calculus' &&
                          ['integrate(', 'd/dx(', 'Σ(', '∏('].map((fn) => (
                            <button
                              key={fn}
                              type="button"
                              onClick={() => handleInsert(fn)}
                              className="px-1.5 py-0.5 rounded bg-black/10 hover:bg-black/20 font-bold cursor-pointer"
                            >
                              {fn}
                            </button>
                          ))}
                        {catalogCat === 'prob' &&
                          ['!', 'nPr(', 'nCr(', 'Ran#', 'RanInt('].map((fn) => (
                            <button
                              key={fn}
                              type="button"
                              onClick={() => handleInsert(fn)}
                              className="px-1.5 py-0.5 rounded bg-black/10 hover:bg-black/20 font-bold cursor-pointer"
                            >
                              {fn}
                            </button>
                          ))}
                        {catalogCat === 'number' &&
                          ['abs(', 'gcd(', 'lcm(', 'ceil(', 'floor(', ' mod '].map((fn) => (
                            <button
                              key={fn}
                              type="button"
                              onClick={() => handleInsert(fn)}
                              className="px-1.5 py-0.5 rounded bg-black/10 hover:bg-black/20 font-bold cursor-pointer"
                            >
                              {fn.trim()}
                            </button>
                          ))}
                        {catalogCat === 'hyperbolic' &&
                          ['sinh(', 'cosh(', 'tanh(', 'asinh(', 'acosh(', 'atanh('].map((fn) => (
                            <button
                              key={fn}
                              type="button"
                              onClick={() => handleInsert(fn)}
                              className="px-1.5 py-0.5 rounded bg-black/10 hover:bg-black/20 font-bold cursor-pointer"
                            >
                              {fn}
                            </button>
                          ))}
                        {catalogCat === 'coord' &&
                          ['Pol(', 'Rec(', '°'].map((fn) => (
                            <button
                              key={fn}
                              type="button"
                              onClick={() => handleInsert(fn)}
                              className="px-1.5 py-0.5 rounded bg-black/10 hover:bg-black/20 font-bold cursor-pointer"
                            >
                              {fn}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                  {lcdMenu === 'format' && (
                    <div className="flex flex-wrap gap-1">
                      {currentFormats.length === 0 ? (
                        <span>Calculate an expression first to format.</span>
                      ) : (
                        currentFormats.map((fmt, idx) => (
                          <button
                            key={fmt.label}
                            type="button"
                            onClick={() => {
                              setFormatIndex(idx);
                              setLastResultStr(fmt.value);
                              setFormatBadge(fmt.label.toUpperCase());
                              setLcdMenu('none');
                            }}
                            className="px-1.5 py-0.5 rounded bg-black/10 hover:bg-[#12261C] hover:text-white font-bold cursor-pointer"
                          >
                            {fmt.label}: {fmt.value}
                          </button>
                        ))
                      )}
                    </div>
                  )}

                  {lcdMenu === 'vars' && (
                    <div className="grid grid-cols-3 gap-1">
                      {['A', 'B', 'C', 'D', 'E', 'F', 'M', 'x', 'y'].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => {
                            if (isStoPending) storeVariable(v);
                            else handleInsert(v);
                          }}
                          className="px-1 py-0.5 rounded bg-black/10 hover:bg-[#12261C] hover:text-white font-bold text-left truncate cursor-pointer"
                        >
                          {v}={formatNum(variables[v] ?? 0, 4)}
                        </button>
                      ))}
                    </div>
                  )}

                  {lcdMenu === 'const' && (
                    <div className="grid grid-cols-2 gap-1">
                      {CASIO_CONSTANTS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleInsert(c.val)}
                          className="px-1 py-0.5 rounded bg-black/10 hover:bg-[#12261C] hover:text-white font-bold text-left truncate cursor-pointer"
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {lcdMenu === 'conv' && (
                    <div className="grid grid-cols-2 gap-1">
                      {CASIO_CONVERSIONS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            if (!expression.trim() && lastNumericResult !== null) {
                              handleInsert(`Ans ${c.factor}`);
                            } else {
                              handleInsert(` ${c.factor}`);
                            }
                          }}
                          className="px-1 py-0.5 rounded bg-black/10 hover:bg-[#12261C] hover:text-white font-bold text-left truncate cursor-pointer"
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Compact Action Strip Directly Below LCD */}
          <div className="grid grid-cols-6 gap-1 mb-1.5 px-0.5 text-[9px] font-bold">
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                setLcdMenu((m) => (m === 'home' ? 'none' : 'home'));
              }}
              className={`h-6 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                lcdMenu === 'home'
                  ? 'bg-[#22C55E] text-white border-[#22C55E]'
                  : 'bg-[#20242B] text-zinc-200 hover:text-white border-[#343A45]'
              }`}
              title="Casio HOME / Mode & Labs"
            >
              HOME
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                setLcdMenu((m) => (m === 'catalog' ? 'none' : 'catalog'));
              }}
              className={`h-6 rounded-lg border flex items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                lcdMenu === 'catalog'
                  ? 'bg-[#22C55E] text-white border-[#22C55E]'
                  : 'bg-[#20242B] text-zinc-200 hover:text-white border-[#343A45]'
              }`}
              title="Function Catalog"
            >
              <BookOpen className="w-2.5 h-2.5" />
              <span>CATLG</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                setLcdMenu((m) => (m === 'format' ? 'none' : 'format'));
              }}
              className={`h-6 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                lcdMenu === 'format'
                  ? 'bg-[#22C55E] text-white border-[#22C55E]'
                  : 'bg-[#20242B] text-zinc-200 hover:text-white border-[#343A45]'
              }`}
              title="Result Format Menu"
            >
              FORMAT
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                onNavigateTab?.('ai_solver');
              }}
              className="h-6 rounded-lg bg-[#20242B] hover:bg-[#2A2F38] border border-[#9333EA]/60 text-[#D8B4FE] flex items-center justify-center gap-0.5 cursor-pointer"
              title="Open AI Step Solver"
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>AI</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setMobileSheet((s) => (s === 'steps' ? 'none' : 'steps'));
                } else {
                  onOpenHistory?.();
                }
              }}
              className="h-6 rounded-lg bg-[#20242B] hover:bg-[#2A2F38] border border-[#343A45] text-zinc-200 hover:text-white flex items-center justify-center gap-0.5 cursor-pointer"
              title="Step Working & History"
            >
              <History className="w-2.5 h-2.5 text-[#22C55E]" />
              <span>STEPS</span>
            </button>
            <div className="h-6 rounded-lg bg-[#20242B] border border-[#343A45] flex items-center divide-x divide-[#343A45] overflow-hidden">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('smartsolve_open_theme_modal'))}
                className="flex-1 h-full hover:bg-[#2A2F38] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                title="Accent Theme"
                aria-label="Open Theme Settings"
              >
                <Palette className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('smartsolve_open_settings_modal'))}
                className="flex-1 h-full hover:bg-[#2A2F38] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                title="Calculator Settings"
                aria-label="Open Settings"
              >
                <Settings className="w-2.5 h-2.5" />
              </button>
            </div>
          </div>

          {/* =========================================================
              UPPER CONTROL SECTION: SHIFT, ALPHA, COMPACT D-PAD, SETTINGS, BACK
              ========================================================= */}
          <div className="grid grid-cols-12 gap-1.5 items-center mb-1 px-0.5">
            {/* Left: SHIFT & ALPHA */}
            <div className="col-span-3 flex flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic();
                  setIsShift((s) => !s);
                  setIsAlpha(false);
                }}
                className={`h-7 rounded-lg font-black text-[10px] tracking-wider uppercase transition-all active:scale-95 cursor-pointer flex items-center justify-center ${
                  isShift
                    ? 'bg-[#FBBF24] text-black ring-2 ring-yellow-300'
                    : 'bg-[#D97706] text-black hover:bg-[#F59E0B]'
                }`}
              >
                SHIFT
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic();
                  setIsAlpha((a) => !a);
                  setIsShift(false);
                }}
                className={`h-7 rounded-lg font-black text-[10px] tracking-wider uppercase transition-all active:scale-95 cursor-pointer flex items-center justify-center ${
                  isAlpha
                    ? 'bg-[#A855F7] text-white ring-2 ring-purple-300'
                    : 'bg-[#7E22CE] text-white hover:bg-[#9333EA]'
                }`}
              >
                ALPHA
              </button>
            </div>

            {/* Center: Compact ClassWiz Circular D-Pad */}
            <div className="col-span-6 flex items-center justify-center">
              <div
                className="w-[70px] h-[70px] rounded-full border-2 border-[#434A57] relative shadow-md flex items-center justify-center"
                style={{
                  backgroundColor: '#2A2F38',
                  boxShadow:
                    '0 4px 12px rgba(0,0,0,0.55), inset 0 1px 2px rgba(255,255,255,0.12)',
                }}
              >
                <button
                  type="button"
                  onClick={() => handleDpad('up')}
                  className="absolute top-0.5 left-1/2 -translate-x-1/2 text-zinc-300 hover:text-white p-0.5 cursor-pointer"
                  title="History Up"
                >
                  <ChevronUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDpad('down')}
                  className="absolute bottom-0.5 left-1/2 -translate-x-1/2 text-zinc-300 hover:text-white p-0.5 cursor-pointer"
                  title="History Down"
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDpad('left')}
                  className="absolute left-0.5 top-1/2 -translate-y-1/2 text-zinc-300 hover:text-white p-0.5 cursor-pointer"
                  title="Cursor Left"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDpad('right')}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 text-zinc-300 hover:text-white p-0.5 cursor-pointer"
                  title="Cursor Right"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDpad('center')}
                  className="w-[22px] h-[22px] rounded-full bg-[#15181D] border border-[#434A57] text-[8px] font-black text-zinc-200 hover:text-emerald-400 flex items-center justify-center active:scale-95 cursor-pointer"
                  title="OK / Calculate"
                >
                  OK
                </button>
              </div>
            </div>

            {/* Right: SETUP (Mode) & TOOLS/MORE */}
            <div className="col-span-3 flex flex-col gap-1">
              <button
                type="button"
                onClick={cycleAngleMode}
                className="h-7 rounded-lg bg-[#343942] hover:bg-[#414752] border border-[#4A515E] font-bold text-[10px] text-white transition-all active:scale-95 cursor-pointer flex items-center justify-center uppercase"
                title="Cycle Angle Unit (DEG / RAD / GRAD)"
              >
                {angleMode.toUpperCase()}
              </button>
              <button
                type="button"
                onClick={() => onOpenSearch?.()}
                className="h-7 rounded-lg bg-[#343942] hover:bg-[#414752] border border-[#4A515E] font-bold text-[10px] text-zinc-200 hover:text-white transition-all active:scale-95 cursor-pointer flex items-center justify-center uppercase"
                title="All Tools Directory"
              >
                TOOLS
              </button>
            </div>
          </div>

          {/* =========================================================
              SCIENTIFIC FUNCTION MATRIX (4 Compact Rows x 6 Keys = 24 Keys)
              ========================================================= */}
          <div className="space-y-0.5 mb-1.5 px-0.5">
            {/* Sci Row 1 */}
            <div className="grid grid-cols-6 gap-1">
              <FunctionKey
                mainLabel="CALC"
                shiftLabel="SOLVE"
                alphaLabel="="
                onClick={() => {
                  if (isAlpha) handleInsert('=');
                  else handleCalculate();
                }}
              />
              <FunctionKey
                mainLabel="∫dx"
                shiftLabel="d/dx"
                alphaLabel=","
                onClick={() => {
                  if (isAlpha) handleInsert(', ');
                  else handleInsert(isShift ? 'd/dx(' : 'integrate(');
                }}
              />
              <FunctionKey
                mainLabel="x⁻¹"
                shiftLabel="x!"
                alphaLabel="Σ"
                onClick={() => {
                  if (isAlpha) handleInsert('Σ(');
                  else handleInsert(isShift ? '!' : '⁻¹');
                }}
              />
              <FunctionKey
                mainLabel="logₓy"
                shiftLabel="∏"
                alphaLabel="x"
                onClick={() => {
                  if (isAlpha) handleInsert('x');
                  else handleInsert(isShift ? '∏(' : 'log_(');
                }}
              />
              <FunctionKey
                mainLabel="a/b"
                shiftLabel="a┘b"
                alphaLabel="mod"
                onClick={() => {
                  if (isAlpha) handleInsert(' mod ');
                  else handleInsert(isShift ? '┘' : '/');
                }}
              />
              <FunctionKey
                mainLabel="x²"
                shiftLabel="x³"
                alphaLabel="y"
                onClick={() => {
                  if (isAlpha) handleInsert('y');
                  else handleInsert(isShift ? '³' : '²');
                }}
              />
            </div>

            {/* Sci Row 2 */}
            <div className="grid grid-cols-6 gap-1">
              <FunctionKey
                mainLabel="√x"
                shiftLabel="³√x"
                alphaLabel="|"
                onClick={() => {
                  if (isAlpha) handleInsert('abs(');
                  else handleInsert(isShift ? '³√(' : '√(');
                }}
              />
              <FunctionKey
                mainLabel="xʸ"
                shiftLabel="ˣ√y"
                alphaLabel=""
                onClick={() => handleInsert(isShift ? 'ˣ√(' : '^')}
              />
              <FunctionKey
                mainLabel="log"
                shiftLabel="10ˣ"
                alphaLabel=""
                onClick={() => handleInsert(isShift ? '10^(' : 'log(')}
              />
              <FunctionKey
                mainLabel="ln"
                shiftLabel="eˣ"
                alphaLabel="e"
                onClick={() => {
                  if (isAlpha) handleInsert('e');
                  else handleInsert(isShift ? 'e^(' : 'ln(');
                }}
              />
              <FunctionKey
                mainLabel="(−)"
                shiftLabel="° ′"
                alphaLabel="A"
                onClick={() => {
                  if (isAlpha || isStoPending) handleInsert('A');
                  else if (isShift) handleDmsOrFact();
                  else handleInsert('−');
                }}
              />
              <FunctionKey
                mainLabel="° ′ ″"
                shiftLabel="FACT"
                alphaLabel="B"
                onClick={handleDmsOrFact}
              />
            </div>

            {/* Sci Row 3 */}
            <div className="grid grid-cols-6 gap-1">
              <FunctionKey
                mainLabel="hyp"
                shiftLabel="|x|"
                alphaLabel="C"
                isActive={isHyp}
                onClick={() => {
                  if (isAlpha || isStoPending) handleInsert('C');
                  else if (isShift) handleInsert('abs(');
                  else {
                    triggerHaptic();
                    setIsHyp((h) => !h);
                  }
                }}
              />
              <FunctionKey
                mainLabel="sin"
                shiftLabel="sin⁻¹"
                alphaLabel="D"
                onClick={() => {
                  if (isAlpha || isStoPending) handleInsert('D');
                  else
                    handleInsert(
                      isShift ? (isHyp ? 'asinh(' : 'asin(') : isHyp ? 'sinh(' : 'sin('
                    );
                }}
              />
              <FunctionKey
                mainLabel="cos"
                shiftLabel="cos⁻¹"
                alphaLabel="E"
                onClick={() => {
                  if (isAlpha || isStoPending) handleInsert('E');
                  else
                    handleInsert(
                      isShift ? (isHyp ? 'acosh(' : 'acos(') : isHyp ? 'cosh(' : 'cos('
                    );
                }}
              />
              <FunctionKey
                mainLabel="tan"
                shiftLabel="tan⁻¹"
                alphaLabel="F"
                onClick={() => {
                  if (isAlpha || isStoPending) handleInsert('F');
                  else
                    handleInsert(
                      isShift ? (isHyp ? 'atanh(' : 'atan(') : isHyp ? 'tanh(' : 'tan('
                    );
                }}
              />
              <FunctionKey
                mainLabel="VAR"
                shiftLabel="STO"
                alphaLabel="RCL"
                isActive={isStoPending || lcdMenu === 'vars'}
                onClick={() => {
                  triggerHaptic();
                  if (isShift) {
                    setIsStoPending((p) => !p);
                    setIsShift(false);
                  } else {
                    setLcdMenu((m) => (m === 'vars' ? 'none' : 'vars'));
                  }
                }}
              />
              <FunctionKey
                mainLabel="ENG"
                shiftLabel="←"
                alphaLabel="cot"
                onClick={handleEngKey}
              />
            </div>

            {/* Sci Row 4 */}
            <div className="grid grid-cols-6 gap-1">
              <FunctionKey
                mainLabel="("
                shiftLabel="%"
                alphaLabel="cot⁻¹"
                onClick={() => {
                  if (isAlpha) handleInsert('acot(');
                  else handleInsert(isShift ? '%' : '(');
                }}
              />
              <FunctionKey
                mainLabel=")"
                shiftLabel=","
                alphaLabel="x"
                onClick={() => {
                  if (isAlpha || isStoPending) handleInsert('x');
                  else handleInsert(isShift ? ', ' : ')');
                }}
              />
              <FunctionKey
                mainLabel="S⇔D"
                shiftLabel="FMT"
                alphaLabel="y"
                onClick={() => {
                  if (isAlpha || isStoPending) handleInsert('y');
                  else if (isShift) {
                    setLcdMenu((m) => (m === 'format' ? 'none' : 'format'));
                    resetModifiers();
                  } else handleFormatCycle();
                }}
              />
              <FunctionKey
                mainLabel="M+"
                shiftLabel="M−"
                alphaLabel="M"
                onClick={handleMemoryPlusMinus}
              />
              <FunctionKey
                mainLabel="CONST"
                shiftLabel=""
                alphaLabel=""
                onClick={() => {
                  triggerHaptic();
                  setLcdMenu((m) => (m === 'const' ? 'none' : 'const'));
                }}
              />
              <FunctionKey
                mainLabel="CONV"
                shiftLabel=""
                alphaLabel=""
                onClick={() => {
                  triggerHaptic();
                  setLcdMenu((m) => (m === 'conv' ? 'none' : 'conv'));
                }}
              />
            </div>
          </div>

          {/* =========================================================
              MAIN NUMERIC & OPERATOR KEYPAD (5 Columns x 4 Rows)
              ========================================================= */}
          <div className="space-y-1 px-0.5">
            {/* Row 1: 7, 8, 9, DEL, AC */}
            <div className="grid grid-cols-5 gap-1">
              <KeypadButton
                mainLabel="7"
                shiftLabel="CONST"
                alphaLabel=""
                onClick={() => {
                  if (isShift) {
                    setLcdMenu('const');
                    resetModifiers();
                  } else handleInsert('7');
                }}
              />
              <KeypadButton
                mainLabel="8"
                shiftLabel="CONV"
                alphaLabel=""
                onClick={() => {
                  if (isShift) {
                    setLcdMenu('conv');
                    resetModifiers();
                  } else handleInsert('8');
                }}
              />
              <KeypadButton
                mainLabel="9"
                shiftLabel="RanInt"
                alphaLabel=""
                onClick={() => handleInsert(isShift ? 'RanInt(' : '9')}
              />
              <div className="flex flex-col items-center min-w-0 w-full">
                <div className="h-2.5 text-[7.5px] font-bold text-[#FBBF24] font-mono leading-none">
                  INS
                </div>
                <button
                  type="button"
                  onClick={handleDeleteAtCursor}
                  className="w-full h-8.5 sm:h-9 rounded-lg sm:rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-black font-black flex items-center justify-center shadow active:scale-95 cursor-pointer border border-[#F97316]"
                  title="Delete at cursor"
                >
                  <Delete className="w-4 h-4 stroke-[2.5]" />
                </button>
              </div>
              <div className="flex flex-col items-center min-w-0 w-full">
                <div className="h-2.5 text-[7.5px] font-bold text-[#FBBF24] font-mono leading-none">
                  CLR VARS
                </div>
                <button
                  type="button"
                  onClick={handleClear}
                  className="w-full h-8.5 sm:h-9 rounded-lg sm:rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-black font-black text-sm sm:text-base flex items-center justify-center shadow active:scale-95 cursor-pointer border border-[#FB923C]"
                  title="All Clear"
                >
                  AC
                </button>
              </div>
            </div>

            {/* Row 2: 4, 5, 6, ×, ÷ */}
            <div className="grid grid-cols-5 gap-1">
              <KeypadButton
                mainLabel="4"
                shiftLabel="MATRIX"
                alphaLabel=""
                onClick={() => {
                  if (isShift) {
                    resetModifiers();
                    onNavigateTab?.('matrix_lab');
                  } else handleInsert('4');
                }}
              />
              <KeypadButton
                mainLabel="5"
                shiftLabel="VECTOR"
                alphaLabel=""
                onClick={() => {
                  if (isShift) {
                    resetModifiers();
                    onNavigateTab?.('vector_lab');
                  } else handleInsert('5');
                }}
              />
              <KeypadButton
                mainLabel="6"
                shiftLabel="STAT"
                alphaLabel=""
                onClick={() => {
                  if (isShift) {
                    resetModifiers();
                    onNavigateTab?.('statistics_lab');
                  } else handleInsert('6');
                }}
              />
              <KeypadButton
                mainLabel="×"
                shiftLabel="nPr"
                alphaLabel="GCD"
                onClick={() => {
                  if (isAlpha) handleInsert('gcd(');
                  else if (isShift) handleInsert('nPr(');
                  else handleInsert(' × ');
                }}
              />
              <KeypadButton
                mainLabel="÷"
                shiftLabel="nCr"
                alphaLabel="LCM"
                onClick={() => {
                  if (isAlpha) handleInsert('lcm(');
                  else if (isShift) handleInsert('nCr(');
                  else handleInsert(' ÷ ');
                }}
              />
            </div>

            {/* Row 3: 1, 2, 3, +, − */}
            <div className="grid grid-cols-5 gap-1">
              <KeypadButton
                mainLabel="1"
                shiftLabel="EQN"
                alphaLabel=""
                onClick={() => {
                  if (isShift) {
                    resetModifiers();
                    onNavigateTab?.('equation');
                  } else handleInsert('1');
                }}
              />
              <KeypadButton
                mainLabel="2"
                shiftLabel="GRAPH"
                alphaLabel=""
                onClick={() => {
                  if (isShift) {
                    resetModifiers();
                    onNavigateTab?.('grapher');
                  } else handleInsert('2');
                }}
              />
              <KeypadButton
                mainLabel="3"
                shiftLabel="CALC"
                alphaLabel=""
                onClick={() => {
                  if (isShift) {
                    resetModifiers();
                    onNavigateTab?.('calculus_lab');
                  } else handleInsert('3');
                }}
              />
              <KeypadButton
                mainLabel="+"
                shiftLabel="Pol"
                alphaLabel="Ceil"
                onClick={() => {
                  if (isAlpha) handleInsert('ceil(');
                  else if (isShift) handleInsert('Pol(');
                  else handleInsert(' + ');
                }}
              />
              <KeypadButton
                mainLabel="−"
                shiftLabel="Rec"
                alphaLabel="Floor"
                onClick={() => {
                  if (isAlpha) handleInsert('floor(');
                  else if (isShift) handleInsert('Rec(');
                  else handleInsert(' − ');
                }}
              />
            </div>

            {/* Row 4: 0, ., ×10ˣ, Ans, = */}
            <div className="grid grid-cols-5 gap-1">
              <KeypadButton
                mainLabel="0"
                shiftLabel="Ran#"
                alphaLabel=""
                onClick={() => handleInsert(isShift ? 'Ran#' : '0')}
              />
              <KeypadButton
                mainLabel="."
                shiftLabel="RanInt"
                alphaLabel=""
                onClick={() => handleInsert(isShift ? 'RanInt(' : '.')}
              />
              <KeypadButton
                mainLabel="×10ˣ"
                shiftLabel="π"
                alphaLabel="e"
                onClick={() => handleInsert(isShift ? 'π' : isAlpha ? 'e' : ' × 10^')}
              />
              <KeypadButton
                mainLabel="Ans"
                shiftLabel="PreAns"
                alphaLabel=""
                onClick={() => handleInsert(isShift ? 'PreAns' : 'Ans')}
              />
              <KeypadButton
                mainLabel="="
                shiftLabel="Hist"
                alphaLabel=""
                isPrimary
                onClick={() => {
                  if (isShift) {
                    resetModifiers();
                    onOpenHistory?.();
                  } else handleCalculate();
                }}
              />
            </div>
          </div>
        </div>

        {/* =========================================================
            DESKTOP RIGHT PANEL: INTERACTIVE STEM ARCADE, HISTORY & STEP WORKING
            ========================================================= */}
        <div className="hidden lg:flex flex-col gap-3 flex-1 min-w-0 max-w-xl">
          {/* Panel Switcher & Quick History Strip */}
          <div className="flex items-center justify-between gap-2 bg-[#11151E] border border-[#222938] rounded-2xl p-1.5">
            <div className="grid grid-cols-2 gap-1 flex-1">
              <button
                type="button"
                onClick={() => setDesktopRightTab('arcade')}
                className={`studio-press py-1.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  desktopRightTab === 'arcade'
                    ? 'bg-[#22C55E] text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Explore &amp; Play</span>
              </button>
              <button
                type="button"
                onClick={() => setDesktopRightTab('steps')}
                className={`studio-press py-1.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  desktopRightTab === 'steps'
                    ? 'bg-[#22C55E] text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Step Working</span>
              </button>
            </div>
            {historyCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenHistory?.()}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-[#22C55E] hover:bg-[#19202D] cursor-pointer whitespace-nowrap tabular-nums"
              >
                History ({historyCount})
              </button>
            )}
          </div>

          {desktopRightTab === 'arcade' ? (
            <StemArcadePanel onNavigateTab={onNavigateTab} />
          ) : (
            <div className="space-y-3">
              {recentHistory.length > 0 && (
                <div className="bg-[#121417] border border-[#27272A] rounded-2xl p-3 shadow-md">
                  <div className="flex items-center justify-between text-xs font-bold text-[#A1A1AA] mb-2">
                    <span className="flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-[#22C55E]" />
                      <span>{t('recent_history', 'Recent Calculations')}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenHistory?.()}
                      className="text-[#22C55E] hover:underline font-bold text-xs cursor-pointer tabular-nums"
                    >
                      {t('view_all', 'View All')} ({historyCount}) →
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentHistory.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic();
                          const val = h.problemStatement || h.finalAnswer;
                          setExpression(val);
                          setCursorPos(val.length);
                        }}
                        className="px-2.5 py-1 rounded-xl bg-[#1C1F26] hover:bg-[#272C35] border border-[#2E333D] hover:border-[#22C55E]/60 text-xs font-mono transition-all flex items-center gap-1.5 cursor-pointer text-white"
                        title="Click to recall into Casio input"
                      >
                        <span className="text-[#A1A1AA] max-w-[140px] truncate">
                          {h.problemStatement || h.title}
                        </span>
                        <span className="text-[#22C55E] font-bold">= {h.finalAnswer}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {lastSolution ? (
                <StepSolutionCard solution={lastSolution} />
              ) : (
                <div className="bg-[#121417] border border-[#27272A] rounded-2xl p-4 text-xs text-zinc-400 space-y-2">
                  <div className="font-bold text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#22C55E]" />
                    <span>Casio fx-991CW ClassWiz Tips</span>
                  </div>
                  <ul className="space-y-1 list-disc list-inside text-zinc-400 leading-relaxed">
                    <li>
                      Use <strong className="text-zinc-200">◀ ▶</strong> D-Pad to move the cursor and edit any part of your formula.
                    </li>
                    <li>
                      Tap <strong className="text-zinc-200">S⇔D</strong> or <strong className="text-zinc-200">FORMAT</strong> to convert results between Exact (π / √), Fraction, Mixed, Decimal &amp; DMS.
                    </li>
                    <li>
                      Use <strong className="text-zinc-200">∫dx</strong> (e.g. <code className="text-emerald-400">integrate(x^2,0,3)</code>), <strong className="text-zinc-200">d/dx</strong> (<code className="text-emerald-400">d/dx(x^3,2)</code>), or <strong className="text-zinc-200">SOLVE</strong> (<code className="text-emerald-400">2x+5=17</code>).
                    </li>
                    <li>
                      Use <strong className="text-zinc-200">SHIFT → STO</strong> then tap <strong className="text-zinc-200">A–F, M, x, y</strong> to store constants in memory registers.
                    </li>
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Compact Interactive Labs & Challenge (below Casio chassis so calculator stays front-and-center) */}
      <div className="lg:hidden mt-4 max-w-[372px] mx-auto">
        <StemArcadePanel onNavigateTab={onNavigateTab} compactMobile />
      </div>

      {/* =========================================================
          MOBILE STEPS & HISTORY MODAL SHEET (Keeps calculator viewport un-scrolled)
          ========================================================= */}
      {mobileSheet !== 'none' && (
        <div
          className="lg:hidden fixed inset-0 z-[950] bg-black/80 flex items-end justify-center p-2"
          onClick={() => setMobileSheet('none')}
        >
          <div
            className="w-full max-w-md bg-[#121417] border border-[#2E333B] rounded-t-3xl p-4 max-h-[80vh] overflow-y-auto space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#27272A] pb-2">
              <span className="text-sm font-bold text-white">Calculation Working & Recent</span>
              <button
                type="button"
                onClick={() => setMobileSheet('none')}
                className="p-1.5 rounded-lg bg-[#27272A] text-zinc-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {recentHistory.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {recentHistory.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      const val = h.problemStatement || h.finalAnswer;
                      setExpression(val);
                      setCursorPos(val.length);
                      setMobileSheet('none');
                    }}
                    className="px-2.5 py-1 rounded-xl bg-[#1C1F26] border border-[#2E333D] text-xs font-mono text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="text-[#A1A1AA] max-w-[120px] truncate">
                      {h.problemStatement || h.title}
                    </span>
                    <span className="text-[#22C55E] font-bold">= {h.finalAnswer}</span>
                  </button>
                ))}
              </div>
            )}

            {lastSolution ? (
              <StepSolutionCard solution={lastSolution} />
            ) : (
              <p className="text-xs text-zinc-400">
                Calculate an expression to view step-by-step working here.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================
// COMPACT CASIO CLASSWIZ KEY SUB-COMPONENTS
// =========================================================

interface FunctionKeyProps {
  mainLabel: string;
  shiftLabel: string;
  alphaLabel: string;
  onClick: () => void;
  isActive?: boolean;
}

const FunctionKey: React.FC<FunctionKeyProps> = ({
  mainLabel,
  shiftLabel,
  alphaLabel,
  onClick,
  isActive,
}) => {
  return (
    <div className="flex flex-col items-center select-none min-w-0 w-full">
      <div className="h-2.5 w-full flex items-center justify-between px-0.5 text-[7px] sm:text-[7.5px] font-bold font-mono leading-none truncate">
        <span className="text-[#FBBF24] truncate mr-0.5">{shiftLabel}</span>
        <span className="text-[#C084FC] truncate">{alphaLabel}</span>
      </div>
      <button
        type="button"
        onClick={onClick}
        className={`w-full h-[25px] sm:h-[27px] rounded-md sm:rounded-lg border text-[10px] sm:text-[11px] font-semibold flex items-center justify-center transition-all shadow-sm active:scale-95 cursor-pointer min-w-0 ${
          isActive
            ? 'bg-[#22C55E] text-white border-[#22C55E]'
            : 'bg-[#2B3037] hover:bg-[#383F49] text-white border-[#3C434E]'
        }`}
        style={{
          boxShadow: '0 1.5px 2px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.08)',
        }}
      >
        <span className="truncate px-0.5">{mainLabel}</span>
      </button>
    </div>
  );
};

interface KeypadButtonProps {
  mainLabel: string;
  shiftLabel: string;
  alphaLabel: string;
  onClick: () => void;
  isPrimary?: boolean;
}

const KeypadButton: React.FC<KeypadButtonProps> = ({
  mainLabel,
  shiftLabel,
  alphaLabel,
  onClick,
  isPrimary,
}) => {
  return (
    <div className="flex flex-col items-center select-none min-w-0 w-full">
      <div className="h-2.5 w-full flex items-center justify-between px-0.5 text-[7.5px] sm:text-[8px] font-bold font-mono leading-none truncate">
        <span className="text-[#FBBF24] truncate mr-0.5">{shiftLabel}</span>
        <span className="text-[#C084FC] truncate">{alphaLabel}</span>
      </div>
      <button
        type="button"
        onClick={onClick}
        className={`w-full h-8.5 sm:h-9 rounded-lg sm:rounded-xl border text-sm sm:text-base font-bold flex items-center justify-center transition-all shadow active:scale-95 cursor-pointer min-w-0 ${
          isPrimary
            ? 'bg-[#22C55E] hover:bg-[#16A34A] text-white border-[#22C55E] shadow-emerald-500/20'
            : 'bg-[#2A2E35] hover:bg-[#373C45] text-white border-[#3B424D]'
        }`}
        style={{
          boxShadow: '0 2px 4px rgba(0,0,0,0.45), inset 0 1px 1px rgba(255,255,255,0.1)',
        }}
      >
        <span>{mainLabel}</span>
      </button>
    </div>
  );
};
