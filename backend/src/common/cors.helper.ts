/**
 * Parses comma-separated CORS_ORIGIN env var into an array of allowed origins.
 */
export function getCorsOrigins(): string[] {
  const raw = process.env.CORS_ORIGIN || 'http://localhost:3000';
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}
