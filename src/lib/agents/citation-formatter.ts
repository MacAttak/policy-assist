/**
 * Citation Formatter Utility
 *
 * Fast programmatic post-processor for citation formatting.
 * Runs in <50ms - suitable for every response.
 *
 * This replaces the LLM-based formatter agent (~12s latency)
 * with a pure TypeScript implementation (~30ms latency).
 *
 * Research basis:
 * - CiteFix paper: Lexical matching achieves 14ms latency with moderate accuracy
 * - LlamaIndex CitationQueryEngine: Inline citations with numbered references
 * - LangChain QA Citations: Structured output for citation metadata
 */

import { POLICY_URL_BASE } from './constants';

/**
 * Citation data from the Generator agent's structured output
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
 * Normalize a policy code to URL format
 * Handles various input formats:
 * - PD-2023-0480
 * - pd20230480
 * - PD 2023 0480
 * - pd-2023-0480-01 (with suffix)
 */
function constructPolicyUrl(policyCode?: string): string | undefined {
  if (!policyCode) return undefined;

  // Match policy code pattern with optional suffix
  const match = policyCode.match(/pd[- ]?(\d{4})[- ]?(\d{4})(-\d+)?/i);
  if (!match) return undefined;

  const [, year, number, suffix] = match;
  const normalized = `pd-${year}-${number}${suffix || ''}`.toLowerCase();

  return `${POLICY_URL_BASE}/${normalized}`;
}

/**
 * Extract policy URLs from response text using regex patterns
 * Handles URLs embedded in the orchestrator's file_search results
 */
function extractExistingUrls(text: string): Map<string, string> {
  const urlMap = new Map<string, string>();

  // Pattern 1: **Policy URL:** https://...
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
  const linkPattern =
    /\[([^\]]+)\]\((https:\/\/education\.nsw\.gov\.au\/policy-library\/policies\/[^\)]+)\)/gi;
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
 * Validate that a string is a valid policy URL
 * Returns true only for https URLs to education.nsw.gov.au policy paths
 */
function isValidPolicyUrl(url?: string): boolean {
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
function extractPolicyCodeFromName(name: string): string | undefined {
  const match = name.match(/pd-?\d{4}-?\d{4}(-\d+)?/i);
  return match ? match[0] : undefined;
}

/**
 * Fast programmatic citation formatter
 * Runs in <50ms - suitable for every response
 *
 * @param response - The raw response text with inline citations [1], [2], etc.
 * @param citations - Citation metadata from the Generator agent
 * @returns Formatted response with clickable markdown links
 */
export function formatCitationsSync(
  response: string,
  citations: CitationData[]
): FormattedResult {
  // 1. Handle empty citations case
  if (!citations || citations.length === 0) {
    // Check if response already has properly formatted links
    const existingLinks =
      response.match(
        /\[[^\]]+\]\(https:\/\/(?:policies\.)?education\.nsw\.gov\.au[^\)]+\)/g
      ) || [];

    return {
      formattedResponse: response,
      citationCount: 0,
      hasValidLinks: existingLinks.length > 0,
    };
  }

  // 2. Extract any existing URLs from the response (from file_search results)
  const existingUrls = extractExistingUrls(response);

  // 3. Build markdown reference links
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

    // Clean up the policy name (remove .md extension, filename patterns)
    let displayName = c.policyName;
    if (displayName) {
      // Remove .md extension
      displayName = displayName.replace(/\.md$/i, '');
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
    }

    if (url) {
      return `${c.number}. [${displayName}](${url})`;
    }
    return `${c.number}. ${displayName}`;
  });

  // 4. Count valid links
  const validLinkCount = references.filter((r) => r.includes('](http')).length;

  // 5. Check if response already has a References section
  const hasReferences = /##?\s*References/i.test(response);

  // 6. Build the final formatted response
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
 * Parse Generator output to extract citation data
 * Handles both structured output and JSON string formats
 */
export function parseGeneratorOutput(output: unknown): {
  response: string;
  citations: CitationData[];
} | null {
  if (!output) return null;

  // Handle string that might be JSON
  if (typeof output === 'string') {
    try {
      const parsed = JSON.parse(output);
      if (parsed.response && Array.isArray(parsed.citations)) {
        return {
          response: parsed.response,
          citations: parsed.citations,
        };
      }
    } catch {
      // Not JSON, treat as plain response
      return {
        response: output,
        citations: [],
      };
    }
  }

  // Handle object with response and citations
  if (typeof output === 'object') {
    const obj = output as Record<string, unknown>;
    if (typeof obj.response === 'string' && Array.isArray(obj.citations)) {
      return {
        response: obj.response,
        citations: obj.citations as CitationData[],
      };
    }
  }

  return null;
}

/**
 * Post-process any response to ensure proper citation formatting
 * This is a safety net for responses that may have skipped the Generator
 */
export function ensureCitationLinks(response: string): string {
  // Check if response already has properly formatted links
  const hasProperLinks =
    /\[[^\]]+\]\(https:\/\/(?:policies\.)?education\.nsw\.gov\.au[^\)]+\)/.test(
      response
    );

  if (hasProperLinks) {
    return response;
  }

  // Try to convert plain URLs to markdown links
  // Pattern: Look for policy URLs that aren't already in markdown format
  const urlPattern =
    /(^|\s)(https:\/\/education\.nsw\.gov\.au\/policy-library\/policies\/(pd-\d{4}-\d{4}[^\s]*))/gi;

  return response.replace(urlPattern, (match, prefix, url, code) => {
    // Extract policy code for display
    const displayCode = code.toUpperCase().replace(/^PD-?/i, 'PD-');
    return `${prefix}[${displayCode}](${url})`;
  });
}
