-- ============================================================================
-- Ctrl_Agri / BloomGuard AI — Supabase Postgres Schema & Row Level Security
-- Safe for Supabase Free Tier (run in Supabase Dashboard → SQL Editor)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PART A: Backend Drizzle Tables (used by Render Express server via DATABASE_URL)
-- ----------------------------------------------------------------------------
create table if not exists public.users (
  id serial primary key,
  uid text not null unique,
  email text not null,
  display_name text default '',
  role text not null default 'farmer',
  preferred_language text not null default 'en',
  low_data_mode boolean not null default false,
  community_consent boolean not null default false,
  created_at timestamp not null default now(),
  updated_at timestamp not null default now()
);

create table if not exists public.farms (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  name text not null,
  village text not null,
  taluk text not null,
  district text not null default 'Belagavi',
  state text not null default 'Karnataka',
  latitude double precision,
  longitude double precision,
  is_pilot_farm boolean not null default false,
  pilot_consent boolean not null default false,
  created_at timestamp not null default now()
);

create table if not exists public.plots (
  id serial primary key,
  farm_id integer not null references public.farms(id) on delete cascade,
  user_id integer not null references public.users(id) on delete cascade,
  name text not null,
  crop text not null,
  variety text default '',
  support_level text not null default 'unsupported',
  planting_date text default '',
  flowering_start_date text default '',
  growth_stage text not null default 'flowering',
  area_acres double precision,
  irrigation_method text default 'drip',
  latitude double precision,
  longitude double precision,
  notes text default '',
  created_at timestamp not null default now()
);

create table if not exists public.plants (
  id serial primary key,
  plot_id integer not null references public.plots(id) on delete cascade,
  user_id integer not null references public.users(id) on delete cascade,
  plant_code text not null,
  cluster_code text not null,
  notes text default '',
  created_at timestamp not null default now()
);

create table if not exists public.observations (
  id serial primary key,
  client_uuid text not null unique,
  user_id integer not null references public.users(id) on delete cascade,
  plot_id integer references public.plots(id) on delete set null,
  plant_id integer references public.plants(id) on delete set null,
  crop text not null,
  support_level text not null default 'unsupported',
  growth_stage text not null default 'flowering',
  plant_part text not null default 'open_blossom',
  visual_condition text not null default 'uncertain',
  confidence double precision not null default 0,
  uncertainty_reason text default '',
  image_quality_score double precision not null default 0,
  image_quality_issues jsonb default '[]'::jsonb,
  bounding_region jsonb,
  image_data_url text default '',
  extra_image_urls jsonb default '[]'::jsonb,
  notes text default '',
  environmental_context jsonb,
  fusion_breakdown jsonb,
  safe_next_steps jsonb,
  model_version text not null default 'unavailable',
  sync_status text not null default 'completed',
  expert_status text not null default 'none',
  consent_for_community boolean not null default false,
  lighting_condition text default 'natural_daylight',
  camera_type text default 'mobile_web',
  captured_at timestamp not null default now(),
  created_at timestamp not null default now()
);

create table if not exists public.investigations (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  plot_id integer references public.plots(id) on delete set null,
  observation_id integer references public.observations(id) on delete set null,
  crop text not null,
  growth_stage text not null,
  symptoms jsonb not null,
  scope text not null,
  onset_time text not null,
  weather_events text not null,
  irrigation_regular text not null,
  insects_visible text not null,
  nearby_similar text not null,
  possible_factors jsonb not null,
  supporting_observations jsonb not null,
  missing_info jsonb not null,
  recommended_inspection text not null,
  expert_advisable boolean not null default true,
  model_version text not null default 'gemini-4-hydrogen',
  created_at timestamp not null default now()
);

create table if not exists public.follow_ups (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  observation_id integer references public.observations(id) on delete set null,
  plot_id integer references public.plots(id) on delete set null,
  title text not null,
  due_date text not null,
  reminder_type text not null default 'reinspect_cluster',
  action_taken text default '',
  outcome text not null default 'unknown',
  expert_contacted boolean not null default false,
  notes text default '',
  google_task_id text default '',
  google_calendar_event_id text default '',
  completed boolean not null default false,
  created_at timestamp not null default now(),
  updated_at timestamp not null default now()
);

create table if not exists public.scouting_sessions (
  id serial primary key,
  client_uuid text not null unique,
  user_id integer not null references public.users(id) on delete cascade,
  plot_id integer references public.plots(id) on delete set null,
  crop text not null,
  protocol_name text not null default '5-Plant Pilot Protocol',
  plants_inspected integer not null,
  clusters_inspected integer not null,
  healthy_count integer not null default 0,
  suspicious_count integer not null default 0,
  affected_proportion double precision not null default 0,
  symptoms_summary jsonb default '[]'::jsonb,
  plant_records jsonb default '[]'::jsonb,
  next_inspection_date text default '',
  sync_status text not null default 'completed',
  created_at timestamp not null default now()
);

create table if not exists public.expert_cases (
  id serial primary key,
  observation_id integer references public.observations(id) on delete set null,
  farmer_user_id integer not null references public.users(id) on delete cascade,
  plot_id integer references public.plots(id) on delete set null,
  crop text not null,
  variety text default '',
  growth_stage text not null,
  region text default 'Belagavi',
  visible_symptoms text not null,
  environmental_info jsonb,
  ai_summary jsonb,
  image_data_url text default '',
  status text not null default 'awaiting_review',
  urgency text not null default 'medium',
  assigned_expert_uid text default '',
  expert_reviewer_email text default '',
  expert_label text default '',
  expert_comments text default '',
  annotated_region jsonb,
  lab_confirmed boolean not null default false,
  farmer_feedback_helpful boolean,
  reviewed_at timestamp,
  created_at timestamp not null default now(),
  updated_at timestamp not null default now()
);

create table if not exists public.active_learning_queue (
  id serial primary key,
  observation_id integer not null references public.observations(id) on delete cascade,
  priority_reason text not null,
  priority_score double precision not null default 0.5,
  crop text not null,
  lighting_condition text default 'natural_daylight',
  status text not null default 'pending_expert_label',
  reviewed_by_uid text default '',
  verified_label text default '',
  annotation_notes text default '',
  annotation_history jsonb default '[]'::jsonb,
  created_at timestamp not null default now(),
  reviewed_at timestamp
);

create table if not exists public.model_registry (
  id serial primary key,
  version text not null unique,
  dataset_version text not null,
  training_config jsonb not null,
  evaluation_report jsonb not null,
  calibration_info text not null,
  is_active boolean not null default false,
  is_available boolean not null default true,
  deployed_at timestamp not null default now()
);

create table if not exists public.sensor_readings (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  plot_id integer references public.plots(id) on delete set null,
  source_type text not null default 'manual',
  device_id text default '',
  temperature_c double precision,
  relative_humidity double precision,
  rainfall_mm double precision,
  leaf_wetness_estimated boolean not null default true,
  leaf_wetness_hours double precision,
  soil_moisture_pct double precision,
  recorded_at timestamp not null default now()
);

create table if not exists public.knowledge_articles (
  id serial primary key,
  title text not null,
  crop text not null,
  topic text not null,
  description text not null,
  source_url text not null,
  institution text not null,
  publication_date text not null,
  last_verified_date text not null,
  region_applicability text not null,
  language text not null default 'en',
  review_status text not null default 'reviewed'
);

create table if not exists public.audit_logs (
  id serial primary key,
  user_uid text not null,
  action text not null,
  resource_type text not null,
  resource_id text not null,
  details jsonb default '{}'::jsonb,
  created_at timestamp not null default now()
);

create table if not exists public.pilot_metrics (
  id serial primary key,
  user_id integer not null references public.users(id) on delete cascade,
  farm_id integer references public.farms(id) on delete set null,
  capture_duration_sec integer not null,
  image_rejected boolean not null default false,
  useful_result boolean not null default true,
  farmer_understanding_rating integer,
  recommendation_usefulness_rating integer,
  created_at timestamp not null default now()
);

-- Enable RLS on all server-managed tables so the public browser key cannot read/write them directly
alter table public.users enable row level security;
alter table public.farms enable row level security;
alter table public.plots enable row level security;
alter table public.plants enable row level security;
alter table public.observations enable row level security;
alter table public.investigations enable row level security;
alter table public.follow_ups enable row level security;
alter table public.scouting_sessions enable row level security;
alter table public.expert_cases enable row level security;
alter table public.active_learning_queue enable row level security;
alter table public.model_registry enable row level security;
alter table public.sensor_readings enable row level security;
alter table public.knowledge_articles enable row level security;
alter table public.audit_logs enable row level security;
alter table public.pilot_metrics enable row level security;

-- Allow authenticated users who match uid = auth.uid()::text to read their own server-linked records if queried directly
drop policy if exists "Users read own profile" on public.users;
create policy "Users read own profile"
  on public.users for select
  to authenticated
  using (uid = auth.uid()::text);

-- ----------------------------------------------------------------------------
-- PART B: Direct Browser Supabase Tables (used by src/lib/supabase.ts with RLS)
-- ----------------------------------------------------------------------------
create table if not exists public.agri_farms (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  village text not null,
  taluk text not null,
  district text not null default 'Belagavi',
  state text not null default 'Karnataka',
  latitude double precision,
  longitude double precision,
  created_at timestamptz not null default now()
);

create table if not exists public.agri_plots (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  farm_id bigint not null references public.agri_farms(id) on delete cascade,
  name text not null,
  crop text not null,
  variety text default '',
  growth_stage text not null default 'flowering',
  planting_date date,
  irrigation_method text default 'drip',
  area_acres double precision,
  created_at timestamptz not null default now()
);

create table if not exists public.agri_logs (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  plot_id bigint references public.agri_plots(id) on delete set null,
  crop text not null,
  visual_condition text not null default 'uncertain',
  confidence double precision not null default 0,
  soil_moisture_pct double precision,
  temp_c double precision,
  humidity_pct double precision,
  notes text default '',
  farmer_feedback text check (farmer_feedback in ('accurate', 'partially_right', 'wrong')),
  created_at timestamptz not null default now()
);

create index if not exists idx_agri_farms_owner on public.agri_farms(owner_id);
create index if not exists idx_agri_plots_owner_farm on public.agri_plots(owner_id, farm_id);
create index if not exists idx_agri_logs_owner_plot on public.agri_logs(owner_id, plot_id);

alter table public.agri_farms enable row level security;
alter table public.agri_plots enable row level security;
alter table public.agri_logs enable row level security;

drop policy if exists "Users manage own agri_farms" on public.agri_farms;
create policy "Users manage own agri_farms"
  on public.agri_farms for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Users manage own agri_plots" on public.agri_plots;
create policy "Users manage own agri_plots"
  on public.agri_plots for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (
    auth.uid() = owner_id
    and exists (
      select 1 from public.agri_farms f
      where f.id = farm_id and f.owner_id = auth.uid()
    )
  );

drop policy if exists "Users manage own agri_logs" on public.agri_logs;
create policy "Users manage own agri_logs"
  on public.agri_logs for all
  to authenticated
  using (auth.uid() = owner_id)
  with check (
    auth.uid() = owner_id
    and (
      plot_id is null
      or exists (
        select 1 from public.agri_plots p
        where p.id = plot_id and p.owner_id = auth.uid()
      )
    )
  );
