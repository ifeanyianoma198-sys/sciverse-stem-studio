/**
 * Shared LaTeX & JSON repair utilities to ensure KaTeX formulas, boxed answers,
 * and AI-generated math expressions ALWAYS render cleanly across the app.
 */

/**
 * Repairs control-character corruption caused by JSON.parse eating single-escaped
 * LaTeX commands (\boxed -> \b backspace + oxed, \text -> \t tab + ext,
 * \frac -> \f formfeed + rac, \right -> \r CR + ight, \neq -> \n newline + eq),
 * as well as bare `boxed{...}` missing its leading backslash.
 */
export function repairCorruptedLatex(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';

  let s = raw;

  // 1. Restore ASCII backspace (\u0008) from \b in \boxed, \beta, \binom, \bar, \begin, \big, \bullet
  s = s.replace(/\u0008(?=[a-zA-Z])/g, '\\b');
  // Standalone \u0008 immediately before whitespace or brace (rare)
  s = s.replace(/\u0008/g, '');

  // 2. Restore ASCII form-feed (\u000c) from \f in \frac, \forall, \flat, \frown
  s = s.replace(/\u000c(?=[a-zA-Z])/g, '\\f');
  s = s.replace(/\u000c/g, '');

  // 3. Restore ASCII tab (\u0009) when followed by known LaTeX command suffixes
  s = s.replace(
    /\u0009(?=ext(?:bf|it|rm|tt|sf)?\b|imes\b|heta\b|an(?:h)?\b|au\b|o\b|op\b|riangle\b|herefore\b|ilde\b)/g,
    '\\t'
  );

  // 4. Restore ASCII carriage return (\u000d) when followed by known LaTeX command suffixes
  s = s.replace(
    /\u000d(?=ight(?:arrow|leftharpoons|harpoons)?\b|ho\b|angle\b|ceil\b|floor\b|vert\b|Vert\b)/g,
    '\\r'
  );

  // 5. Restore accidental newline (\n) when followed by LaTeX commands \neq, \nabla, \nu, \neg
  s = s.replace(/\n(?=eq\b|abla\b|u\b|eg\b)/g, '\\n');

  // 6. Restore missing backslash before `boxed{...}` (e.g. `boxed{\text{Vertex} = ...}`)
  s = s.replace(/(^|[\s$=,(:;\[])boxed\s*\{/g, '$1\\boxed{');

  // 7. Collapse accidental double-wrapped \text{\text{...}}
  s = s.replace(/\\text\{\s*\\text\{([^{}]*)\}\s*\}/g, '\\text{$1}');

  // 8. Clean trailing incomplete backslash or truncated \tex macro at very end
  s = s.replace(/\\(?:tex|te|t)\s*$/i, '').trim();

  return s;
}

/**
 * Recursively repairs any corrupted LaTeX strings inside parsed JSON objects/arrays.
 */
export function deepRepairLatexInObject<T>(value: T): T {
  if (typeof value === 'string') {
    return repairCorruptedLatex(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepRepairLatexInObject(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = deepRepairLatexInObject(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Pre-escapes unescaped single-backslash LaTeX commands inside raw JSON text
 * BEFORE JSON.parse runs, preventing JSON.parse from silently turning \boxed into
 * backspace (\u0008), \text into tab (\t), \frac into form-feed (\f), etc.
 */
export function preEscapeJsonLatex(rawJson: string): string {
  // Single-pass scan over escape sequences so existing `\\` pairs stay untouched
  return rawJson.replace(/\\([\s\S])/g, (full, nextChar: string, offset: number, src: string) => {
    // Valid JSON structural escapes: \\ \" \/
    if (nextChar === '\\' || nextChar === '"' || nextChar === '/') {
      return full;
    }
    // Check \uXXXX unicode escape vs \underline / \uparrow / \upsilon
    if (nextChar === 'u') {
      const ahead = src.slice(offset + 2, offset + 6);
      if (/^[0-9a-fA-F]{4}$/.test(ahead)) {
        return full;
      }
      return '\\\\u';
    }
    // Check \b, \f, \t, \r, \n followed by LaTeX command letters
    const tail = src.slice(offset + 2, offset + 24);
    if (nextChar === 'b') {
      if (/^(?:oxed|eta|inom|ar|egin|ig|ullet|ot|ackslash|oldsymbol)\b/.test(tail)) {
        return '\\\\b';
      }
      return full;
    }
    if (nextChar === 'f') {
      if (/^(?:rac|orall|lat|rown)\b/.test(tail)) {
        return '\\\\f';
      }
      return full;
    }
    if (nextChar === 't') {
      if (/^(?:ext(?:bf|it|rm|tt|sf)?|imes|heta|anh?|au|op?|riangle|herefore|ilde)\b/.test(tail)) {
        return '\\\\t';
      }
      return full;
    }
    if (nextChar === 'r') {
      if (/^(?:ight(?:arrow|leftharpoons|harpoons)?|ho|angle|ceil|floor|vert|Vert)\b/.test(tail)) {
        return '\\\\r';
      }
      return full;
    }
    if (nextChar === 'n') {
      if (/^(?:eq|abla|u|eg|ot)\b/.test(tail)) {
        return '\\\\n';
      }
      return full;
    }
    // Any other invalid JSON escape (\q in \quad, \s in \sqrt, \p in \pm, \c in \cdot, etc.)
    return '\\\\' + nextChar;
  });
}

/**
 * Safely parses AI JSON responses containing LaTeX without destroying \boxed, \text, \frac, etc.
 */
export function repairAndParseJson(rawText: string | undefined): any {
  let txt = (rawText || '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const match = txt.match(/\{[\s\S]*\}/);
  if (match) {
    txt = match[0];
  }

  // First pre-escape single-backslash LaTeX commands and strip trailing commas
  const preEscaped = preEscapeJsonLatex(txt).replace(/,\s*([}\]])/g, '$1');
  try {
    return deepRepairLatexInObject(JSON.parse(preEscaped));
  } catch {
    try {
      return deepRepairLatexInObject(JSON.parse(txt));
    } catch {
      const repaired = txt
        .replace(/,\s*([}\]])/g, '$1')
        .replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
      return deepRepairLatexInObject(JSON.parse(repaired));
    }
  }
}

/**
 * Replaces balanced-brace occurrences of `\macroName{...}` using a custom transform.
 */
export function replaceBalancedMacro(
  source: string,
  macroName: string,
  replacer: (inner: string) => string
): string {
  const token = `\\${macroName}{`;
  let out = source;
  let guard = 0;

  while (guard < 40) {
    guard += 1;
    const idx = out.indexOf(token);
    if (idx === -1) break;

    const openBraceIdx = idx + token.length - 1;
    let depth = 0;
    let closeIdx = -1;
    for (let i = openBraceIdx; i < out.length; i++) {
      if (out[i] === '{' && out[i - 1] !== '\\') depth += 1;
      else if (out[i] === '}' && out[i - 1] !== '\\') {
        depth -= 1;
        if (depth === 0) {
          closeIdx = i;
          break;
        }
      }
    }
    if (closeIdx === -1) break;

    const inner = out.slice(openBraceIdx + 1, closeIdx);
    out = out.slice(0, idx) + replacer(inner) + out.slice(closeIdx + 1);
  }

  return out;
}

/**
 * Strips `\text{...}`, `\mathrm{...}`, `\textbf{...}` content from a string so callers
 * can accurately inspect whether plain English prose exists OUTSIDE LaTeX text macros.
 */
export function stripTextMacros(raw: string): string {
  let s = raw;
  s = replaceBalancedMacro(s, 'text', () => ' ');
  s = replaceBalancedMacro(s, 'textrm', () => ' ');
  s = replaceBalancedMacro(s, 'textbf', () => ' ');
  s = replaceBalancedMacro(s, 'textit', () => ' ');
  s = replaceBalancedMacro(s, 'mathrm', () => ' ');
  return s;
}

/**
 * Checks if a string represents `\boxed{...}` (or `boxed{...}`) and extracts its balanced inner body.
 */
export function extractBoxedInner(raw: string): { isBoxed: boolean; inner: string } {
  const s = repairCorruptedLatex(raw).trim();
  const match = s.match(/^(?:\$\$|\$)?\s*\\boxed\s*\{/);
  if (!match) return { isBoxed: false, inner: s };

  const startIdx = s.indexOf('{', match[0].length - 1);
  if (startIdx === -1) return { isBoxed: false, inner: s };

  let depth = 0;
  let closeIdx = -1;
  for (let i = startIdx; i < s.length; i++) {
    if (s[i] === '{' && s[i - 1] !== '\\') depth += 1;
    else if (s[i] === '}' && s[i - 1] !== '\\') {
      depth -= 1;
      if (depth === 0) {
        closeIdx = i;
        break;
      }
    }
  }

  if (closeIdx === -1) {
    return { isBoxed: true, inner: s.slice(startIdx + 1).replace(/[\s$]+$/, '') };
  }

  const trailing = s.slice(closeIdx + 1).replace(/[\s$]+/g, '');
  if (trailing.length === 0) {
    return { isBoxed: true, inner: s.slice(startIdx + 1, closeIdx).trim() };
  }
  return { isBoxed: false, inner: s };
}

/**
 * Splits a multi-part final answer (e.g. Vertex = (2, 5), Axis of Symmetry = x = 2, Discriminant = 40, ...)
 * into clean labeled entries when there are multiple items, avoiding awkward single-line overflow and double `=`.
 */
export function splitMultiPartAnswer(
  rawFinalAnswer: string
): Array<{ label?: string; math: string }> | null {
  const repaired = repairCorruptedLatex(rawFinalAnswer).trim();
  if (!repaired) return null;

  const { inner } = extractBoxedInner(repaired);
  let body = inner.trim();
  // Strip outer $ if present
  if (body.startsWith('$$') && body.endsWith('$$')) body = body.slice(2, -2).trim();
  else if (body.startsWith('$') && body.endsWith('$')) body = body.slice(1, -1).trim();

  // Split by top-level `,` or `;` (depth 0 across {}, (), [])
  const rawParts: string[] = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let start = 0;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '\\') {
      i += 1; // skip escaped char
      continue;
    }
    if (ch === '{') braceDepth += 1;
    else if (ch === '}' && braceDepth > 0) braceDepth -= 1;
    else if (ch === '(') parenDepth += 1;
    else if (ch === ')' && parenDepth > 0) parenDepth -= 1;
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']' && bracketDepth > 0) bracketDepth -= 1;
    else if ((ch === ',' || ch === ';') && braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
      const piece = body.slice(start, i).trim();
      if (piece) rawParts.push(piece);
      start = i + 1;
    }
  }
  const tail = body.slice(start).trim();
  if (tail) rawParts.push(tail);

  if (rawParts.length < 2) return null;

  const cleanedParts = rawParts
    .map((p) =>
      p
        .replace(/^\\(?:quad|qquad|,|;|\s)+/, '')
        .replace(/\\(?:quad|qquad|,|;|\s)+$/, '')
        .trim()
    )
    .filter(Boolean);

  // Only stack as multi-part rows if 3+ items, or 2+ items containing descriptive labels or long content
  const hasDescriptiveText = cleanedParts.some((p) => /\\text\{[A-Za-z\s-]{3,}\}/.test(p));
  if (cleanedParts.length < 3 && !hasDescriptiveText && body.length < 55) {
    return null;
  }

  return cleanedParts.map((part) => {
    // Pattern 1: `\text{Axis of Symmetry} = x = 2` or `\text{Vertex}: (2, 5)` or `\text{Discriminant} = 40`
    const texLabelMatch = part.match(/^\\text\{([^{}]+)\}\s*(?:=|:)\s*([\s\S]+)$/);
    if (texLabelMatch) {
      const label = texLabelMatch[1].replace(/[:=]\s*$/, '').trim();
      const math = texLabelMatch[2].replace(/\\(?:quad|qquad)/g, ' ').replace(/\s+/g, ' ').trim();
      return { label, math };
    }

    // Pattern 2: Plain word label like `Vertex = (2, 5)` or `y-intercept = -3` (avoid single-letter variables like `x = 2`)
    const plainLabelMatch = part.match(/^([A-Za-z][A-Za-z0-9\s-]{2,})\s*(?:=|:)\s*([\s\S]+)$/);
    if (plainLabelMatch && !/^(?:sin|cos|tan|log|ln|lim)$/i.test(plainLabelMatch[1].trim())) {
      const label = plainLabelMatch[1].trim();
      const math = plainLabelMatch[2].replace(/\\(?:quad|qquad)/g, ' ').replace(/\s+/g, ' ').trim();
      return { label, math };
    }

    return { math: part.replace(/\\(?:quad|qquad)/g, ' ').replace(/\s+/g, ' ').trim() };
  });
}

/**
 * Sanitizes and repairs common LaTeX syntax glitches for safe KaTeX rendering.
 */
export function sanitizeLatexForKaTeX(raw: string): string {
  if (!raw) return '';
  let str = repairCorruptedLatex(raw).trim();

  // Strip wrapping $$ or $ or \[...\] or \(...\) if present
  if (str.startsWith('$$') && str.endsWith('$$') && str.length >= 4) {
    str = str.slice(2, -2).trim();
  } else if (str.startsWith('$') && str.endsWith('$') && str.length >= 2) {
    str = str.slice(1, -1).trim();
  } else if (str.startsWith('\\[') && str.endsWith('\\]') && str.length >= 4) {
    str = str.slice(2, -2).trim();
  } else if (str.startsWith('\\(') && str.endsWith('\\)') && str.length >= 4) {
    str = str.slice(2, -2).trim();
  }

  // Strip stray inline $ inside already-delimited math mode (e.g. `\boxed{\text{Opt A: } $x=2$}`)
  if (str.includes('$')) {
    str = str.replace(/(?<!\\)\$/g, '');
  }

  // 1. Escape unescaped % signs (TeX treats raw % as a comment)
  str = str.replace(/(?<!\\)%/g, '\\%');

  // 2. Fix unclosed braces for KaTeX safety
  const openBraces = (str.match(/(?<!\\)\{/g) || []).length;
  const closeBraces = (str.match(/(?<!\\)\}/g) || []).length;
  if (openBraces > closeBraces) {
    str = str + '}'.repeat(openBraces - closeBraces);
  } else if (closeBraces > openBraces) {
    let diff = closeBraces - openBraces;
    while (diff > 0 && str.endsWith('}')) {
      str = str.slice(0, -1);
      diff--;
    }
  }

  // 3. Balance \left and \right delimiters (KaTeX requirement)
  const leftMatches = (str.match(/\\left\b/g) || []).length;
  const rightMatches = (str.match(/\\right\b/g) || []).length;
  if (leftMatches > rightMatches) {
    str = str + ' \\right.'.repeat(leftMatches - rightMatches);
  } else if (rightMatches > leftMatches) {
    str = ' \\left.'.repeat(rightMatches - leftMatches) + str;
  }

  // 4. Convert degree symbols °C and ° to valid LaTeX
  str = str.replace(/°C/g, '^\\circ\\text{C}').replace(/°/g, '^\\circ');

  // 5. Convert reaction arrows and comparisons
  str = str
    .replace(/<==>/g, ' \\rightleftharpoons ')
    .replace(/<=>/g, ' \\rightleftharpoons ')
    .replace(/-->/g, ' \\rightarrow ')
    .replace(/->/g, ' \\rightarrow ')
    .replace(/ ÷ /g, ' \\div ')
    .replace(/>=/g, ' \\ge ')
    .replace(/<=/g, ' \\le ')
    .replace(/\+-/g, ' \\pm ');

  // 6. Clean up trailing broken LaTeX syntax
  str = str.replace(/\\(?:text|tex|te|t)?\s*$/i, '').trim();

  return str;
}

/**
 * Converts LaTeX into clean, human-readable Unicode text (also used as KaTeX error fallback,
 * History summary display, and TTS narration prep). Never leaks raw \boxed, \text, \quad, etc.
 */
export function formatHumanReadableMath(latex: string): string {
  if (!latex) return '';
  let s = repairCorruptedLatex(latex).trim();

  // Strip wrapping math delimiters
  s = s.replace(/\$\$|\$|\\\[|\\\]|\\\(|\\\)/g, ' ');

  // Safely unwrap nested \boxed{...}, \text{...}, \textrm{...}, \textbf{...}
  s = replaceBalancedMacro(s, 'boxed', (inner) => inner);
  s = replaceBalancedMacro(s, 'text', (inner) => inner);
  s = replaceBalancedMacro(s, 'textrm', (inner) => inner);
  s = replaceBalancedMacro(s, 'textbf', (inner) => inner);
  s = replaceBalancedMacro(s, 'textit', (inner) => inner);
  s = replaceBalancedMacro(s, 'mathrm', (inner) => inner);

  // Convert \sqrt{...} and \frac{a}{b} (multiple passes for nested radicals/fractions)
  for (let pass = 0; pass < 3; pass++) {
    s = s.replace(/\\sqrt\[([^\]]+)\]\{([^{}]+)\}/g, '$1√($2)');
    s = s.replace(/\\sqrt\{([^{}]+)\}/g, (_, inside) =>
      /^[a-zA-Z0-9.]+$/.test(inside.trim()) ? `√${inside.trim()}` : `√(${inside.trim()})`
    );
    s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, (_, num, den) => {
      const n = num.trim();
      const d = den.trim();
      const nWrap = /[+\-\s]/.test(n) ? `(${n})` : n;
      const dWrap = /[+\-\s]/.test(d) ? `(${d})` : d;
      return `${nWrap}/${dWrap}`;
    });
  }

  // Standard spacing & symbols
  s = s
    .replace(/\\qquad/g, '   ')
    .replace(/\\quad/g, '  ')
    .replace(/\\[,;:!]/g, ' ')
    .replace(/\\times/g, ' × ')
    .replace(/\\cdot/g, ' · ')
    .replace(/\\div/g, ' ÷ ')
    .replace(/\\approx/g, ' ≈ ')
    .replace(/\\pm/g, ' ± ')
    .replace(/\\mp/g, ' ∓ ')
    .replace(/\\le\b|\\leq\b/g, ' ≤ ')
    .replace(/\\ge\b|\\geq\b/g, ' ≥ ')
    .replace(/\\ne\b|\\neq\b/g, ' ≠ ')
    .replace(/\\equiv/g, ' ≡ ')
    .replace(/\\infty/g, '∞')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\pi/g, 'π')
    .replace(/\\theta/g, 'θ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\mu/g, 'μ')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\omega/g, 'ω')
    .replace(/\\rho/g, 'ρ')
    .replace(/\\rightarrow|\\to\b/g, ' → ')
    .replace(/\\rightleftharpoons/g, ' ⇌ ')
    .replace(/\\left\s*([([{.|\\])/g, '$1')
    .replace(/\\right\s*([)\]}.|\\])/g, '$1')
    .replace(/\\left\.|\\right\./g, '')
    .replace(/\\%/g, '%')
    .replace(/\\degree|\^\\circ/g, '°');

  // Superscripts
  s = s
    .replace(/\^2\b|\^\{2\}/g, '²')
    .replace(/\^3\b|\^\{3\}/g, '³')
    .replace(/\^\{([^{}]+)\}/g, '^$1');

  // Remove remaining braces & stray TeX commands
  s = s.replace(/\\[a-zA-Z]+/g, ' ');
  s = s.replace(/[{}]/g, '');
  s = s.replace(/\\/g, '');

  // Clean awkward `Label = x = 2` -> `Label: x = 2`
  s = s.replace(/([A-Za-z][A-Za-z\s-]{2,})\s*=\s*([a-zA-Z]\s*=)/g, (_, lbl, eq) => `${lbl.trim()}: ${eq}`);

  return s.replace(/\s+/g, ' ').replace(/\s+([,:;])/g, '$1').trim();
}
