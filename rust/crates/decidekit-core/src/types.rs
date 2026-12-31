use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fmt;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum QuestionType {
    Choice,
    Noul,
    Score,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OptionItem {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub metadata: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Criteria {
    Map(BTreeMap<String, String>),
    List(Vec<String>),
}

impl Default for Criteria {
    fn default() -> Self {
        Self::Map(BTreeMap::new())
    }
}

impl Criteria {
    pub fn contains_key(&self, key: &str) -> bool {
        match self {
            Self::Map(criteria) => criteria.contains_key(key),
            Self::List(criteria) => criteria.iter().any(|option| option == key),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Question {
    #[serde(rename = "type")]
    pub kind: QuestionType,
    #[serde(default)]
    pub instructions: String,
    #[serde(default)]
    pub criteria: Criteria,
    #[serde(default)]
    pub options: Vec<String>,
    #[serde(default)]
    pub true_id: Option<String>,
    #[serde(default)]
    pub false_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Step {
    pub id: String,
    #[serde(default)]
    pub title: String,
    pub question: Question,
    #[serde(default)]
    pub options: Vec<OptionItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Suggestion {
    pub source: String,
    pub model: String,
    pub option_id: String,
    #[serde(default)]
    pub probabilities: BTreeMap<String, f64>,
    #[serde(default)]
    pub confidence: Option<f64>,
    #[serde(default)]
    pub request_id: Option<String>,
    #[serde(default)]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SessionStatus {
    Active,
    Review,
    Completed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Event {
    pub step: String,
    #[serde(default)]
    pub suggestion: Option<Suggestion>,
    #[serde(default)]
    pub selected_option: Option<String>,
    pub actor: String,
    pub created_at_ms: u128,
    #[serde(default)]
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Session {
    pub id: String,
    #[serde(default)]
    pub intent: String,
    #[serde(default)]
    pub metadata: Value,
    pub step_index: usize,
    #[serde(default)]
    pub answers: BTreeMap<String, String>,
    #[serde(default)]
    pub events: Vec<Event>,
    pub status: SessionStatus,
    #[serde(default)]
    pub result: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuestionView {
    pub step: String,
    pub title: String,
    #[serde(rename = "type")]
    pub kind: QuestionType,
    pub instructions: String,
    pub options: Vec<OptionItem>,
    pub suggestion: Suggestion,
    pub progress: usize,
    pub total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InterviewResponse {
    pub session: Session,
    #[serde(default)]
    pub question: Option<QuestionView>,
    pub review: bool,
}

#[derive(Debug, Clone)]
pub struct CoreError {
    pub status: u16,
    pub message: String,
}

impl CoreError {
    pub fn new(status: u16, message: impl Into<String>) -> Self {
        Self {
            status,
            message: message.into(),
        }
    }
}

impl fmt::Display for CoreError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "HTTP {}: {}", self.status, self.message)
    }
}

impl std::error::Error for CoreError {}

pub type CoreResult<T> = Result<T, CoreError>;
