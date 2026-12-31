//! Endpoint configuration and wire-shape helpers.
//! HTTP transport is intentionally left for the next milestone.

use decidekit_core::{CoreError, CoreResult, Question, QuestionType};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemOneConfig {
    pub endpoint: String,
    pub model: String,
    #[serde(default)]
    pub headers: BTreeMap<String, String>,
    #[serde(default = "default_timeout")]
    pub timeout_ms: u64,
}

fn default_timeout() -> u64 {
    20_000
}

impl SystemOneConfig {
    pub fn new(endpoint: impl Into<String>, model: impl Into<String>) -> CoreResult<Self> {
        let endpoint = endpoint.into();
        let model = model.into();
        if endpoint.is_empty() || model.is_empty() {
            return Err(CoreError::new(400, "endpoint and model are required"));
        }
        if !endpoint.starts_with("https://") && !endpoint.starts_with("http://") {
            return Err(CoreError::new(400, "endpoint must use HTTP or HTTPS"));
        }
        Ok(Self {
            endpoint,
            model,
            headers: BTreeMap::new(),
            timeout_ms: default_timeout(),
        })
    }

    pub fn timeout(&self) -> Duration {
        Duration::from_millis(self.timeout_ms)
    }

    pub fn models_endpoint(&self) -> String {
        format!(
            "{}/v1/models",
            self.endpoint
                .split("/v1/")
                .next()
                .unwrap_or(&self.endpoint)
                .trim_end_matches('/')
        )
    }
}

pub fn wire_question(question: &Question) -> CoreResult<serde_json::Value> {
    let mut value =
        serde_json::to_value(question).map_err(|error| CoreError::new(500, error.to_string()))?;
    let object = value
        .as_object_mut()
        .ok_or_else(|| CoreError::new(500, "question must be an object"))?;
    match question.kind {
        QuestionType::Score => {
            object.remove("options");
        }
        QuestionType::Noul => {
            object.remove("true_id");
            object.remove("false_id");
        }
        QuestionType::Choice => {}
    }
    Ok(value)
}
