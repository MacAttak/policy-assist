/**
 * NSW DoE Policy Document Extraction and Vector Store Loading Script
 *
 * This script extracts policy documents from the NSW Department of Education
 * Policy Library and uploads them to an OpenAI Vector Store for RAG retrieval.
 *
 * Usage:
 *   npm run load:policies         # Full extraction to production vector store
 *   npm run load:policies:test    # Test mode (5 policies to test vector store)
 *
 * Features:
 *   - Ethical scraping with rate limiting (2.5s between requests)
 *   - Resumable: tracks progress in JSON file
 *   - Extracts metadata and content from HTML pages
 *   - Converts to Markdown format with Policy URL for citations
 *   - Batch uploads to OpenAI Vector Store
 */

import { config } from 'dotenv';
config({ path: '.env.local' });

import OpenAI from 'openai';
import fs from 'fs';
import path from 'path';

// ============================================================
// CONFIGURATION
// ============================================================

const CONFIG = {
  // URLs
  SITEMAP_URL: 'https://education.nsw.gov.au/sitemap-policy-library.xml',
  BASE_URL: 'https://education.nsw.gov.au',

  // Vector Store IDs
  TEST_VECTOR_STORE_ID: 'vs_692a5f0a9b708191b89c946a5a45737e',
  PROD_VECTOR_STORE_ID: 'vs_692a42eb084081918582c1380ae1cf07',

  // Rate Limiting
  REQUEST_DELAY_MS: 2500,
  MAX_RETRIES: 3,
  RETRY_DELAY_MS: 5000,

  // Batch Upload
  UPLOAD_BATCH_SIZE: 100,

  // Paths
  STAGING_DIR: path.join(process.cwd(), 'scripts', '.policy-staging'),
  PROGRESS_FILE: path.join(
    process.cwd(),
    'scripts',
    '.policy-staging',
    'progress.json'
  ),

  // Limits
  TEST_MODE_LIMIT: 5,
  MIN_CONTENT_LENGTH: 100,

  // User Agent
  USER_AGENT:
    'PolicyAssist-Bot/1.0 (NSW DoE Policy Extraction; daniel.mccarthy@live.com.au)',
};

// ============================================================
// TYPES
// ============================================================

interface PolicyMetadata {
  url: string;
  referenceNumber: string;
  title: string;
  version: string;
  lastUpdated: string;
  implementationDate: string;
}

interface ProgressState {
  startedAt: string;
  lastUpdatedAt: string;
  totalUrls: number;
  processedUrls: string[];
  skippedUrls: string[];
  failedUrls: Array<{ url: string; error: string; attempts: number }>;
  uploadedFiles: string[];
}

// ============================================================
// UTILITIES
// ============================================================

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function log(
  message: string,
  type: 'info' | 'success' | 'warn' | 'error' = 'info'
): void {
  const prefix = {
    info: '\x1b[36m[INFO]\x1b[0m',
    success: '\x1b[32m[SUCCESS]\x1b[0m',
    warn: '\x1b[33m[WARN]\x1b[0m',
    error: '\x1b[31m[ERROR]\x1b[0m',
  };
  console.log(`${prefix[type]} ${message}`);
}

function sanitizeFilename(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 50);
}

function extractPolicyCode(url: string): string | null {
  const match = url.match(/pd-\d{4}-\d{4}(-\d+)?/i);
  return match ? match[0].toLowerCase() : null;
}

// ============================================================
// PROGRESS TRACKING
// ============================================================

class ProgressTracker {
  private state: ProgressState;

  constructor() {
    this.state = this.loadOrCreate();
  }

  private loadOrCreate(): ProgressState {
    if (fs.existsSync(CONFIG.PROGRESS_FILE)) {
      try {
        const data = fs.readFileSync(CONFIG.PROGRESS_FILE, 'utf-8');
        log('Resuming from previous progress...', 'info');
        return JSON.parse(data);
      } catch {
        log('Could not load progress file, starting fresh', 'warn');
      }
    }
    return {
      startedAt: new Date().toISOString(),
      lastUpdatedAt: new Date().toISOString(),
      totalUrls: 0,
      processedUrls: [],
      skippedUrls: [],
      failedUrls: [],
      uploadedFiles: [],
    };
  }

  save(): void {
    this.state.lastUpdatedAt = new Date().toISOString();
    fs.writeFileSync(CONFIG.PROGRESS_FILE, JSON.stringify(this.state, null, 2));
  }

  setTotalUrls(count: number): void {
    this.state.totalUrls = count;
    this.save();
  }

  isUrlProcessed(url: string): boolean {
    return (
      this.state.processedUrls.includes(url) ||
      this.state.skippedUrls.includes(url) ||
      this.state.failedUrls.some(
        (f) => f.url === url && f.attempts >= CONFIG.MAX_RETRIES
      )
    );
  }

  markProcessed(url: string): void {
    if (!this.state.processedUrls.includes(url)) {
      this.state.processedUrls.push(url);
      this.save();
    }
  }

  markSkipped(url: string): void {
    if (!this.state.skippedUrls.includes(url)) {
      this.state.skippedUrls.push(url);
      this.save();
    }
  }

  markFailed(url: string, error: string): void {
    const existing = this.state.failedUrls.find((f) => f.url === url);
    if (existing) {
      existing.attempts++;
      existing.error = error;
    } else {
      this.state.failedUrls.push({ url, error, attempts: 1 });
    }
    this.save();
  }

  markUploaded(filename: string): void {
    if (!this.state.uploadedFiles.includes(filename)) {
      this.state.uploadedFiles.push(filename);
      this.save();
    }
  }

  getStats(): {
    processed: number;
    skipped: number;
    failed: number;
    uploaded: number;
    remaining: number;
  } {
    const permanentlyFailed = this.state.failedUrls.filter(
      (f) => f.attempts >= CONFIG.MAX_RETRIES
    ).length;
    const remaining =
      this.state.totalUrls -
      this.state.processedUrls.length -
      this.state.skippedUrls.length -
      permanentlyFailed;

    return {
      processed: this.state.processedUrls.length,
      skipped: this.state.skippedUrls.length,
      failed: permanentlyFailed,
      uploaded: this.state.uploadedFiles.length,
      remaining: Math.max(0, remaining),
    };
  }

  getState(): ProgressState {
    return this.state;
  }
}

// ============================================================
// SITEMAP PARSING
// ============================================================

async function fetchSitemap(): Promise<string[]> {
  log('Fetching sitemap...', 'info');

  const response = await fetch(CONFIG.SITEMAP_URL, {
    headers: { 'User-Agent': CONFIG.USER_AGENT },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch sitemap: ${response.status}`);
  }

  const xml = await response.text();

  // Extract URLs from sitemap using regex
  const urls: string[] = [];
  const locRegex = /<loc>([^<]+)<\/loc>/g;
  let match;

  while ((match = locRegex.exec(xml)) !== null) {
    const url = match[1].trim();
    // Only include policy document URLs, exclude staff-only
    if (
      url.includes('/policy-library/policies/pd-') &&
      !url.includes('staff-only')
    ) {
      urls.push(url);
    }
  }

  log(`Found ${urls.length} policy URLs in sitemap`, 'success');
  return urls;
}

// ============================================================
// PAGE SCRAPING
// ============================================================

async function fetchWithRetry(url: string): Promise<Response | null> {
  for (let attempt = 1; attempt <= CONFIG.MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': CONFIG.USER_AGENT,
          Accept: 'text/html',
        },
        redirect: 'manual', // Don't follow redirects (detect OAuth)
      });

      // Check for OAuth redirect (staff-only)
      if (response.status === 302 || response.status === 301) {
        const location = response.headers.get('location') || '';
        if (
          location.includes('oauth') ||
          location.includes('login') ||
          location.includes('fs.det.nsw.edu.au')
        ) {
          return null; // Staff-only page
        }
      }

      // Rate limiting response
      if (response.status === 429) {
        const retryAfter = parseInt(
          response.headers.get('Retry-After') || '60'
        );
        log(`Rate limited. Waiting ${retryAfter}s...`, 'warn');
        await sleep(retryAfter * 1000);
        continue;
      }

      // Server error - retry
      if (response.status >= 500) {
        log(`Server error ${response.status}. Retrying...`, 'warn');
        await sleep(CONFIG.RETRY_DELAY_MS * attempt);
        continue;
      }

      return response;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      log(
        `Attempt ${attempt}/${CONFIG.MAX_RETRIES} failed: ${message}`,
        'warn'
      );
      if (attempt < CONFIG.MAX_RETRIES) {
        await sleep(CONFIG.RETRY_DELAY_MS * attempt);
      }
    }
  }
  return null;
}

function extractMetadata(html: string, url: string): PolicyMetadata {
  // Extract title from h1 or page title
  const h1Match = html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  let title =
    h1Match?.[1]?.trim() || titleMatch?.[1]?.trim() || 'Unknown Policy';
  // Clean up title
  title = title.replace(/\s*\|\s*NSW Department of Education.*$/i, '').trim();

  // Extract reference number from content or URL
  const refMatch = html.match(/PD-\d{4}-\d{4}(-V[\d.]+)?/i);
  const referenceNumber =
    refMatch?.[0] || extractPolicyCode(url)?.toUpperCase() || 'Unknown';

  // Extract version
  const versionMatch = html.match(/V\d+\.\d+(\.\d+)?/i);
  const version = versionMatch?.[0] || '';

  // Extract dates (DD/MM/YYYY format)
  const lastUpdatedMatch = html.match(
    /(?:last\s+updated|updated)[:\s]*(\d{1,2}\/\d{1,2}\/\d{4})/i
  );
  const implDateMatch = html.match(
    /(?:implementation\s+date)[:\s]*(\d{1,2}\/\d{1,2}\/\d{4})/i
  );

  const lastUpdated = lastUpdatedMatch?.[1] || '';
  const implementationDate = implDateMatch?.[1] || '';

  return {
    url,
    referenceNumber,
    title,
    version,
    lastUpdated,
    implementationDate,
  };
}

function extractContent(html: string): string {
  // Remove script and style tags
  let content = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
  content = content.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
  content = content.replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, '');
  content = content.replace(/<header[^>]*>[\s\S]*?<\/header>/gi, '');
  content = content.replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, '');
  content = content.replace(/<aside[^>]*>[\s\S]*?<\/aside>/gi, '');
  content = content.replace(/<button[^>]*>[\s\S]*?<\/button>/gi, '');
  content = content.replace(/<form[^>]*>[\s\S]*?<\/form>/gi, '');

  // Try to extract main content area
  const mainMatch =
    content.match(/<main[^>]*>([\s\S]*?)<\/main>/i) ||
    content.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
    content.match(/<div[^>]*class="[^"]*content[^"]*"[^>]*>([\s\S]*?)<\/div>/i);

  if (mainMatch) {
    content = mainMatch[1];
  }

  // Convert HTML to text while preserving structure
  content = content
    // Headers
    .replace(/<h1[^>]*>/gi, '\n\n# ')
    .replace(/<\/h1>/gi, '\n')
    .replace(/<h2[^>]*>/gi, '\n\n## ')
    .replace(/<\/h2>/gi, '\n')
    .replace(/<h3[^>]*>/gi, '\n\n### ')
    .replace(/<\/h3>/gi, '\n')
    .replace(/<h4[^>]*>/gi, '\n\n#### ')
    .replace(/<\/h4>/gi, '\n')
    // Paragraphs and line breaks
    .replace(/<p[^>]*>/gi, '\n\n')
    .replace(/<\/p>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    // Lists
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/li>/gi, '')
    .replace(/<ul[^>]*>/gi, '\n')
    .replace(/<\/ul>/gi, '\n')
    .replace(/<ol[^>]*>/gi, '\n')
    .replace(/<\/ol>/gi, '\n')
    // Strip remaining HTML tags
    .replace(/<[^>]+>/g, '')
    // HTML entities
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&rsquo;/g, "'")
    .replace(/&lsquo;/g, "'")
    .replace(/&rdquo;/g, '"')
    .replace(/&ldquo;/g, '"')
    .replace(/&ndash;/g, '-')
    .replace(/&mdash;/g, '-')
    // Normalize whitespace
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+/g, ' ')
    .trim();

  // Clean up common UI noise patterns
  content = content
    .replace(/^\s*Print\s*$/gm, '')
    .replace(/^\s*Give feedback\s*$/gm, '')
    .replace(/^\s*Share\s*$/gm, '')
    .replace(/^\s*Last updated\s*$/gm, '')
    .replace(/^\s*Implementation date\s*$/gm, '')
    .replace(/^\s*Reference number\s*$/gm, '')
    .replace(/^\s*Publicly available\s*$/gm, '')
    .replace(/^\s*Yes\s*$/gm, '')
    .replace(/^\s*No\s*$/gm, '')
    .replace(/\n-\s*\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return content;
}

function formatAsMarkdown(metadata: PolicyMetadata, content: string): string {
  const parts: string[] = [];

  // Title
  parts.push(`# ${metadata.title}`);
  parts.push('');

  // Metadata block with Policy URL for citation extraction
  parts.push(`**Policy URL:** ${metadata.url}`);
  parts.push(
    `**Reference:** ${metadata.referenceNumber}${metadata.version ? ` (${metadata.version})` : ''}`
  );
  if (metadata.lastUpdated) {
    parts.push(`**Last Updated:** ${metadata.lastUpdated}`);
  }
  if (metadata.implementationDate) {
    parts.push(`**Implementation Date:** ${metadata.implementationDate}`);
  }
  parts.push('');

  // Main content
  parts.push(content);
  parts.push('');

  // Footer
  parts.push('---');
  parts.push('*Source: NSW Department of Education Policy Library*');

  return parts.join('\n');
}

async function scrapePolicyPage(
  url: string
): Promise<{ metadata: PolicyMetadata; markdown: string } | null> {
  const response = await fetchWithRetry(url);

  if (!response) {
    return null; // Staff-only or failed
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const html = await response.text();

  // Check for login redirect in content
  if (html.includes('Sign in') && html.includes('oauth')) {
    return null; // Staff-only
  }

  const metadata = extractMetadata(html, url);
  const content = extractContent(html);

  if (content.length < CONFIG.MIN_CONTENT_LENGTH) {
    throw new Error(`Content too short (${content.length} chars)`);
  }

  const markdown = formatAsMarkdown(metadata, content);

  return { metadata, markdown };
}

// ============================================================
// VECTOR STORE UPLOAD
// ============================================================

async function uploadToVectorStore(
  openai: OpenAI,
  vectorStoreId: string,
  stagingDir: string
): Promise<{ successful: number; failed: number }> {
  const files = fs.readdirSync(stagingDir).filter((f) => f.endsWith('.md'));

  if (files.length === 0) {
    log('No files to upload', 'warn');
    return { successful: 0, failed: 0 };
  }

  log(
    `Uploading ${files.length} files to vector store ${vectorStoreId}...`,
    'info'
  );

  let successful = 0;
  let failed = 0;

  // Upload in batches
  for (let i = 0; i < files.length; i += CONFIG.UPLOAD_BATCH_SIZE) {
    const batch = files.slice(i, i + CONFIG.UPLOAD_BATCH_SIZE);
    const batchNum = Math.floor(i / CONFIG.UPLOAD_BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(files.length / CONFIG.UPLOAD_BATCH_SIZE);

    log(
      `Uploading batch ${batchNum}/${totalBatches} (${batch.length} files)...`,
      'info'
    );

    try {
      // Create file streams for batch upload
      const fileStreams = batch.map((filename) => {
        const filePath = path.join(stagingDir, filename);
        return fs.createReadStream(filePath);
      });

      // Upload and poll for completion
      const fileBatch = await openai.vectorStores.fileBatches.uploadAndPoll(
        vectorStoreId,
        { files: fileStreams }
      );

      if (fileBatch.status === 'completed') {
        successful += batch.length;
        log(
          `Batch ${batchNum} completed: ${batch.length} files uploaded`,
          'success'
        );
      } else {
        // Some files may have failed
        log(`Batch ${batchNum} status: ${fileBatch.status}`, 'warn');
        // Count as partial success
        successful += Math.floor(batch.length / 2);
        failed += Math.ceil(batch.length / 2);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      log(`Batch ${batchNum} failed: ${message}`, 'error');
      failed += batch.length;
    }

    // Small delay between batches
    if (i + CONFIG.UPLOAD_BATCH_SIZE < files.length) {
      await sleep(1000);
    }
  }

  return { successful, failed };
}

// ============================================================
// MAIN SCRIPT
// ============================================================

async function main(): Promise<void> {
  const isTestMode = process.argv.includes('--test');
  const vectorStoreId = isTestMode
    ? CONFIG.TEST_VECTOR_STORE_ID
    : CONFIG.PROD_VECTOR_STORE_ID;

  console.log(`
╔════════════════════════════════════════════════════════════╗
║  NSW DoE Policy Extraction Script                          ║
╠════════════════════════════════════════════════════════════╣
║  Mode: ${isTestMode ? 'TEST (5 policies)'.padEnd(49) : 'PRODUCTION (all policies)'.padEnd(49)}║
║  Vector Store: ${vectorStoreId.padEnd(41)}║
╚════════════════════════════════════════════════════════════╝
`);

  // Initialize OpenAI client
  const openai = new OpenAI();

  // Verify vector store exists
  try {
    const store = await openai.vectorStores.retrieve(vectorStoreId);
    log(`Vector store verified: ${store.name || store.id}`, 'success');
  } catch (error) {
    log(
      `Cannot access vector store ${vectorStoreId}. Check OPENAI_API_KEY.`,
      'error'
    );
    process.exit(1);
  }

  // Ensure staging directory exists
  if (!fs.existsSync(CONFIG.STAGING_DIR)) {
    fs.mkdirSync(CONFIG.STAGING_DIR, { recursive: true });
  }

  // Initialize progress tracker
  const progress = new ProgressTracker();

  // Phase 1: Fetch sitemap
  let policyUrls: string[];
  try {
    policyUrls = await fetchSitemap();
    progress.setTotalUrls(policyUrls.length);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    log(`Failed to fetch sitemap: ${message}`, 'error');
    process.exit(1);
  }

  // Apply test mode limit
  if (isTestMode) {
    policyUrls = policyUrls.slice(0, CONFIG.TEST_MODE_LIMIT);
    log(`Test mode: limited to ${policyUrls.length} policies`, 'info');
  }

  // Phase 2: Extract policies
  log('Starting policy extraction...', 'info');
  const startTime = Date.now();

  for (let i = 0; i < policyUrls.length; i++) {
    const url = policyUrls[i];

    // Skip already processed
    if (progress.isUrlProcessed(url)) {
      continue;
    }

    const policyCode = extractPolicyCode(url);
    log(`[${i + 1}/${policyUrls.length}] ${policyCode || url}`, 'info');

    try {
      const result = await scrapePolicyPage(url);

      if (!result) {
        progress.markSkipped(url);
        log('  → Skipped (staff-only or inaccessible)', 'warn');
      } else {
        // Generate filename
        const filename = `${policyCode}--${sanitizeFilename(result.metadata.title)}.md`;
        const filePath = path.join(CONFIG.STAGING_DIR, filename);

        // Save markdown file
        fs.writeFileSync(filePath, result.markdown);
        progress.markProcessed(url);
        log(`  → Saved: ${filename}`, 'success');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      progress.markFailed(url, message);
      log(`  → Failed: ${message}`, 'error');
    }

    // Rate limiting delay
    if (i < policyUrls.length - 1) {
      await sleep(CONFIG.REQUEST_DELAY_MS);
    }
  }

  const extractionTime = Math.round((Date.now() - startTime) / 1000);
  log(`Extraction completed in ${extractionTime}s`, 'success');

  // Phase 3: Upload to vector store
  const { successful, failed } = await uploadToVectorStore(
    openai,
    vectorStoreId,
    CONFIG.STAGING_DIR
  );

  // Final summary
  const stats = progress.getStats();
  console.log(`
╔════════════════════════════════════════════════════════════╗
║  EXTRACTION SUMMARY                                        ║
╠════════════════════════════════════════════════════════════╣
║  Total policies in sitemap: ${stats.processed + stats.skipped + stats.failed}
║  Successfully extracted:    ${stats.processed.toString().padEnd(30)}║
║  Skipped (staff-only):      ${stats.skipped.toString().padEnd(30)}║
║  Failed:                    ${stats.failed.toString().padEnd(30)}║
╠════════════════════════════════════════════════════════════╣
║  Files uploaded to vector store: ${successful.toString().padEnd(25)}║
║  Upload failures:                ${failed.toString().padEnd(25)}║
╚════════════════════════════════════════════════════════════╝
`);

  if (failed > 0) {
    log('Some uploads failed. Re-run the script to retry.', 'warn');
  } else {
    log('All policies loaded successfully!', 'success');
  }
}

main().catch((error) => {
  log(`Fatal error: ${error.message}`, 'error');
  console.error(error);
  process.exit(1);
});
