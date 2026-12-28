import { PAGINATION } from './constants.js';

export const getPaginationParams = (query) => {
  let limit = Number(query.limit) || PAGINATION.DEFAULT_PAGE_SIZE;
  limit = Math.min(Math.max(limit, PAGINATION.MIN_PAGE_SIZE), PAGINATION.MAX_PAGE_SIZE);

  const before = query.before ? new Date(query.before) : null;
  const after = query.after ? new Date(query.after) : null;

  return { limit, before, after };
};

/* MongoDB query fragment for pagination */
export const buildCursorQuery = ({ before, after } = {}) => {
  const q = {};
  if (before) q.createdAt = { ...(q.createdAt || {}), $lt: before };
  if (after) q.createdAt = { ...(q.createdAt || {}), $gt: after };
  return q;
};

/* Slice + count + nextCursor for a sorted list */
export const paginateList = (items, limit) => {
  const hasMore = items.length > limit;
  const sliced = hasMore ? items.slice(0, limit) : items;
  const nextCursor = hasMore && sliced.length > 0
    ? sliced[sliced.length - 1].createdAt
    : null;
  return { items: sliced, hasMore, nextCursor };
};

/* Simple page-based pagination for admins */
export const getPageParams = (query) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(
    Math.max(Number(query.limit) || PAGINATION.DEFAULT_PAGE_SIZE, PAGINATION.MIN_PAGE_SIZE),
    PAGINATION.MAX_PAGE_SIZE
  );
  const skip = (page - 1) * limit;
  return { page, limit, skip };
};