# Issueboard Categories (PORT-66)

Projects can define configurable **issue categories** (product areas such as `Library`, `Website`, `Issueboard`, `Articles`, or `Admin Dashboard`) and display them as colored capsules on the **Backlog** board.

## Data Model

Migration: `supabase/migrations/20261223143000_issueboard_categories.sql`

- **`public.issueboard_categories`**: per-project category rows with `id`, `project_id`, `name`, `normalized_name`, `background_color`, `text_color`, `created_by`, and `created_at`.
- **`public.issueboard_issues.category_id`**: nullable foreign key (`on delete set null`) so existing issues remain valid and deleting a category cleanly unsets it.
- RPCs: `issueboard_create_category`, `issueboard_update_category`, `issueboard_delete_category` (all `security definer`, service-role only, emitting audit events).

## API Routes

- `GET /api/issueboard/projects/[projectKey]/categories` — list categories for a project.
- `POST /api/issueboard/projects/[projectKey]/categories` — create a category (`name`, optional `backgroundColor`, `textColor`).
- `PATCH /api/issueboard/categories/[categoryId]` — rename or recolor a category.
- `DELETE /api/issueboard/categories/[categoryId]` — delete a category.

`POST /api/issueboard/issues` and `PATCH /api/issueboard/issues/[issueKey]` accept an optional `categoryId` (`uuid | null`).

## UI

- **Project Settings → Categories**: create, edit (name and color swatch), and delete categories for the active project.
- **Create Issue Modal**: choose an optional **Category** from the project's configured list.
- **Backlog Board**: renders each issue's colored `<CategoryCapsule />` instead of the generic `"Backlog"` badge. Issues without a category display a neutral **Uncategorized** capsule.
- Changes trigger `data.reload()` so the board reflects updates immediately without a page refresh.
