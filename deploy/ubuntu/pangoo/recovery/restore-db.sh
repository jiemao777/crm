#!/bin/bash
set -euo pipefail
container=${1:?PostgreSQL container}
port=${2:?PostgreSQL port inside container}
role=${3:?Restore administrator}
dump=${4:?Path to dump inside container}
pg=(docker exec -i "$container")
connection=(-p "$port" -U "$role")
sql=(psql "${connection[@]}" -XqAt -v ON_ERROR_STOP=1)
restore=(pg_restore "${connection[@]}" --exit-on-error)
exists=$("${pg[@]}" "${sql[@]}" -d postgres -c "SELECT count(*) FROM pg_database WHERE datname='crm_pangoo'")
if [[ "$exists" != 0 ]]; then
    echo "Restore requires an instance without crm_pangoo" >&2
    exit 1
fi
"${pg[@]}" "${restore[@]}" -d postgres --create --section=pre-data "$dump"
temporary_path=$("${pg[@]}" "${sql[@]}" -d crm_pangoo -c "SELECT NOT EXISTS (SELECT FROM unnest(proconfig) setting WHERE setting LIKE 'search_path=%') FROM pg_proc WHERE oid='public.\"validProductCategoryAttributes\"(jsonb)'::regprocedure")
if [[ "$temporary_path" == t ]]; then
    "${pg[@]}" "${sql[@]}" -d crm_pangoo -c 'ALTER FUNCTION public."validProductCategoryAttributes"(jsonb) SET search_path TO pg_catalog, public, pg_temp'
fi
"${pg[@]}" "${restore[@]}" -d crm_pangoo --section=data --jobs=2 "$dump"
"${pg[@]}" "${restore[@]}" -d crm_pangoo --section=post-data --jobs=2 "$dump"
if [[ "$temporary_path" == t ]]; then
    "${pg[@]}" "${sql[@]}" -d crm_pangoo -c 'ALTER FUNCTION public."validProductCategoryAttributes"(jsonb) RESET search_path'
fi
