//! RSA request signing for Amazon APIs.

use crate::error::Result;
use crate::models::DeviceInfo;
use base64::Engine;
use chrono::Utc;
use rsa::pkcs1::DecodeRsaPrivateKey;
use rsa::{Pkcs1v15Sign, PrivateKey};
use sha2::{Digest, Sha256};

/// Request signer for Amazon STK API.
///
/// Generates the `X-ADP-Authentication-Token` and `X-ADP-Request-Digest` headers
/// required for authenticated API requests.
#[derive(Debug, Clone)]
pub struct Signer {
    /// RSA private key for signing.
    private_key: PrivateKey,

    /// ADP token for authentication header.
    pub adp_token: String,
}

impl Signer {
    /// Create a signer from device info.
    pub fn from_device_info(device_info: &DeviceInfo) -> Result<Self> {
        let private_key = PrivateKey::from_pkcs1_pem(&device_info.device_private_key)?;
        Ok(Self {
            private_key,
            adp_token: device_info.adp_token.clone(),
        })
    }

    /// Compute the X-ADP-Request-Digest header value.
    ///
    /// The format is: `{base64_signature}:{timestamp}`
    pub fn digest_header_for_request(
        &self,
        method: &str,
        path: &str,
        body: &str,
    ) -> Result<String> {
        let timestamp = get_signing_date();
        self.digest_header_with_date(method, path, body, &timestamp)
    }

    /// Compute digest header with a specific timestamp (for testing).
    pub fn digest_header_with_date(
        &self,
        method: &str,
        path: &str,
        body: &str,
        timestamp: &str,
    ) -> Result<String> {
        // Build signature data: method\npath\ntimestamp\nbody\nadp_token
        let sig_data = format!(
            "{}\n{}\n{}\n{}\n{}",
            method, path, timestamp, body, self.adp_token
        );

        // Amazon expects the bare hash in the PKCS#1 v1.5 padding, without the usual DigestInfo prefix.
        let signature = self.private_key.sign(
            Pkcs1v15Sign::new_unprefixed(),
            &Sha256::digest(sig_data.as_bytes()),
        )?;
        let encoded = base64::engine::general_purpose::STANDARD.encode(signature);

        Ok(format!("{}:{}", encoded, timestamp))
    }
}

/// Get current UTC timestamp in ISO 8601 format for signing.
fn get_signing_date() -> String {
    Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_signing_date_format() {
        let date = get_signing_date();
        // Should match format like "2021-10-09T05:02:38Z"
        assert!(date.ends_with('Z'));
        assert_eq!(date.len(), 20);
    }

    #[test]
    fn request_digest_is_an_unprefixed_pkcs1_signature() {
        let signer = Signer::from_device_info(&DeviceInfo {
            device_private_key: include_str!("../testdata/signer_test_key.pem").to_string(),
            adp_token: "adp".to_string(),
            device_type: String::new(),
            given_name: String::new(),
            name: String::new(),
            account_pool: String::new(),
            user_directed_id: String::new(),
            user_device_name: String::new(),
            home_region: None,
        })
        .unwrap();

        let header = signer
            .digest_header_with_date(
                "POST",
                "/SendToKindle",
                r#"{"a":1}"#,
                "2026-01-02T03:04:05Z",
            )
            .unwrap();

        assert_eq!(
            header,
            "KSpDMjV8uVQgurU21/QGFwxPiKfgO+Xh82dET3C0GIaZIlgfXCciFBD+weStEj3PM2yd23gN+MPMQZL7yU+K91ZXCS81syCZQmNu1affQ2jymTpIUeCZCnUSBWc3j2UgVut+gtVrHXmHKh9BtWuqbzaAoyvb9Tp2/ocNgXM4LfrdGh1Di94JXAewLCHFjcD0rKd/KrsXby4yHk0jmZtgLODHB2KJVvAH0SmsnO7BcT1yESYYS7VXZ26s2czvDG6n7RdFQZAUHcX7LysgDHBzWVUSLXAE7VamTT4CxjYZmmF40pZmErtzVLGiZ9MUen0UhZEtO6DGczud+YeHYOJs4g==:2026-01-02T03:04:05Z"
        );
    }
}
