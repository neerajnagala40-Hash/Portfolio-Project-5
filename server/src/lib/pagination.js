// Pagination maths shared by the API and the portal (pure).
// skip/limit is simple and lets a client jump to any page, but MongoDB still
// walks past every skipped document, so page 1,000 costs more than page 1.
// For very deep lists a cursor ("after this id") would be faster; job lists
// here are short and users want page numbers, so skip/limit fits.
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 50;
export const MAX_PAGE = 1000;

function toPositiveInt(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}

export function parsePagination(query = {}, { defaultLimit = DEFAULT_LIMIT, maxLimit = MAX_LIMIT } = {}) {
  // Out-of-range values are clamped rather than refused, so a client asking
  // for limit=500 gets the maximum instead of an error.
  const page = Math.min(toPositiveInt(query.page, 1), MAX_PAGE);
  const limit = Math.min(toPositiveInt(query.limit, defaultLimit), maxLimit);
  return { page, limit, skip: (page - 1) * limit };
}

export function pageMeta(total, page, limit) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return { page, limit, total, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 };
}
