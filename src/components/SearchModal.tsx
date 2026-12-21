import React, { useState, useMemo, useEffect } from 'react';
import { PHYSICS_FORMULAS } from '../services/physicsEngine';
import { UNIT_CATEGORIES } from '../services/unitConverter';
import { SMARTSOLVE_TOOLS, getLocalizedToolName } from '../data/navigationCatalog';
import { CURATED_ANIMALS } from '../data/animalsDatabase';
import { useTheme } from '../contexts/ThemeContext';
import { useAppLanguage } from '../contexts/LanguageContext';
import { Search, X, Atom, FunctionSquare, Scale, LayoutGrid, PawPrint } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSelectAction: (tab: string, formulaId?: string) => void;
}

export const SearchModal: React.FC<Props> = ({ isOpen, onClose, onSelectAction }) => {
  const [query, setQuery] = useState('');
  const { isDark } = useTheme();
  const { t } = useAppLanguage();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const mathEntries = [
    { name: 'Quadratic Equation Solver', sub: 'ax² + bx + c = 0 (Formula, Factorization, Completing Square)', tab: 'math' },
    { name: 'Linear Equations Solver', sub: 'Single variable ax + b = cx + d', tab: 'math' },
    { name: 'Simultaneous Equations', sub: '2-variable system elimination & Cramer rule', tab: 'math' },
    { name: 'Financial Interest & Compound', sub: 'Simple interest, compound interest A = P(1+r/n)^(nt), loan amortization', tab: 'math' },
    { name: 'Logarithms & Exponentials', sub: 'Change of base, natural logs ln, solve b^y = x', tab: 'math' },
    { name: 'Circle Geometry & Sectors', sub: 'Area πr², circumference, arc length s = rθ, sector area', tab: 'math' },
    { name: 'Binomial Theorem Expansion', sub: '(a + b)^n expansion using combination coefficients (n choose k)', tab: 'math' },
    { name: 'Fractions Calculator', sub: 'Add, subtract, multiply, divide, LCM & GCD', tab: 'math' },
    { name: 'Percentages & Ratios', sub: 'Percentage change & proportional sharing', tab: 'math' },
    { name: 'Arithmetic Progression (AP)', sub: 'Tn = a + (n-1)d and Sn sum', tab: 'math' },
    { name: 'Geometric Progression (GP)', sub: 'Tn = ar^(n-1), Sn, and Sum to infinity S∞', tab: 'math' },
    { name: 'Coordinate Geometry', sub: 'Distance, midpoint, gradient, and line equation', tab: 'math' },
    { name: 'Descriptive Statistics', sub: 'Mean, median, mode, range, variance, standard deviation', tab: 'math' },
    { name: 'Permutations & Combinations', sub: 'nPr, nCr, and factorials', tab: 'math' },
    { name: 'Calculus Differentiation', sub: 'Power rule derivative d/dx [ax^n]', tab: 'math' },
    { name: 'Calculus Integration', sub: 'Definite & indefinite polynomial integrals', tab: 'math' },
    { name: '2x2 Matrix & Vectors', sub: 'Determinant, trace, inverse, 3D dot & cross product', tab: 'math' },
  ];

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        tools: SMARTSOLVE_TOOLS.slice(0, 6),
        physics: PHYSICS_FORMULAS.slice(0, 4),
        math: mathEntries.slice(0, 4),
        units: UNIT_CATEGORIES.slice(0, 4),
        animals: [] as typeof CURATED_ANIMALS,
      };
    }

    const tools = SMARTSOLVE_TOOLS.filter((tool) => {
      const localized = getLocalizedToolName(tool, t).toLowerCase();
      return (
        localized.includes(q) ||
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.keywords.some((k) => k.includes(q))
      );
    });

    const physics = PHYSICS_FORMULAS.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.baseFormula.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q)
    );

    const math = mathEntries.filter(
      (m) => m.name.toLowerCase().includes(q) || m.sub.toLowerCase().includes(q)
    );

    const units = UNIT_CATEGORIES.filter((u) => u.name.toLowerCase().includes(q));

    const animals = CURATED_ANIMALS.filter(
      (a) =>
        a.commonName.toLowerCase().includes(q) ||
        a.scientificName.toLowerCase().includes(q) ||
        a.subspecies.some(
          (s) =>
            s.commonName.toLowerCase().includes(q) || s.scientificName.toLowerCase().includes(q)
        )
    );

    return { tools, physics, math, units, animals };
  }, [query, t]);

  if (!isOpen) return null;

  const hasResults =
    searchResults.tools.length > 0 ||
    searchResults.animals.length > 0 ||
    searchResults.physics.length > 0 ||
    searchResults.math.length > 0 ||
    searchResults.units.length > 0;

  return (
    <div
      className="fixed inset-0 z-[1100] overflow-y-auto bg-black/80 p-3 sm:p-6 flex items-start justify-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick Search"
        className={`border rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden mt-8 sm:mt-12 ${
          isDark
            ? 'bg-[#0C0C0F] border-[#27272A] text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Search Input Bar */}
        <div
          className={`p-4 sm:p-5 border-b flex items-center gap-3 ${
            isDark ? 'border-[#27272A]' : 'border-slate-200'
          }`}
        >
          <Search className="w-5 h-5 text-[#22C55E] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools, labs, formulas, laws, or units (e.g. Ohm, titration, quadratic)..."
            className={`input-bare flex-1 bg-transparent text-sm sm:text-base font-medium focus:outline-none ${
              isDark ? 'text-white placeholder:text-zinc-500' : 'text-slate-900 placeholder:text-slate-400'
            }`}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Search"
            className={`p-1.5 rounded-xl cursor-pointer transition-colors ${
              isDark
                ? 'text-zinc-400 hover:text-white hover:bg-[#18181B]'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[70vh] overflow-y-auto p-4 sm:p-5 space-y-5">
          {!hasResults && (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-sm font-bold">No matches for "{query}"</p>
              <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                Try searching for a lab name, formula variable, physics law, or unit.
              </p>
            </div>
          )}

          {/* SmartSolve Tools & Labs */}
          {searchResults.tools.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#22C55E] flex items-center gap-1.5">
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Workspace Tools & Labs ({searchResults.tools.length})</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {searchResults.tools.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => {
                        onSelectAction(tool.id);
                        onClose();
                      }}
                      className={`p-3 text-left rounded-xl border transition-colors cursor-pointer flex items-start gap-2.5 ${
                        isDark
                          ? 'bg-[#121216] hover:bg-[#18181D] border-[#27272A]'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                      }`}
                    >
                      <Icon className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold line-clamp-1">
                          {getLocalizedToolName(tool, t)}
                        </div>
                        <div className={`text-[11px] line-clamp-1 mt-0.5 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                          {tool.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Physics */}
          {searchResults.physics.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#22C55E] flex items-center gap-1.5">
                <Atom className="w-3.5 h-3.5" />
                <span>Physics Formulas ({searchResults.physics.length})</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {searchResults.physics.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      onSelectAction('physics', f.id);
                      onClose();
                    }}
                    className={`p-3 text-left rounded-xl border transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-[#121216] hover:bg-[#18181D] border-[#27272A]'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div className="text-xs font-bold line-clamp-1">{f.name}</div>
                    <div className="text-xs font-mono font-semibold text-[#22C55E] mt-0.5">
                      {f.baseFormula}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Mathematics */}
          {searchResults.math.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#22C55E] flex items-center gap-1.5">
                <FunctionSquare className="w-3.5 h-3.5" />
                <span>Mathematics Topics</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {searchResults.math.map((m) => (
                  <button
                    key={m.name}
                    type="button"
                    onClick={() => {
                      onSelectAction(m.tab);
                      onClose();
                    }}
                    className={`p-3 text-left rounded-xl border transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-[#121216] hover:bg-[#18181D] border-[#27272A]'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div className="text-xs font-bold line-clamp-1">{m.name}</div>
                    <div className={`text-[11px] line-clamp-1 mt-0.5 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                      {m.sub}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Animals & Subspecies */}
          {searchResults.animals.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#22C55E] flex items-center gap-1.5">
                <PawPrint className="w-3.5 h-3.5" />
                <span>Animals &amp; Subspecies Room ({searchResults.animals.length})</span>
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {searchResults.animals.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      onSelectAction('animals_room');
                      onClose();
                    }}
                    className={`p-3 text-left rounded-xl border transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-[#121216] hover:bg-[#18181D] border-[#27272A]'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div className="text-xs font-bold line-clamp-1">{a.commonName}</div>
                    <div className="text-[11px] italic text-[#22C55E] mt-0.5 line-clamp-1">
                      {a.scientificName} · {a.subspecies.length} subspecies
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Unit Converter */}
          {searchResults.units.length > 0 && (
            <div className="space-y-2">
              <span className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                <Scale className="w-3.5 h-3.5" />
                <span>Unit Categories</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {searchResults.units.map((u) => (
                  <button
                    key={u.name}
                    type="button"
                    onClick={() => {
                      onSelectAction('converter');
                      onClose();
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-[#121216] hover:bg-[#18181D] text-white border-[#27272A]'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-200'
                    }`}
                  >
                    {u.name} ({u.baseUnit})
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
