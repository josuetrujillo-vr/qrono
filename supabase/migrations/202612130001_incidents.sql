-- Requests are separate from immutable attendance events and do not alter payroll.
create table public.incident_requests (
 id uuid primary key default gen_random_uuid(),
 org_id uuid not null references public.organizations(id),
 member_id uuid not null,
 incident_type text not null check (incident_type in ('imss_disability','hours_swap','justified_absence','unjustified_absence','justified_lateness','overtime_rest','lft_vacation','additional_vacation','overtime','company_vacation','paid_leave','unpaid_leave','disciplinary_suspension','marriage','paternity','bereavement','child_illness','maternity')),
 start_date date not null,
 end_date date not null check (end_date >= start_date and end_date - start_date <= 366),
 start_time time,
 end_time time,
 reason text not null check (length(trim(reason)) between 3 and 1000),
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 reviewed_by uuid,
 reviewed_at timestamptz,
 review_note text,
 created_at timestamptz not null default clock_timestamp(),
 check ((start_time is null and end_time is null) or (start_time is not null and end_time is not null and (end_date > start_date or end_time > start_time))),
 foreign key (org_id, member_id) references public.members(org_id,user_id),
 foreign key (org_id, reviewed_by) references public.members(org_id,user_id)
);
create index incident_requests_org_dates on public.incident_requests(org_id,start_date,end_date);
alter table public.incident_requests enable row level security;
create policy incident_read on public.incident_requests for select to authenticated using (private.can_read(org_id,member_id));
revoke all on public.incident_requests from anon, authenticated;
grant select on public.incident_requests to authenticated;

create function public.create_incident_request(p_type text, p_start date, p_end date, p_reason text, p_start_time time default null, p_end_time time default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor public.members; new_id uuid;
begin
 select * into actor from public.members where user_id=auth.uid() and active and role='employee';
 if not found then raise exception 'Se requiere una cuenta de empleado activa' using errcode='42501'; end if;
 if p_start is null or p_end is null or p_reason is null or p_type is null then raise exception 'Complete todos los campos'; end if;
 insert into public.incident_requests(org_id,member_id,incident_type,start_date,end_date,start_time,end_time,reason)
 values(actor.org_id,actor.user_id,p_type,p_start,p_end,p_start_time,p_end_time,trim(p_reason)) returning id into new_id;
 insert into public.audit_log(org_id,actor_id,action,entity,entity_id) values(actor.org_id,actor.user_id,'incident_created','incident_request',new_id);
 return new_id;
end $$;

create function public.review_incident_request(p_id uuid, p_decision text, p_note text default null)
returns void language plpgsql security definer set search_path='' as $$
declare actor public.members; request public.incident_requests;
begin
 actor := private.require_admin();
 if p_decision is null or p_decision not in ('approved','rejected') then raise exception 'Decisión no válida'; end if;
 if length(coalesce(p_note,'')) > 1000 then raise exception 'La nota es demasiado larga'; end if;
 select * into request from public.incident_requests where id=p_id and org_id=actor.org_id for update;
 if not found then raise exception 'Solicitud no encontrada' using errcode='42501'; end if;
 if request.status <> 'pending' then raise exception 'La solicitud ya fue revisada'; end if;
 update public.incident_requests set status=p_decision,reviewed_by=actor.user_id,reviewed_at=clock_timestamp(),review_note=nullif(trim(p_note),'') where id=p_id;
 insert into public.audit_log(org_id,actor_id,action,entity,entity_id,details) values(actor.org_id,actor.user_id,'incident_reviewed','incident_request',p_id,jsonb_build_object('decision',p_decision));
end $$;
revoke all on function public.create_incident_request(text,date,date,text,time,time) from public,anon;
revoke all on function public.review_incident_request(uuid,text,text) from public,anon;
grant execute on function public.create_incident_request(text,date,date,text,time,time) to authenticated;
grant execute on function public.review_incident_request(uuid,text,text) to authenticated;
