-- =====================================================================
-- CHATTAL Project Control — schéma de production v1 (Supabase / PostgreSQL 15+)
-- Reprend le modèle de l'application pilote : chantiers, lots, tâches,
-- déclarations d'avancement, réserves, journal de chantier, documents.
-- Isolation par organisation et par chantier via RLS.
-- Fuseau d'affichage : Africa/Casablanca (stockage en UTC).
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type org_type        as enum ('chattal', 'client', 'entreprise', 'bet');
create type project_role    as enum ('admin', 'coordinateur', 'entreprise', 'bet', 'client');
create type project_phase   as enum ('preparation', 'travaux', 'pre_reception', 'livre');
create type update_status   as enum ('soumis', 'valide', 'rejete');
create type update_source   as enum ('declaration', 'constat');
create type reserve_status  as enum ('ouverte', 'en_cours', 'a_verifier', 'levee');
create type reserve_severity as enum ('mineure', 'moyenne', 'majeure');
create type doc_visibility  as enum ('interne', 'entreprises', 'client');

-- ---------------------------------------------------------------------
-- Organisations et personnes
-- ---------------------------------------------------------------------
create table organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  type        org_type not null,
  phone       text,
  email       text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null,
  phone       text,
  org_id      uuid references organizations(id),
  is_platform_admin boolean not null default false,  -- administrateurs CHATTAL uniquement
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table portfolios (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  client_org_id uuid references organizations(id),
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Chantiers et accès
-- ---------------------------------------------------------------------
create table projects (
  id            uuid primary key default gen_random_uuid(),
  portfolio_id  uuid references portfolios(id),
  client_org_id uuid references organizations(id),
  code          text not null unique,
  name          text not null,
  address       text,
  start_date    date not null,
  delivery_date date not null,
  actual_end    date,
  phase         project_phase not null default 'preparation',
  deleted_at    timestamptz,
  created_by    uuid references profiles(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint projects_dates check (delivery_date > start_date)
);

-- L'appartenance à une organisation ne donne JAMAIS accès à tous ses chantiers :
-- chaque accès passe par project_members.
create table project_members (
  project_id  uuid not null references projects(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  org_id      uuid not null references organizations(id),
  role        project_role not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index on project_members (user_id) where active;

-- ---------------------------------------------------------------------
-- Découpage : lots, tâches
-- ---------------------------------------------------------------------
create table lot_templates (            -- référentiel (ex. « Carrefour Market standard »)
  id        uuid primary key default gen_random_uuid(),
  template  text not null,
  code      text not null,
  name      text not null,
  weight    numeric not null check (weight > 0),
  sort      int not null default 0,
  tasks     jsonb not null default '[]'   -- [{title, s, e, w}] : s/e en fraction de la durée
);

create table lots (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references projects(id) on delete cascade,
  code           text,
  name           text not null,
  contractor_org uuid references organizations(id),   -- null = à attribuer
  bet_org        uuid references organizations(id),   -- BET chargé de la discipline
  contact        text,
  weight         numeric not null default 1 check (weight > 0),
  sort           int not null default 0
);
create index on lots (project_id);

create table tasks (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  lot_id      uuid not null references lots(id) on delete cascade,
  title       text not null,
  zone        text,
  start_date  date not null,
  end_date    date not null,
  weight      numeric not null default 1 check (weight > 0),
  verified    numeric not null default 0 check (verified between 0 and 100),  -- seul chiffre qui compte
  remarks     text,                                                             -- travaux restants (rapport)
  sort        int not null default 0,
  updated_at  timestamptz not null default now(),
  constraint tasks_dates check (end_date >= start_date)
);
create index on tasks (project_id);
create index on tasks (lot_id);

-- Le lot d'une tâche doit appartenir au même chantier.
create or replace function tasks_check_scope() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from lots where id = new.lot_id and project_id = new.project_id) then
    raise exception 'Le lot % n''appartient pas au chantier %', new.lot_id, new.project_id;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger tasks_scope before insert or update on tasks for each row execute function tasks_check_scope();

-- ---------------------------------------------------------------------
-- Déclarations d'avancement (piste d'audit de chaque pourcentage)
-- ---------------------------------------------------------------------
create table progress_updates (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references projects(id) on delete cascade,
  task_id      uuid not null references tasks(id) on delete cascade,
  source       update_source not null default 'declaration',
  pct          numeric not null check (pct between 0 and 100),
  kept_pct     numeric check (kept_pct between 0 and 100),
  note         text,
  status       update_status not null default 'soumis',
  submitted_by uuid not null references profiles(id),
  submitted_at timestamptz not null default now(),
  reviewed_by  uuid references profiles(id),
  reviewed_at  timestamptz,
  review_note  text
);
create index on progress_updates (project_id, status);
-- Une seule déclaration en attente par tâche.
create unique index progress_one_pending on progress_updates (task_id) where status = 'soumis';

-- Validation : seule voie pour modifier tasks.verified après une déclaration.
create or replace function validate_progress(p_update uuid, p_kept numeric default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare u progress_updates;
begin
  select * into u from progress_updates where id = p_update for update;
  if u.status <> 'soumis' then raise exception 'Déclaration déjà traitée'; end if;
  if not has_project_role(u.project_id, array['admin','coordinateur']::project_role[]) then
    raise exception 'Validation réservée à la coordination';
  end if;
  update tasks set verified = coalesce(p_kept, u.pct) where id = u.task_id;
  update progress_updates set status = 'valide', kept_pct = coalesce(p_kept, u.pct),
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note where id = p_update;
end $$;

-- ---------------------------------------------------------------------
-- Réserves
-- ---------------------------------------------------------------------
create table reserves (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references projects(id) on delete cascade,
  lot_id       uuid not null references lots(id),
  title        text not null,
  description  text,
  zone         text,
  severity     reserve_severity not null default 'moyenne',
  due_date     date,
  status       reserve_status not null default 'ouverte',
  created_by   uuid not null references profiles(id),
  created_at   timestamptz not null default now(),
  closed_by    uuid references profiles(id),
  closed_at    timestamptz
);
create index on reserves (project_id, status);

create table reserve_events (
  id          uuid primary key default gen_random_uuid(),
  reserve_id  uuid not null references reserves(id) on delete cascade,
  project_id  uuid not null references projects(id) on delete cascade,
  actor_id    uuid not null references profiles(id),
  from_status reserve_status,
  to_status   reserve_status not null,
  comment     text,
  created_at  timestamptz not null default now()
);

-- Machine d'états : une entreprise ne peut jamais lever sa propre réserve.
create or replace function reserves_transition() returns trigger language plpgsql security definer set search_path = public as $$
declare is_coord boolean := has_project_role(new.project_id, array['admin','coordinateur']::project_role[]);
        is_bet   boolean := exists (select 1 from lots l join project_members m on m.org_id = l.bet_org
                                     where l.id = new.lot_id and m.project_id = new.project_id
                                       and m.user_id = auth.uid() and m.active and m.role = 'bet');
begin
  if new.status is distinct from old.status then
    if new.status = 'levee' and not (is_coord or is_bet) then
      raise exception 'Seuls CHATTAL ou le BET de la discipline peuvent lever une réserve';
    end if;
    if not is_coord and not is_bet and not (
         (old.status = 'ouverte'  and new.status in ('en_cours','a_verifier')) or
         (old.status = 'en_cours' and new.status = 'a_verifier')) then
      raise exception 'Transition % → % non autorisée', old.status, new.status;
    end if;
    if new.status = 'levee' then new.closed_by := auth.uid(); new.closed_at := now(); end if;
    insert into reserve_events (reserve_id, project_id, actor_id, from_status, to_status)
    values (new.id, new.project_id, auth.uid(), old.status, new.status);
  end if;
  return new;
end $$;
create trigger reserves_state before update on reserves for each row execute function reserves_transition();

-- ---------------------------------------------------------------------
-- Journal de chantier
-- ---------------------------------------------------------------------
create table daily_logs (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references projects(id) on delete cascade,
  log_date    date not null,
  summary     text,
  priorities  text,
  author_id   uuid not null references profiles(id),
  created_at  timestamptz not null default now(),
  unique (project_id, log_date)
);
create table daily_log_companies (
  log_id      uuid not null references daily_logs(id) on delete cascade,
  org_id      uuid not null references organizations(id),
  headcount   int not null default 0 check (headcount >= 0),
  work        text,
  primary key (log_id, org_id)
);

-- ---------------------------------------------------------------------
-- Documents et photos (Storage : bucket privé « chantiers »,
-- chemin = <project_id>/<entity>/<uuid>.jpg)
-- ---------------------------------------------------------------------
create table documents (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references projects(id) on delete cascade,
  entity_type  text not null check (entity_type in ('task','progress_update','reserve','daily_log','project')),
  entity_id    uuid not null,
  storage_path text not null unique,
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0),
  visibility   doc_visibility not null default 'entreprises',
  uploaded_by  uuid not null references profiles(id),
  created_at   timestamptz not null default now()
);
create index on documents (project_id, entity_type, entity_id);

-- ---------------------------------------------------------------------
-- Audit générique (constats, validations, modifications de planning)
-- ---------------------------------------------------------------------
create table audit_events (
  id          bigint generated always as identity primary key,
  project_id  uuid,
  actor_id    uuid,
  entity      text not null,
  entity_id   uuid,
  action      text not null,
  before_data jsonb,
  after_data  jsonb,
  created_at  timestamptz not null default now()
);
create or replace function audit_row() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into audit_events (project_id, actor_id, entity, entity_id, action, before_data, after_data)
  values (coalesce((to_jsonb(new)->>'project_id')::uuid, (to_jsonb(old)->>'project_id')::uuid),
          auth.uid(), tg_table_name,
          coalesce((to_jsonb(new)->>'id')::uuid, (to_jsonb(old)->>'id')::uuid),
          lower(tg_op), case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
create trigger audit_tasks    after insert or update or delete on tasks            for each row execute function audit_row();
create trigger audit_lots     after insert or update or delete on lots             for each row execute function audit_row();
create trigger audit_updates  after update                     on progress_updates for each row execute function audit_row();
create trigger audit_projects after update or delete           on projects         for each row execute function audit_row();

-- ---------------------------------------------------------------------
-- Avancement calculé (jamais saisi à la main) — poids normalisés
-- ---------------------------------------------------------------------
create or replace view lot_progress with (security_invoker = true) as
select l.id as lot_id, l.project_id, l.weight,
       coalesce(sum(t.weight * t.verified) / nullif(sum(t.weight), 0), 0) as verified_pct
from lots l left join tasks t on t.lot_id = l.id
group by l.id;

create or replace view project_progress with (security_invoker = true) as
select p.id as project_id,
       coalesce(sum(lp.weight * lp.verified_pct) / nullif(sum(lp.weight), 0), 0) as verified_pct
from projects p left join lot_progress lp on lp.project_id = p.id
group by p.id;

-- =====================================================================
-- Fonctions d'autorisation (security definer : évitent la récursion RLS
-- entre project_members et les autres tables)
-- =====================================================================
create or replace function is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_platform_admin from profiles where id = auth.uid()), false)
$$;

create or replace function is_project_member(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_platform_admin() or exists (
    select 1 from project_members where project_id = p and user_id = auth.uid() and active)
$$;

create or replace function has_project_role(p uuid, roles project_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select is_platform_admin() or exists (
    select 1 from project_members where project_id = p and user_id = auth.uid() and active and role = any(roles))
$$;

create or replace function my_org(p uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select org_id from project_members where project_id = p and user_id = auth.uid() and active
$$;

-- L'entreprise ne voit que ses lots ; coordination, BET et client voient tout le chantier.
create or replace function can_see_lot(l uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from lots x where x.id = l and (
      has_project_role(x.project_id, array['admin','coordinateur','bet','client']::project_role[])
      or (has_project_role(x.project_id, array['entreprise']::project_role[]) and x.contractor_org = my_org(x.project_id))))
$$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table organizations       enable row level security;
alter table profiles            enable row level security;
alter table portfolios          enable row level security;
alter table projects            enable row level security;
alter table project_members     enable row level security;
alter table lot_templates       enable row level security;
alter table lots                enable row level security;
alter table tasks               enable row level security;
alter table progress_updates    enable row level security;
alter table reserves            enable row level security;
alter table reserve_events      enable row level security;
alter table daily_logs          enable row level security;
alter table daily_log_companies enable row level security;
alter table documents           enable row level security;
alter table audit_events        enable row level security;

-- Organisations / profils : lecture des personnes partageant un chantier
create policy org_read on organizations for select using (
  is_platform_admin() or id in (select org_id from project_members m where is_project_member(m.project_id)));
create policy org_admin on organizations for all using (is_platform_admin()) with check (is_platform_admin());

create policy profile_self on profiles for select using (
  id = auth.uid() or is_platform_admin()
  or id in (select user_id from project_members m where is_project_member(m.project_id)));
create policy profile_update_self on profiles for update using (id = auth.uid())
  with check (id = auth.uid() and is_platform_admin = (select is_platform_admin from profiles where id = auth.uid()));
create policy profile_admin on profiles for all using (is_platform_admin()) with check (is_platform_admin());

-- Portefeuilles : un client ne voit que le sien
create policy portfolio_read on portfolios for select using (
  is_platform_admin() or exists (select 1 from projects p where p.portfolio_id = portfolios.id and is_project_member(p.id)));
create policy portfolio_admin on portfolios for all using (is_platform_admin()) with check (is_platform_admin());

-- Chantiers
create policy project_read on projects for select using (deleted_at is null and is_project_member(id));
create policy project_insert on projects for insert with check (is_platform_admin());
create policy project_update on projects for update using (has_project_role(id, array['admin','coordinateur']::project_role[]));
create policy project_delete on projects for delete using (is_platform_admin());

create policy member_read on project_members for select using (is_project_member(project_id));
create policy member_write on project_members for all
  using (has_project_role(project_id, array['admin','coordinateur']::project_role[]))
  with check (has_project_role(project_id, array['admin','coordinateur']::project_role[]) and (role <> 'admin' or is_platform_admin()));

create policy tpl_read on lot_templates for select using (auth.uid() is not null);
create policy tpl_admin on lot_templates for all using (is_platform_admin()) with check (is_platform_admin());

-- Lots et tâches : écriture coordination uniquement
create policy lot_read on lots for select using (can_see_lot(id));
create policy lot_write on lots for all
  using (has_project_role(project_id, array['admin','coordinateur']::project_role[]))
  with check (has_project_role(project_id, array['admin','coordinateur']::project_role[]));

create policy task_read on tasks for select using (can_see_lot(lot_id));
create policy task_write on tasks for all
  using (has_project_role(project_id, array['admin','coordinateur']::project_role[]))
  with check (has_project_role(project_id, array['admin','coordinateur']::project_role[]));

-- Déclarations : l'entreprise déclare sur ses lots, la coordination valide (via validate_progress)
create policy pu_read on progress_updates for select using (
  has_project_role(project_id, array['admin','coordinateur','bet']::project_role[])
  or (submitted_by = auth.uid())
  or exists (select 1 from tasks t where t.id = task_id and can_see_lot(t.lot_id)
             and has_project_role(project_id, array['entreprise']::project_role[])));
create policy pu_insert on progress_updates for insert with check (
  submitted_by = auth.uid() and status = 'soumis'
  and exists (select 1 from tasks t where t.id = task_id and t.project_id = progress_updates.project_id and can_see_lot(t.lot_id)));
create policy pu_review on progress_updates for update using (
  has_project_role(project_id, array['admin','coordinateur']::project_role[]));

-- Réserves : émission coordination/BET, réponse entreprise, levée encadrée par le trigger
create policy res_read on reserves for select using (can_see_lot(lot_id));
create policy res_insert on reserves for insert with check (
  created_by = auth.uid() and has_project_role(project_id, array['admin','coordinateur','bet']::project_role[]));
create policy res_update on reserves for update using (
  has_project_role(project_id, array['admin','coordinateur','bet']::project_role[])
  or (has_project_role(project_id, array['entreprise']::project_role[])
      and exists (select 1 from lots l where l.id = lot_id and l.contractor_org = my_org(project_id))));
create policy res_delete on reserves for delete using (has_project_role(project_id, array['admin','coordinateur']::project_role[]));

create policy rev_read on reserve_events for select using (
  exists (select 1 from reserves r where r.id = reserve_id and can_see_lot(r.lot_id)));

-- Journal : interne (pas de lecture client)
create policy log_read on daily_logs for select using (
  has_project_role(project_id, array['admin','coordinateur','bet','entreprise']::project_role[]));
create policy log_write on daily_logs for all
  using (has_project_role(project_id, array['admin','coordinateur']::project_role[]))
  with check (has_project_role(project_id, array['admin','coordinateur']::project_role[]));
create policy logc_read on daily_log_companies for select using (
  exists (select 1 from daily_logs d where d.id = log_id
          and has_project_role(d.project_id, array['admin','coordinateur','bet','entreprise']::project_role[])));
create policy logc_write on daily_log_companies for all using (
  exists (select 1 from daily_logs d where d.id = log_id and has_project_role(d.project_id, array['admin','coordinateur']::project_role[])));

-- Documents : visibilité par catégorie
create policy doc_read on documents for select using (
  has_project_role(project_id, array['admin','coordinateur']::project_role[])
  or (visibility in ('entreprises','client') and has_project_role(project_id, array['entreprise','bet']::project_role[]))
  or (visibility = 'client' and has_project_role(project_id, array['client']::project_role[])));
create policy doc_insert on documents for insert with check (
  uploaded_by = auth.uid() and has_project_role(project_id, array['admin','coordinateur','entreprise','bet']::project_role[]));
create policy doc_delete on documents for delete using (
  uploaded_by = auth.uid() or has_project_role(project_id, array['admin','coordinateur']::project_role[]));

create policy audit_read on audit_events for select using (
  is_platform_admin() or (project_id is not null and has_project_role(project_id, array['admin','coordinateur']::project_role[])));

-- ---------------------------------------------------------------------
-- Storage : bucket privé, premier segment du chemin = project_id
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('chantiers', 'chantiers', false)
on conflict (id) do nothing;

create policy storage_read on storage.objects for select using (
  bucket_id = 'chantiers' and exists (
    select 1 from documents d where d.storage_path = storage.objects.name));   -- filtrée par doc_read
create policy storage_write on storage.objects for insert with check (
  bucket_id = 'chantiers'
  and has_project_role(((storage.foldername(name))[1])::uuid, array['admin','coordinateur','entreprise','bet']::project_role[]));

-- =====================================================================
-- Tests d'isolation à exécuter en CI (pgTAP ou script) avant chaque mise en production :
--  1. Un utilisateur « entreprise » ne lit aucune ligne de lots/tasks hors de ses lots.
--  2. Un utilisateur « client » Label'Vie ne lit aucun chantier hors de son organisation.
--  3. Un utilisateur « entreprise » ne peut pas passer une réserve à 'levee'.
--  4. Un utilisateur « entreprise » ne peut pas modifier tasks.verified.
--  5. Un utilisateur « client » ne lit ni daily_logs ni documents 'interne'.
-- =====================================================================
