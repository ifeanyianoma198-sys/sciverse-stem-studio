function normalizeTranscriptToken(word: string): string {
  return word
    .toLowerCase()
    .replace(/^[.,!?;:"'()\[\]{}]+|[.,!?;:"'()\[\]{}]+$/g, '');
}

function hasAlphabeticChar(word: string): boolean {
  return /[a-zA-Z\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u4E00-\u9FFF]/.test(word);
}

function normalizedWordTokens(text: string): string[] {
  return text
    .split(/\s+/)
    .map(normalizeTranscriptToken)
    .filter(Boolean);
}

function computeTokenSimilarity(aTokens: string[], bTokens: string[]): number {
  if (aTokens.length === 0 || bTokens.length === 0) return 0;
  const maxLen = Math.max(aTokens.length, bTokens.length);
  const minLen = Math.min(aTokens.length, bTokens.length);
  if (minLen / maxLen < 0.65) return 0;

  // Ordered subsequence / prefix alignment + multiset overlap
  const bCounts = new Map<string, number>();
  for (const t of bTokens) {
    bCounts.set(t, (bCounts.get(t) || 0) + 1);
  }
  let shared = 0;
  for (const t of aTokens) {
    const c = bCounts.get(t) || 0;
    if (c > 0) {
      shared += 1;
      bCounts.set(t, c - 1);
    }
  }
  return shared / maxLen;
}

function deduplicateAdjacentSentences(text: string): string {
  // Split into sentence-like segments keeping punctuation attached
  const rawSegments = text
    .split(/(?<=[.!?;\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (rawSegments.length <= 1) return text;

  const kept: string[] = [];
  for (const seg of rawSegments) {
    const segTokens = normalizedWordTokens(seg);
    if (segTokens.length === 0) continue;

    if (kept.length > 0) {
      const prev = kept[kept.length - 1];
      const prevTokens = normalizedWordTokens(prev);

      // 1. Exact or near-identical consecutive sentence repeat (e.g. >78% token similarity)
      const sim = computeTokenSimilarity(prevTokens, segTokens);
      if (sim >= 0.78 && segTokens.length >= 2) {
        // Keep whichever version is slightly more complete/better punctuated
        if (segTokens.length > prevTokens.length) {
          kept[kept.length - 1] = seg;
        }
        continue;
      }

      // 2. Previous sentence was an incomplete false-start prefix of the next sentence
      //    e.g. "What is the volume of." -> "What is the volume of a sphere?"
      if (prevTokens.length >= 2 && segTokens.length > prevTokens.length) {
        let isPrefix = true;
        for (let i = 0; i < prevTokens.length; i++) {
          if (prevTokens[i] !== segTokens[i]) {
            isPrefix = false;
            break;
          }
        }
        if (isPrefix) {
          kept[kept.length - 1] = seg;
          continue;
        }
      }

      // 3. New sentence is just a truncated echo of the tail or prefix of the previous sentence
      if (segTokens.length >= 2 && prevTokens.length >= segTokens.length) {
        const prevStr = prevTokens.join(' ');
        const segStr = segTokens.join(' ');
        if (prevStr.includes(segStr)) {
          continue;
        }
      }
    }

    kept.push(seg);
  }

  return kept.join(' ').trim();
}

/**
 * Collapses immediate word stutters ("the the", "solve solve"), false-start
 * restarts ("what is, what is the area"), and repeated multi-word phrases/sentences
 * of any length caused by speech recognition echo, Android Chrome slot replays,
 * or audio transcription loops.
 */
export function deduplicateTranscriptText(raw: string): string {
  const collapsedWhitespace = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!collapsedWhitespace) return '';

  // Pass 0: Collapse consecutive duplicate or false-start sentences
  const sentenceCleaned = deduplicateAdjacentSentences(collapsedWhitespace);

  let words = sentenceCleaned.split(' ').filter(Boolean);
  if (words.length <= 1) return sentenceCleaned;

  // Pass 1: Collapse consecutive identical multi-word phrases of ANY length (up to half the transcript)
  let changed = true;
  let guard = 0;
  while (changed && guard < 12) {
    changed = false;
    guard += 1;
    const maxK = Math.floor(words.length / 2);
    for (let k = maxK; k >= 2; k--) {
      const nextWords: string[] = [];
      let i = 0;
      while (i < words.length) {
        if (i + 2 * k <= words.length) {
          let match = true;
          for (let j = 0; j < k; j++) {
            const a = normalizeTranscriptToken(words[i + j]);
            const b = normalizeTranscriptToken(words[i + k + j]);
            if (!a || a !== b) {
              match = false;
              break;
            }
          }
          if (match) {
            const firstLast = words[i + k - 1];
            const secondLast = words[i + 2 * k - 1];
            const useSecond =
              (/[.!?]$/.test(secondLast) && !/[.!?]$/.test(firstLast)) ||
              (/[,;:—-]$/.test(firstLast) && !/[,;:—-]$/.test(secondLast));
            const chosen = useSecond
              ? words.slice(i + k, i + 2 * k)
              : words.slice(i, i + k);
            nextWords.push(...chosen);
            i += 2 * k;

            // Skip any additional consecutive repeats of the exact same k-gram
            while (i + k <= words.length) {
              let moreMatch = true;
              for (let j = 0; j < k; j++) {
                if (
                  normalizeTranscriptToken(words[i + j]) !==
                  normalizeTranscriptToken(chosen[j])
                ) {
                  moreMatch = false;
                  break;
                }
              }
              if (!moreMatch) break;
              i += k;
            }
            changed = true;
            continue;
          }
        }
        nextWords.push(words[i]);
        i += 1;
      }
      words = nextWords;
    }
  }

  // Pass 2: Collapse comma/pause false-start restarts (e.g. "find the, find the area" or
  // "what is volume, what is the volume") where a short 2..6 word anchor repeats within 1..2 words
  const restartCleaned: string[] = [];
  let rIdx = 0;
  while (rIdx < words.length) {
    let skippedRestart = false;
    for (let prefixLen = Math.min(5, Math.floor((words.length - rIdx) / 2)); prefixLen >= 2; prefixLen--) {
      // Check if words[rIdx .. rIdx+prefixLen-1] starts with a comma/hesitation and immediately restarts
      const endToken = words[rIdx + prefixLen - 1];
      if (!/[,;:—-]$/.test(endToken)) continue;
      let restartMatches = true;
      for (let j = 0; j < prefixLen; j++) {
        if (
          normalizeTranscriptToken(words[rIdx + j]) !==
          normalizeTranscriptToken(words[rIdx + prefixLen + j])
        ) {
          restartMatches = false;
          break;
        }
      }
      if (restartMatches) {
        rIdx += prefixLen;
        skippedRestart = true;
        break;
      }
    }
    if (skippedRestart) continue;
    restartCleaned.push(words[rIdx]);
    rIdx += 1;
  }
  words = restartCleaned;

  // Pass 3: Collapse immediate single-word repeats
  // - Alphabetic words repeated >= 2 times -> 1
  // - Pure numbers/symbols repeated >= 3 times -> 1
  const dedupedSingle: string[] = [];
  let idx = 0;
  while (idx < words.length) {
    const current = words[idx];
    const normCurrent = normalizeTranscriptToken(current);
    let runEnd = idx + 1;
    if (normCurrent) {
      while (
        runEnd < words.length &&
        normalizeTranscriptToken(words[runEnd]) === normCurrent
      ) {
        runEnd += 1;
      }
    }
    const runLen = runEnd - idx;
    if (runLen >= 2 && (hasAlphabeticChar(normCurrent) || runLen >= 3)) {
      const punctuated = words.slice(idx, runEnd).find((w) => /[.,!?;:]$/.test(w));
      dedupedSingle.push(punctuated || current);
      idx = runEnd;
    } else {
      dedupedSingle.push(current);
      idx += 1;
    }
  }

  return deduplicateAdjacentSentences(dedupedSingle.join(' ').trim());
}

/**
 * Merges a newly received speech transcript chunk onto an existing transcript string
 * without duplicating overlapping suffix/prefix words or cumulative mobile Web Speech replays.
 */
export function mergeTranscriptChunk(prev: string, incoming: string): string {
  const cleanPrev = prev.trim();
  const cleanIncoming = deduplicateTranscriptText(incoming);
  if (!cleanIncoming) return cleanPrev;
  if (!cleanPrev) return cleanIncoming;

  const prevWords = cleanPrev.split(/\s+/).filter(Boolean);
  const incWords = cleanIncoming.split(/\s+/).filter(Boolean);
  const prevNorm = prevWords.map(normalizeTranscriptToken);
  const incNorm = incWords.map(normalizeTranscriptToken);

  const prevNormStr = prevNorm.filter(Boolean).join(' ');
  const incNormStr = incNorm.filter(Boolean).join(' ');
  if (!incNormStr) return cleanPrev;
  if (!prevNormStr) return cleanIncoming;

  // 1. Exact duplicate or tail already contains the incoming phrase
  if (prevNormStr === incNormStr || prevNormStr.endsWith(` ${incNormStr}`)) {
    return cleanPrev;
  }

  // 2. Cumulative superset replay from mobile browsers (inc starts with entire prev, possibly with revised punctuation/caps)
  if (incNorm.length >= prevNorm.length) {
    let allPrevMatch = true;
    for (let i = 0; i < prevNorm.length; i++) {
      if (prevNorm[i] !== incNorm[i]) {
        allPrevMatch = false;
        break;
      }
    }
    if (allPrevMatch) {
      return cleanIncoming;
    }
  }

  // 3. Stale delayed chunk that already exists in the recent tail of prev
  if (incNorm.length >= 3 && prevNorm.length >= incNorm.length) {
    const recentTail = prevNorm.slice(Math.max(0, prevNorm.length - 24)).join(' ');
    if (
      recentTail === incNormStr ||
      recentTail.includes(` ${incNormStr} `) ||
      recentTail.startsWith(`${incNormStr} `) ||
      recentTail.endsWith(` ${incNormStr}`)
    ) {
      return cleanPrev;
    }
  }

  // 4. Find longest suffix of prevWords matching a prefix of incWords
  const prevEndsSentence = /[.?!]$/.test(cleanPrev);
  const maxOverlap = Math.min(prevNorm.length, incNorm.length);
  let bestOverlap = 0;

  for (let k = maxOverlap; k >= 1; k--) {
    let matches = true;
    for (let j = 0; j < k; j++) {
      const a = prevNorm[prevNorm.length - k + j];
      const b = incNorm[j];
      if (!a || a !== b) {
        matches = false;
        break;
      }
    }
    if (!matches) continue;

    if (k === 1 && prevEndsSentence && prevNorm.length > 1 && incNorm.length > 1) {
      continue;
    }
    if (
      k === 1 &&
      !prevEndsSentence &&
      prevNorm.length > 1 &&
      incNorm.length > 1 &&
      prevNorm[prevNorm.length - 1].length < 2
    ) {
      continue;
    }

    bestOverlap = k;
    break;
  }

  if (bestOverlap > 0) {
    const remaining = incWords.slice(bestOverlap);
    if (remaining.length === 0) {
      return cleanPrev;
    }
    return deduplicateTranscriptText(`${cleanPrev} ${remaining.join(' ')}`);
  }

  // 5. Short-session superset prefix match (speech recognizer refined earlier words)
  if (prevWords.length <= 8 && incWords.length >= prevWords.length) {
    let sharedPrefix = 0;
    while (
      sharedPrefix < prevNorm.length &&
      prevNorm[sharedPrefix] === incNorm[sharedPrefix]
    ) {
      sharedPrefix += 1;
    }
    if (sharedPrefix >= 2) {
      return cleanIncoming;
    }
  }

  return deduplicateTranscriptText(`${cleanPrev} ${cleanIncoming}`);
}

/**
 * Extracts only the genuinely new trailing words between an older cumulative session string
 * and an updated cumulative session string, resilient to capitalization/punctuation edits.
 */
export function extractSessionDelta(prevSession: string, nextSession: string): string {
  const cleanPrev = prevSession.trim();
  const cleanNext = deduplicateTranscriptText(nextSession);
  if (!cleanNext) return '';
  if (!cleanPrev) return cleanNext;

  const prevWords = cleanPrev.split(/\s+/).filter(Boolean);
  const nextWords = cleanNext.split(/\s+/).filter(Boolean);
  const prevNorm = prevWords.map(normalizeTranscriptToken);
  const nextNorm = nextWords.map(normalizeTranscriptToken);

  // Common case: nextSession extends prevSession cleanly (possibly changing caps/punctuation on earlier words)
  let sharedPrefix = 0;
  const minLen = Math.min(prevNorm.length, nextNorm.length);
  while (sharedPrefix < minLen && prevNorm[sharedPrefix] === nextNorm[sharedPrefix]) {
    sharedPrefix += 1;
  }

  if (sharedPrefix === prevNorm.length) {
    const trailing = nextWords.slice(sharedPrefix).join(' ').trim();
    return deduplicateTranscriptText(trailing);
  }

  // Fuzzy alignment: if speech engine corrected/inserted articles (e.g. "find area of circle" -> "Find the area of a circle radius 5"),
  // locate where prev's ending words land in next so we never re-emit earlier words!
  if (prevNorm.length >= 2 && nextNorm.length > prevNorm.length) {
    for (let anchorLen = Math.min(3, prevNorm.length); anchorLen >= 2; anchorLen--) {
      const tailAnchor = prevNorm.slice(prevNorm.length - anchorLen).join(' ');
      for (let idx = 0; idx <= nextNorm.length - anchorLen; idx++) {
        if (nextNorm.slice(idx, idx + anchorLen).join(' ') === tailAnchor) {
          return deduplicateTranscriptText(nextWords.slice(idx + anchorLen).join(' ').trim());
        }
      }
    }
    const lastPrevWord = prevNorm[prevNorm.length - 1];
    if (lastPrevWord && computeTokenSimilarity(prevNorm, nextNorm.slice(0, prevNorm.length + 2)) >= 0.65) {
      const searchStart = Math.max(0, prevNorm.length - 2);
      const searchEnd = Math.min(nextNorm.length - 1, prevNorm.length + 3);
      for (let idx = searchStart; idx <= searchEnd; idx++) {
        if (nextNorm[idx] === lastPrevWord) {
          return deduplicateTranscriptText(nextWords.slice(idx + 1).join(' ').trim());
        }
      }
    }
  }

  // Overlap check: longest suffix of prev matching prefix of next
  const maxOverlap = Math.min(prevNorm.length, nextNorm.length);
  for (let k = maxOverlap; k >= 1; k--) {
    let matches = true;
    for (let j = 0; j < k; j++) {
      if (prevNorm[prevNorm.length - k + j] !== nextNorm[j]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      return deduplicateTranscriptText(nextWords.slice(k).join(' ').trim());
    }
  }

  // If next is shorter/same length and didn't match at end, treat it as an in-place revision (emit nothing extra)
  if (nextNorm.length <= prevNorm.length) {
    return '';
  }

  // Last resort: emit only the extra words beyond prev's word count if overlap similarity was high
  if (computeTokenSimilarity(prevNorm, nextNorm.slice(0, prevNorm.length)) >= 0.7) {
    return deduplicateTranscriptText(nextWords.slice(prevNorm.length).join(' ').trim());
  }

  return cleanNext;
}
