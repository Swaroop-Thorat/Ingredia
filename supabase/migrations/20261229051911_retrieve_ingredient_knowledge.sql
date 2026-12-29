begin;

-- Input names are NFKC casefolded by the server. An optional typed code
-- is independent evidence, never a tie breaker for an ambiguous name.
create function public.retrieve_ingredient_knowledge(inputs jsonb)
returns jsonb language plpgsql stable security invoker
set search_path = pg_catalog
as $rpc$
declare
  item jsonb;
  result jsonb;
begin
  if jsonb_typeof(inputs) is distinct from 'array' then
    raise exception 'Expected an array' using errcode = '22023';
  end if;
  if jsonb_array_length(inputs) not between 1 and 100 then
    raise exception 'Expected 1 to 100 inputs' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(inputs) loop
    if jsonb_typeof(item) <> 'object'
       or jsonb_typeof(item->'id') is distinct from 'string'
       or item->>'id' !~ '^[a-zA-Z0-9_-]{1,64}$'
       or not (item ? 'name' or item ? 'kind')
       or (item ? 'name' and (jsonb_typeof(item->'name') <> 'string'
           or length(item->>'name') > 256 or item->>'name' !~ '[^[:space:]]'))
       or (item ? 'kind') <> (item ? 'value')
       or (item ? 'kind' and (jsonb_typeof(item->'value') <> 'string'
         or case item->>'kind'
           when 'cas' then item->>'value' !~ '^[0-9]{2,7}-[0-9]{2}-[0-9]$'
           when 'ins' then item->>'value' !~ '^[0-9]{1,4}[a-z]?([(][ivx]{1,6}[)])?$'
           when 'e_number' then item->>'value' !~ '^E[0-9]{1,4}[a-z]?([(][ivx]{1,6}[)])?$'
           else true end)) then
      raise exception 'Invalid ingredient input' using errcode = '22023';
    end if;
    if item - array['id','name','kind','value'] <> '{}'::jsonb then
      raise exception 'Unknown field' using errcode = '22023';
    end if;
  end loop;

  with request as (
    select ord, x->>'id' as id, x->>'name' as name, x->>'kind' as kind, x->>'value' as code
    from jsonb_array_elements(inputs) with ordinality t(x,ord)
  ), canonical as (
    select r.ord, i.ingredient_id from request r
    join knowledge.ingredients i on i.normalized_name = r.name
  ), hits as (
    select ord, ingredient_id, 'canonical' as via, false as ambiguous from canonical
    union all
    select r.ord, a.ingredient_id, 'alias', a.payload->>'ambiguous' = 'true'
    from request r join knowledge.aliases a on a.alias = r.name
    where not exists (select from canonical c where c.ord = r.ord)
    union all
    select r.ord, k.ingredient_id, 'identifier', false
    from request r join knowledge.ingredient_identifiers k
      on k.kind = r.kind and k.value = r.code
  ), candidates as (
    select ord, ingredient_id, array_agg(via order by via) as methods,
           bool_or(ambiguous) as ambiguous
    from hits group by ord, ingredient_id
  ), matches as (
    select r.ord, r.id,
      case when count(c.ingredient_id) = 0 then 'unmatched'
           when bool_or('identifier' = any(c.methods))
             and bool_or(c.methods && array['canonical','alias'])
             and not bool_or(cardinality(c.methods) > 1) then 'conflict'
           when count(*) > 1 or bool_or(c.ambiguous) then 'ambiguous'
           else 'matched' end as status,
      coalesce(jsonb_agg(jsonb_build_object('ingredient_id', c.ingredient_id,
        'methods', c.methods) order by c.ingredient_id)
        filter (where c.ingredient_id is not null), '[]') as candidates
    from request r left join candidates c using(ord) group by r.ord, r.id
  ), selected as (
    select distinct ingredient_id from candidates
  ), additives as (
    select a.* from selected join knowledge.additives a using(ingredient_id)
  ), rules as (
    select ingredient_id, regulation_id from selected
      join knowledge.ingredient_regulations using(ingredient_id)
    union
    select ingredient_id, regulation_id from additives
      join knowledge.additive_regulations using(additive_id)
  ), classified as (
    select ingredient_id, regulation_id, payload as p,
      case when payload->>'status' in ('superseded','repealed','expired')
             or (payload->>'end_date')::date < current_date then 'superseded'
           when (payload->>'effective_date')::date > current_date then 'future'
           when payload->>'status' in ('future_effective','in_force')
             and (payload->>'effective_date')::date <= current_date then 'effective'
           else 'unknown' end as state
    from rules join knowledge.regulations using(regulation_id)
  ), details as (
    select i.ingredient_id, jsonb_build_object(
      'name', i.payload->'canonical_name', 'functions', i.payload->'technical_functions',
      'nature', i.payload->'nature', 'sources', i.payload->'usual_sources',
      'source_refs', jsonb_path_query_array(i.payload, '$.source_refs[0 to 2]'),
      'additives', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.additive_id, 'ins', a.ins_code, 'name', a.payload->'official_name',
        'classes', a.payload->'functional_classes', 'source_refs', a.payload->'source_refs')
        order by a.additive_id) from additives a where a.ingredient_id=i.ingredient_id), '[]'),
      'evidence', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.evidence_id, 'type', p->'evidence_type', 'date', p->'assessment_date',
        'reference_value', p->'reference_value', 'limitations', p->'limitations',
        'endpoint', p->'endpoint', 'population', p->'species_or_population',
        'route', p->'exposure_route', 'duration', p->'exposure_duration',
        'finding', p->'finding', 'title', p->'assessment_title',
        'truncated', concat_ws(' ',p->>'finding',p->>'assessment_title') ~ '(…|[.]{3})( |$)',
        'url', p->'scientific_opinion_url', 'source_refs', p->'source_refs'
      )) from (
        select evidence_id, h.payload as p from knowledge.ingredient_evidence l
        join knowledge.health_evidence h using(evidence_id)
        where l.ingredient_id=i.ingredient_id
        order by (h.payload->'reference_value'->>'value' is not null) desc,
                 h.payload->>'assessment_date' desc nulls last, evidence_id limit 3
      ) e), '[]'),
      'regulations', coalesce((select jsonb_agg(jsonb_build_object(
        'id', regulation_id, 'state', state, 'status', p->'status',
        'jurisdiction', p->'jurisdiction', 'version', p->'version',
        'effective_date', p->'effective_date', 'end_date', p->'end_date',
        'category', p->'food_category', 'limit', p->'limit',
        'conditions', p->'conditions', 'exceptions', p->'exceptions', 'notes', p->'notes',
        'requirement', left(p->>'requirement', 320),
        'truncated', coalesce(length(p->>'requirement') > 320,false),
        'source_refs', p->'source_refs'
      )) from (
        select * from classified c where c.ingredient_id=i.ingredient_id
        order by (state='effective') desc, (p->>'jurisdiction'='India') desc,
                 p->>'effective_date' desc nulls last, regulation_id limit 3
      ) reg), '[]')
    ) as detail from selected join knowledge.ingredients i using(ingredient_id)
  )
  select jsonb_build_object(
    'results', (select jsonb_agg(to_jsonb(m) - 'ord' order by ord) from matches m),
    'ingredients', coalesce((select jsonb_object_agg(ingredient_id, detail) from details), '{}')
  ) into result;
  return result;
end;
$rpc$;

revoke execute on function public.retrieve_ingredient_knowledge(jsonb) from public, anon, authenticated;
grant execute on function public.retrieve_ingredient_knowledge(jsonb) to service_role;
commit;
