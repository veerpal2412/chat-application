/* Escape regex special chars from user input */
export const escapeRegex = (str) => {
  if (!str) return '';
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

/* Build MongoDB $regex query */
export const buildSearchQuery = (query, fields = ['fullName', 'username', 'email']) => {
  if (!query || !query.trim()) return {};
  const safe = escapeRegex(query.trim());
  return {
    $or: fields.map((field) => ({
      [field]: { $regex: safe, $options: 'i' },
    })),
  };
};

/* Build $text query (requires text index) */
export const buildTextQuery = (query) => {
  if (!query || !query.trim()) return null;
  return { $text: { $search: query.trim() } };
};

/* Rank results by relevance */
export const rankResults = (items, query) => {
  if (!query || !items?.length) return items;
  const q = query.toLowerCase();
  return items
    .map((item) => {
      let score = 0;
      for (const [key, value] of Object.entries(item)) {
        if (typeof value !== 'string') continue;
        const lower = value.toLowerCase();
        if (lower === q) score += 100;
        else if (lower.startsWith(q)) score += 50;
        else if (lower.includes(q)) score += 10;
      }
      return { ...item, _score: score };
    })
    .sort((a, b) => b._score - a._score)
    .map(({ _score, ...item }) => item);
};