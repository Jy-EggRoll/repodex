/**
 * Rules for the repository list, kept free of React so they can be unit-tested directly: a filter
 * query ranks a repository by the field it hits before its size, and the ranges are handed back
 * with each match so the caller highlights them without matching the same text a second time.
 */

import { matchRanges } from "../match";
import type { RepoInfo } from "../types";

/** The field a query hit; lower ranks higher, and `none` keeps the comparator total. */
export type MatchField = "name" | "description" | "none";

// Name first, description second: what the user searches for most (a repository's own name) should
// not be buried under large repositories that merely mention the keyword.
const FIELD_RANK: Record<MatchField, number> = {
  name: 0,
  description: 1,
  none: 2,
};

/** A repository the filter kept, with the highlight ranges of each field (null = no hit there). */
export interface MatchedRepo {
  repo: RepoInfo;
  field: MatchField;
  titleRanges: Array<[number, number]> | null;
  descriptionRanges: Array<[number, number]> | null;
}

/** Size in MB; a missing value counts as the smallest. */
function sizeMb(repo: RepoInfo): number {
  return repo.size_mb || 0;
}

/** Bigger repositories first, the order the list has always used inside a group. */
function compareBySize(a: RepoInfo, b: RepoInfo): number {
  return sizeMb(b) - sizeMb(a);
}

/**
 * The repository's own name, without the owner prefix. The list covers a single account, so the
 * owner is the same on every entry: its letters must not turn a fuzzy query into a name hit, or a
 * query such as "repo" would match the owner of every repository and the ranking would collapse
 * back into the size order it is meant to refine.
 */
function repoName(fullName: string): string {
  const slash = fullName.lastIndexOf("/");
  return slash < 0 ? fullName : fullName.slice(slash + 1);
}

/**
 * The only place the list order is decided. Filter `repos` by `query` and return them in display
 * order: name hits, then description-only hits, each group by size descending. An empty query
 * keeps every repository in size order.
 *
 * A repository kept only because the query matched its owner prefix still belongs in the list (the
 * filter keeps looking at the whole full name), but it hits neither field, so it ranks `none` and
 * sorts last.
 */
export function rankRepos(repos: RepoInfo[], query: string): MatchedRepo[] {
  const kw = query.trim();
  if (!kw) {
    return [...repos].sort(compareBySize).map((repo): MatchedRepo => ({
      repo,
      field: "none",
      titleRanges: null,
      descriptionRanges: null,
    }));
  }

  const matches: MatchedRepo[] = [];
  for (const repo of repos) {
    const titleRanges = matchRanges(repo.full_name, kw);
    const descriptionRanges = matchRanges(repo.description ?? "", kw);
    if (!titleRanges && !descriptionRanges) continue;
    matches.push({
      repo,
      field:
        titleRanges && matchRanges(repoName(repo.full_name), kw)
          ? "name"
          : descriptionRanges
            ? "description"
            : "none",
      titleRanges,
      descriptionRanges,
    });
  }

  // Ties keep the incoming order, so a group never reshuffles between renders.
  return matches.sort(
    (a, b) =>
      FIELD_RANK[a.field] - FIELD_RANK[b.field] ||
      compareBySize(a.repo, b.repo),
  );
}
