# Branching

Every change starts on its own branch, named so that the kind of change, the product it touches, and the Issueboard
issue it belongs to can be read from the name alone.

## Format

```text
<type>/<issue-area>_<issue-id>_<three-word-description>
```

Example: `fix/issueboard_lem-12_stale-queue-default`

| Part                     | Rule                                                                                     | Example               |
| ------------------------ | ---------------------------------------------------------------------------------------- | --------------------- |
| `type`                   | The kind of change. One of the types below.                                              | `fix`                 |
| `issue-area`             | The product the issue belongs to. One of the issue areas below.                          | `issueboard`          |
| `issue-id`               | The Issueboard key, in lowercase. Use `noissue` only for the small changes listed below. | `lem-12`, `port-57`   |
| `three-word-description` | Exactly three lowercase words joined by hyphens, saying what the branch does.            | `stale-queue-default` |

The parts are separated by `/` and `_`; hyphens appear only inside the issue ID and the description, so each part can be
read back without guessing.

### Types

| Type       | Use for                                                          | Commit and PR prefix |
| ---------- | ---------------------------------------------------------------- | -------------------- |
| `feature`  | New behaviour or a new page, view, or API.                       | `feat`               |
| `fix`      | A bug fix, including fixes found in a design critique or audit.  | `fix`                |
| `doc`      | Documentation only: `docs/`, README, code comments, `CLAUDE.md`. | `docs`               |
| `refactor` | Restructuring code without changing behaviour.                   | `refactor`           |
| `perf`     | A change whose main purpose is speed or size.                    | `perf`               |
| `test`     | Adding or fixing tests only.                                     | `test`               |
| `chore`    | Dependencies, tooling, configuration, CI, and migrations.        | `chore`              |
| `hotfix`   | An urgent production fix that cannot wait for the normal flow.   | `fix`                |

When a branch mixes kinds, pick the type of the main change. A feature that also fixes a related bug is a `feature`.

### Issue areas

The issue area is the product the issue belongs to. Each is written as one lowercase word.

| Issue area   | Covers                                                                                 |
| ------------ | -------------------------------------------------------------------------------------- |
| `website`    | The public site: home, about-me, projects, blog and article pages, contact form.       |
| `admin`      | The admin dashboard: hub, shared admin navigation, search palette, settings, Ask AI.   |
| `library`    | The book library: bookshelf, covers, reading progress, book APIs.                      |
| `articles`   | Article Studio, the article library, drafts and recovery, publishing to Notion.        |
| `issueboard` | The issue board: overview, backlog, sprint board, issue detail, issue APIs.            |
| `infra`      | Work that belongs to no single product: build, deployment, Supabase, CI, dependencies. |
| `repo`       | Repository-wide work: docs index, lint rules, editor and agent setup.                  |

Use the issue area the issue was filed under. When there is no issue, use the issue area where most of the change lives.
Add a new issue area here, in the same change, rather than inventing one in a branch name.

### Issue ID

- Create or find the Issueboard issue first, then name the branch after it. One branch serves one issue.
- Write the key in lowercase (`PORT-57` becomes `port-57`). Git branch names are case-sensitive, but Windows and macOS
  file systems are not, so mixed case can create two branches that collide locally.
- Use `noissue` only for typo fixes, dependency bumps, and small docs or tooling changes that do not deserve an issue.

### Description

- Exactly three words, lowercase letters and digits only, joined by hyphens.
- Describe the change, not the activity: `stale-queue-default`, not `fix-the-bug`.
- Do not repeat the type or issue area: `fix/issueboard_lem-12_stale-queue-default`, not `fix/issueboard_lem-12_fix-issue-queue`.

## Examples

| Branch                                       | Change                                              |
| -------------------------------------------- | --------------------------------------------------- |
| `feature/library_port-57_device-book-picker` | Choose books while uploading from a device.         |
| `fix/issueboard_lem-12_stale-queue-default`  | Overview opens on a queue that actually has issues. |
| `doc/repo_port-60_branch-naming-guide`       | This guide.                                         |
| `chore/infra_noissue_bump-next-version`      | Dependency update with no issue.                    |
| `hotfix/library_port-71_cover-upload-crash`  | Urgent production fix for cover uploads.            |

## Exceptions

- Release branches keep their own form: `release/v0.5.18`. See [Releases](RELEASES.md).
- `main` is the only long-lived branch. Initiatives that need a long-lived integration branch (as described in
  [Issue Management Requirements](ISSUE_MANAGEMENT_REQUIREMENTS.md)) name it `<issue-area>/main` and branch children from it
  using the format above.
- Existing branches created before this guide keep their names.

## Workflow

1. Update `main`: `git switch main && git pull`.
2. Create the branch: `git switch -c fix/issueboard_lem-12_stale-queue-default`.
3. Write commits in the Conventional Commits form, using the prefix from the types table and the issue area as the scope, and
   mention the issue key: `fix(issueboard): open the first non-empty queue (LEM-12)`.
4. Open a pull request into `main` with the same title form. Link the Issueboard issue in the description.
5. Delete the branch after it is merged.

## Checking a name

A branch name is valid when it matches this pattern:

```text
^(feature|fix|doc|refactor|perf|test|chore|hotfix)/(website|admin|library|articles|issueboard|infra|repo)_([a-z]+-[0-9]+|noissue)_[a-z0-9]+-[a-z0-9]+-[a-z0-9]+$
```

Release branches match `^release/v[0-9]+\.[0-9]+\.[0-9]+$` instead.

```shell
git branch --show-current | grep -Eq '^(feature|fix|doc|refactor|perf|test|chore|hotfix)/(website|admin|library|articles|issueboard|infra|repo)_([a-z]+-[0-9]+|noissue)_[a-z0-9]+-[a-z0-9]+-[a-z0-9]+$' && echo valid
```
