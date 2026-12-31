use serde_json::Value;
use sqlx::PgPool;

use super::Result;

pub struct HomeRow {
    pub id: String,
    pub hidden: bool,
    pub title: Option<String>,
    pub list: Option<String>,
    pub params: Option<Value>,
}

pub async fn list(pool: &PgPool) -> Result<Vec<HomeRow>> {
    Ok(sqlx::query_as!(
        HomeRow,
        "SELECT id, hidden, title, list, params FROM home_rows ORDER BY position"
    )
    .fetch_all(pool)
    .await?)
}

pub async fn replace(pool: &PgPool, rows: &[HomeRow]) -> Result<()> {
    let mut tx = pool.begin().await?;
    sqlx::query!("DELETE FROM home_rows")
        .execute(&mut *tx)
        .await?;
    for (position, row) in rows.iter().enumerate() {
        sqlx::query!(
            "INSERT INTO home_rows (id, position, hidden, title, list, params)
             VALUES ($1, $2, $3, $4, $5, $6)",
            row.id,
            position as i32,
            row.hidden,
            row.title,
            row.list,
            row.params,
        )
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}
