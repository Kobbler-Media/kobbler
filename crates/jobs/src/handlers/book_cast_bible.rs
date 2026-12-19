//! Full-cast pass 2: the model groups the first-pass names that are one
//! person, from a line on each; the code tidies what it left loose and casts
//! every other name as itself; then the lines pass 1 could not attribute are
//! rechecked a batch at a time against that cast.

use std::collections::HashMap;
use std::time::Duration;

use async_trait::async_trait;
use nats_jobs::Publisher;
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use super::book_cast_stage::{self, Next, job_error, superseded};
use super::progress::{JobEvents, Progress};
use kobbler_core::runtime_config::RuntimeConfigManager;
use kobbler_db::cast_rules::carry::same_name;
use kobbler_db::queue::JobResult;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::book_casts::{CastState, NewCharacter, Reattribution, Run};
use kobbler_db::repositories::{book_casts, ebook_segments};
use kobbler_media::book_cast::chapters::{CharacterNote, is_nobody};
use kobbler_media::book_cast::resolve::Speaker;
use kobbler_media::book_cast::{LLM_RETRY, POOL_BELOW, bible, chapters, llm, resolve};

pub struct BookCastBibleHandler {
    pool: PgPool,
    runtime_config: RuntimeConfigManager,
    nats_publisher: Publisher,
    job_events: JobEvents,
    retry: &'static [Duration],
}

impl BookCastBibleHandler {
    pub fn new(
        pool: PgPool,
        runtime_config: RuntimeConfigManager,
        nats_publisher: Publisher,
        job_events: JobEvents,
    ) -> Self {
        Self {
            pool,
            runtime_config,
            nats_publisher,
            job_events,
            retry: LLM_RETRY,
        }
    }

    pub fn with_retry(mut self, retry: &'static [Duration]) -> Self {
        self.retry = retry;
        self
    }

    async fn run(
        &self,
        run: &Run,
        file_id: Uuid,
        progress: Progress<'_>,
        cancel: &CancellationToken,
    ) -> JobResult<Value> {
        let book_id = run.book_id;
        let chapters = book_casts::chapters(&self.pool, book_id).await?;
        let lines = book_casts::lines(&self.pool, book_id, None).await?;
        let segments = ebook_segments::get_for_file(&self.pool, file_id).await?;

        let paragraphs: HashMap<i32, String> = segments
            .into_iter()
            .map(|s| (s.segment_index, s.text))
            .collect();

        let cfg = llm::config(&self.runtime_config.get().await).map_err(job_error)?;
        let ask = llm::Ask {
            system: bible::GROUP_SYSTEM,
            user: &bible::group_prompt(&chapters, &lines),
            name: "cast",
            schema: bible::group_schema(),
            max_tokens: bible::GROUP_MAX_TOKENS,
        };
        let groups: bible::Groups = llm::json(&cfg, self.retry, cancel, &ask)
            .await
            .map_err(job_error)?;
        let grouped: Vec<NewCharacter> = groups
            .people
            .into_iter()
            .map(|p| NewCharacter {
                name: p.name,
                aliases: p.names,
                generic: p.generic,
                bible: json!({}),
            })
            .collect();

        let notes: Vec<CharacterNote> = chapters.iter().flat_map(chapters::notes).collect();
        let mut names: Vec<String> = lines.iter().filter_map(|l| l.speaker.clone()).collect();
        names.sort();
        names.dedup();
        let speakers: Vec<Speaker> = names
            .into_iter()
            .map(|name| {
                let mut profiled = notes
                    .iter()
                    .filter(|n| same_name(&n.name, &name))
                    .peekable();
                let generic = profiled.peek().is_some() && profiled.all(|n| n.generic);
                Speaker { name, generic }
            })
            .collect();
        let mut characters = resolve::tidy(grouped, &speakers);

        let cast: Vec<String> = characters.iter().map(|c| c.name.clone()).collect();
        let mut reattributed: Vec<Reattribution> = Vec::new();
        let mut rechecked = 0;
        let batches = bible::recheck_batches(&lines, &paragraphs, &cast);
        // The grouping call is one step, each recheck batch another.
        let steps = batches.len() + 1;
        progress.report(1, steps).await;
        for (n, (prompt, ids)) in batches.into_iter().enumerate() {
            let ask = llm::Ask {
                system: bible::RECHECK_SYSTEM,
                user: &prompt,
                name: "recheck",
                schema: bible::recheck_schema(),
                max_tokens: bible::RECHECK_MAX_TOKENS,
            };
            let reply: bible::Rechecks = llm::json(&cfg, self.retry, cancel, &ask)
                .await
                .map_err(job_error)?;
            rechecked += ids.len();
            progress.report(n + 2, steps).await;
            reattributed.extend(
                reply
                    .lines
                    .into_iter()
                    .filter(|r| !is_nobody(&r.speaker))
                    .filter_map(|r| {
                        ids.get(r.id).map(|line| Reattribution {
                            segment_index: line.segment_index,
                            span_start: line.span_start,
                            speaker: r.speaker,
                        })
                    }),
            );
        }
        for c in &mut characters {
            c.bible = bible::traits(c, &notes);
        }

        if !book_casts::replace_characters(&self.pool, run, &characters, &reattributed, POOL_BELOW)
            .await?
        {
            return Ok(superseded());
        }
        Ok(json!({
            "characters": characters.len(),
            "rechecked": rechecked,
            "reattributed": reattributed.len(),
        }))
    }
}

#[async_trait]
impl JobHandler for BookCastBibleHandler {
    fn job_type(&self) -> &'static str {
        "book_cast_bible"
    }

    fn max_concurrent(&self) -> usize {
        1
    }

    async fn execute(
        &self,
        job_id: Uuid,
        payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        let progress = Progress {
            pool: &self.pool,
            events: &self.job_events,
            job_id,
            job_type: self.job_type(),
        };
        let next = Next {
            state: CastState::Voices,
            job: Some((&self.nats_publisher, "book_cast_voices")),
        };
        book_cast_stage::run(
            &self.pool,
            payload,
            CastState::Bible,
            next,
            |cast, run| async move { self.run(&run, cast.book_file_id, progress, &cancel).await },
        )
        .await
    }
}
