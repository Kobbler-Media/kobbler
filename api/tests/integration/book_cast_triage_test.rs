//! Triage of a cast's open lines and loose ends: ranked guesses for who says a
//! line, answering many lines at once, characters that look like one person,
//! the background voice pool, and pooling or making generic many at once.

use std::collections::HashSet;

use crate::book_cast_vetting_test::{Rig, rig_with, voices};
use crate::common::*;
use reqwest::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

const BOOK: &[(&str, &[&str])] = &[
    (
        "One",
        &[
            "“Where have you been all day?” said Ann.",
            "“Out on the moors, walking,” said Tom.",
            "“Alone, in this weather?” said someone.",
            "“Quite alone, I assure you,” said someone.",
            "“I do not believe a word of it,” said someone.",
            "The rain fell harder on the roof all evening long.",
            "“Is anybody home tonight?” said she, and Lizzy smiled.",
            "The fire burned low in the grate.",
        ],
    ),
    (
        "Two",
        &[
            "“Who is there in the dark?” said someone.",
            "“A friend, I hope,” said someone.",
            "“Good morning to you all,” said Lizzy.",
            "“And to you, madam,” said Tom.",
            "“Halt, who goes there?” said soldier.",
        ],
    ),
];

async fn book() -> Rig {
    rig_with(BOOK).await
}

fn key(rig: &Rig, text: &str) -> (i32, i32) {
    rig.lines[text]
}

fn suggestions_url(rig: &Rig, text: &str) -> String {
    let (s, p) = key(rig, text);
    rig.url(&format!("/lines/{s}/{p}/suggestions"))
}

async fn suggest(rig: &Rig, text: &str) -> Value {
    let resp = rig.admin().get(&suggestions_url(rig, text)).await;
    resp.assert_ok();
    resp.json()
}

fn named(suggestions: &Value) -> Vec<(String, String)> {
    suggestions["suggestions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| {
            (
                s["name"].as_str().unwrap().to_string(),
                s["reason"].as_str().unwrap().to_string(),
            )
        })
        .collect()
}

fn item(rig: &Rig, text: &str, target: Value) -> Value {
    let (s, p) = key(rig, text);
    let mut v = json!({"segment_index": s, "span_start": p});
    for (k, val) in target.as_object().unwrap() {
        v[k] = val.clone();
    }
    v
}

async fn assign(rig: &Rig, items: Vec<Value>) -> TestResponse {
    rig.admin()
        .post_json(&rig.url("/lines/assign"), &json!({"lines": items}))
        .await
}

async fn add_character(rig: &Rig, name: &str, aliases: &[&str], bible: Value, lines: i32) -> Uuid {
    let id = Uuid::now_v7();
    let aliases: Vec<String> = aliases.iter().map(|a| a.to_string()).collect();
    sqlx::query(
        "INSERT INTO book_cast_characters (id, book_id, name, aliases, bible, line_count)
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(id)
    .bind(rig.book_id)
    .bind(name)
    .bind(&aliases)
    .bind(&bible)
    .bind(lines)
    .execute(&rig.server.pool)
    .await
    .unwrap();
    id
}

async fn give_line(rig: &Rig, text: &str, character_id: Uuid) {
    let (s, p) = key(rig, text);
    sqlx::query(
        "UPDATE book_cast_lines SET character_id = $4 WHERE book_id = $1 AND segment_index = $2 AND span_start = $3",
    )
    .bind(rig.book_id)
    .bind(s)
    .bind(p)
    .bind(character_id)
    .execute(&rig.server.pool)
    .await
    .unwrap();
}

#[tokio::test]
async fn suggestions_rank_who_answers_and_who_is_named() {
    let rig = book().await;

    let alone = suggest(&rig, "Alone, in this weather?").await;
    let ranked = named(&alone);
    assert_eq!(
        ranked[..2],
        [
            (
                "Ann".to_string(),
                "Answers Tom, who spoke just before".to_string()
            ),
            ("Tom".to_string(), "Spoke just before".to_string()),
        ]
    );
    assert!(ranked.len() <= 8);
    assert!(ranked.iter().all(|(n, _)| n != "Narrator"));
    let names: HashSet<&str> = ranked.iter().map(|(n, _)| n.as_str()).collect();
    assert_eq!(names.len(), ranked.len(), "nobody twice");

    let home = named(&suggest(&rig, "Is anybody home tonight?").await);
    assert_eq!(home[0], ("Lizzy".into(), "Named next to the line".into()));
    assert!(
        home.contains(&("Ann".into(), "In this conversation".into())),
        "{home:?}"
    );
    assert_eq!(
        suggest(&rig, "Is anybody home tonight?").await["exchange"],
        Value::Null,
        "a single open line is no back-and-forth"
    );
}

#[tokio::test]
async fn an_exchange_counts_on_from_the_speakers_before_or_back_from_those_after() {
    let rig = book().await;
    rig.seed().await;
    let (ann, tom) = (rig.id("Ann").await, rig.id("Tom").await);
    let lizzy = rig.id("Lizzy").await;
    let run = |texts: &[(&str, &String)]| -> Value {
        json!(
            texts
                .iter()
                .map(|(t, id)| {
                    let (s, p) = key(&rig, t);
                    json!({"segment_index": s, "span_start": p, "character_id": id})
                })
                .collect::<Vec<_>>()
        )
    };

    let middle = suggest(&rig, "Quite alone, I assure you,").await;
    assert_eq!(
        middle["exchange"],
        json!({
            "lines": run(&[
                ("Alone, in this weather?", &ann),
                ("Quite alone, I assure you,", &tom),
                ("I do not believe a word of it,", &ann),
            ]),
            "note": "Counting on from Ann and Tom just before, the open lines go Ann, Tom, Ann."
        })
    );

    let dark = suggest(&rig, "Who is there in the dark?").await;
    assert_eq!(
        dark["exchange"],
        json!({
            "lines": run(&[("Who is there in the dark?", &lizzy), ("A friend, I hope,", &tom)]),
            "note": "Lizzy speaks right after this back-and-forth, so counting back, the open lines go Lizzy, Tom."
        })
    );
}

#[tokio::test]
async fn suggestions_for_no_such_line_or_cast_are_not_found() {
    let rig = book().await;
    rig.admin()
        .get(&rig.url("/lines/9999/0/suggestions"))
        .await
        .assert_status(StatusCode::NOT_FOUND);
    rig.admin()
        .get(&format!(
            "/api/v1/admin/books/{}/cast/lines/0/0/suggestions",
            Uuid::now_v7()
        ))
        .await
        .assert_status(StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn assigning_many_lines_at_once() {
    let rig = book().await;
    rig.seed().await;
    let ann = rig.id("Ann").await;
    let narrator = rig.id("Narrator").await;

    let resp = assign(
        &rig,
        vec![
            item(
                &rig,
                "Alone, in this weather?",
                json!({"character_id": ann}),
            ),
            item(
                &rig,
                "Quite alone, I assure you,",
                json!({"not_speech": true}),
            ),
            item(
                &rig,
                "I do not believe a word of it,",
                json!({"new_name": " Mr Darcy "}),
            ),
            item(
                &rig,
                "Is anybody home tonight?",
                json!({"new_name": "mr darcy"}),
            ),
            item(
                &rig,
                "Who is there in the dark?",
                json!({"character_id": null}),
            ),
            item(&rig, "A friend, I hope,", json!({"new_name": "lizzy"})),
            item(
                &rig,
                "Halt, who goes there?",
                json!({"character_id": narrator}),
            ),
        ],
    )
    .await;
    resp.assert_ok();
    let body: Value = resp.json();
    assert_eq!(body["assigned"], 7);
    let created = body["created"].as_array().unwrap();
    assert_eq!(created.len(), 1, "one new character per name: {body}");
    assert_eq!(created[0]["name"], "Mr Darcy");
    let darcy = created[0]["id"].as_str().unwrap();

    let line = |v: &Value| {
        (
            v["character_id"].clone(),
            v["speaker"].clone(),
            v["not_speech"].clone(),
            v["source"].clone(),
        )
    };
    assert_eq!(
        line(&rig.line("Alone, in this weather?").await),
        (json!(ann), json!("Ann"), json!(false), json!("user"))
    );
    assert_eq!(
        line(&rig.line("Quite alone, I assure you,").await),
        (Value::Null, Value::Null, json!(true), json!("user"))
    );
    for t in ["I do not believe a word of it,", "Is anybody home tonight?"] {
        assert_eq!(
            line(&rig.line(t).await),
            (json!(darcy), json!("Mr Darcy"), json!(false), json!("user"))
        );
    }
    for t in ["Who is there in the dark?", "Halt, who goes there?"] {
        assert_eq!(
            line(&rig.line(t).await),
            (Value::Null, Value::Null, json!(false), json!("user"))
        );
    }
    assert_eq!(
        rig.line("A friend, I hope,").await["character_id"],
        json!(rig.id("Lizzy").await)
    );

    let cast = rig.cast().await;
    assert_eq!(cast["answered"], 7);
    assert_eq!(cast["unresolved"], 0);
    assert_eq!(rig.character("Mr Darcy").await["line_count"], 2);
    assert!(
        !voices(&rig.character("Mr Darcy").await).is_empty(),
        "the new part is seeded a voice"
    );

    let undo = assign(
        &rig,
        vec![item(
            &rig,
            "Alone, in this weather?",
            json!({"reopen": {"speaker": "Tom"}}),
        )],
    )
    .await;
    undo.assert_ok();
    assert_eq!(undo.json::<Value>(), json!({"assigned": 1, "created": []}));
    assert_eq!(
        line(&rig.line("Alone, in this weather?").await),
        (Value::Null, json!("Tom"), json!(false), json!("gemma"))
    );
    assert_eq!(rig.cast().await["unresolved"], 1);
    assert_eq!(
        named(&suggest(&rig, "Alone, in this weather?").await)[0],
        ("Tom".into(), "The first read guessed Tom".into())
    );
}

#[tokio::test]
async fn assigning_rejects_bad_requests_and_applies_nothing_on_a_missing_line() {
    let rig = book().await;
    rig.seed().await;
    let ann = rig.id("Ann").await;
    let alone = "Alone, in this weather?";
    let one = |target: Value| vec![item(&rig, alone, target)];

    for (items, status) in [
        (vec![], StatusCode::BAD_REQUEST),
        (
            one(json!({"character_id": ann, "not_speech": true})),
            StatusCode::BAD_REQUEST,
        ),
        (
            one(json!({"new_name": "X", "reopen": {"speaker": null}})),
            StatusCode::BAD_REQUEST,
        ),
        (one(json!({"new_name": "  "})), StatusCode::BAD_REQUEST),
        (
            vec![item(&rig, alone, json!({})); 501],
            StatusCode::BAD_REQUEST,
        ),
        (
            one(json!({"character_id": Uuid::now_v7()})),
            StatusCode::NOT_FOUND,
        ),
        (
            vec![
                item(&rig, alone, json!({"new_name": "Someone New"})),
                json!({"segment_index": 9999, "span_start": 0, "character_id": ann}),
            ],
            StatusCode::NOT_FOUND,
        ),
    ] {
        assign(&rig, items).await.assert_status(status);
    }
    let line = rig.line(alone).await;
    assert_eq!(line["source"], "gemma", "nothing applied");
    assert!(line["character_id"].is_null());
    let cast = rig.cast().await;
    assert!(
        cast["characters"]
            .as_array()
            .unwrap()
            .iter()
            .all(|c| c["name"] != "Someone New")
    );
    assert_eq!(cast["answered"], 0);
}

#[tokio::test]
async fn duplicates_pair_the_smaller_part_into_the_bigger() {
    let rig = book().await;
    let lizzy = rig.id("Lizzy").await;
    let ann = rig.id("Ann").await;
    let elizabeth = add_character(
        &rig,
        "Elizabeth",
        &[],
        json!({"gender": "female", "role": "The second daughter"}),
        10,
    )
    .await;
    let miss = add_character(&rig, "Miss Bingley", &[], json!({}), 1).await;
    let caroline = add_character(
        &rig,
        "Caroline Bingley",
        &[],
        json!({"gender": "female"}),
        4,
    )
    .await;
    let walk_on = add_character(&rig, "The housekeeper", &[], json!({}), 1).await;
    let reynolds = add_character(
        &rig,
        "Mrs Reynolds",
        &[],
        json!({"role": "Housekeeper at Pemberley"}),
        3,
    )
    .await;
    let smith = add_character(&rig, "Mrs Smith", &["Ann"], json!({}), 2).await;
    let thomas = add_character(&rig, "Thomas", &[], json!({"gender": "male"}), 3).await;
    give_line(&rig, "Alone, in this weather?", thomas).await;

    let list = || async {
        let resp = rig.admin().get(&rig.url("/duplicates")).await;
        resp.assert_ok();
        resp.json::<Value>()["duplicates"]
            .as_array()
            .unwrap()
            .iter()
            .map(|d| {
                (
                    d["from"].as_str().unwrap().to_string(),
                    d["into"].as_str().unwrap().to_string(),
                    d["reason"].as_str().unwrap().to_string(),
                )
            })
            .collect::<HashSet<_>>()
    };
    let s = |u: Uuid| u.to_string();
    let lizzy_pair = (
        lizzy.clone(),
        s(elizabeth),
        "Lizzy is a short form of Elizabeth".to_string(),
    );
    let expected: HashSet<_> = [
        lizzy_pair.clone(),
        (
            s(miss),
            s(caroline),
            "Caroline Bingley is the only Miss Bingley in the cast".to_string(),
        ),
        (
            s(walk_on),
            s(reynolds),
            "Mrs Reynolds's description mentions the housekeeper".to_string(),
        ),
        (
            s(smith),
            ann.clone(),
            "Ann is also one of Mrs Smith's names".to_string(),
        ),
    ]
    .into();
    assert_eq!(list().await, expected, "Tom and Thomas talk to each other");

    let dismiss = |from: String, into: String| {
        let rig = &rig;
        async move {
            rig.admin()
                .post_json(
                    &rig.url("/duplicates/dismiss"),
                    &json!({"from": from, "into": into}),
                )
                .await
        }
    };
    dismiss(lizzy.clone(), s(elizabeth))
        .await
        .assert_status(StatusCode::NO_CONTENT);
    dismiss(s(elizabeth), lizzy.clone())
        .await
        .assert_status(StatusCode::NO_CONTENT);
    let mut left = expected.clone();
    left.remove(&lizzy_pair);
    assert_eq!(list().await, left);
    let stored: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM book_cast_not_same WHERE book_id = $1")
            .bind(rig.book_id)
            .fetch_one(&rig.server.pool)
            .await
            .unwrap();
    assert_eq!(stored, 1, "one pair, whichever way round");

    dismiss(lizzy.clone(), lizzy.clone())
        .await
        .assert_status(StatusCode::BAD_REQUEST);
    dismiss(lizzy.clone(), s(Uuid::now_v7()))
        .await
        .assert_status(StatusCode::NOT_FOUND);
}

async fn pool(rig: &Rig) -> Vec<Value> {
    let resp = rig.admin().get(&rig.url("/pool")).await;
    resp.assert_ok();
    resp.json::<Value>()["voices"].as_array().unwrap().clone()
}

fn bucket<'a>(voices: &'a [Value], key: &str) -> &'a Value {
    voices.iter().find(|v| v["key"] == key).unwrap()
}

#[tokio::test]
async fn the_pool_lists_every_bucket_and_turning_one_off_moves_its_speakers() {
    let rig = book().await;
    rig.seed().await;

    let voices_now = pool(&rig).await;
    assert_eq!(voices_now.len(), 12);
    let female_adult = bucket(&voices_now, "female/adult");
    assert_eq!(female_adult["gender"], "female");
    assert_eq!(female_adult["age"], "adult");
    assert_eq!(female_adult["name"], "Pooled female adult");
    assert!(female_adult["preset_id"].is_string());
    assert_eq!(female_adult["has_clip"], false);
    assert_eq!(female_adult["on"], true);
    assert_eq!(female_adult["speakers"], 1, "Lizzy");
    assert!(
        female_adult["description"]
            .as_str()
            .unwrap()
            .contains("woman")
    );
    let older = bucket(&voices_now, "neutral/older");
    assert!(older["preset_id"].is_null());
    assert_eq!(older["speakers"], 0);

    let resp = rig
        .admin()
        .put_json(&rig.url("/pool"), &json!({"off": ["female/adult"]}))
        .await;
    resp.assert_ok();
    let after = resp.json::<Value>()["voices"].as_array().unwrap().clone();
    assert_eq!(bucket(&after, "female/adult")["on"], false);
    assert_eq!(bucket(&after, "female/adult")["speakers"], 0);
    assert_eq!(bucket(&after, "female/young")["speakers"], 1);
    assert_eq!(
        voices(&rig.character("Lizzy").await)[0]["preset_name"],
        "Pooled female young"
    );
    assert_eq!(pool(&rig).await, after);

    rig.admin()
        .put_json(&rig.url("/pool"), &json!({"off": []}))
        .await
        .assert_ok();
    assert_eq!(
        voices(&rig.character("Lizzy").await)[0]["preset_name"],
        "Pooled female adult",
        "an untouched pooled voice moves back"
    );
}

#[tokio::test]
async fn the_pool_rejects_unknown_buckets_and_turning_all_off() {
    let rig = book().await;
    rig.seed().await;
    let all: Vec<String> = pool(&rig)
        .await
        .iter()
        .map(|v| v["key"].as_str().unwrap().to_string())
        .collect();
    for off in [json!(["female/ancient"]), json!(all)] {
        rig.admin()
            .put_json(&rig.url("/pool"), &json!({"off": off}))
            .await
            .assert_status(StatusCode::BAD_REQUEST);
    }
}

#[tokio::test]
async fn pooling_or_making_generic_many_characters_at_once() {
    let rig = book().await;
    rig.seed().await;
    let tom = rig.id("Tom").await;
    let lizzy = rig.id("Lizzy").await;

    rig.admin()
        .patch_json(
            &rig.url("/characters"),
            &json!({"ids": [tom, lizzy], "pooled": false}),
        )
        .await
        .assert_status(StatusCode::NO_CONTENT);
    for name in ["Tom", "Lizzy"] {
        let c = rig.character(name).await;
        assert_eq!(c["pooled"], false, "{name}");
        assert_eq!(voices(&c)[0]["preset_name"], name, "a voice of their own");
    }

    rig.admin()
        .patch_json(
            &rig.url("/characters"),
            &json!({"ids": [tom], "generic": true}),
        )
        .await
        .assert_status(StatusCode::NO_CONTENT);
    let c = rig.character("Tom").await;
    assert_eq!(c["generic"], true);
    assert!(voices(&c).is_empty());

    let narrator = rig.id("Narrator").await;
    let many: Vec<String> = (0..1001).map(|_| Uuid::now_v7().to_string()).collect();
    for (body, status) in [
        (json!({"ids": [], "pooled": true}), StatusCode::BAD_REQUEST),
        (json!({"ids": [tom]}), StatusCode::BAD_REQUEST),
        (
            json!({"ids": many, "pooled": true}),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({"ids": [tom, narrator], "pooled": true}),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({"ids": [narrator], "generic": true}),
            StatusCode::BAD_REQUEST,
        ),
        (
            json!({"ids": [tom, Uuid::now_v7()], "pooled": true}),
            StatusCode::NOT_FOUND,
        ),
    ] {
        rig.admin()
            .patch_json(&rig.url("/characters"), &body)
            .await
            .assert_status(status);
    }
    assert_eq!(
        rig.character("Tom").await["pooled"],
        false,
        "nothing applied"
    );
}

#[tokio::test]
async fn the_cast_tells_answered_lines_and_each_part_s_first_chapter() {
    let rig = book().await;
    rig.seed().await;
    let cast = rig.cast().await;
    assert_eq!(cast["answered"], 0);
    let first = |name: &str| {
        cast["characters"]
            .as_array()
            .unwrap()
            .iter()
            .find(|c| c["name"] == name)
            .unwrap()["first_chapter"]
            .clone()
    };
    assert_eq!(first("Ann"), 0);
    assert_eq!(first("Lizzy"), 1);
    assert_eq!(first("Narrator"), Value::Null);
}

#[tokio::test]
async fn the_text_of_a_whole_chapter() {
    let rig = book().await;
    let resp = rig.admin().get(&rig.url("/text?chapter=1")).await;
    resp.assert_ok();
    let body: Value = resp.json();
    assert_eq!(body["chapter"], json!({"index": 1, "title": "Two"}));
    let paragraphs = body["paragraphs"].as_array().unwrap();
    assert!(paragraphs.iter().all(|p| p["chapter_index"] == 1));
    let texts: Vec<&str> = paragraphs
        .iter()
        .map(|p| p["text"].as_str().unwrap())
        .collect();
    assert!(
        BOOK[1].1.iter().all(|t| texts.contains(t)),
        "every paragraph of the chapter: {texts:?}"
    );
    assert_eq!(body["lines"].as_array().unwrap().len(), 5);

    let (s, _) = key(&rig, "Alone, in this weather?");
    let ranged = rig
        .admin()
        .get(&rig.url(&format!("/text?from={s}&to={s}")))
        .await;
    ranged.assert_ok();
    assert_eq!(ranged.json::<Value>()["chapter"], Value::Null);

    for (query, status) in [
        ("?chapter=9", StatusCode::NOT_FOUND),
        ("", StatusCode::BAD_REQUEST),
        ("?chapter=1&from=0&to=3", StatusCode::BAD_REQUEST),
        ("?from=0", StatusCode::BAD_REQUEST),
    ] {
        rig.admin()
            .get(&rig.url(&format!("/text{query}")))
            .await
            .assert_status(status);
    }
}

#[tokio::test]
async fn triage_routes_are_for_admins_only() {
    let rig = book().await;
    let viewer = create_user_client(&rig.server, "viewer@example.com", "viewer").await;
    let anon = rig.server.api_client();
    let id = Uuid::now_v7();
    let routes = [
        ("GET", rig.url("/lines/0/0/suggestions"), json!(null)),
        ("POST", rig.url("/lines/assign"), json!({"lines": []})),
        ("GET", rig.url("/duplicates"), json!(null)),
        (
            "POST",
            rig.url("/duplicates/dismiss"),
            json!({"from": id, "into": id}),
        ),
        ("GET", rig.url("/pool"), json!(null)),
        ("PUT", rig.url("/pool"), json!({"off": []})),
        (
            "PATCH",
            rig.url("/characters"),
            json!({"ids": [id], "pooled": true}),
        ),
    ];
    for (client, status) in [
        (&anon, StatusCode::UNAUTHORIZED),
        (&viewer, StatusCode::FORBIDDEN),
    ] {
        for (verb, url, body) in &routes {
            let resp = match *verb {
                "GET" => client.get(url).await,
                "POST" => client.post_json(url, body).await,
                "PUT" => client.put_json(url, body).await,
                _ => client.patch_json(url, body).await,
            };
            resp.assert_status(status);
        }
    }
}
