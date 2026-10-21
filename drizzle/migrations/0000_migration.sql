create type public.app_role as enum ('admin','technician','user');
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users read own roles" on public.user_roles for select to authenticated using (auth.uid() = user_id);

create or replace function public.has_role(_user_id uuid, _role app_role)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

-- Devices owned by a customer account
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  name text not null default 'OYSTER Unit',
  hardware_id text not null,
  firmware_version text,
  wifi_ssid text,
  eo_smps_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner_id, hardware_id)
);
grant select, insert, update, delete on public.devices to authenticated;
grant all on public.devices to service_role;
alter table public.devices enable row level security;
create policy "Owner reads devices" on public.devices for select to authenticated using (auth.uid() = owner_id);
create policy "Owner adds devices" on public.devices for insert to authenticated with check (auth.uid() = owner_id and eo_smps_enabled = false);
create policy "Owner renames devices" on public.devices for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "Owner removes devices" on public.devices for delete to authenticated using (auth.uid() = owner_id);

-- Only technicians may change eo_smps_enabled
create or replace function public.guard_device_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.eo_smps_enabled is distinct from old.eo_smps_enabled
     and auth.role() = 'authenticated'
     and not public.has_role(auth.uid(), 'technician') then
    raise exception 'Only a technician can change EO SMPS configuration';
  end if;
  return new;
end $$;
create trigger devices_guard before update on public.devices for each row execute function public.guard_device_update();

-- Latest status reported BY THE DEVICE (written only by the device ingest path / service role)
create table public.device_status (
  device_id uuid primary key references public.devices(id) on delete cascade,
  state text not null default 'OFFLINE' check (state in ('READY','RUNNING','CLEANING','OFFLINE','FAULT')),
  runtime_seconds integer not null default 0,
  outputs jsonb not null default '{}'::jsonb,
  last_seen_at timestamptz,
  updated_at timestamptz not null default now()
);
grant select on public.device_status to authenticated;
grant all on public.device_status to service_role;
alter table public.device_status enable row level security;
create policy "Owner reads status" on public.device_status for select to authenticated
  using (exists (select 1 from public.devices d where d.id = device_id and d.owner_id = auth.uid()));

-- Alarms raised by the device
create table public.alarms (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  code text not null check (code in ('LOW_POLYMER','SETTLING_TANK_HIGH_HIGH','SETTLING_TANK_OVERFLOW','PUMP_FAULT','COMMS_LOST','OTHER')),
  severity text not null default 'warning' check (severity in ('info','warning','critical')),
  message text not null,
  active boolean not null default true,
  raised_at timestamptz not null default now(),
  cleared_at timestamptz
);
grant select on public.alarms to authenticated;
grant all on public.alarms to service_role;
alter table public.alarms enable row level security;
create policy "Owner reads alarms" on public.alarms for select to authenticated
  using (exists (select 1 from public.devices d where d.id = device_id and d.owner_id = auth.uid()));

-- Command queue. Device must acknowledge; pending commands expire.
create table public.commands (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  requested_by uuid not null,
  command text not null check (command in ('START','STOP','CLEAN','SET_OUTPUT')),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','acknowledged','rejected','expired','superseded')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '60 seconds'),
  acknowledged_at timestamptz,
  device_message text
);
create index commands_device_pending on public.commands (device_id, status, created_at);
grant select, insert on public.commands to authenticated;
grant all on public.commands to service_role;
alter table public.commands enable row level security;
create policy "Owner reads commands" on public.commands for select to authenticated
  using (exists (select 1 from public.devices d where d.id = device_id and d.owner_id = auth.uid()));
create policy "Owner queues commands" on public.commands for insert to authenticated
  with check (
    requested_by = auth.uid()
    and status = 'pending'
    and exists (select 1 from public.devices d where d.id = device_id and d.owner_id = auth.uid())
    and (command <> 'SET_OUTPUT' or public.has_role(auth.uid(), 'technician'))
  );

create or replace function public.prepare_command() returns trigger language plpgsql security definer set search_path = public as $$
declare eo boolean;
begin
  -- Never trust client-provided timing
  new.created_at := now();
  new.expires_at := now() + interval '60 seconds';
  if new.command = 'SET_OUTPUT' then
    if not (new.payload ? 'output' and new.payload ? 'on') then
      raise exception 'SET_OUTPUT needs output and on';
    end if;
    if new.payload->>'output' not in ('ec_pump','ec_smps','polymer_pump','eo_smps','cleaning_pump','ec_water_solenoid','drain_solenoids') then
      raise exception 'Unknown output';
    end if;
    if new.payload->>'output' = 'eo_smps' and (new.payload->>'on')::boolean then
      select eo_smps_enabled into eo from public.devices where id = new.device_id;
      if not coalesce(eo,false) then raise exception 'EO SMPS is disabled for this device'; end if;
    end if;
  end if;
  -- STOP takes priority: supersede queued START/CLEAN
  if new.command = 'STOP' then
    update public.commands set status = 'superseded'
      where device_id = new.device_id and status = 'pending' and command in ('START','CLEAN');
  end if;
  return new;
end $$;
create trigger commands_prepare before insert on public.commands for each row execute function public.prepare_command();