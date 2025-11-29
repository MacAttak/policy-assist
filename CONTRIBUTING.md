# Contributing to PolicyAssist

Thank you for your interest in contributing! This document outlines our development workflow and best practices.

## Branching Strategy

We use **Trunk-Based Development** with short-lived feature branches:

- `master` is the single source of truth and production branch
- All features branch from `master` and merge back to `master`
- Feature branches live maximum **2-3 days**
- Merging to `master` triggers automatic deployment to production

## Development Workflow

### 1. Create Feature Branch

Always branch from the latest `master`:

```bash
# Update master
git checkout master
git pull origin master

# Create feature branch
git checkout -b feature/your-feature-name
```

**Branch naming conventions:**

- `feature/` - New features or enhancements
- `fix/` - Bug fixes
- `chore/` - Maintenance tasks, dependency updates
- `docs/` - Documentation changes

### 2. Make Changes

- Commit frequently with clear, descriptive messages
- Follow existing code style (Prettier auto-formats on save)
- Write tests for new functionality
- Update documentation if needed

**Good commit messages:**

```
feat: Add policy citation formatting
fix: Resolve rate limiting race condition
chore: Update OpenAI Agent SDK to v1.0.0
```

### 3. Keep Branch Up-to-Date

Rebase from `master` daily to minimize conflicts:

```bash
# Fetch latest master
git fetch origin master

# Rebase your branch
git rebase origin/master

# If conflicts occur, resolve them and continue
git rebase --continue

# Force push (safe because it's your feature branch)
git push --force-with-lease
```

### 4. Create Pull Request

When your feature is ready:

```bash
# Push your branch
git push -u origin feature/your-feature-name

# Create PR via GitHub CLI
gh pr create --base master --title "feat: Your feature title"
```

**PR Guidelines:**

- Target `master` branch
- Provide clear description of changes
- Link related issues
- Request review from team member
- Ensure all CI checks pass

### 5. Review and Test

- Vercel automatically creates a preview deployment for each PR
- Test your changes using the preview URL
- Address review feedback promptly
- Ensure status checks pass:
  - Code Quality & Tests
  - Vercel Build
  - Security Tests

### 6. Merge and Deploy

After approval and passing checks:

- Click "Squash and merge" (preferred) or "Merge commit"
- Delete the feature branch (happens automatically)
- Deployment to production happens automatically
- Monitor production for any issues

## Code Quality Standards

### TypeScript

- Enable strict mode (already configured)
- No `any` types without justification
- Use proper type guards instead of `@ts-ignore`

### Code Style

- Prettier formats code automatically (run `npm run format`)
- ESLint enforces code quality (run `npm run lint`)

**Cognitive complexity limits:**

- Functions should have complexity ≤ 15
- Extract helper functions to reduce complexity

### Testing

- Run tests before pushing: `npm test`
- Add tests for new features
- Maintain or improve code coverage

## Environment Variables

Never commit secrets or API keys. Use environment variables:

1. Add to `.env.local` for local development
2. Document in `.env.example`
3. Add to Vercel project settings for production
4. Update README.md environment variables table

## Hotfixes

For urgent production fixes:

```bash
# Create hotfix branch from master
git checkout master
git pull origin master
git checkout -b fix/urgent-issue

# Make minimal fix
# ... make changes ...

# Create PR targeting master
gh pr create --base master --title "fix: Urgent issue description"

# Request immediate review
# After merge, auto-deploys to production
```

## Release Process

We practice **continuous deployment** - every merge to `master` is a production release:

1. Feature is merged to `master`
2. Vercel automatically deploys to production
3. Monitor production logs and user feedback
4. Quick rollback available if needed (Vercel dashboard)

## CI/CD Pipeline

Our automated workflows:

### On Pull Request

- **Code Quality & Tests** - ESLint, TypeScript, Vitest
- **Vercel Preview** - Deploy preview environment
- **Security Tests** - Security scanning and audits

### On Merge to Master

- **Vercel Production** - Deploy to production
- **Branch Cleanup** - Delete merged branch

## Best Practices

### Do

- Keep feature branches alive < 3 days
- Rebase from master daily
- Write clear commit messages
- Test using Vercel preview URLs
- Request code reviews
- Delete branches after merge
- Monitor production after deployment

### Don't

- Don't keep feature branches alive for weeks
- Don't merge without code review
- Don't bypass CI checks
- Don't commit secrets or API keys
- Don't force push to `master`
- Don't work directly on `master`

## Getting Help

- **Questions?** Open a GitHub Discussion
- **Bugs?** Create an issue with reproduction steps
- **Security issues?** See [SECURITY.md](SECURITY.md)

## Additional Resources

- [README.md](README.md) - Project overview and setup
- [docs/architecture.md](docs/architecture.md) - System architecture
- [docs/deployment.md](docs/deployment.md) - Deployment guide

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
