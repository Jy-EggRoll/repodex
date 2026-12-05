/**
 * Rules for the repository list, kept free of React so they can be unit-tested directly: a filter
 * query ranks a repository by the field it hits (name hits by the quality of that hit, the other
 * fields by size), and the ranges are handed back with each match so the caller highlights them
 * without matching the same text a second time.
 */

import { matchRanges } from "../match";
import { compareRank, rankKeyFromRanges, type RankKey } from "../rank";
import type { RepoInfo } from "../types";

/** The field a query hit; lower ranks higher, and ties keep the incoming order. */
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

/** Bigger repositories first, the order every non-name group keeps. */
function compareBySize(a: RepoInfo, b: RepoInfo): number {
  return sizeMb(b) - sizeMb(a);
}

/**
 * The repository's own name, without the owner prefix. The index covers personal, organization and
 * collaborator repositories, so the owner can differ from row to row; taking only the name segment
 * keeps those owner letters from turning a fuzzy query into a name hit. Otherwise a query such as
 * "repo" could match the owner of many repositories and pull them into the name tier, where they
 * would outrank repositories whose own name actually matches.
 */
function repoName(fullName: string): string {
  const slash = fullName.lastIndexOf("/");
  return slash < 0 ? fullName : fullName.slice(slash + 1);
}

/** A kept repository plus the quality key of its name hit; only the name tier reads it. */
interface RankedRepo extends MatchedRepo {
  nameRank: RankKey | null;
}

/**
 * Field first, then the order that field keeps: the name tier by match quality, every other tier
 * by size descending. Ties keep the incoming order, so the list never reshuffles between renders.
 */
function compareMatches(a: RankedRepo, b: RankedRepo): number {
  const byField = FIELD_RANK[a.field] - FIELD_RANK[b.field];
  if (byField !== 0) return byField;
  if (a.field === "name") {
    // Only a name-segment hit assigns this tier, so both keys exist.
    return compareRank(a.nameRank!, b.nameRank!);
  }
  return compareBySize(a.repo, b.repo);
}

/**
 * The only place the list order is decided. Filter `repos` by `query` and return them in display
 * order: name hits first, ordered by the quality of the hit, then every other kept repository by
 * size descending. An empty query keeps every repository in size order.
 *
 * A repository whose full name matched but whose name segment alone did not still belongs in the
 * list (the filter keeps looking at the whole full name), but it hits neither field, so it ranks
 * `none` and sorts last.
 */
export function rankRepos(repos: RepoInfo[], query: string): MatchedRepo[] {
  const kw = query.trim();
  if (!kw) {
    return [...repos].sort(compareBySize).map((repo): RankedRepo => ({
      repo,
      field: "none",
      titleRanges: null,
      descriptionRanges: null,
      nameRank: null,
    }));
  }

  const matches: RankedRepo[] = [];
  for (const repo of repos) {
    const titleRanges = matchRanges(repo.full_name, kw);
    const descriptionRanges = matchRanges(repo.description ?? "", kw);
    if (!titleRanges && !descriptionRanges) continue;

    // The name segment decides the tier, and its own ranges supply the quality key: measuring on
    // the segment keeps the owner's letters and length out of the coverage, and building the key
    // here, once per repository, keeps the comparator free of matching and of recomputing it.
    const name = repoName(repo.full_name);
    const nameRanges = titleRanges ? matchRanges(name, kw) : null;
    // The client ships no repository freshness, so the shared key's boost stays neutral (1).
    const nameRank = nameRanges
      ? rankKeyFromRanges(nameRanges, name.length, 1)
      : null;

    matches.push({
      repo,
      field: nameRank ? "name" : descriptionRanges ? "description" : "none",
      titleRanges,
      descriptionRanges,
      nameRank,
    });
  }

  return matches.sort(compareMatches);
}
