//! Async, endpoint-agnostic SystemOne client and response normalization.

use decidekit_core::{CoreError, CoreResult, Question, QuestionType, Suggestion};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemOneConfig {
    pub endpoint: String,
    pub model: String,
    #[serde(default)]
    pub headers: BTreeMap<String, String>,
    #[serde(default, skip_serializing)]
    pub token: Option<String>,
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
            token: None,
            timeout_ms: default_timeout(),
        })
    }

    pub fn with_token(mut self, token: impl Into<String>) -> Self {
        self.token = Some(token.into());
        self
    }

    pub fn with_header(mut self, name: impl Into<String>, value: impl Into<String>) -> Self {
        self.headers.insert(name.into(), value.into());
        self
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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Answer {
    #[serde(rename = "type")]
    pub kind: QuestionType,
    pub suggestion: Suggestion,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecisionResponse {
    pub model: String,
    #[serde(default)]
    pub provider: Option<String>,
    #[serde(default)]
    pub request_id: Option<String>,
    pub answers: BTreeMap<String, Answer>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Capabilities {
    pub available: bool,
    pub model: String,
    pub capabilities: Vec<String>,
    #[serde(default)]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RawAnswer {
    #[serde(rename = "type")]
    kind: QuestionType,
    #[serde(default)]
    choice: Option<String>,
    #[serde(default)]
    noul: Option<f64>,
    #[serde(default)]
    score: Option<f64>,
    #[serde(default)]
    probabilities: BTreeMap<String, f64>,
    #[serde(default)]
    confidence: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct RawResponse {
    #[serde(default)]
    model: Option<String>,
    #[serde(default)]
    provider: Option<String>,
    #[serde(default)]
    id: Option<String>,
    answers: BTreeMap<String, RawAnswer>,
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
enum ModelCatalog {
    Data { data: Vec<ModelInfo> },
    Models { models: Vec<ModelInfo> },
    List(Vec<ModelInfo>),
}

#[derive(Debug, Deserialize)]
struct ModelInfo {
    id: String,
    #[serde(default)]
    capabilities: Vec<String>,
}

#[derive(Clone)]
pub struct SystemOneClient {
    config: SystemOneConfig,
}

impl SystemOneClient {
    pub fn new(config: SystemOneConfig) -> Self {
        Self { config }
    }

    pub fn from_endpoint(
        endpoint: impl Into<String>,
        model: impl Into<String>,
    ) -> CoreResult<Self> {
        Ok(Self::new(SystemOneConfig::new(endpoint, model)?))
    }

    pub fn config(&self) -> &SystemOneConfig {
        &self.config
    }

    pub async fn capabilities(&self) -> Capabilities {
        match http_json(&self.config, &self.config.models_endpoint(), None).await {
            Ok(value) => match serde_json::from_value::<ModelCatalog>(value) {
                Ok(catalog) => {
                    let models = match catalog {
                        ModelCatalog::Data { data } => data,
                        ModelCatalog::Models { models } => models,
                        ModelCatalog::List(models) => models,
                    };
                    let found = models
                        .into_iter()
                        .find(|model| model.id == self.config.model);
                    let capabilities = found
                        .as_ref()
                        .map(|model| model.capabilities.clone())
                        .unwrap_or_default();
                    let available = found.is_some()
                        && capabilities
                            .iter()
                            .any(|name| matches!(name.as_str(), "decisions" | "systemone" | "jev"));
                    Capabilities {
                        available,
                        model: self.config.model.clone(),
                        capabilities,
                        reason: if available {
                            None
                        } else {
                            Some("model does not advertise decisions, systemone, or jev".into())
                        },
                    }
                }
                Err(error) => Capabilities {
                    available: false,
                    model: self.config.model.clone(),
                    capabilities: vec![],
                    reason: Some(error.to_string()),
                },
            },
            Err(error) => Capabilities {
                available: false,
                model: self.config.model.clone(),
                capabilities: vec![],
                reason: Some(error.to_string()),
            },
        }
    }

    pub async fn decide(
        &self,
        state: Value,
        questions: BTreeMap<String, Question>,
    ) -> CoreResult<DecisionResponse> {
        let mut wire = BTreeMap::new();
        for (id, question) in &questions {
            wire.insert(id.clone(), wire_question(question)?);
        }
        let payload =
            serde_json::json!({"model": self.config.model, "state": state, "questions": wire});
        let value = http_json(&self.config, &self.config.endpoint, Some(payload)).await?;
        let raw: RawResponse = serde_json::from_value(value)
            .map_err(|error| CoreError::new(502, error.to_string()))?;
        let model = raw.model.unwrap_or_else(|| self.config.model.clone());
        let mut answers = BTreeMap::new();
        for (id, answer) in raw.answers {
            let question = questions.get(&id).ok_or_else(|| {
                CoreError::new(502, format!("response contained unknown question {id}"))
            })?;
            answers.insert(
                id,
                normalize_answer(question, &answer, &model, raw.id.clone())?,
            );
        }
        if answers.len() != questions.len() {
            return Err(CoreError::new(
                502,
                "response did not answer every question",
            ));
        }
        Ok(DecisionResponse {
            model,
            provider: raw.provider,
            request_id: raw.id,
            answers,
        })
    }
}

pub fn wire_question(question: &Question) -> CoreResult<Value> {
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

pub fn normalize_answer(
    question: &Question,
    raw: &RawAnswer,
    model: &str,
    request_id: Option<String>,
) -> CoreResult<Answer> {
    if raw.kind != question.kind {
        return Err(CoreError::new(
            502,
            "response question type did not match request",
        ));
    }
    validate_probabilities(&raw.probabilities)?;
    let (option_id, probabilities) = match question.kind {
        QuestionType::Choice => {
            let choice = raw
                .choice
                .clone()
                .ok_or_else(|| CoreError::new(502, "choice answer is missing choice"))?;
            if !question.criteria.contains_key(&choice) {
                return Err(CoreError::new(502, format!("invalid choice {choice}")));
            }
            if raw
                .probabilities
                .keys()
                .any(|option| !question.criteria.contains_key(option))
            {
                return Err(CoreError::new(
                    502,
                    "choice probabilities contain an unknown option",
                ));
            }
            (choice, raw.probabilities.clone())
        }
        QuestionType::Noul => {
            let value = raw
                .noul
                .ok_or_else(|| CoreError::new(502, "noul answer is missing noul"))?;
            if !value.is_finite() || !(0.0..=1.0).contains(&value) {
                return Err(CoreError::new(502, "noul must be between zero and one"));
            }
            let true_id = question.true_id.clone().unwrap_or_else(|| "true".into());
            let false_id = question.false_id.clone().unwrap_or_else(|| "false".into());
            let option_id = if value >= 0.5 {
                true_id.clone()
            } else {
                false_id.clone()
            };
            (
                option_id,
                BTreeMap::from([(true_id, value), (false_id, 1.0 - value)]),
            )
        }
        QuestionType::Score => {
            let value = raw
                .score
                .ok_or_else(|| CoreError::new(502, "score answer is missing score"))?;
            if question.options.is_empty() || !value.is_finite() {
                return Err(CoreError::new(502, "invalid score answer"));
            }
            let index =
                (value.round() as isize).clamp(0, question.options.len() as isize - 1) as usize;
            let option_id = question.options[index].clone();
            let mut probabilities = BTreeMap::new();
            for (key, probability) in &raw.probabilities {
                let index = key
                    .parse::<usize>()
                    .map_err(|_| CoreError::new(502, "invalid score probability index"))?;
                let option = question.options.get(index).ok_or_else(|| {
                    CoreError::new(502, "score probability index is out of range")
                })?;
                probabilities.insert(option.clone(), *probability);
            }
            (option_id, probabilities)
        }
    };
    if let Some(confidence) = raw.confidence {
        if !confidence.is_finite() || !(0.0..=1.0).contains(&confidence) {
            return Err(CoreError::new(
                502,
                "confidence must be between zero and one",
            ));
        }
    }
    Ok(Answer {
        kind: question.kind.clone(),
        suggestion: Suggestion {
            source: "systemone".into(),
            model: model.to_string(),
            option_id,
            probabilities,
            confidence: raw.confidence,
            request_id,
            reason: None,
        },
    })
}

fn validate_probabilities(probabilities: &BTreeMap<String, f64>) -> CoreResult<()> {
    for probability in probabilities.values() {
        if !probability.is_finite() || !(0.0..=1.0).contains(probability) {
            return Err(CoreError::new(
                502,
                "probability must be between zero and one",
            ));
        }
    }
    Ok(())
}

#[cfg(not(target_arch = "wasm32"))]
async fn http_json(
    config: &SystemOneConfig,
    url: &str,
    payload: Option<Value>,
) -> CoreResult<Value> {
    let client = reqwest::Client::builder()
        .timeout(config.timeout())
        .build()
        .map_err(|error| CoreError::new(500, error.to_string()))?;
    let mut request = match &payload {
        Some(body) => client.post(url).json(body),
        None => client.get(url),
    };
    request = request.header(reqwest::header::ACCEPT, "application/json");
    if payload.is_some() {
        request = request.header(reqwest::header::CONTENT_TYPE, "application/json");
    }
    if let Some(token) = &config.token {
        request = request.bearer_auth(token);
    }
    for (name, value) in &config.headers {
        request = request.header(name, value);
    }
    let response = request
        .send()
        .await
        .map_err(|error| CoreError::new(503, error.to_string()))?;
    let status = response.status();
    let body = response
        .text()
        .await
        .map_err(|error| CoreError::new(502, error.to_string()))?;
    if !status.is_success() {
        return Err(CoreError::new(
            status.as_u16(),
            body.chars().take(500).collect::<String>(),
        ));
    }
    serde_json::from_str(&body).map_err(|error| CoreError::new(502, error.to_string()))
}

#[cfg(target_arch = "wasm32")]
async fn http_json(
    config: &SystemOneConfig,
    url: &str,
    payload: Option<Value>,
) -> CoreResult<Value> {
    use gloo_net::http::Request;

    let builder = match &payload {
        Some(_) => Request::post(url),
        None => Request::get(url),
    };
    let builder = builder.header("Accept", "application/json");
    let builder = if payload.is_some() {
        builder.header("Content-Type", "application/json")
    } else {
        builder
    };
    let builder = if let Some(token) = &config.token {
        builder.header("Authorization", &format!("Bearer {token}"))
    } else {
        builder
    };
    let builder = config
        .headers
        .iter()
        .fold(builder, |request, (name, value)| {
            request.header(name, value)
        });
    let request = match &payload {
        Some(body) => builder
            .json(body)
            .map_err(|error| CoreError::new(400, error.to_string()))?,
        None => builder
            .build()
            .map_err(|error| CoreError::new(400, error.to_string()))?,
    };
    let response = request
        .send()
        .await
        .map_err(|error| CoreError::new(503, error.to_string()))?;
    let status = response.status();
    let body = response
        .text()
        .await
        .map_err(|error| CoreError::new(502, error.to_string()))?;
    if !(200..300).contains(&status) {
        return Err(CoreError::new(
            status,
            body.chars().take(500).collect::<String>(),
        ));
    }
    serde_json::from_str(&body).map_err(|error| CoreError::new(502, error.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use decidekit_core::Criteria;

    fn question(kind: QuestionType) -> Question {
        Question {
            kind,
            instructions: "Choose".into(),
            criteria: Criteria::Map(BTreeMap::from([
                ("a".into(), "A".into()),
                ("b".into(), "B".into()),
            ])),
            options: vec!["100".into(), "500".into()],
            true_id: Some("auto".into()),
            false_id: Some("pinned".into()),
        }
    }

    fn raw(kind: QuestionType) -> RawAnswer {
        let probabilities = match kind {
            QuestionType::Choice => BTreeMap::from([("a".into(), 0.25), ("b".into(), 0.75)]),
            QuestionType::Noul => BTreeMap::new(),
            QuestionType::Score => BTreeMap::from([("0".into(), 0.25), ("1".into(), 0.75)]),
        };
        RawAnswer {
            kind,
            choice: Some("b".into()),
            noul: Some(0.8),
            score: Some(1.0),
            probabilities,
            confidence: Some(0.75),
        }
    }

    #[test]
    fn normalizes_all_answer_types() {
        let choice = normalize_answer(
            &question(QuestionType::Choice),
            &raw(QuestionType::Choice),
            "model",
            None,
        )
        .unwrap();
        assert_eq!(choice.suggestion.option_id, "b");
        let noul = normalize_answer(
            &question(QuestionType::Noul),
            &raw(QuestionType::Noul),
            "model",
            None,
        )
        .unwrap();
        assert_eq!(noul.suggestion.option_id, "auto");
        assert_eq!(noul.suggestion.probabilities["pinned"], 0.19999999999999996);
        let score = normalize_answer(
            &question(QuestionType::Score),
            &raw(QuestionType::Score),
            "model",
            None,
        )
        .unwrap();
        assert_eq!(score.suggestion.option_id, "500");
    }

    #[test]
    fn wire_removes_local_only_fields() {
        let score = wire_question(&question(QuestionType::Score)).unwrap();
        assert!(score.get("options").is_none());
        let noul = wire_question(&question(QuestionType::Noul)).unwrap();
        assert!(noul.get("true_id").is_none() && noul.get("false_id").is_none());
    }

    #[test]
    fn invalid_choice_is_rejected() {
        let mut answer = raw(QuestionType::Choice);
        answer.choice = Some("unknown".into());
        let error =
            normalize_answer(&question(QuestionType::Choice), &answer, "model", None).unwrap_err();
        assert_eq!(error.status, 502);
    }
}
