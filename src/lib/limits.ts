/** API limits, shared by the API functions and the developer docs. */
export const RATE_LIMIT = { requests: 120, windowSeconds: 60 } as const;
export const PAGE = { default: 100, max: 1000 } as const;
/** Edge cache: one hour fresh, then served stale while revalidating for a day. */
export const CACHE_CONTROL = 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400';
