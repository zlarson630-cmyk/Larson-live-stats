const fs = require('node:fs');
const path = require('node:path');

/** Disposable PostgreSQL schema with only the dependencies of the season book. */
async function createSeasonDatabase({beforeCareerMigration} = {}) {
  const { PGlite } = require('@electric-sql/pglite');
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create schema basketball_private;
    create schema directory_private;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, deleted_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    create table directory_private.account_admins(user_id uuid primary key references auth.users);
    create table public.live_games(id text primary key, owner_id uuid not null references auth.users, state jsonb not null, updated_at timestamptz not null default now());
    create table public.account_roster_libraries(owner_id uuid primary key references auth.users, rosters jsonb not null default '{}');
  `);
  const root = path.join(__dirname, '../..');
  for (const name of ['20261202220000_basketball_season_stats.sql', '20261202230000_private_season_preview.sql', '20261203093840_private_career_season_books.sql']) {
    if (name === '20261203093840_private_career_season_books.sql' && beforeCareerMigration) await beforeCareerMigration(db);
    await db.exec(fs.readFileSync(path.join(root, 'supabase', name), 'utf8'));
  }
  return db;
}
module.exports = { createSeasonDatabase };
