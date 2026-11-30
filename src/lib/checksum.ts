const SHA256_RE = /^[a-fA-F0-9]{64}$/;

export function isSha256(value: string): boolean {
  return SHA256_RE.test(value.trim());
}

/**
 * Parse a SHA2-256SUMS file. Lines are `<hex>  <filename>` or
 * `<hex> *<filename>`; blank lines and comments are ignored.
 */
export function parseChecksums(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (!match) continue;
    out[match[2].trim()] = match[1].toLowerCase();
  }
  return out;
}

export function checksumFor(text: string, filename: string): string | null {
  const map = parseChecksums(text);
  if (map[filename]) return map[filename];
  const base = filename.split("/").pop() ?? filename;
  return map[base] ?? null;
}

/** Constant-time-ish comparison for two hex digests. */
export function checksumsMatch(expected: string, actual: string): boolean {
  const a = expected.trim().toLowerCase();
  const b = actual.trim().toLowerCase();
  if (!isSha256(a) || !isSha256(b)) return false;
  let diff = 0;
  for (let i = 0; i < 64; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
