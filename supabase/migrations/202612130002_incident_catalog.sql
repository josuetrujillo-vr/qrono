-- Catálogo de incidencias propio de cada empresa. Los tipos se desactivan, no se borran.
create table public.incident_types (
 org_id uuid not null references public.organizations(id),
 code text not null check (code ~ '^[a-z0-9_]{2,48}$'),
 label text not null check (label = btrim(label) and length(label) between 2 and 80),
 active boolean not null default true,
 position integer not null default 1000,
 created_at timestamptz not null default clock_timestamp(),
 primary key (org_id, code)
);
create unique index incident_types_label on public.incident_types(org_id, lower(label));
alter table public.incident_types enable row level security;
create policy incident_type_read on public.incident_types for select to authenticated using (org_id = private.current_org());
revoke all on public.incident_types from anon, authenticated;
grant select on public.incident_types to authenticated;
grant select, insert, update on public.incident_types to service_role;

create function private.seed_incident_types(p_org uuid) returns void language sql security definer set search_path='' as $$
 insert into public.incident_types(org_id, code, label, position) values
  (p_org,'imss_disability','Incapacidad IMSS',10),
  (p_org,'hours_swap','Permuta de horas',20),
  (p_org,'justified_absence','Ausencia justificada',30),
  (p_org,'unjustified_absence','Falta injustificada',40),
  (p_org,'justified_lateness','Retardo justificado',50),
  (p_org,'overtime_rest','Descanso con horas extra',60),
  (p_org,'lft_vacation','Vacaciones LFT',70),
  (p_org,'additional_vacation','Vacaciones adicionales por fuerza mayor',80),
  (p_org,'overtime','Horas extra',90),
  (p_org,'company_vacation','Vacaciones como prestación de la empresa',100),
  (p_org,'paid_leave','Permiso con goce de sueldo',110),
  (p_org,'unpaid_leave','Permiso sin goce de sueldo',120),
  (p_org,'disciplinary_suspension','Suspensión disciplinaria',130),
  (p_org,'marriage','Matrimonio',140),
  (p_org,'paternity','Paternidad',150),
  (p_org,'bereavement','Luto',160),
  (p_org,'child_illness','Enfermedad de hijos menores',170),
  (p_org,'maternity','Maternidad',180)
$$;
create function private.org_incident_types() returns trigger language plpgsql security definer set search_path='' as $$
begin perform private.seed_incident_types(new.id); return new; end $$;
create trigger org_incident_types after insert on public.organizations for each row execute function private.org_incident_types();
revoke execute on function private.seed_incident_types(uuid), private.org_incident_types() from public, anon, authenticated;
select private.seed_incident_types(id) from public.organizations;

-- El nombre se copia en cada solicitud: renombrar un tipo no reescribe el historial.
alter table public.incident_requests add column incident_label text;
update public.incident_requests r set incident_label = t.label
 from public.incident_types t where t.org_id = r.org_id and t.code = r.incident_type;
alter table public.incident_requests alter column incident_label set not null;
alter table public.incident_requests drop constraint incident_requests_incident_type_check;
alter table public.incident_requests add constraint incident_requests_type_fkey
 foreign key (org_id, incident_type) references public.incident_types(org_id, code);

create or replace function public.create_incident_request(p_type text, p_start date, p_end date, p_reason text, p_start_time time default null, p_end_time time default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor public.members; type_label text; new_id uuid;
begin
 select * into actor from public.members where user_id=auth.uid() and active and role='employee';
 if not found then raise exception 'Se requiere una cuenta de empleado activa' using errcode='42501'; end if;
 if p_start is null or p_end is null or p_reason is null or p_type is null then raise exception 'Complete todos los campos'; end if;
 select label into type_label from public.incident_types where org_id=actor.org_id and code=p_type and active;
 if not found then raise exception 'El tipo de incidencia no está disponible'; end if;
 insert into public.incident_requests(org_id,member_id,incident_type,incident_label,start_date,end_date,start_time,end_time,reason)
 values(actor.org_id,actor.user_id,p_type,type_label,p_start,p_end,p_start_time,p_end_time,trim(p_reason)) returning id into new_id;
 insert into public.audit_log(org_id,actor_id,action,entity,entity_id) values(actor.org_id,actor.user_id,'incident_created','incident_request',new_id);
 return new_id;
end $$;

-- p_code nulo crea un tipo; en otro caso cambia el nombre o la disponibilidad.
create function public.save_incident_type(p_code text, p_label text, p_active boolean default true)
returns text language plpgsql security definer set search_path='' as $$
declare actor public.members; clean text := btrim(coalesce(p_label,'')); result text := p_code; previous public.incident_types;
begin
 actor := private.require_admin();
 if length(clean) not between 2 and 80 then raise exception 'El nombre debe tener entre 2 y 80 caracteres'; end if;
 if p_active is null then raise exception 'Indique si el tipo está activo'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor.org_id::text,3));
 if exists(select 1 from public.incident_types where org_id=actor.org_id and lower(label)=lower(clean) and code is distinct from p_code) then
  raise exception 'Ya existe un tipo de incidencia con ese nombre'; end if;
 if p_code is null then
  if (select count(*) from public.incident_types where org_id=actor.org_id) >= 100 then raise exception 'Se alcanzó el límite de 100 tipos'; end if;
  result := 'custom_' || replace(gen_random_uuid()::text,'-','');
  insert into public.incident_types(org_id,code,label,active) values(actor.org_id,result,clean,p_active);
 else
  select * into previous from public.incident_types where org_id=actor.org_id and code=p_code for update;
  if not found then raise exception 'Tipo de incidencia no encontrado' using errcode='42501'; end if;
  update public.incident_types set label=clean, active=p_active where org_id=actor.org_id and code=p_code;
 end if;
 insert into public.audit_log(org_id,actor_id,action,entity,details) values(actor.org_id,actor.user_id,'incident_type_saved','incident_types',
  jsonb_build_object('code',result,'label',clean,'active',p_active,'previous_label',previous.label,'previous_active',previous.active));
 return result;
end $$;
revoke all on function public.save_incident_type(text,text,boolean) from public,anon;
grant execute on function public.save_incident_type(text,text,boolean) to authenticated;
