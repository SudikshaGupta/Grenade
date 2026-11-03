-- The browser uses Supabase Auth only; all application data uses Express.
-- Remove direct table privileges from PostgREST's browser roles. The Express
-- DATABASE_URL owner retains its privileges, and existing rows are untouched.
REVOKE ALL PRIVILEGES ON TABLE
  public.profiles,
  public.rooms,
  public.room_members,
  public.problems,
  public.room_problems,
  public.problem_completions,
  public.activity_logs,
  public.room_messages,
  public.solo_problems,
  public.schema_migrations
FROM PUBLIC, anon, authenticated;
