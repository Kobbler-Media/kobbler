-- MatchedTarget::SceneEpisode's tvdb_season/tvdb_episode always held the want's
-- own (TMDB) numbering, and are want_season/want_episode on the wire now. Queued
-- and deferred ingests still carry the old keys, which would no longer deserialize.
UPDATE deferred_ingests SET
    payload = jsonb_set(payload, '{request,release_info,matched_target}',
        (payload#>'{request,release_info,matched_target}') - 'tvdb_season' - 'tvdb_episode'
            || jsonb_build_object('want_season', payload#>'{request,release_info,matched_target}'->'tvdb_season',
                                  'want_episode', payload#>'{request,release_info,matched_target}'->'tvdb_episode'))
WHERE payload#>>'{request,release_info,matched_target,type}' = 'scene_episode'
  AND payload#>'{request,release_info,matched_target}' ? 'tvdb_episode';

UPDATE job_status SET
    payload = jsonb_set(payload, '{request,release_info,matched_target}',
        (payload#>'{request,release_info,matched_target}') - 'tvdb_season' - 'tvdb_episode'
            || jsonb_build_object('want_season', payload#>'{request,release_info,matched_target}'->'tvdb_season',
                                  'want_episode', payload#>'{request,release_info,matched_target}'->'tvdb_episode'))
WHERE payload#>>'{request,release_info,matched_target,type}' = 'scene_episode'
  AND payload#>'{request,release_info,matched_target}' ? 'tvdb_episode'
  AND job_type = 'kobload_ingest';
