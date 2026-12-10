export function parsePagination(query = {}) {
  const rawPage = Number.parseInt(query.page, 10);
  const rawLimit = Number.parseInt(query.limit, 10);

  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  let limit = Number.isInteger(rawLimit) && rawLimit > 0 ? rawLimit : 10;
  if (limit > 100) {
    limit = 100;
  }

  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

export function buildMeta({ page, limit, total }) {
  const safeTotal = Number.isFinite(total) && total >= 0 ? total : 0;
  return {
    page,
    limit,
    total: safeTotal,
    total_pages: safeTotal === 0 ? 0 : Math.ceil(safeTotal / limit),
  };
}
