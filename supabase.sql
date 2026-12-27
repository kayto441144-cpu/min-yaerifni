-- شغّل هذا الملف كاملاً في Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null default upper(substr(encode(gen_random_bytes(6),'hex'),1,8)),
  owner_name text not null check (char_length(owner_name) between 2 and 35),
  title text not null check (char_length(title) between 2 and 65),
  created_at timestamptz not null default now()
);

create table if not exists public.quiz_questions (
  id bigint generated always as identity primary key,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  position int not null,
  prompt text not null check (char_length(prompt) between 2 and 110),
  options jsonb not null,
  correct_index int not null check (correct_index between 0 and 3),
  unique(quiz_id, position)
);

create table if not exists public.quiz_results (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  player_name text not null check (char_length(player_name) between 2 and 35),
  score int not null,
  total int not null,
  created_at timestamptz not null default now()
);

alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_results enable row level security;
-- لا توجد سياسات قراءة/كتابة مباشرة. الوصول يتم عبر الدوال أدناه فقط.

create or replace function public.create_quiz(p_owner_name text,p_title text,p_questions jsonb)
returns text language plpgsql security definer set search_path=public as $$
declare qid uuid; q jsonb; i int:=0; new_code text;
begin
 if length(trim(p_owner_name)) not between 2 and 35 then raise exception 'اسم غير صالح'; end if;
 if length(trim(p_title)) not between 2 and 65 then raise exception 'عنوان غير صالح'; end if;
 if jsonb_typeof(p_questions)<>'array' or jsonb_array_length(p_questions) not between 3 and 10 then raise exception 'عدد الأسئلة يجب أن يكون بين 3 و10'; end if;
 insert into quizzes(owner_name,title) values(trim(p_owner_name),trim(p_title)) returning id,code into qid,new_code;
 for q in select * from jsonb_array_elements(p_questions) loop
  if jsonb_typeof(q->'options')<>'array' or jsonb_array_length(q->'options')<>4 then raise exception 'كل سؤال يحتاج أربعة خيارات'; end if;
  if (q->>'correct_index')::int not between 0 and 3 then raise exception 'إجابة صحيحة غير صالحة'; end if;
  insert into quiz_questions(quiz_id,position,prompt,options,correct_index)
  values(qid,i,trim(q->>'prompt'),q->'options',(q->>'correct_index')::int);
  i:=i+1;
 end loop;
 return new_code;
end $$;

create or replace function public.get_quiz(p_code text)
returns jsonb language sql security definer set search_path=public as $$
 select jsonb_build_object(
  'owner_name',q.owner_name,'title',q.title,
  'questions',coalesce((select jsonb_agg(jsonb_build_object('prompt',qq.prompt,'options',qq.options) order by qq.position) from quiz_questions qq where qq.quiz_id=q.id),'[]'::jsonb)
 )
 from quizzes q where q.code=upper(trim(p_code));
$$;

create or replace function public.submit_quiz(p_code text,p_player_name text,p_answers jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare qid uuid; total_count int; correct_count int; submitted_count int;
begin
 if length(trim(p_player_name)) not between 2 and 35 then raise exception 'اسم غير صالح'; end if;
 select id into qid from quizzes where code=upper(trim(p_code));
 if qid is null then raise exception 'الاختبار غير موجود'; end if;
 select count(*) into total_count from quiz_questions where quiz_id=qid;
 if jsonb_typeof(p_answers)<>'array' or jsonb_array_length(p_answers)<>total_count then raise exception 'عدد الإجابات غير صحيح'; end if;
 select count(*) into correct_count
 from quiz_questions qq
 join lateral (select (p_answers->>qq.position)::int as answer) a on true
 where qq.quiz_id=qid and a.answer=qq.correct_index;
 insert into quiz_results(quiz_id,player_name,score,total)
 values(qid,trim(p_player_name),correct_count,total_count);
 return jsonb_build_object(
  'score',correct_count,'total',total_count,
  'percent',round(correct_count*100.0/nullif(total_count,0)),
  'message',case when correct_count=total_count then 'مذهل! تعرفه بشكل رائع 💜' when correct_count*2>=total_count then 'تعرفه بشكل جيد، لكن بقيت بعض الأسرار!' else 'يبدو أن أمامك الكثير لتعرفه عنه 😄' end
 );
end $$;

create or replace function public.get_leaderboard(p_code text)
returns table(player_name text,score int,total int)
language sql security definer set search_path=public as $$
 select r.player_name,r.score,r.total
 from quiz_results r join quizzes q on q.id=r.quiz_id
 where q.code=upper(trim(p_code))
 order by r.score desc,r.created_at asc limit 50;
$$;

revoke all on function public.create_quiz(text,text,jsonb) from public;
revoke all on function public.get_quiz(text) from public;
revoke all on function public.submit_quiz(text,text,jsonb) from public;
revoke all on function public.get_leaderboard(text) from public;
grant execute on function public.create_quiz(text,text,jsonb) to anon, authenticated;
grant execute on function public.get_quiz(text) to anon, authenticated;
grant execute on function public.submit_quiz(text,text,jsonb) to anon, authenticated;
grant execute on function public.get_leaderboard(text) to anon, authenticated;
