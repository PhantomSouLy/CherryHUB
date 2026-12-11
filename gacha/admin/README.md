# Gacha Admin setup (separate HappyCherryChan project only)

This static Pages route is intentionally fail-closed until a dedicated Supabase project is configured. Do not use CHERRIFT. No password is stored in this repository. The public route can be loaded by anyone; actual admin access is checked by Supabase Auth and a server-side allowlist. The UI accepts the username admin and maps it to the configured email. Create the account through Auth > Users (confirmed email, strong unique password; no public signup). The originally requested temporary password is weak and should not be used on a public production page. Use only a publishable key in config.js. Set project URL and admin email there. Execute the following in the dedicated SQL editor, then insert the Auth user's UUID from the dashboard, replacing the placeholder.

```sql
create table public.gacha_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.gacha_admins enable row level security;
revoke all on public.gacha_admins from public, anon, authenticated;
grant select on public.gacha_admins to authenticated;
create policy gacha_admin_self on public.gacha_admins
  for select to authenticated using ((select auth.uid()) = user_id);
-- Run separately with the actual admin user UUID:
-- insert into public.gacha_admins(user_id) values ('<UUID>');
```

All future privileged operations need their own server-side authorization; this UI is not a security boundary. Sync/import/finalize buttons are intentionally disabled until implemented. The catalog export is public card metadata only, not a collection backup. Season 3 CDN links are temporary, not archived WebP. Inactive slot 51 is not exposed as an active card. The source weights total 1198 and are normalized. No source webhook, reset command, or secrets copied. Planned cadence: 5 min background sync and 120 s on-demand cache. Auth session is memory-only. Real authentication and mobile browser testing require configured project.
