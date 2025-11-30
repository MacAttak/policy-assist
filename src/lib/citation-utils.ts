/**
 * Citation Formatting Utilities
 *
 * Fast programmatic post-processor for citation formatting.
 * Runs in <50ms - suitable for every response.
 *
 * Improvements over original approach:
 * - Proper URL validation (not just presence check)
 * - Policy code extraction from filenames
 * - Cleaner display name formatting
 * - Structured citation data support
 */

const POLICY_URL_BASE = 'https://education.nsw.gov.au/policy-library/policies';

// ============================================================
// DASH NORMALIZATION
// ============================================================

/**
 * Unicode dash characters that should be normalized to ASCII hyphen
 * - \u2013: en-dash (–)
 * - \u2014: em-dash (—)
 * - \u2011: non-breaking hyphen (‑)
 */
const UNICODE_DASHES_PATTERN = /[\u2013\u2014\u2011]/g;

/**
 * Regex character class for matching any dash type (ASCII or Unicode)
 * Use in regex patterns when you need to match policy codes with varying dash styles
 */
export const DASH_CHAR_CLASS = '[-–‑—]';

/**
 * Normalize Unicode dashes to ASCII hyphen
 * Converts en-dash (–), em-dash (—), and non-breaking hyphen (‑) to regular hyphen (-)
 *
 * Use this when processing user input or text that may contain copy-pasted
 * special characters from Word docs, PDFs, or web pages.
 */
export function normalizeDashes(text: string): string {
  return text.replace(UNICODE_DASHES_PATTERN, '-');
}

/**
 * Create a regex pattern string that matches both ASCII and Unicode dashes
 * Use this when building regex patterns that need to match policy codes
 * regardless of dash type in the source text.
 *
 * @param asciiPattern - Pattern with ASCII hyphens (e.g., "PD-2023-0480")
 * @returns Pattern with dash character class (e.g., "PD[-–‑—]2023[-–‑—]0480")
 */
export function createDashAgnosticPattern(asciiPattern: string): string {
  return asciiPattern.replace(/-/g, DASH_CHAR_CLASS);
}

// ============================================================
// URL VALIDATION
// ============================================================

/**
 * Validate that a string is a valid policy URL
 * Returns true only for https URLs to education.nsw.gov.au policy paths
 * IMPORTANT: Generator may output placeholder text - this catches those cases
 */
export function isValidPolicyUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  // Must be a proper URL starting with https://
  if (!url.startsWith('https://')) return false;
  // Must be to NSW education domain
  if (
    !url.includes('education.nsw.gov.au') &&
    !url.includes('policies.education.nsw.gov.au')
  ) {
    return false;
  }
  // Must contain policy path
  if (!url.includes('/policy-library/') && !url.includes('/policies/')) {
    return false;
  }
  return true;
}

/**
 * Extract policy code from a filename or policy name
 * e.g., "pd-2002-0067-03--child-protection..." -> "pd-2002-0067-03"
 */
export function extractPolicyCodeFromName(name: string): string | undefined {
  const match = name.match(/pd-?\d{4}-?\d{4}(-\d+)?/i);
  return match ? match[0] : undefined;
}

/**
 * Normalize a policy code to URL format
 * Handles various input formats:
 * - PD-2023-0480
 * - pd20230480
 * - PD 2023 0480
 * - pd-2023-0480-01 (with suffix)
 */
export function constructPolicyUrl(policyCode?: string): string | undefined {
  if (!policyCode) return undefined;

  // Match policy code pattern with optional suffix
  const match = policyCode.match(/pd[- ]?(\d{4})[- ]?(\d{4})(-\d+)?/i);
  if (!match) return undefined;

  const [, year, number, suffix] = match;
  const normalized = `pd-${year}-${number}${suffix || ''}`.toLowerCase();

  return `${POLICY_URL_BASE}/${normalized}`;
}

/**
 * Clean up policy name for display
 * Removes .md extensions and formats filenames into readable titles
 */
export function formatPolicyDisplayName(name: string): string {
  if (!name) return name;

  // Remove .md extension
  let displayName = name.replace(/\.md$/i, '');

  // If it's a filename like pd-2002-0067-03--child-protection..., extract the readable part
  const nameMatch = displayName.match(/^pd-\d{4}-\d{4}[^-]*--(.+)$/i);
  if (nameMatch) {
    displayName = nameMatch[1].replace(/-/g, ' ').replace(/\s+/g, ' ');
    // Capitalize first letter of each word
    displayName = displayName
      .split(' ')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  return displayName;
}

/**
 * Extract policy URLs from response text using regex patterns
 * Handles URLs embedded in search_policies results or markdown links
 *
 * Note: Regex patterns are designed to avoid ReDoS vulnerabilities by using
 * bounded character classes and avoiding nested quantifiers with backtracking.
 */
export function extractUrlsFromText(text: string): Map<string, string> {
  const urlMap = new Map<string, string>();

  // Pattern 1: **Policy URL:** https://...
  // Safe: Uses [^\s\n] which is bounded and won't backtrack excessively
  const policyUrlPattern =
    /\*\*Policy URL:\*\*\s*(https:\/\/education\.nsw\.gov\.au\/policy-library\/policies\/[^\s\n]+)/gi;
  let match;
  while ((match = policyUrlPattern.exec(text)) !== null) {
    const url = match[1].trim();
    const codeMatch = url.match(/pd-\d{4}-\d{4}(-\d+)?/i);
    if (codeMatch) {
      urlMap.set(codeMatch[0].toUpperCase(), url);
    }
  }

  // Pattern 2: Markdown links already in response
  // ReDoS-safe: Use bounded repetition {1,500} instead of unbounded +
  // This limits the link text to 500 chars (more than enough for policy names)
  // and prevents catastrophic backtracking on malicious input
  const linkPattern =
    /\[([^\]]{1,500})\]\((https:\/\/education\.nsw\.gov\.au\/policy-library\/policies\/[^)]{1,200})\)/gi;
  while ((match = linkPattern.exec(text)) !== null) {
    const url = match[2].trim();
    const codeMatch = url.match(/pd-\d{4}-\d{4}(-\d+)?/i);
    if (codeMatch) {
      urlMap.set(codeMatch[0].toUpperCase(), url);
    }
  }

  return urlMap;
}

/**
 * Post-process any response to ensure proper citation formatting
 * Converts plain URLs to markdown links
 *
 * Note: Regex patterns use bounded repetition to prevent ReDoS vulnerabilities.
 */
export function ensurePolicyLinks(response: string): string {
  // Check if response already has properly formatted links
  // ReDoS-safe: Use bounded repetition {1,500} to prevent catastrophic backtracking
  const hasProperLinks =
    /\[[^\]]{1,500}\]\(https:\/\/(?:policies\.)?education\.nsw\.gov\.au[^)]{1,200}\)/.test(
      response
    );

  if (hasProperLinks) {
    return response;
  }

  // Try to convert plain URLs to markdown links
  // Pattern: Look for policy URLs that aren't already in markdown format
  // Safe: Uses [^\s] which is bounded and specific domain prefix prevents backtracking
  const urlPattern =
    /(^|\s)(https:\/\/education\.nsw\.gov\.au\/policy-library\/policies\/(pd-\d{4}-\d{4}[^\s]*))/gi;

  return response.replace(urlPattern, (match, prefix, url, code) => {
    // Extract policy code for display
    const displayCode = code.toUpperCase().replace(/^PD-?/i, 'PD-');
    return `${prefix}[${displayCode}](${url})`;
  });
}
