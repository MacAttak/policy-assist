/**
 * Security Tests: Input Validation
 */

import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Input Validation Security', () => {
  describe('Message length validation', () => {
    it('should have message length limit in chat API', () => {
      const chatApiPath = path.join(
        process.cwd(),
        'src/app/api/chat/stream/route.ts'
      );
      const chatApiContent = fs.readFileSync(chatApiPath, 'utf-8');

      expect(chatApiContent).toContain('MAX_MESSAGE_LENGTH');
      expect(chatApiContent).toContain('4000');
    });

    it('should validate message length before processing', () => {
      const chatApiPath = path.join(
        process.cwd(),
        'src/app/api/chat/stream/route.ts'
      );
      const chatApiContent = fs.readFileSync(chatApiPath, 'utf-8');

      expect(chatApiContent).toContain('message.length');
      expect(chatApiContent).toContain('Message too long');
    });

    it('should return 400 status for oversized messages', () => {
      const chatApiPath = path.join(
        process.cwd(),
        'src/app/api/chat/stream/route.ts'
      );
      const chatApiContent = fs.readFileSync(chatApiPath, 'utf-8');

      // Check that validation returns proper error status
      const hasLengthCheck = chatApiContent.includes('message.length >');
      const hasErrorResponse = chatApiContent.includes('status: 400');

      expect(hasLengthCheck).toBe(true);
      expect(hasErrorResponse).toBe(true);
    });
  });

  describe('Policy tools parameter validation', () => {
    it('should use Zod schemas for policy tool parameters', () => {
      const policyToolsPath = path.join(
        process.cwd(),
        'src/lib/policy-tools.ts'
      );
      const policyToolsContent = fs.readFileSync(policyToolsPath, 'utf-8');

      expect(policyToolsContent).toContain("import { z } from 'zod'");
      expect(policyToolsContent).toContain('z.object');
    });

    it('should validate query and documents in grade_documents tool', () => {
      const policyToolsPath = path.join(
        process.cwd(),
        'src/lib/policy-tools.ts'
      );
      const policyToolsContent = fs.readFileSync(policyToolsPath, 'utf-8');

      expect(policyToolsContent).toContain('grade_documents');
      expect(policyToolsContent).toContain('query: z.string()');
      // Check for documents field with Zod validation (may span lines)
      expect(policyToolsContent).toMatch(/documents:\s*z\s*\.?\s*string\(\)/s);
    });

    it('should validate response and sources in verify_grounding tool', () => {
      const policyToolsPath = path.join(
        process.cwd(),
        'src/lib/policy-tools.ts'
      );
      const policyToolsContent = fs.readFileSync(policyToolsPath, 'utf-8');

      expect(policyToolsContent).toContain('verify_grounding');
      expect(policyToolsContent).toContain('z.string()');
    });

    it('should have all required agentic RAG tools', () => {
      const policyToolsPath = path.join(
        process.cwd(),
        'src/lib/policy-tools.ts'
      );
      const policyToolsContent = fs.readFileSync(policyToolsPath, 'utf-8');

      expect(policyToolsContent).toContain('grade_documents');
      expect(policyToolsContent).toContain('transform_query');
      expect(policyToolsContent).toContain('verify_grounding');
      expect(policyToolsContent).toContain('format_citations');
    });
  });

  describe('Authentication validation', () => {
    it('should check userId in all protected API routes', () => {
      const apiRoutes = [
        'src/app/api/chat/stream/route.ts',
        'src/app/api/conversation/route.ts',
        'src/app/api/conversation/clear/route.ts',
        'src/app/api/usage/route.ts',
      ];

      for (const route of apiRoutes) {
        const routePath = path.join(process.cwd(), route);
        if (fs.existsSync(routePath)) {
          const routeContent = fs.readFileSync(routePath, 'utf-8');
          expect(routeContent).toContain('userId');
          expect(routeContent).toContain('Unauthorized');
        }
      }
    });
  });
});
