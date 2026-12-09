\set ON_ERROR_STOP off
\set A '\'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa\''
\set B '\'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb\''
\set C '\'cccccccc-cccc-cccc-cccc-cccccccccccc\''
-- A creates household and pushes
set role authenticated; select set_config('request.jwt.claim.sub', :A, false);
select 'A create_household', public.create_household('h1','home');
insert into public.sync_ops(op_id,household_id,device_id,entity,entity_id,updated_at,kind,payload) values ('o1','h1','dA','item','i1',now(),'upsert','{"x":1}');
select 'A sees', count(*) from public.sync_ops;
-- A spoofs author
insert into public.sync_ops(op_id,household_id,device_id,entity,entity_id,updated_at,kind,payload,author) values ('o2','h1','dA','item','i1',now(),'upsert','{}',:B);
-- B (non member)
select set_config('request.jwt.claim.sub', :B, false);
select 'B (non-member) sees', count(*) from public.sync_ops;
insert into public.sync_ops(op_id,household_id,device_id,entity,entity_id,updated_at,kind,payload) values ('o3','h1','dB','item','i2',now(),'upsert','{}');
select 'B steals household id', public.create_household('h1','x');
select 'B bad token', public.join_household('nope');
-- A invites
select set_config('request.jwt.claim.sub', :A, false);
select 'invite' as k, public.create_invite('h1') as token \gset
select 'A invite token len', length(:'token');
select set_config('request.jwt.claim.sub', :B, false);
select 'B join', public.join_household(:'token');
select 'B sees after join', count(*) from public.sync_ops;
insert into public.sync_ops(op_id,household_id,device_id,entity,entity_id,updated_at,kind,payload) values ('o4','h1','dB','item','i2',now(),'upsert','{}');
select 'B sees after own insert', count(*), max(seq) from public.sync_ops;
-- C reuses single-use token
select set_config('request.jwt.claim.sub', :C, false);
select 'C reuse token', public.join_household(:'token');
select 'C sees', count(*) from public.sync_ops;
select 'C reads invites table', count(*) from public.household_invites;
-- B can't mint invite for others; non-member can't
select 'C create_invite', public.create_invite('h1');
reset role;
select 'members', count(*) from public.household_members;
