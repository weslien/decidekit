use decidekit_client::{SystemOneClient as RustClient, SystemOneConfig};
use decidekit_core::{Interview, ManualProvider, MemoryStore, OptionItem, Question, Suggestion};
use napi::{Result, Status};
use napi_derive::napi;
use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::fmt::Display;
use std::sync::Arc;

fn js_error(error: impl Display) -> napi::Error {
    napi::Error::new(Status::GenericFailure, error.to_string())
}

fn invalid_error(error: impl Display) -> napi::Error {
    napi::Error::new(Status::InvalidArg, error.to_string())
}

fn parse<T: DeserializeOwned>(json: &str) -> Result<T> {
    serde_json::from_str(json).map_err(invalid_error)
}

fn stringify<T: Serialize>(value: &T) -> Result<String> {
    serde_json::to_string(value).map_err(js_error)
}

#[napi]
pub struct NodeInterview {
    inner: Arc<Interview>,
    provider: Arc<ManualProvider>,
}

#[napi]
impl NodeInterview {
    #[napi(constructor)]
    pub fn new(steps_json: String) -> Result<Self> {
        let steps = parse(&steps_json)?;
        let (inner, provider) = Interview::manual(steps, Arc::new(MemoryStore::new()));
        Ok(Self {
            inner: Arc::new(inner),
            provider,
        })
    }

    #[napi]
    pub fn set_suggestion(&self, suggestion_json: String) -> Result<()> {
        let suggestion: Suggestion = parse(&suggestion_json)?;
        self.provider.set(suggestion);
        Ok(())
    }

    #[napi]
    pub fn create(&self, intent: String, metadata_json: Option<String>) -> Result<String> {
        let metadata = match metadata_json {
            Some(json) => parse(&json)?,
            None => Value::Null,
        };
        let response = self.inner.create(&intent, metadata).map_err(js_error)?;
        stringify(&response)
    }

    #[napi]
    pub fn ask(&self, session_id: String) -> Result<String> {
        let response = self.inner.ask(&session_id).map_err(js_error)?;
        stringify(&response)
    }

    #[napi]
    pub fn ask_with_options(&self, session_id: String, options_json: String) -> Result<String> {
        let options: Vec<OptionItem> = parse(&options_json)?;
        let response = self
            .inner
            .ask_with_options(&session_id, options)
            .map_err(js_error)?;
        stringify(&response)
    }

    #[napi]
    pub fn answer(
        &self,
        session_id: String,
        option_id: String,
        options_json: Option<String>,
    ) -> Result<String> {
        let options = match options_json {
            Some(json) => Some(parse(&json)?),
            None => None,
        };
        let response = self
            .inner
            .answer_with_options(&session_id, &option_id, options)
            .map_err(js_error)?;
        stringify(&response)
    }

    #[napi]
    pub fn back(
        &self,
        session_id: String,
        target_step_id: String,
        options_json: Option<String>,
    ) -> Result<String> {
        let options = match options_json {
            Some(json) => Some(parse(&json)?),
            None => None,
        };
        let response = self
            .inner
            .back_with_options(&session_id, &target_step_id, options)
            .map_err(js_error)?;
        stringify(&response)
    }

    #[napi]
    pub fn complete(&self, session_id: String, result_json: Option<String>) -> Result<String> {
        let result = match result_json {
            Some(json) => parse(&json)?,
            None => Value::Null,
        };
        let completion = self
            .inner
            .complete_with(&session_id, |_session| Ok(result))
            .map_err(js_error)?;
        stringify(&completion)
    }
}

#[napi]
pub struct SystemOneClient {
    inner: Arc<RustClient>,
}

#[napi]
impl SystemOneClient {
    #[napi(constructor)]
    pub fn new(
        endpoint: String,
        model: String,
        token: Option<String>,
        headers: Option<HashMap<String, String>>,
        timeout_ms: Option<u32>,
    ) -> Result<Self> {
        let mut config = SystemOneConfig::new(endpoint, model).map_err(js_error)?;
        config.token = token;
        config.headers = headers.unwrap_or_default().into_iter().collect();
        if let Some(timeout_ms) = timeout_ms {
            config.timeout_ms = u64::from(timeout_ms);
        }
        Ok(Self {
            inner: Arc::new(RustClient::new(config)),
        })
    }

    #[napi]
    pub async fn capabilities(&self) -> Result<Value> {
        let capabilities = self.inner.capabilities().await;
        serde_json::to_value(capabilities).map_err(js_error)
    }

    #[napi]
    pub async fn decide(&self, state: Value, questions: Value) -> Result<Value> {
        let questions: BTreeMap<String, Question> =
            serde_json::from_value(questions).map_err(invalid_error)?;
        let response = self
            .inner
            .decide(state, questions)
            .await
            .map_err(js_error)?;
        serde_json::to_value(response).map_err(js_error)
    }
}
