use crate::common::*;
use api::admin_bootstrap::{Bootstrapped, bootstrap_admin};

async fn empty_users(server: &TestServer) {
    sqlx::query("DELETE FROM users")
        .execute(&server.pool)
        .await
        .expect("clear users");
}

async fn login_status(server: &TestServer, email: &str, password: &str) -> reqwest::StatusCode {
    TestClient::new(&server.api_url)
        .post_json(
            "/api/v1/admin/login",
            &serde_json::json!({ "email": email, "password": password }),
        )
        .await
        .status
}

#[tokio::test]
async fn chosen_password_signs_in() {
    let server = TestServer::start_api_only().await;
    empty_users(&server).await;

    let out = bootstrap_admin(&server.pool, "owner@home.lan", Some("correct horse"))
        .await
        .unwrap();

    assert!(matches!(out, Bootstrapped::Created));
    assert!(
        login_status(&server, "owner@home.lan", "correct horse")
            .await
            .is_success()
    );
}

#[tokio::test]
async fn blank_password_generates_one_that_signs_in() {
    let server = TestServer::start_api_only().await;
    empty_users(&server).await;

    let Bootstrapped::CreatedWithGenerated(password) =
        bootstrap_admin(&server.pool, "owner@home.lan", Some("  "))
            .await
            .unwrap()
    else {
        panic!("expected a generated password");
    };

    assert_eq!(password.len(), 24);
    assert!(
        login_status(&server, "owner@home.lan", &password)
            .await
            .is_success()
    );
}

#[tokio::test]
async fn existing_users_are_left_alone() {
    let server = TestServer::start_api_only().await;

    let out = bootstrap_admin(&server.pool, "owner@home.lan", Some("correct horse"))
        .await
        .unwrap();

    assert!(matches!(out, Bootstrapped::AlreadySetUp));
    assert!(
        !login_status(&server, "owner@home.lan", "correct horse")
            .await
            .is_success()
    );
    assert!(
        login_status(&server, "admin@test.local", "testadmin123")
            .await
            .is_success()
    );
}
