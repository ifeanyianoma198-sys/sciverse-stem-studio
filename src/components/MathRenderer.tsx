import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import {
  repairCorruptedLatex,
  sanitizeLatexForKaTeX,
  formatHumanReadableMath,
  stripTextMacros,
  extractBoxedInner,
  replaceBalancedMacro,
} from '../utils/latexSanitizer';

interface MathRendererProps {
  content?: string;
  text?: string;
  displayMode?: boolean;
  className?: string;
}

/**
 * Safely renders a math expression via KaTeX.
 * If KaTeX fails, gracefully recovers to clean readable Unicode math without red error text.
 */
function renderMathSafe(mathStr: string, displayMode: boolean): string {
  const sanitized = sanitizeLatexForKaTeX(mathStr);
  if (!sanitized) return '';

  // Attempt 1: Strict parse with throwOnError: true so we intercept any parsing errors
  try {
    return katex.renderToString(sanitized, {
      displayMode,
      throwOnError: true,
      output: 'htmlAndMathml',
      strict: false,
    });
  } catch {
    // Attempt 2: Relaxed cleanup (remove \left / \right and flatten \text)
    try {
      const relaxed = sanitized
        .replace(/\\left\s*([([{.|])/g, '$1')
        .replace(/\\right\s*([)\]}.|])/g, '$1');

      return katex.renderToString(relaxed, {
        displayMode,
        throwOnError: true,
        output: 'htmlAndMathml',
        strict: false,
      });
    } catch {
      // Attempt 3: Pristine fallback to clean Unicode mathematical text
      const cleanText = formatHumanReadableMath(sanitized);
      return `<span class="katex-clean-fallback font-medium ${
        displayMode ? 'block text-center text-sm sm:text-base py-1' : 'inline text-xs sm:text-sm'
      }">${escapeHtml(cleanText)}</span>`;
    }
  }
}

/**
 * Detects unwrapped mathematical equations, \boxed{...}, and LaTeX formulas in mixed text
 * and encloses them in $...$ delimiters so KaTeX renders them instead of raw backslash code.
 */
function autoWrapMathInText(str: string): string {
  if (!str) return '';

  // If already contains math delimiters, return as-is
  if (str.includes('$')) return str;

  const lines = str.split('\n');
  const processed = lines.map((line) => {
    // 0. If the entire line (or tail) contains a balanced \boxed{...}, isolate and wrap it
    if (/\\boxed\s*\{/.test(line)) {
      const wrapped = replaceBalancedMacro(line, 'boxed', (inner) => `$\\boxed{${inner}}$`);
      if (wrapped !== line) {
        return wrapped;
      }
    }

    // 1. "Label: equation" pattern (e.g. "Initial coordinates: y_0 = d \sin 30^\circ")
    const colonMatch = line.match(/^([^:=]+):\s*([^:]*[=+\-*/\\^_{}][^:]*)$/);
    if (colonMatch && !/\b(http|https)\b/.test(colonMatch[1])) {
      const label = colonMatch[1].trim();
      const math = colonMatch[2].trim();
      return `**${label}:** $${math}$`;
    }

    // 2. Equation assignment with LaTeX commands or math symbols
    const latexCmdPattern =
      /\\(?:frac|times|cdot|approx|sqrt|sin|cos|tan|Delta|pi|pm|mp|le|ge|ne|rightarrow|rightleftharpoons|boxed|text|circ|quad)/;

    if (/[=]/.test(line) && latexCmdPattern.test(line)) {
      const eqMatch = line.match(
        /^(.*?)((?:[a-zA-Z0-9_^{}()\\]+\s*=\s*)?[^=]+?\\(?:frac|times|cdot|approx|sqrt|sin|cos|tan|Delta|pi|pm|mp|le|ge|ne|rightarrow|rightleftharpoons|text|circ|quad)[\s\S]*)$/
      );
      if (eqMatch && eqMatch[1].trim().length > 0) {
        return `${eqMatch[1].trim()} $${eqMatch[2].trim()}$`;
      }
      return `$${line.trim()}$`;
    }

    // 3. Standalone inline LaTeX commands inside prose (e.g. "Therefore \frac{1}{2} equals ...")
    if (latexCmdPattern.test(line)) {
      return line.replace(
        /((?:[a-zA-Z0-9_^{}()+-]+\s*(?:=|≈|≤|≥|≠)\s*)?(?:\\(?:frac|sqrt|text|times|cdot|pm|Delta|pi|theta|sin|cos|tan)\b(?:\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})*[^,.;:\n]*))/g,
        (seg) => `$${seg.trim()}$`
      );
    }

    return line;
  });

  return processed.join('\n');
}

export const MathRenderer: React.FC<MathRendererProps> = ({
  content,
  text: textProp,
  displayMode = false,
  className = '',
}) => {
  const sourceText = content !== undefined ? content : textProp || '';

  const renderedHtml = useMemo(() => {
    if (!sourceText) return '';

    let text = repairCorruptedLatex(sourceText).trim();

    // Standardize LaTeX delimiters \[...\] and \(...\) to $$...$$ and $...$
    text = text
      .replace(/\\\[([\s\S]*?)\\\]/g, '$$$$1$$')
      .replace(/\\\(([\s\S]*?)\\\)/g, '$$$1$$');

    // Check if the text contains multi-word English sentences OUTSIDE \text{...} macros
    const outsideMacros = stripTextMacros(text);
    const hasEnglishWords =
      /\b(the|is|and|or|for|to|of|in|at|from|with|by|let|since|therefore|first|finally|substitute|substituting|solving|calculate|calculating|initial|final|where|assume|because|equation|values|units|mass|moles|volume|pressure|yield)\b/i.test(
        outsideMacros
      );

    const boxedInfo = extractBoxedInner(text);
    const isSingleDollarWrapped =
      text.startsWith('$') &&
      !text.startsWith('$$') &&
      text.endsWith('$') &&
      text.indexOf('$', 1) === text.length - 1;
    const isDoubleDollarWrapped =
      text.startsWith('$$') &&
      text.endsWith('$$') &&
      text.indexOf('$$', 2) === text.length - 2;

    // 1. Standalone pure equation check (render directly in KaTeX)
    const isPureMath =
      boxedInfo.isBoxed ||
      isDoubleDollarWrapped ||
      isSingleDollarWrapped ||
      (!hasEnglishWords &&
        (displayMode ||
          text.startsWith('\\') ||
          text.startsWith('%') ||
          text.startsWith('\\%') ||
          (!text.includes(' ') && /[=+\-*/^_{}\\]/.test(text)) ||
          (/^[\d\s+\-*/=^_{}()a-zA-Z\\.,±°]+$/.test(outsideMacros) && /[=^_\\]/.test(text))));

    if (isPureMath) {
      return renderMathSafe(text, displayMode || boxedInfo.isBoxed || isDoubleDollarWrapped);
    }

    // 2. Pre-process mixed text: auto-wrap unwrapped equations and clauses
    let mixedText = text;
    if (!mixedText.includes('$')) {
      mixedText = autoWrapMathInText(mixedText);
    }

    // 3. Mixed text and math expressions (e.g. "Calculate yield: $x = 42$")
    try {
      const parts = mixedText.split(/(\$\$[\s\S]*?\$\$|\$[\s\S]*?\$)/g);
      const htmlParts = parts.map((part) => {
        if (part.startsWith('$$') && part.endsWith('$$')) {
          const math = part.slice(2, -2).trim();
          return `<div class="my-2 max-w-full overflow-x-auto scrollbar-thin">${renderMathSafe(math, true)}</div>`;
        }
        if (part.startsWith('$') && part.endsWith('$')) {
          const math = part.slice(1, -1).trim();
          const mathOutside = stripTextMacros(math);

          // Check if user or AI accidentally wrapped an entire English sentence inside $...$
          const mathHasEnglishWords =
            /\b(solving|position|velocity|components|initial|final|coordinates|vertical|horizontal|after|substituting|therefore|where|when|at|time|value|yield|reaction|pressure|volume|mass)\b/i.test(
              mathOutside
            );
          if (mathHasEnglishWords && mathOutside.includes(' ')) {
            const colonMatch = math.match(/^([^:=]+):\s*([^:]+)$/);
            if (colonMatch) {
              const label = colonMatch[1].trim();
              const eq = colonMatch[2].trim();
              return `<span class="font-semibold">${escapeHtml(label)}: </span><span class="inline-block max-w-full overflow-x-auto align-middle">${renderMathSafe(eq, false)}</span>`;
            }
            const wordEqMatch = math.match(/^([A-Za-z\s]{3,})\s*([a-zA-Z0-9_^{}()\\]+\s*=\s*[\s\S]+)$/);
            if (wordEqMatch) {
              const label = wordEqMatch[1].trim();
              const eq = wordEqMatch[2].trim();
              return `<span>${escapeHtml(label)} </span><span class="inline-block max-w-full overflow-x-auto align-middle">${renderMathSafe(eq, false)}</span>`;
            }
          }

          return `<span class="inline-block max-w-full overflow-x-auto align-middle">${renderMathSafe(math, false)}</span>`;
        }
        // Handle markdown bold, italic, and clean line-breaks in plain text segments
        let formattedText = escapeHtml(part);
        formattedText = formattedText
          .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-bold">$1</strong>')
          .replace(/\*([^*]+)\*/g, '<em class="italic opacity-90">$1</em>')
          .replace(/\n\n/g, '<div class="my-2"></div>')
          .replace(/\n/g, '<br/>');
        return formattedText;
      });
      return htmlParts.join('');
    } catch {
      return escapeHtml(formatHumanReadableMath(mixedText));
    }
  }, [sourceText, displayMode]);

  return (
    <div
      className={`w-full max-w-full min-w-0 overflow-x-auto overscroll-x-contain touch-pan-x formula-scroll-container py-0.5 break-words ${
        displayMode ? 'text-center' : ''
      }`}
    >
      <div
        className={`math-rendered-block leading-relaxed break-words min-w-0 max-w-full ${
          displayMode ? 'text-center' : ''
        } ${className}`}
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    </div>
  );
};

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
