import React, { useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Copy, Check, ChevronRight } from 'lucide-react';
import {
  repairCorruptedLatex,
  sanitizeLatexForKaTeX,
  formatHumanReadableMath,
  replaceBalancedMacro,
} from '../utils/latexSanitizer';

interface Props {
  content: string;
  isStreaming?: boolean;
  onSelectOption?: (followUpPrompt: string) => void;
  isInteractiveDisabled?: boolean;
}

export const ChatMessageRenderer: React.FC<Props> = React.memo(({
  content,
  isStreaming,
  onSelectOption,
  isInteractiveDisabled,
}) => {
  // Repair corrupted LaTeX and normalize \(...\) / \[...\] / bare \boxed{...} delimiters before block splitting
  const normalizedContent = React.useMemo(() => {
    if (!content) return '';
    let out = repairCorruptedLatex(content)
      .replace(/\\\[([\s\S]*?)\\\]/g, (_, expr) => `\n\n$$${expr}$$\n\n`)
      .replace(/\\\(([\s\S]*?)\\\)/g, (_, expr) => `$${expr}$`);

    // Auto-wrap bare \boxed{...} outside of $...$ / $$...$$ / ```...``` code blocks
    const segments = out.split(/(```[\s\S]*?```|\$\$[\s\S]*?\$\$|\$[^\$\n]+?\$)/g);
    out = segments
      .map((seg) => {
        if (
          seg.startsWith('```') ||
          seg.startsWith('$$') ||
          (seg.startsWith('$') && seg.endsWith('$'))
        ) {
          return seg;
        }
        if (/\\boxed\s*\{/.test(seg)) {
          return replaceBalancedMacro(seg, 'boxed', (inner) => `\n\n$$\\boxed{${inner}}$$\n\n`);
        }
        return seg;
      })
      .join('');

    return out;
  }, [content]);

  // Parse message into blocks: code blocks, tables, math, and regular text
  const blocks = React.useMemo(() => {
    return parseMessageBlocks(normalizedContent);
  }, [normalizedContent]);

  return (
    <div className="space-y-4 leading-7 text-[14.5px] text-[#F4F4F5] break-words">
      {blocks.map((block, idx) => {
        if (block.type === 'code') {
          return (
            <CodeBlockCard
              key={idx}
              language={block.language || 'text'}
              code={block.content}
            />
          );
        }

        if (block.type === 'table') {
          return <TableBlockCard key={idx} rawTable={block.content} />;
        }

        if (block.type === 'display_math') {
          return <DisplayMathCard key={idx} math={block.content} />;
        }

        return (
          <TextWithInteractiveOptions
            key={idx}
            text={block.content}
            isStreaming={isStreaming}
            isInteractiveDisabled={isInteractiveDisabled}
            onSelectOption={onSelectOption}
          />
        );
      })}

      {isStreaming && (
        <span className="inline-block w-2 h-4 ml-1 bg-[#22C55E] align-middle rounded-sm opacity-80" />
      )}
    </div>
  );
});

// Sub-component: Code Block with Copy
const CodeBlockCard: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="my-4 rounded-2xl overflow-hidden border border-[#27272A] bg-[#0A0A0C] shadow-lg">
      <div className="flex items-center justify-between px-4 py-2 bg-[#121216] border-b border-[#27272A] text-xs font-mono text-[#A1A1AA]">
        <span className="uppercase font-bold tracking-wider text-white">
          {language}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center space-x-1 px-2.5 py-1 rounded-lg hover:bg-[#27272A] text-[#D4D4D8] hover:text-white transition-all cursor-pointer text-xs"
          title="Copy code"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-white" />
              <span className="text-white font-medium">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="p-4 overflow-x-auto font-mono text-xs text-[#E4E4E7] leading-relaxed scrollbar-thin">
        <pre className="whitespace-pre">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
};

// Sub-component: Standalone Display Math Block ($$...$$)
const DisplayMathCard: React.FC<{ math: string }> = ({ math }) => {
  const html = React.useMemo(() => {
    const clean = sanitizeLatexForKaTeX(math);
    if (!clean) return '';
    try {
      return katex.renderToString(clean, {
        displayMode: true,
        throwOnError: true,
        output: 'html',
        strict: false,
      });
    } catch {
      try {
        const relaxed = clean.replace(/\\left\s*([([{.|])/g, '$1').replace(/\\right\s*([)\]}.|])/g, '$1');
        return katex.renderToString(relaxed, {
          displayMode: true,
          throwOnError: true,
          output: 'html',
          strict: false,
        });
      } catch {
        return `<span class="font-mono text-white">${escapeHtml(formatHumanReadableMath(clean))}</span>`;
      }
    }
  }, [math]);

  return (
    <div className="my-3 py-2 px-1 overflow-x-auto text-center scrollbar-thin">
      <div dangerouslySetInnerHTML={{ __html: html }} className="text-[#F4F4F5] inline-block" />
    </div>
  );
};

// Sub-component: Markdown Table Block
const TableBlockCard: React.FC<{ rawTable: string }> = ({ rawTable }) => {
  const tableData = React.useMemo(() => {
    const lines = rawTable.trim().split('\n').filter((l) => l.trim().length > 0);
    if (lines.length < 2) return null;

    const parseRow = (line: string) =>
      line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());

    const headers = parseRow(lines[0]);
    // Skip separator line if it contains dashes
    const startIdx = lines[1].includes('---') ? 2 : 1;
    const rows = lines.slice(startIdx).map(parseRow);

    return { headers, rows };
  }, [rawTable]);

  if (!tableData) return <div className="font-mono text-xs">{rawTable}</div>;

  return (
    <div className="my-4 overflow-x-auto rounded-2xl border border-[#27272A] bg-[#0A0A0C] shadow-md scrollbar-thin">
      <table className="w-full text-left text-xs border-collapse">
        <thead className="bg-[#18181B] text-[#FFFFFF] font-bold border-b border-[#27272A]">
          <tr>
            {tableData.headers.map((h, i) => (
              <th key={i} className="p-3 whitespace-nowrap">
                <InlineFormattedText text={h} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#27272A]/70 text-[#D4D4D8]">
          {tableData.rows.map((row, rIdx) => (
            <tr key={rIdx} className="hover:bg-[#18181B]/40 transition-colors">
              {row.map((cell, cIdx) => (
                <td key={cIdx} className="p-3">
                  <InlineFormattedText text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

interface InteractiveSegment {
  type: 'prose' | 'interactive_options';
  text?: string;
  questionLine?: string;
  subject?: string;
  options?: Array<{ num: string; label: string }>;
}

function cleanInteractiveLabel(raw: string): string {
  return raw
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/[*_`]/g, '')
    .trim();
}

function stripInteractiveEmojis(raw: string): string {
  return raw
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '')
    .replace(/[*_`#?]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitInteractiveLearningSegments(text: string): InteractiveSegment[] {
  if (!text) return [];
  const lines = text.split(/\r?\n/);
  const segments: InteractiveSegment[] = [];
  let proseBuffer: string[] = [];

  const flushProse = () => {
    const joined = proseBuffer.join('\n').trim();
    if (joined) segments.push({ type: 'prose', text: joined });
    proseBuffer = [];
  };

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    const qMatch = trimmed.match(/^(?:[-*#>\s]*)(?:\*\*)?(what would you like to (?:learn|know) about\s+([^?\n]+?)\??)(?:\*\*)?$/i);

    if (qMatch) {
      // Look ahead past optional blank lines for >= 2 numbered items
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      const options: Array<{ num: string; label: string }> = [];
      let k = j;
      while (k < lines.length) {
        const optMatch = lines[k].trim().match(/^(\d{1,2})[.)]\s+(.+)$/);
        if (!optMatch) break;
        options.push({ num: optMatch[1], label: cleanInteractiveLabel(optMatch[2]) });
        k++;
      }

      if (options.length >= 2) {
        flushProse();
        const subjectClean = stripInteractiveEmojis(qMatch[2]);
        segments.push({
          type: 'interactive_options',
          questionLine: cleanInteractiveLabel(qMatch[1]).replace(/\?*$/, '?'),
          subject: subjectClean,
          options,
        });
        i = k;
        continue;
      }
    }

    proseBuffer.push(rawLine);
    i++;
  }

  flushProse();
  return segments;
}

const TextWithInteractiveOptions: React.FC<{
  text: string;
  isStreaming?: boolean;
  isInteractiveDisabled?: boolean;
  onSelectOption?: (followUpPrompt: string) => void;
}> = ({ text, isStreaming, isInteractiveDisabled, onSelectOption }) => {
  const segments = React.useMemo(() => {
    if (!onSelectOption) return null;
    const split = splitInteractiveLearningSegments(text);
    const hasInteractive = split.some((s) => s.type === 'interactive_options');
    return hasInteractive ? split : null;
  }, [text, onSelectOption]);

  if (!segments) {
    return <InlineFormattedText text={text} />;
  }

  const disabled = Boolean(isStreaming || isInteractiveDisabled);

  return (
    <div className="space-y-3">
      {segments.map((seg, sIdx) => {
        if (seg.type === 'prose' && seg.text) {
          return <InlineFormattedText key={sIdx} text={seg.text} />;
        }

        if (seg.type === 'interactive_options' && seg.options) {
          const subject = seg.subject || '';
          return (
            <div key={sIdx} className="pt-1 space-y-2.5">
              <p className="font-semibold text-[14.5px] text-white leading-snug">
                {seg.questionLine}
              </p>
              <div className="grid grid-cols-1 gap-1.5">
                {seg.options.map((opt) => {
                  const followUpPrompt = subject
                    ? /interesting facts|more about/i.test(opt.label)
                      ? `${opt.label} about ${subject}`
                      : `${opt.label} of ${subject}`
                    : opt.label;
                  return (
                    <button
                      key={`${opt.num}_${opt.label}`}
                      type="button"
                      disabled={disabled}
                      onClick={() => onSelectOption?.(followUpPrompt)}
                      className="w-full text-left flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-xl bg-[#18181D] hover:bg-[#1E2620] border border-[#27272A] hover:border-[#22C55E]/50 text-[#E4E4E7] hover:text-white transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed group"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-xs font-bold text-[#22C55E] w-4 shrink-0">
                          {opt.num}.
                        </span>
                        <span className="text-[14px] font-medium truncate">
                          {opt.label}
                        </span>
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-[#22C55E] group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
};

// Sub-component: Inline Formatted Text with ChatGPT-style paragraph/list/heading spacing
const InlineFormattedText: React.FC<{ text: string }> = ({ text }) => {
  const renderedHtml = React.useMemo(() => {
    if (!text) return '';

    const rawLines = text.split(/\r?\n/);
    const out: string[] = [];
    let i = 0;

    while (i < rawLines.length) {
      const line = rawLines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Horizontal rule
      if (/^([-*_]){3,}$/.test(trimmed)) {
        out.push('<hr class="my-4 border-[#27272A]" />');
        i++;
        continue;
      }

      // Markdown heading (# ... ######) with clean ChatGPT typographic hierarchy
      const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const headingText = headingMatch[2];
        const sizeClass =
          level === 1
            ? 'text-[17px] font-bold text-white mt-5 mb-2.5 first:mt-0 tracking-tight'
            : level === 2
            ? 'text-[15.5px] font-bold text-white mt-4 mb-2 first:mt-0 tracking-tight'
            : level === 3
            ? 'text-[14.5px] font-semibold text-white mt-3.5 mb-1.5 first:mt-0'
            : 'text-[13.5px] font-semibold text-[#E4E4E7] mt-3 mb-1 first:mt-0';
        out.push(`<div class="${sizeClass}">${formatInlineMathAndText(headingText)}</div>`);
        i++;
        continue;
      }

      // Blockquote lines (> ...)
      if (/^>\s?/.test(trimmed)) {
        const quoteLines: string[] = [];
        while (i < rawLines.length && /^\s*>/.test(rawLines[i])) {
          quoteLines.push(rawLines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        out.push(
          `<blockquote class="border-l-2 border-zinc-500 pl-3.5 py-1 my-3 text-zinc-300 leading-7">${quoteLines
            .map((ql) => formatInlineMathAndText(ql))
            .join('<br/>')}</blockquote>`
        );
        continue;
      }

      // Unordered bullet list (-, *, •, including task lists and indented sub-items)
      if (/^\s*[-*•]\s+/.test(line)) {
        const items: string[] = [];
        while (i < rawLines.length && /^\s*[-*•]\s+/.test(rawLines[i])) {
          const rawItem = rawLines[i];
          const indentSpaces = (rawItem.match(/^(\s*)/)?.[1].length || 0);
          const isNested = indentSpaces >= 2;
          let itemText = rawItem.replace(/^\s*[-*•]\s+/, '').trim();
          const taskMatch = itemText.match(/^\[( |x|X)\]\s+(.*)$/);
          if (taskMatch) {
            const checked = taskMatch[1].toLowerCase() === 'x';
            itemText = taskMatch[2];
            items.push(
              `<li class="list-none flex items-start gap-2 leading-7 ${isNested ? 'ml-5' : ''}"><span class="mt-1.5 w-3.5 h-3.5 rounded border ${
                checked ? 'bg-[#22C55E] border-[#22C55E] text-black' : 'border-zinc-500'
              } inline-flex items-center justify-center text-[10px] font-bold shrink-0">${
                checked ? '✓' : ''
              }</span><span>${formatInlineMathAndText(itemText)}</span></li>`
            );
          } else {
            items.push(
              `<li class="leading-7 ${isNested ? 'ml-5 list-[circle]' : ''}">${formatInlineMathAndText(itemText)}</li>`
            );
          }
          i++;
        }
        out.push(`<ul class="list-disc pl-5 space-y-1.5 my-2.5 text-[#E4E4E7]">${items.join('')}</ul>`);
        continue;
      }

      // Ordered numbered list (1. , 2) , including indented sub-items)
      if (/^\s*\d+[.)]\s+/.test(line)) {
        const items: string[] = [];
        while (i < rawLines.length && /^\s*\d+[.)]\s+/.test(rawLines[i])) {
          const rawItem = rawLines[i];
          const indentSpaces = (rawItem.match(/^(\s*)/)?.[1].length || 0);
          const isNested = indentSpaces >= 2;
          const itemText = rawItem.replace(/^\s*\d+[.)]\s+/, '').trim();
          items.push(
            `<li class="leading-7 ${isNested ? 'ml-5' : ''}">${formatInlineMathAndText(itemText)}</li>`
          );
          i++;
        }
        out.push(`<ol class="list-decimal pl-5 space-y-2 my-2.5 text-[#E4E4E7]">${items.join('')}</ol>`);
        continue;
      }

      // Regular paragraph: collect consecutive prose lines until blank or structural line
      const paraLines: string[] = [];
      while (i < rawLines.length) {
        const cur = rawLines[i];
        const curTrim = cur.trim();
        if (
          !curTrim ||
          /^([-*_]){3,}$/.test(curTrim) ||
          /^#{1,6}\s+/.test(curTrim) ||
          /^\s*>/.test(cur) ||
          /^\s*[-*•]\s+/.test(cur) ||
          /^\s*\d+[.)]\s+/.test(cur)
        ) {
          break;
        }
        paraLines.push(cur);
        i++;
      }

      if (paraLines.length > 0) {
        const formattedLines = paraLines.map((l) => formatInlineMathAndText(l)).join('<br/>');
        out.push(`<p class="mb-3 last:mb-0 leading-7 text-[#F4F4F5]">${formattedLines}</p>`);
      }
    }

    return out.join('');
  }, [text]);

  return <div className="space-y-1" dangerouslySetInnerHTML={{ __html: renderedHtml }} />;
};

function formatInlineMathAndText(str: string): string {
  if (!str) return '';

  // Extract protected tokens (inline math & inline code) so markdown emphasis never breaks inside them
  const tokens: string[] = [];
  const stash = (html: string) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000TOK_${idx}\u0000`;
  };

  // 1. Protect inline code `code`
  let output = str.replace(/`([^`]+)`/g, (_, code) =>
    stash(
      `<code class="px-1.5 py-0.5 rounded bg-[#1C1C20] border border-[#27272A] font-mono text-xs text-white">${escapeHtml(
        code
      )}</code>`
    )
  );

  // 2. Protect and render inline math $...$
  output = output.replace(/\$([^\$\n]+?)\$/g, (_, math) => {
    const clean = sanitizeLatexForKaTeX(math);
    if (!clean) return '';
    try {
      return stash(
        katex.renderToString(clean, {
          displayMode: false,
          throwOnError: true,
          output: 'html',
          strict: false,
        })
      );
    } catch {
      return stash(`<span class="font-mono text-white">${escapeHtml(formatHumanReadableMath(clean))}</span>`);
    }
  });

  // 3. Escape any raw HTML in remaining prose before adding safe markup tags
  output = escapeHtml(output);

  // 4. Markdown images ![alt](https://...) rendered cleanly with no-referrer and safe error hide
  output = output.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g,
    '<img src="$2" alt="$1" referrerpolicy="no-referrer" loading="lazy" onerror="this.style.display=\'none\'" class="my-3 rounded-xl max-h-72 w-auto object-contain border border-[#27272A] bg-black/40" />'
  );

  // 5. Markdown links [label](https://...)
  output = output.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer" class="text-[#22C55E] underline underline-offset-2 hover:text-emerald-300">$1</a>'
  );

  // 5. Bold **text**
  output = output.replace(/\*\*(.+?)\*\*/g, '<strong class="font-semibold text-white">$1</strong>');

  // 6. Strikethrough ~~text~~
  output = output.replace(/~~(.+?)~~/g, '<del class="line-through text-zinc-400">$1</del>');

  // 7. Italic *text*
  output = output.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em class="italic text-zinc-200">$1</em>');

  // 8. Restore stashed inline code & KaTeX math
  output = output.replace(/\u0000TOK_(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] ?? '');

  return output;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

interface MessageBlock {
  type: 'text' | 'code' | 'table' | 'display_math';
  content: string;
  language?: string;
}

function parseMessageBlocks(raw: string): MessageBlock[] {
  const blocks: MessageBlock[] = [];
  if (!raw) return blocks;

  // Split out code blocks ```lang\ncode\n``` (also tolerate unclosed trailing code fence while streaming)
  const codeBlockRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)(?:```|$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codeBlockRegex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const textChunk = raw.slice(lastIndex, match.index);
      parseSubBlocks(textChunk, blocks);
    }

    blocks.push({
      type: 'code',
      language: match[1]?.trim() || 'code',
      content: match[2]?.trim() || '',
    });

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    const textChunk = raw.slice(lastIndex);
    parseSubBlocks(textChunk, blocks);
  }

  return blocks;
}

function parseSubBlocks(chunk: string, blocks: MessageBlock[]) {
  // Check for display math $$...$$
  const displayMathRegex = /\$\$([\s\S]*?)\$\$/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = displayMathRegex.exec(chunk)) !== null) {
    if (match.index > lastIndex) {
      const subText = chunk.slice(lastIndex, match.index);
      checkAndAddTablesOrText(subText, blocks);
    }

    blocks.push({
      type: 'display_math',
      content: match[1].trim(),
    });

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < chunk.length) {
    const remaining = chunk.slice(lastIndex);
    checkAndAddTablesOrText(remaining, blocks);
  }
}

function checkAndAddTablesOrText(text: string, blocks: MessageBlock[]) {
  const trimmed = text.trim();
  if (!trimmed) return;

  // Check if text block contains a Markdown table
  const tableRegex = /(?:^|\n)(\|.+?\|\n\|[-:| ]+?\|\n(?:\|.+?\|\n?)+)/;
  const match = text.match(tableRegex);

  if (match && match.index !== undefined) {
    const before = text.slice(0, match.index).trim();
    if (before) {
      blocks.push({ type: 'text', content: before });
    }
    blocks.push({ type: 'table', content: match[1].trim() });
    const after = text.slice(match.index + match[0].length).trim();
    if (after) {
      checkAndAddTablesOrText(after, blocks);
    }
  } else {
    blocks.push({ type: 'text', content: text });
  }
}
