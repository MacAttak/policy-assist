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
 * Citation data structure
 */
export interface CitationData {
  number: number;
  policyName: string;
  policyCode?: string;
  policyUrl?: string;
  relevantSection?: string;
}

/**
 * Result of the citation formatting operation
 */
export interface FormattedResult {
  formattedResponse: string;
  citationCount: number;
  hasValidLinks: boolean;
}

/**
 * Extract policy URLs from response text using regex patterns
 * Handles URLs embedded in file_search results marked with **Policy URL:**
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
 * Format citations with proper links
 * Takes a response with inline citations [1], [2] and citation metadata,
 * returns formatted response with proper markdown links in References section
 *
 * @param response - The raw response text with inline citations [1], [2], etc.
 * @param citations - Citation metadata from the agent
 * @returns Formatted response with clickable markdown links
 */
export function formatCitationsWithLinks(
  response: string,
  citations: CitationData[]
): FormattedResult {
  // Handle empty citations case
  if (!citations || citations.length === 0) {
    // Check if response already has properly formatted links
    // ReDoS-safe: Use bounded repetition {1,500} to prevent catastrophic backtracking
    const existingLinks =
      response.match(
        /\[[^\]]{1,500}\]\(https:\/\/(?:policies\.)?education\.nsw\.gov\.au[^)]{1,200}\)/g
      ) || [];

    return {
      formattedResponse: response,
      citationCount: 0,
      hasValidLinks: existingLinks.length > 0,
    };
  }

  // Extract any existing URLs from the response (from file_search results)
  const existingUrls = extractUrlsFromText(response);

  // Build markdown reference links
  const references = citations.map((c) => {
    // Priority: explicit valid URL > extracted URL > constructed URL
    // IMPORTANT: Validate URL before using - Generator may output placeholder text
    let url = isValidPolicyUrl(c.policyUrl) ? c.policyUrl : undefined;

    // Try to extract policy code from policyCode or policyName for fallback
    const policyCode =
      c.policyCode || extractPolicyCodeFromName(c.policyName || '');

    if (!url && policyCode) {
      // Try to find from existing URLs in response
      const normalizedCode = policyCode.toUpperCase().replace(/\s/g, '-');
      url = existingUrls.get(normalizedCode);
    }

    if (!url && policyCode) {
      // Construct from policy code
      url = constructPolicyUrl(policyCode);
    }

    // Clean up the display name
    const displayName = formatPolicyDisplayName(c.policyName);

    if (url) {
      return `${c.number}. [${displayName}](${url})`;
    }
    return `${c.number}. ${displayName}`;
  });

  // Count valid links
  const validLinkCount = references.filter((r) => r.includes('](http')).length;

  // Check if response already has a References section
  const hasReferences = /##?\s*References/i.test(response);

  // Build the final formatted response
  let formattedResponse: string;

  if (hasReferences) {
    // Replace existing References section with properly formatted one
    formattedResponse = response.replace(
      /##?\s*References[\s\S]*$/i,
      `## References\n\n${references.join('\n\n')}\n\n*For the most current information, please consult the [NSW Department of Education Policy Library](https://education.nsw.gov.au/policy-library) directly.*`
    );
  } else {
    // Append new References section
    formattedResponse = `${response.trim()}\n\n## References\n\n${references.join('\n\n')}\n\n*For the most current information, please consult the [NSW Department of Education Policy Library](https://education.nsw.gov.au/policy-library) directly.*`;
  }

  return {
    formattedResponse,
    citationCount: citations.length,
    hasValidLinks: validLinkCount === citations.length,
  };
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
