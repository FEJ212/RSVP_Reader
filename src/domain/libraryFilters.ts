import type { BookFilter, BookStatus, LibraryBookView } from "./types";

export interface LibraryStatusCounts {
  all: number;
  reading: number;
  new: number;
  completed: number;
}

export function countBooksByStatus(books: LibraryBookView[]): LibraryStatusCounts {
  const counts: LibraryStatusCounts = {
    all: books.length,
    reading: 0,
    new: 0,
    completed: 0,
  };
  for (const book of books) {
    counts[book.status] += 1;
  }
  return counts;
}

export function filterBooks(
  books: LibraryBookView[],
  filter: BookFilter,
  query: string
): LibraryBookView[] {
  const normalizedQuery = query.trim().toLowerCase();

  return books.filter((book) => {
    if (filter !== "all" && book.status !== filter) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      book.title.toLowerCase().includes(normalizedQuery) ||
      book.author.toLowerCase().includes(normalizedQuery) ||
      book.relativePath.toLowerCase().includes(normalizedQuery)
    );
  });
}

export interface LibraryStatusGroup {
  status: BookStatus;
  books: LibraryBookView[];
}

export const LIBRARY_SECTION_ORDER: readonly BookStatus[] = [
  "reading",
  "new",
  "completed",
];

export function groupBooksByStatus(
  books: LibraryBookView[]
): LibraryStatusGroup[] {
  const buckets: Record<BookStatus, LibraryBookView[]> = {
    reading: [],
    new: [],
    completed: [],
  };
  for (const book of books) {
    buckets[book.status].push(book);
  }
  return LIBRARY_SECTION_ORDER.filter((status) => buckets[status].length > 0).map(
    (status) => ({
      status,
      books: buckets[status],
    })
  );
}

export function sortBooks(books: LibraryBookView[]): LibraryBookView[] {
  const rank: Record<BookStatus, number> = {
    reading: 0,
    new: 1,
    completed: 2,
  };

  return [...books].sort((a, b) => {
    const byStatus = rank[a.status] - rank[b.status];
    if (byStatus !== 0) return byStatus;
    const aOpened = a.lastOpenedAt ?? "";
    const bOpened = b.lastOpenedAt ?? "";
    if (aOpened !== bOpened) return bOpened.localeCompare(aOpened);
    return a.title.localeCompare(b.title);
  });
}
