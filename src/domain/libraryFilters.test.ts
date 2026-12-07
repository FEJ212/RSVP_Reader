import { describe, expect, it } from "vitest";
import {
  countBooksByStatus,
  filterBooks,
  groupBooksByStatus,
  sortBooks,
} from "./libraryFilters";
import type { LibraryBookView } from "./types";

function makeBook(overrides: Partial<LibraryBookView>): LibraryBookView {
  return {
    sha256: "a".repeat(64),
    relativePath: "sample.epub",
    absolutePath: "/books/sample.epub",
    title: "Sample Book",
    author: "Jane Doe",
    epubTitle: "Sample Book",
    epubAuthor: "Jane Doe",
    hasCustomTitle: false,
    hasCustomAuthor: false,
    hasCustomCover: false,
    coverDataUrl: null,
    status: "new",
    percentage: 0,
    totalWords: 12000,
    chapterWordCounts: [4000, 4000, 4000],
    progress: null,
    lastOpenedAt: null,
    updatedAt: "2026-12-04T00:00:00Z",
    ...overrides,
  };
}

describe("libraryFilters", () => {
  const books: LibraryBookView[] = [
    makeBook({ sha256: "1".repeat(64), title: "Zebra Story", status: "completed", percentage: 100 }),
    makeBook({ sha256: "2".repeat(64), title: "Dune", author: "Frank Herbert", status: "reading", percentage: 42 }),
    makeBook({ sha256: "3".repeat(64), title: "Alpha Guide", author: "Ada Lovelace", status: "new" }),
  ];

  it("counts books accurately by status", () => {
    expect(countBooksByStatus(books)).toEqual({
      all: 3,
      reading: 1,
      new: 1,
      completed: 1,
    });
  });

  it("filters by status and search query", () => {
    expect(filterBooks(books, "reading", "")).toHaveLength(1);
    expect(filterBooks(books, "all", "herbert")).toHaveLength(1);
    expect(filterBooks(books, "new", "herbert")).toHaveLength(0);
  });

  it("sorts reading first, then new, then completed", () => {
    const sorted = sortBooks(books);
    expect(sorted.map((b) => b.status)).toEqual(["reading", "new", "completed"]);
  });

  it("groups books into reading, new, and completed sections omitting empty ones", () => {
    const groups = groupBooksByStatus(books);
    expect(groups.map((g) => g.status)).toEqual(["reading", "new", "completed"]);
    expect(groups[0]?.books[0]?.title).toBe("Dune");

    const onlyReadingAndCompleted = groupBooksByStatus(
      books.filter((b) => b.status !== "new")
    );
    expect(onlyReadingAndCompleted.map((g) => g.status)).toEqual([
      "reading",
      "completed",
    ]);
  });
});
