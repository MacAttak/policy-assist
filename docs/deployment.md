# PolicyAssist Deployment Guide

This guide covers deploying PolicyAssist to Vercel using Git integration.

## Table of Contents

- [Overview](#overview)
- [Environment Configuration](#environment-configuration)
- [Deployment Workflow](#deployment-workflow)
- [Custom Domain Setup](#custom-domain-setup)
- [Troubleshooting](#troubleshooting)

## Overview

### Deployment Strategy

- **Vercel Git Integration**: Automatic deployments on Git push
- **Production Environment**: `master` branch → `policy-assist-gamma.vercel.app`
- **Preview Deployments**: All feature branches get unique preview URLs
- **No CI/CD Tools Required**: Vercel handles all builds and deployments

### Project Configuration

- **Framework**: Next.js 16
- **Build Command**: `npm run build` (automatically used by Vercel)
- **Output Directory**: `.next` (automatically detected)

## Environment Configuration

### Required Environment Variables

All environment variables must be configured in the **Vercel Dashboard** under:

```
Project Settings → Environment Variables
```

#### 1. OpenAI Configuration

| Variable                     | Production | Preview | Description                             |
| ---------------------------- | ---------- | ------- | --------------------------------------- |
| `OPENAI_API_KEY`             | ✓          | ✓       | OpenAI API key from platform.openai.com |
| `OPENAI_PROJECT_ID`          | ✓          | ✓       | Optional: OpenAI project ID             |
| `UPSTASH_VECTOR_REST_URL`    | ✓          | ✓       | Upstash Vector Store REST URL           |
| `UPSTASH_VECTOR_REST_TOKEN`  | ✓          | ✓       | Upstash Vector Store REST token         |

**Notes:**

- Policy documents are indexed in Upstash Vector with 'production' and 'preview' namespaces
- Model configuration is managed in code (see `src/lib/agent-config.ts`)

#### 2. Clerk Authentication

| Variable                            | Production      | Preview            | Description                         |
| ----------------------------------- | --------------- | ------------------ | ----------------------------------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | ✓ Prod Instance | ✓ Staging Instance | Clerk publishable key (client-safe) |
| `CLERK_SECRET_KEY`                  | ✓ Prod Instance | ✓ Staging Instance | Clerk secret key (server-only)      |

**IMPORTANT:**

- **Use separate Clerk instances** for production and preview/development
- Configure authorized domains:
  - **Production instance**: `policy-assist-gamma.vercel.app`
  - **Staging instance**: `*.vercel.app`

#### 3. Vercel KV (Rate Limiting & Storage)

| Variable            | Production | Preview | Description              |
| ------------------- | ---------- | ------- | ------------------------ |
| `KV_REST_API_URL`   | ✓          | ✓       | Vercel KV REST API URL   |
| `KV_REST_API_TOKEN` | ✓          | ✓       | Vercel KV REST API token |

**Setup:**

- Enable Vercel KV in Project Settings → Storage
- Environment variables are automatically configured

#### 4. HoneyHive Observability

| Variable            | Production | Preview | Description            |
| ------------------- | ---------- | ------- | ---------------------- |
| `HONEYHIVE_API_KEY` | ✓          | ✓       | HoneyHive API key      |
| `HONEYHIVE_PROJECT` | ✓          | ✓       | HoneyHive project name |

### Setting Environment Variables in Vercel

#### Step 1: Navigate to Environment Variables

1. Go to [Vercel Dashboard](https://vercel.com/dashboard)
2. Select your project
3. Click **Settings** → **Environment Variables**

#### Step 2: Add Variables with Environment Targeting

For each variable:

1. **Enter variable name** (e.g., `OPENAI_API_KEY`)
2. **Select environments** where it should be available:
   - ✓ **Production** - Applies to `master` branch deployments
   - ✓ **Preview** - Applies to all other branch deployments
   - ✓ **Development** - Applies when running `vercel dev` locally
3. **Enter the value**
4. Click **Save**

### Environment Variables Automatically Set by Vercel

These are automatically available - **do not add manually**:

| Variable                | Description         | Example Value                             |
| ----------------------- | ------------------- | ----------------------------------------- |
| `VERCEL_ENV`            | Current environment | `production`, `preview`, or `development` |
| `VERCEL_URL`            | Deployment URL      | `policy-assist-gamma.vercel.app`          |
| `VERCEL_GIT_COMMIT_REF` | Git branch name     | `master`, `feature/new-feature`           |
| `NODE_ENV`              | Node environment    | `production`                              |

## Deployment Workflow

### Initial Setup

1. **Link GitHub Repository to Vercel:**
   - Connect your GitHub account
   - Import the repository

2. **Configure Production Branch:**
   - In Vercel Dashboard → Settings → Git
   - Production Branch: `master`
   - All pushes to `master` deploy to production

3. **Preview Deployments:**
   - All other branches automatically deploy to preview URLs
   - Unique URL per deployment

### Development Workflow

#### Feature Development

```bash
# 1. Create feature branch from master
git checkout master
git pull origin master
git checkout -b feature/new-feature

# 2. Develop locally
npm run dev
# Test locally at http://localhost:3000

# 3. Test production build locally
npm run build
npm start

# 4. Commit and push
git add .
git commit -m "feat: add new feature"
git push origin feature/new-feature

# 5. Create Pull Request to master
# - Vercel automatically creates a preview deployment
# - Preview URL appears in GitHub PR comments
# - Test the preview deployment
```

#### Deploying to Production

```bash
# After PR is approved and merged to master
git checkout master
git pull origin master

# Vercel automatically deploys to production
# Monitor deployment in Vercel Dashboard
```

### Deployment Verification Checklist

After each deployment, verify:

#### Automated Checks (Vercel)

- ✓ Build completes successfully
- ✓ No build errors or warnings
- ✓ Deployment is live

#### Manual Verification

- [ ] Homepage loads correctly
- [ ] Authentication works (sign in/out)
- [ ] Chat interface is responsive
- [ ] AI responses stream correctly
- [ ] Citations link to correct policies
- [ ] Rate limiting functions properly
- [ ] No console errors

## Custom Domain Setup

### Configure Custom Domain

1. **Add Domain in Vercel:**
   - Project Settings → Domains
   - Add your domain
   - Assign to `master` branch (production)

2. **Update DNS Records:**
   - Add CNAME record pointing to Vercel:
     ```
     CNAME: yourdomain.com → cname.vercel-dns.com
     ```

3. **SSL Certificate:**
   - Automatically provisioned by Vercel
   - Renews automatically

4. **Update Clerk Authorized Domains:**
   - Add your custom domain to Clerk Dashboard
   - Production instance → Domains settings

## Troubleshooting

### Build Failures

#### Issue: Module not found errors

**Solution:**

```bash
# Ensure dependencies are in dependencies, not devDependencies
npm install <package> --save

# Verify package.json
cat package.json
```

#### Issue: Type errors during build

**Solution:**

```bash
# Run type checking locally
npm run type-check

# Check for TypeScript errors
npx tsc --noEmit
```

### Environment Variable Issues

#### Issue: Variables not available in deployment

**Symptoms:**

- Application errors related to missing env vars
- `process.env.VARIABLE_NAME` is undefined

**Solution:**

1. Verify variable is set in Vercel Dashboard
2. Check environment targeting (Production/Preview/Development)
3. **Redeploy** after adding variables (Vercel doesn't auto-redeploy)
   - Go to Deployments → Click "..." → Redeploy

#### Issue: Client-side variables not working

**Symptoms:**

- Variables work on server but not in browser

**Solution:**

- Ensure client-accessible variables use `NEXT_PUBLIC_` prefix
- Example: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- Never expose secrets with `NEXT_PUBLIC_` prefix!

### API Route Timeouts

#### Issue: Functions timeout after 10 seconds

**Symptoms:**

- Error: "Function execution timed out"
- Affects long-running AI agent calls

**Solution (Hobby Plan - 10s limit):**

- Streaming responses help (already implemented)
- Consider caching common responses

**Solution (Pro Plan - 60s limit):**

- Upgrade to Vercel Pro plan
- Timeout automatically increased to 60 seconds

### Clerk Authentication Issues

#### Issue: Users can't sign in on preview deployment

**Solution:**

1. Verify preview deployment uses staging Clerk instance
2. Check authorized domains in Clerk Dashboard include:
   - `*.vercel.app`
3. Ensure `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is correct for Preview environment

### Rate Limiting Issues

#### Issue: Rate limiting not working

**Solution:**

1. Verify Vercel KV is enabled in Project Settings → Storage
2. Check `KV_REST_API_URL` and `KV_REST_API_TOKEN` are set
3. View function logs in Vercel Dashboard for errors

## Additional Resources

- [Vercel Documentation](https://vercel.com/docs)
- [Next.js 16 Documentation](https://nextjs.org/docs)
- [Clerk Documentation](https://clerk.com/docs)
- [OpenAI Platform Documentation](https://platform.openai.com/docs)
- [HoneyHive Documentation](https://docs.honeyhive.ai/)

## Support

For deployment issues:

1. Check [Vercel Status Page](https://www.vercel-status.com/)
2. Review Vercel deployment logs
3. Check this troubleshooting guide
