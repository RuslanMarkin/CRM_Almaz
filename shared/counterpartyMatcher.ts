import {
  DEFAULT_COUNTERPARTY_MATCH_LIMIT,
  DEFAULT_LOCALE,
  DEFAULT_STRING_MATCH_LIMIT,
  type CounterpartyBusinessRole,
} from "./const";

export interface CounterpartySearchCandidate {
  id: number;
  name: string;
  shortName?: string | null;
  inn?: string | null;
  vatType?: string | null;
  businessRole?: string | null;
}

export type MatchKind = "all" | "exact" | "prefix" | "substring" | "fuzzy";

export interface RankedCounterpartyMatch<T extends CounterpartySearchCandidate> {
  item: T;
  score: number;
  exactMatch: boolean;
  matchKind: MatchKind;
}

export interface RankedStringMatch {
  value: string;
  score: number;
  exactMatch: boolean;
  matchKind: MatchKind;
}

/**
 * Normalizes Russian/Latin search text: lowercases, replaces `ё` with `е`,
 * strips quotes and punctuation into spaces, and collapses repeated whitespace.
 */
export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/["'«»„“”`.,;:!?()[\]{}\\/|+_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Computes Levenshtein edit distance using O(min(m, n)) space.
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let shorter = a;
  let longer = b;
  if (shorter.length > longer.length) {
    shorter = b;
    longer = a;
  }

  const m = shorter.length;
  const n = longer.length;
  let prev = new Array<number>(m + 1);
  let curr = new Array<number>(m + 1);

  for (let i = 0; i <= m; i++) {
    prev[i] = i;
  }

  for (let j = 1; j <= n; j++) {
    curr[0] = j;
    const chLong = longer.charCodeAt(j - 1);
    for (let i = 1; i <= m; i++) {
      const cost = shorter.charCodeAt(i - 1) === chLong ? 0 : 1;
      const del = prev[i] + 1;
      const ins = curr[i - 1] + 1;
      const sub = prev[i - 1] + cost;
      curr[i] = Math.min(del, ins, sub);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[m];
}

function getMaxFuzzyDistance(len: number): number {
  if (len <= 2) return 0;
  if (len <= 5) return 1;
  if (len <= 9) return 2;
  return 3;
}

function scoreTokenMatch(
  queryToken: string,
  candidateTokens: string[],
): { weight: number; kind: "exact" | "prefix" | "substring" | "fuzzy" } | null {
  let bestWeight = 0;
  let bestKind: "exact" | "prefix" | "substring" | "fuzzy" | null = null;

  for (const candToken of candidateTokens) {
    if (!candToken) continue;

    if (candToken === queryToken) {
      return { weight: 1.0, kind: "exact" };
    }

    if (candToken.startsWith(queryToken)) {
      if (bestWeight < 0.88) {
        bestWeight = 0.88;
        bestKind = "prefix";
      }
      continue;
    }

    if (queryToken.length >= 3 && candToken.includes(queryToken)) {
      if (bestWeight < 0.72) {
        bestWeight = 0.72;
        bestKind = "substring";
      }
      continue;
    }

    if (queryToken.length >= 3 && candToken.length >= 3) {
      const maxLen = Math.max(queryToken.length, candToken.length);
      const maxDist = getMaxFuzzyDistance(maxLen);
      if (maxDist > 0 && Math.abs(queryToken.length - candToken.length) <= maxDist) {
        const dist = levenshteinDistance(queryToken, candToken);
        if (dist <= maxDist) {
          const weight = 0.65 - dist * 0.14;
          if (weight > 0 && weight > bestWeight) {
            bestWeight = weight;
            bestKind = "fuzzy";
          }
        }
      }
    }
  }

  if (!bestKind || bestWeight <= 0) return null;
  return { weight: bestWeight, kind: bestKind };
}

function hasWordBoundarySubstring(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  return haystack === needle || haystack.startsWith(`${needle} `) || haystack.includes(` ${needle}`);
}

function scoreTokensAgainstCandidate(
  queryTokens: string[],
  candidateTokens: string[],
): { score: number; matchKind: MatchKind } | null {
  if (queryTokens.length === 0 || candidateTokens.length === 0) return null;

  let matchedCount = 0;
  let weightSum = 0;
  let allExactOrPrefix = true;

  for (const qToken of queryTokens) {
    const match = scoreTokenMatch(qToken, candidateTokens);
    if (match) {
      matchedCount += 1;
      weightSum += match.weight;
      if (match.kind !== "exact" && match.kind !== "prefix") {
        allExactOrPrefix = false;
      }
    }
  }

  if (matchedCount === 0) return null;

  if (matchedCount === queryTokens.length) {
    const avgWeight = weightSum / queryTokens.length;
    return {
      score: Math.round(450 + avgWeight * 150),
      matchKind: allExactOrPrefix ? "substring" : "fuzzy",
    };
  }

  const matchRatio = matchedCount / queryTokens.length;
  if (matchRatio >= 0.5) {
    const avgWeight = weightSum / matchedCount;
    return {
      score: Math.round(150 + matchRatio * avgWeight * 280),
      matchKind: "fuzzy",
    };
  }

  return null;
}

/**
 * Ranks counterparties by relevance against a user query (exact, prefix,
 * substring, INN, multi-token, and Levenshtein fuzzy closest matches).
 */
export function rankCounterpartyMatches<T extends CounterpartySearchCandidate>(
  items: T[],
  rawQuery: string,
  limit = DEFAULT_COUNTERPARTY_MATCH_LIMIT,
): RankedCounterpartyMatch<T>[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return items.slice(0, limit).map((item) => ({
      item,
      score: 0,
      exactMatch: false,
      matchKind: "all" as const,
    }));
  }

  const normQuery = normalizeSearchText(trimmed);
  const qDigits = trimmed.replace(/\D/g, "");
  const queryTokens = normQuery ? normQuery.split(" ") : [];

  const scored: RankedCounterpartyMatch<T>[] = [];

  for (const item of items) {
    const normShort = normalizeSearchText(item.shortName || "");
    const normFull = normalizeSearchText(item.name || "");
    const candInn = (item.inn || "").replace(/\D/g, "");

    let score = 0;
    let exactMatch = false;
    let matchKind: MatchKind = "fuzzy";

    // 1. Exact match tier
    const exactNameMatch =
      normQuery.length > 0 && (normShort === normQuery || normFull === normQuery);
    const exactInnMatch = qDigits.length >= 10 && candInn === qDigits;

    if (exactNameMatch || exactInnMatch) {
      score = 1000;
      exactMatch = true;
      matchKind = "exact";
    } else if (
      (qDigits.length >= 3 && candInn.startsWith(qDigits)) ||
      (normQuery.length > 0 && (normShort.startsWith(normQuery) || normFull.startsWith(normQuery)))
    ) {
      // 2. Prefix match tier
      score = qDigits.length >= 3 && candInn.startsWith(qDigits) ? 820 : 800;
      matchKind = "prefix";
    } else if (
      normQuery.length > 0 &&
      (hasWordBoundarySubstring(normShort, normQuery) || hasWordBoundarySubstring(normFull, normQuery))
    ) {
      // 3a. Word-boundary substring match
      score = 720;
      matchKind = "substring";
    } else if (
      (normQuery.length > 0 && (normShort.includes(normQuery) || normFull.includes(normQuery))) ||
      (qDigits.length >= 3 && candInn.includes(qDigits))
    ) {
      // 3b. General substring match
      score = 650;
      matchKind = "substring";
    } else if (queryTokens.length > 0) {
      // 4. Multi-token & fuzzy token matching across short + full name + INN
      const tokenSet = new Set<string>();
      for (const part of [normShort, normFull, candInn]) {
        if (!part) continue;
        for (const tok of part.split(" ")) {
          if (tok) tokenSet.add(tok);
        }
      }
      const tokenResult = scoreTokensAgainstCandidate(queryTokens, Array.from(tokenSet));
      if (tokenResult) {
        score = tokenResult.score;
        matchKind = tokenResult.matchKind;
      }
    }

    if (score > 0) {
      scored.push({ item, score, exactMatch, matchKind });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const labelA = (a.item.shortName || a.item.name || "").toLowerCase();
    const labelB = (b.item.shortName || b.item.name || "").toLowerCase();
    return labelA.localeCompare(labelB, DEFAULT_LOCALE);
  });

  return scored.slice(0, limit);
}

/**
 * Ranks string options (e.g., crop/cargo names) by exact, prefix, substring,
 * and fuzzy token similarity.
 */
export function rankStringMatches(
  options: string[],
  rawQuery: string,
  limit = DEFAULT_STRING_MATCH_LIMIT,
): RankedStringMatch[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const opt of options) {
    const trimmedOpt = opt.trim();
    if (!trimmedOpt) continue;
    const key = normalizeSearchText(trimmedOpt);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(trimmedOpt);
    }
  }

  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return unique.slice(0, limit).map((value) => ({
      value,
      score: 0,
      exactMatch: false,
      matchKind: "all" as const,
    }));
  }

  const normQuery = normalizeSearchText(trimmed);
  const queryTokens = normQuery ? normQuery.split(" ") : [];
  const scored: RankedStringMatch[] = [];

  for (const value of unique) {
    const normVal = normalizeSearchText(value);
    let score = 0;
    let exactMatch = false;
    let matchKind: MatchKind = "fuzzy";

    if (normQuery.length > 0 && normVal === normQuery) {
      score = 1000;
      exactMatch = true;
      matchKind = "exact";
    } else if (normQuery.length > 0 && normVal.startsWith(normQuery)) {
      score = 800;
      matchKind = "prefix";
    } else if (normQuery.length > 0 && hasWordBoundarySubstring(normVal, normQuery)) {
      score = 720;
      matchKind = "substring";
    } else if (normQuery.length > 0 && normVal.includes(normQuery)) {
      score = 650;
      matchKind = "substring";
    } else if (queryTokens.length > 0) {
      const candTokens = normVal.split(" ").filter(Boolean);
      const tokenResult = scoreTokensAgainstCandidate(queryTokens, candTokens);
      if (tokenResult) {
        score = tokenResult.score;
        matchKind = tokenResult.matchKind;
      }
    }

    if (score > 0) {
      scored.push({ value, score, exactMatch, matchKind });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.value.localeCompare(b.value, DEFAULT_LOCALE);
  });

  return scored.slice(0, limit);
}

/**
 * Infers counterparty organizational type (`legal` vs `sole_trader`) from a manually entered name.
 */
export function inferCounterpartyTypeFromName(name: string): "legal" | "sole_trader" {
  const norm = normalizeSearchText(name);
  if (
    norm === "ип" ||
    norm.startsWith("ип ") ||
    norm.startsWith("индивидуальный предприниматель") ||
    norm === "гкфх" ||
    norm.startsWith("гкфх ") ||
    norm === "кфх" ||
    norm.startsWith("кфх ") ||
    norm.startsWith("глава кфх") ||
    norm.startsWith("глава крестьянского")
  ) {
    return "sole_trader";
  }
  return "legal";
}

/**
 * Finds an existing counterparty with matching businessRole and normalized name/shortName.
 */
export function findExistingCounterpartyMatch<T extends CounterpartySearchCandidate>(
  items: T[],
  role: CounterpartyBusinessRole,
  rawName: string,
): T | undefined {
  const normTarget = normalizeSearchText(rawName);
  if (!normTarget) return undefined;

  return items.find((item) => {
    if (item.businessRole !== role) return false;
    const normShort = normalizeSearchText(item.shortName || "");
    const normFull = normalizeSearchText(item.name || "");
    return normShort === normTarget || normFull === normTarget;
  });
}
