-- Idle Chatter: shared notes, likes, follows, friends and messages.
-- Paste all of this into Supabase > SQL Editor and press Run. Safe to run again.
-- It uses the same Supabase project as Idle Tube. People sign in with the site
-- account (Firebase), so every check reads the Firebase token.

-- Who is asking: their Firebase user id, or null for guests and anything else.
create or replace function public.chatter_me() returns text language sql stable as $$
  select case when auth.jwt()->>'iss' = 'https://securetoken.google.com/bird-quest-x' then auth.jwt()->>'sub' end
$$;
-- The Owner and CoOwners: a verified email whose one-way code is in this list
-- (the same codes IDLE OS and Idle Tube use, so no emails are written here).
create or replace function public.chatter_staff() returns boolean language sql stable as $$
  select public.chatter_me() is not null
    and auth.jwt()->>'email_verified' = 'true'
    and encode(sha256(convert_to('idleos:' || lower(trim(auth.jwt()->>'email')), 'UTF8')), 'hex') in (
      'bb76fafa3d5cd9397a18faacfde7f4237f5d1c0201e62118b549f8d1c3e5fbb3',
      'c4df231c9c7d527818f08586b223fddf965771a84187ac930483c2ee5b226339',
      'f9161ea75107a674febeddf2155b18357f6d0af54afb93496522f7441ed409b0')
$$;
create or replace function public.chatter_now() returns bigint language sql stable as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint
$$;

-- ---------- tables ----------
create table if not exists public.chatter_profiles (
  uid text primary key default public.chatter_me(),
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,20}$'),
  name text not null check (char_length(name) between 1 and 40),
  bio text not null default '' check (char_length(bio) <= 160),
  color text not null check (color ~ '^#[0-9a-f]{6}$'),
  photo bigint,
  seen_at bigint not null default 0,
  at bigint not null default public.chatter_now()
);
create table if not exists public.chatter_posts (
  id bigint primary key,
  uid text not null references public.chatter_profiles (uid) on delete cascade,
  parent_id bigint references public.chatter_posts (id) on delete set null,
  is_reply boolean not null default false,
  body text not null default '' check (char_length(body) <= 300),
  images jsonb not null default '[]' check (jsonb_typeof(images) = 'array' and jsonb_array_length(images) <= 4),
  at bigint not null default public.chatter_now()
);
create index if not exists chatter_posts_at on public.chatter_posts (at desc);

create table if not exists public.chatter_likes (
  post_id bigint not null references public.chatter_posts (id) on delete cascade,
  uid text not null references public.chatter_profiles (uid) on delete cascade,
  at bigint not null default public.chatter_now(),
  primary key (post_id, uid)
);
create table if not exists public.chatter_echoes (like public.chatter_likes including all);
create table if not exists public.chatter_saves (like public.chatter_likes including all);
alter table public.chatter_echoes drop constraint if exists chatter_echoes_post_fk, add constraint chatter_echoes_post_fk foreign key (post_id) references public.chatter_posts (id) on delete cascade;
alter table public.chatter_echoes drop constraint if exists chatter_echoes_uid_fk, add constraint chatter_echoes_uid_fk foreign key (uid) references public.chatter_profiles (uid) on delete cascade;
alter table public.chatter_saves drop constraint if exists chatter_saves_post_fk, add constraint chatter_saves_post_fk foreign key (post_id) references public.chatter_posts (id) on delete cascade;
alter table public.chatter_saves drop constraint if exists chatter_saves_uid_fk, add constraint chatter_saves_uid_fk foreign key (uid) references public.chatter_profiles (uid) on delete cascade;

create table if not exists public.chatter_follows (
  from_uid text not null references public.chatter_profiles (uid) on delete cascade,
  to_uid text not null references public.chatter_profiles (uid) on delete cascade,
  at bigint not null default public.chatter_now(),
  primary key (from_uid, to_uid),
  check (from_uid <> to_uid)
);
-- A friendship is one row: a request until the other person accepts it.
create table if not exists public.chatter_friends (
  from_uid text not null references public.chatter_profiles (uid) on delete cascade,
  to_uid text not null references public.chatter_profiles (uid) on delete cascade,
  accepted boolean not null default false,
  at bigint not null default public.chatter_now(),
  accepted_at bigint,
  primary key (from_uid, to_uid),
  check (from_uid <> to_uid)
);

-- Private messages between friends. Only the two people in one can read it here.
create table if not exists public.chatter_messages (
  id bigint primary key,
  from_uid text not null references public.chatter_profiles (uid) on delete cascade,
  to_uid text not null references public.chatter_profiles (uid) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  seen boolean not null default false,
  at bigint not null default public.chatter_now(),
  check (from_uid <> to_uid)
);
create index if not exists chatter_messages_from on public.chatter_messages (from_uid, at desc);
create index if not exists chatter_messages_to on public.chatter_messages (to_uid, at desc);

-- ---------- no cuss words in notes or messages ----------
-- The long pattern is made from the word list in filter.js by `npm run filter`.
create or replace function public.chatter_cussing(words text) returns boolean language sql immutable as $$
  select translate(regexp_replace(lower(normalize(coalesce(words, ''), NFKD)),
      '[\u0300-\u036f\u00ad\u200b-\u200f\u2060\ufeff]', '', 'g'), 'аеорсхуікт', 'aeopcxyikt')
-- filter:start
    ~ '([f]+[u*]+[c]+[k]+|[p]+[h]+[u*]+[c]+[k]+|[f]+[c]+[u*]+[k]+|[b]+[i1!|*]+[t]+[c]+[h]+|[b]+[i1!|*]+[a@4*]+[t]+[c]+[h]+|[a@4*]+[s$5]+[s$5]+[h]+[o0*]+[l]+[e3*]+|[a@4*]+[r]+[s$5]+[e3*]+[h]+[o0*]+[l]+[e3*]+|[f]+[a@4*]+[g]+[g]+[o0*]+[t]+|[b]+[u*]+[l]+[l]+[s$5]+[h]+[i1!|*]+[t]+|[d]+[u*]+[m]+[b]+[a@4*]+[s$5]+[s$5]+|[j]+[a@4*]+[c]+[k]+[a@4*]+[s$5]+[s$5]+|[b]+[a@4*]+[d]+[a@4*]+[s$5]+[s$5]+|[c]+[o0*]+[c]+[k]+[s$5]+[u*]+[c]+[k]+|[d]+[i1!|*]+[c]+[k]+[h]+[e3*]+[a@4*]+[d]+|[g]+[o0*]+[d]+[d]+[a@4*]+[m]+[n]+)|(?<![a-z])([s$5]+[h]+[i1!|*]+[t]+|[p]+[i1!|*]+[s$5]+[s$5]+|[w]+[a@4*]+[n]+[k]+)(s|e|ed|er|ers|ing|in|y|ty|ted|ter|ting|tin|head|heads|hole|holes|show|post|face|bag)?(?![a-z])|(?<![a-z])([a@*]+[s$]+[s$]+|[a@4*]+[r]+[s$5]+[e3*]+|[h]+[e3*]+[l]+[l]+|[d]+[a@4*]+[m]+[n]+|[d]+[a@4*]+[m]+[n]+[e3*]+[d]+|[d]+[a@4*]+[m]+[n]+[i1!|*]+[t]+|[d]+[a@4*]+[m]+[m]+[i1!|*]+[t]+|[c]+[r]+[a@4*]+[p]+|[c]+[r]+[a@4*]+[p]+[p]+[y]+|[f]+[u*]+[k]+|[f]+[c]+[k]+|[f]+[u*]+[k]+[e3*]+[r]+|[f]+[u*]+[k]+[i1!|*]+[n]+[g]+|[d]+[i1!|*]+[c]+[k]+|[c]+[o0*]+[c]+[k]+|[c]+[u*]+[n]+[t]+|[t]+[w]+[a@4*]+[t]+|[t]+[i1!|*]+[t]+[s$5]+|[t]+[i1!|*]+[t]+[t]+[i1!|*]+[e3*]+[s$5]+|[c]+[u*]+[m]+|[c]+[u*]+[m]+[m]+[i1!|*]+[n]+[g]+|[p]+[u*]+[s$5]+[s$5]+[y]+|[p]+[u*]+[s$5]+[s$5]+[i1!|*]+[e3*]+[s$5]+|[s$5]+[l]+[u*]+[t]+|[s$5]+[l]+[u*]+[t]+[t]+[y]+|[w]+[h]+[o0*]+[r]+[e3*]+|[b]+[a@4*]+[s$5]+[t]+[a@4*]+[r]+[d]+|[b]+[o0*]+[l]+[l]+[o0*]+[c]+[k]+[s$5]+|[f]+[a@*]+[g]+|[n]+[i1!|*]+[g]+[g]+[e3*]+[r]+|[n]+[i1!|*]+[g]+[g]+[a@4*]+|[r]+[e3*]+[t]+[a@4*]+[r]+[d]+|[r]+[e3*]+[t]+[a@4*]+[r]+[d]+[e3*]+[d]+|[t]+[r]+[a@4*]+[n]+[n]+[y]+|[k]+[i1!|*]+[k]+[e3*]+|[s$5]+[p]+[i1!|*]+[c]+|[c]+[h]+[i1!|*]+[n]+[k]+)(s|es)?(?![a-z])|(?<![a-z])([f]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[k]+|[p]+[^a-z0-9]{1,3}[h]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[k]+|[f]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[k]+|[b]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[t]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[h]+|[b]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[t]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[h]+|[a@4*]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[h]+[^a-z0-9]{1,3}[o0*]+[^a-z0-9]{1,3}[l]+[^a-z0-9]{1,3}[e3*]+|[a@4*]+[^a-z0-9]{1,3}[r]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[e3*]+[^a-z0-9]{1,3}[h]+[^a-z0-9]{1,3}[o0*]+[^a-z0-9]{1,3}[l]+[^a-z0-9]{1,3}[e3*]+|[f]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[g]+[^a-z0-9]{1,3}[g]+[^a-z0-9]{1,3}[o0*]+[^a-z0-9]{1,3}[t]+|[b]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[l]+[^a-z0-9]{1,3}[l]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[h]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[t]+|[d]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[m]+[^a-z0-9]{1,3}[b]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[s$5]+|[j]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[k]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[s$5]+|[b]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[d]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[s$5]+|[c]+[^a-z0-9]{1,3}[o0*]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[k]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[k]+|[d]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[k]+[^a-z0-9]{1,3}[h]+[^a-z0-9]{1,3}[e3*]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[d]+|[g]+[^a-z0-9]{1,3}[o0*]+[^a-z0-9]{1,3}[d]+[^a-z0-9]{1,3}[d]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[m]+[^a-z0-9]{1,3}[n]+|[s$5]+[^a-z0-9]{1,3}[h]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[t]+|[p]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[s$5]+|[w]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[n]+[^a-z0-9]{1,3}[k]+|[a@*]+[^a-z0-9]{1,3}[s$]+[^a-z0-9]{1,3}[s$]+|[a@4*]+[^a-z0-9]{1,3}[r]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[e3*]+|[h]+[^a-z0-9]{1,3}[e3*]+[^a-z0-9]{1,3}[l]+[^a-z0-9]{1,3}[l]+|[d]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[m]+[^a-z0-9]{1,3}[n]+|[d]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[m]+[^a-z0-9]{1,3}[n]+[^a-z0-9]{1,3}[e3*]+[^a-z0-9]{1,3}[d]+|[d]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[m]+[^a-z0-9]{1,3}[n]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[t]+|[d]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[m]+[^a-z0-9]{1,3}[m]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[t]+|[c]+[^a-z0-9]{1,3}[r]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[p]+|[c]+[^a-z0-9]{1,3}[r]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[p]+[^a-z0-9]{1,3}[p]+[^a-z0-9]{1,3}[y]+|[f]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[k]+|[f]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[k]+|[f]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[k]+[^a-z0-9]{1,3}[e3*]+[^a-z0-9]{1,3}[r]+|[f]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[k]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[n]+[^a-z0-9]{1,3}[g]+|[d]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[k]+|[c]+[^a-z0-9]{1,3}[o0*]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[k]+|[c]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[n]+[^a-z0-9]{1,3}[t]+|[t]+[^a-z0-9]{1,3}[w]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[t]+|[t]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[t]+[^a-z0-9]{1,3}[s$5]+|[t]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[t]+[^a-z0-9]{1,3}[t]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[e3*]+[^a-z0-9]{1,3}[s$5]+|[c]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[m]+|[c]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[m]+[^a-z0-9]{1,3}[m]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[n]+[^a-z0-9]{1,3}[g]+|[p]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[y]+|[p]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[e3*]+[^a-z0-9]{1,3}[s$5]+|[s$5]+[^a-z0-9]{1,3}[l]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[t]+|[s$5]+[^a-z0-9]{1,3}[l]+[^a-z0-9]{1,3}[u*]+[^a-z0-9]{1,3}[t]+[^a-z0-9]{1,3}[t]+[^a-z0-9]{1,3}[y]+|[w]+[^a-z0-9]{1,3}[h]+[^a-z0-9]{1,3}[o0*]+[^a-z0-9]{1,3}[r]+[^a-z0-9]{1,3}[e3*]+|[b]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[s$5]+[^a-z0-9]{1,3}[t]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[r]+[^a-z0-9]{1,3}[d]+|[b]+[^a-z0-9]{1,3}[o0*]+[^a-z0-9]{1,3}[l]+[^a-z0-9]{1,3}[l]+[^a-z0-9]{1,3}[o0*]+[^a-z0-9]{1,3}[c]+[^a-z0-9]{1,3}[k]+[^a-z0-9]{1,3}[s$5]+|[f]+[^a-z0-9]{1,3}[a@*]+[^a-z0-9]{1,3}[g]+|[n]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[g]+[^a-z0-9]{1,3}[g]+[^a-z0-9]{1,3}[e3*]+[^a-z0-9]{1,3}[r]+|[n]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[g]+[^a-z0-9]{1,3}[g]+[^a-z0-9]{1,3}[a@4*]+|[r]+[^a-z0-9]{1,3}[e3*]+[^a-z0-9]{1,3}[t]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[r]+[^a-z0-9]{1,3}[d]+|[r]+[^a-z0-9]{1,3}[e3*]+[^a-z0-9]{1,3}[t]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[r]+[^a-z0-9]{1,3}[d]+[^a-z0-9]{1,3}[e3*]+[^a-z0-9]{1,3}[d]+|[t]+[^a-z0-9]{1,3}[r]+[^a-z0-9]{1,3}[a@4*]+[^a-z0-9]{1,3}[n]+[^a-z0-9]{1,3}[n]+[^a-z0-9]{1,3}[y]+|[k]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[k]+[^a-z0-9]{1,3}[e3*]+|[s$5]+[^a-z0-9]{1,3}[p]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[c]+|[c]+[^a-z0-9]{1,3}[h]+[^a-z0-9]{1,3}[i1!|*]+[^a-z0-9]{1,3}[n]+[^a-z0-9]{1,3}[k]+)(?![a-z])'
-- filter:end
$$;
create or replace function public.chatter_filter() returns trigger language plpgsql as $$
declare words text := new.body;
begin
  if tg_table_name = 'chatter_posts' then
    words := words || ' ' || coalesce((select string_agg(i->>'alt', ' ') from jsonb_array_elements(new.images) i), '');
  end if;
  if public.chatter_cussing(words) then raise exception 'cuss_words' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists filter on public.chatter_posts;
create trigger filter before insert on public.chatter_posts for each row execute function public.chatter_filter();
drop trigger if exists filter on public.chatter_messages;
create trigger filter before insert on public.chatter_messages for each row execute function public.chatter_filter();

-- ---------- the server sets the times, so nobody can pin a note to the top ----------
create or replace function public.chatter_stamp() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.at := public.chatter_now();
    if tg_table_name = 'chatter_posts' then new.is_reply := new.parent_id is not null; end if;
    if tg_table_name = 'chatter_friends' then new.accepted := false; new.accepted_at := null; end if;
    if tg_table_name = 'chatter_profiles' then new.seen_at := 0; end if;
    if tg_table_name = 'chatter_messages' then new.seen := false; end if;
  else
    new.at := old.at;
    if tg_table_name = 'chatter_profiles' then
      new.uid := old.uid;
      new.seen_at := least(greatest(new.seen_at, old.seen_at), public.chatter_now());
    end if;
    if tg_table_name = 'chatter_messages' then -- only "seen" can change, and only to true
      new.id := old.id; new.from_uid := old.from_uid; new.to_uid := old.to_uid; new.body := old.body;
      new.seen := new.seen or old.seen;
    end if;
    if tg_table_name = 'chatter_friends' then
      new.from_uid := old.from_uid; new.to_uid := old.to_uid;
      if new.accepted and not old.accepted then new.accepted_at := public.chatter_now();
      else new.accepted := old.accepted; new.accepted_at := old.accepted_at; end if;
    end if;
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['chatter_profiles','chatter_posts','chatter_likes','chatter_echoes','chatter_saves','chatter_follows','chatter_friends','chatter_messages'] loop
    execute format('drop trigger if exists stamp on public.%I', t);
    execute format('create trigger stamp before insert or update on public.%I for each row execute function public.chatter_stamp()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to anon, authenticated', t);
  end loop;
end $$;

-- ---------- who can do what ----------
-- Everyone can read everything except saves and messages. People can only add, change and
-- remove their own things. (Firebase tokens can arrive as "anon", so the rules
-- name both roles and check the token themselves.)
drop policy if exists "read" on public.chatter_profiles;
create policy "read" on public.chatter_profiles for select to anon, authenticated using (true);
drop policy if exists "make own" on public.chatter_profiles;
create policy "make own" on public.chatter_profiles for insert to anon, authenticated with check (uid = public.chatter_me());
drop policy if exists "edit own" on public.chatter_profiles;
create policy "edit own" on public.chatter_profiles for update to anon, authenticated using (uid = public.chatter_me()) with check (uid = public.chatter_me());
drop policy if exists "delete own" on public.chatter_profiles;
create policy "delete own" on public.chatter_profiles for delete to anon, authenticated using (uid = public.chatter_me());

drop policy if exists "read" on public.chatter_posts;
create policy "read" on public.chatter_posts for select to anon, authenticated using (true);
drop policy if exists "post own" on public.chatter_posts;
create policy "post own" on public.chatter_posts for insert to anon, authenticated with check (uid = public.chatter_me());
drop policy if exists "delete own" on public.chatter_posts;
create policy "delete own" on public.chatter_posts for delete to anon, authenticated using (uid = public.chatter_me() or public.chatter_staff());

do $$ declare t text; begin
  foreach t in array array['chatter_likes','chatter_echoes','chatter_saves'] loop
    execute format('drop policy if exists "read" on public.%I', t);
    execute format('create policy "read" on public.%I for select to anon, authenticated using (%s)', t,
      case when t = 'chatter_saves' then 'uid = public.chatter_me()' else 'true' end);
    execute format('drop policy if exists "add own" on public.%I', t);
    execute format('create policy "add own" on public.%I for insert to anon, authenticated with check (uid = public.chatter_me())', t);
    execute format('drop policy if exists "remove own" on public.%I', t);
    execute format('create policy "remove own" on public.%I for delete to anon, authenticated using (uid = public.chatter_me())', t);
  end loop;
end $$;

drop policy if exists "read" on public.chatter_follows;
create policy "read" on public.chatter_follows for select to anon, authenticated using (true);
drop policy if exists "follow" on public.chatter_follows;
create policy "follow" on public.chatter_follows for insert to anon, authenticated with check (from_uid = public.chatter_me());
drop policy if exists "unfollow" on public.chatter_follows;
create policy "unfollow" on public.chatter_follows for delete to anon, authenticated using (from_uid = public.chatter_me());

drop policy if exists "read" on public.chatter_friends;
create policy "read" on public.chatter_friends for select to anon, authenticated using (true);
drop policy if exists "ask" on public.chatter_friends;
create policy "ask" on public.chatter_friends for insert to anon, authenticated with check (from_uid = public.chatter_me());
drop policy if exists "accept" on public.chatter_friends;
create policy "accept" on public.chatter_friends for update to anon, authenticated using (to_uid = public.chatter_me()) with check (to_uid = public.chatter_me());
drop policy if exists "unfriend" on public.chatter_friends;
create policy "unfriend" on public.chatter_friends for delete to anon, authenticated using (public.chatter_me() in (from_uid, to_uid));

-- Messages: only the two people can read them, and only accepted friends can send them.
drop policy if exists "read own" on public.chatter_messages;
create policy "read own" on public.chatter_messages for select to anon, authenticated using (public.chatter_me() in (from_uid, to_uid));
drop policy if exists "send to friends" on public.chatter_messages;
create policy "send to friends" on public.chatter_messages for insert to anon, authenticated with check (
  from_uid = public.chatter_me()
  and exists (select 1 from public.chatter_friends f where f.accepted
    and ((f.from_uid = chatter_messages.from_uid and f.to_uid = chatter_messages.to_uid)
      or (f.from_uid = chatter_messages.to_uid and f.to_uid = chatter_messages.from_uid))));
drop policy if exists "mark seen" on public.chatter_messages;
create policy "mark seen" on public.chatter_messages for update to anon, authenticated using (to_uid = public.chatter_me()) with check (to_uid = public.chatter_me());
drop policy if exists "delete sent" on public.chatter_messages;
create policy "delete sent" on public.chatter_messages for delete to anon, authenticated using (from_uid = public.chatter_me());

-- ---------- pictures ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('idle-chatter', 'idle-chatter', true, 5242880, array['image/webp', 'image/gif', 'image/png', 'image/jpeg'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Everyone can see pictures (public bucket). Each account can only add or remove
-- files in its own folder.
drop policy if exists "Idle Chatter: own pictures" on storage.objects;
create policy "Idle Chatter: own pictures" on storage.objects for all to anon, authenticated
using (
  bucket_id = 'idle-chatter'
  and (storage.foldername(name))[1] = public.chatter_me()
)
with check (
  bucket_id = 'idle-chatter'
  and name ~ '^[A-Za-z0-9]+/[0-9]{1,16}$'
  and (storage.foldername(name))[1] = public.chatter_me()
);
-- The Owner and CoOwners can delete any picture (when they delete someone's note).
drop policy if exists "Idle Chatter: staff delete" on storage.objects;
create policy "Idle Chatter: staff delete" on storage.objects for delete to anon, authenticated
using (bucket_id = 'idle-chatter' and public.chatter_staff());

-- Tell the API about new tables right away.
notify pgrst, 'reload schema';
