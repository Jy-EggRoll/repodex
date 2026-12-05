import { describe, expect, it } from "vitest";
import type { RepoInfo } from "../types";
import { rankRepos } from "./repo-list";

const repo = (
  full_name: string,
  size_mb: number,
  description: string | null = null,
): RepoInfo => ({
  full_name,
  size: size_mb * 1024,
  size_mb,
  risk: "safe",
  description,
  html_url: "https://example.com",
});

const names = (repos: RepoInfo[], query: string): string[] =>
  rankRepos(repos, query).map((match) => match.repo.full_name);

describe("rankRepos", () => {
  it("puts an exact name hit above a bigger description-only hit", () => {
    const list = [
      repo("me/notes", 900, "clist is mentioned here"),
      repo("me/clist", 1),
    ];
    expect(names(list, "clist")).toEqual(["me/clist", "me/notes"]);
  });

  it("puts a name prefix hit above a description-only hit", () => {
    const list = [
      repo("me/other", 40, "a repository of tools"),
      repo("me/repodex", 2),
    ];
    expect(names(list, "repo")).toEqual(["me/repodex", "me/other"]);
  });

  it("does not count a match that only touches the owner prefix as a name hit", () => {
    const list = [repo("repoman/hcp", 80), repo("me/notes", 1, "a repo index")];
    const matches = rankRepos(list, "repo");
    expect(matches.map((match) => match.repo.full_name)).toEqual([
      "me/notes",
      "repoman/hcp",
    ]);
    expect(matches[1].field).toBe("none");
    expect(matches[1].titleRanges).not.toBeNull();
  });

  it("reports a description-only hit as such", () => {
    const [match] = rankRepos(
      [repo("me/tools", 3, "repository utilities")],
      "repo",
    );
    expect(match.field).toBe("description");
    expect(match.titleRanges).toBeNull();
    expect(match.descriptionRanges).not.toBeNull();
  });

  it("keeps size descending inside each group", () => {
    const list = [
      repo("me/notes", 8, "repo bookmarks"),
      repo("me/repo-small", 1),
      repo("me/repo-big", 4),
      repo("me/archive", 20, "repo exports"),
    ];
    expect(names(list, "repo")).toEqual([
      "me/repo-big",
      "me/repo-small",
      "me/archive",
      "me/notes",
    ]);
  });

  it("keeps every repository in size order for an empty query", () => {
    const list = [
      repo("me/a", 5, "repo notes"),
      repo("me/b", 30),
      repo("me/c", 12, "plain words"),
    ];
    expect(names(list, "")).toEqual(["me/b", "me/c", "me/a"]);
    expect(names(list, "   ")).toEqual(["me/b", "me/c", "me/a"]);
    expect(rankRepos(list, "")[0].field).toBe("none");
    expect(rankRepos(list, "")[0].titleRanges).toBeNull();
  });

  it("drops repositories that match neither field", () => {
    const list = [repo("me/alpha", 5, "plain words"), repo("me/beta", 9)];
    expect(rankRepos(list, "zzzz")).toEqual([]);
  });

  it("returns the ranges of both fields so highlighting never matches again", () => {
    const [match] = rankRepos([repo("me/repodex", 2, "a repo tool")], "repo");
    expect(match.field).toBe("name");
    expect(match.titleRanges).toEqual([[3, 6]]);
    expect(match.descriptionRanges).toEqual([[2, 5]]);
  });
});
