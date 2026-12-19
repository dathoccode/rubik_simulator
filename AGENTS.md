# Project Git Workflow (CubeZero 3D)

This workspace rule applies **only to this project** and explicitly overrides the global rule (`git-commit-reminder.md`) that forbids automatic `git commit` and `git push`.

## Auto Commit & Push After Completed Work

After completing any requested task that modifies files in this repository:

1. **Verify first**: Ensure relevant checks (`npm test` and `npm run build` when code changes) pass cleanly before committing.
2. **Protect secrets**: Never stage or commit sensitive files (`.env`, `.env.local`, keys, or credentials).
3. **Commit atomically by module**: Group changes into clean, logical Conventional Commits (`feat`, `fix`, `refactor`, `test`, `perf`, `docs`, `chore`) with concise imperative English subjects (≤ 72 chars, no trailing period) and scopes matching the project's modules (`core`, `render`, `input`, `tutorial`, `cloud`, `ui`).
4. **Push automatically**: Push commits to the repository's existing tracked remote and branch (`origin master`) without renaming branches and without force-pushing (`--force`).
5. **Report cleanly**: Summarize the pushed commit hashes and messages in the final response.
