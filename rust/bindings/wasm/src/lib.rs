use decidekit_client::{SystemOneClient as RustClient, SystemOneConfig};
use decidekit_core::{Interview, ManualProvider, MemoryStore, OptionItem, Question, Suggestion};
use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::fmt::Display;
use std::sync::Arc;
use wasm_bindgen::prelude::*;

fn js_error(error: impl Display) -> JsValue {
    JsValue::from_str(&error.to_string())
}

fn parse<T: DeserializeOwned>(value: &JsValue) -> Result<T, JsValue> {
    let json = js_sys::JSON::stringify(value)?
        .as_string()
        .ok_or_else(|| JsValue::from_str("expected a JSON value"))?;
    serde_json::from_str(&json).map_err(js_error)
}

fn to_js<T: Serialize>(value: &T) -> Result<JsValue, JsValue> {
    let json = serde_json::to_string(value).map_err(js_error)?;
    js_sys::JSON::parse(&json)
}

#[wasm_bindgen]
pub struct WasmInterview {
    inner: Arc<Interview>,
    provider: Arc<ManualProvider>,
}

#[wasm_bindgen]
impl WasmInterview {
    #[wasm_bindgen(constructor)]
    pub fn new(steps: &JsValue) -> Result<WasmInterview, JsValue> {
        let steps = parse(steps)?;
        let (inner, provider) = Interview::manual(steps, Arc::new(MemoryStore::new()));
        Ok(Self {
            inner: Arc::new(inner),
            provider,
        })
    }

    #[wasm_bindgen(js_name = setSuggestion)]
    pub fn set_suggestion(&self, suggestion: &JsValue) -> Result<(), JsValue> {
        let suggestion: Suggestion = parse(suggestion)?;
        self.provider.set(suggestion);
        Ok(())
    }

    pub fn create(&self, intent: &str, metadata: &JsValue) -> Result<JsValue, JsValue> {
        let metadata: Value = parse(metadata)?;
        let response = self.inner.create(intent, metadata).map_err(js_error)?;
        to_js(&response)
    }

    pub fn ask(&self, session_id: &str) -> Result<JsValue, JsValue> {
        let response = self.inner.ask(session_id).map_err(js_error)?;
        to_js(&response)
    }

    #[wasm_bindgen(js_name = askWithOptions)]
    pub fn ask_with_options(
        &self,
        session_id: &str,
        options: &JsValue,
    ) -> Result<JsValue, JsValue> {
        let options: Vec<OptionItem> = parse(options)?;
        let response = self
            .inner
            .ask_with_options(session_id, options)
            .map_err(js_error)?;
        to_js(&response)
    }

    pub fn answer(
        &self,
        session_id: &str,
        option_id: &str,
        options: Option<JsValue>,
    ) -> Result<JsValue, JsValue> {
        let options = match options {
            Some(value) => Some(parse(&value)?),
            None => None,
        };
        let response = self
            .inner
            .answer_with_options(session_id, option_id, options)
            .map_err(js_error)?;
        to_js(&response)
    }

    pub fn back(
        &self,
        session_id: &str,
        target_step_id: &str,
        options: Option<JsValue>,
    ) -> Result<JsValue, JsValue> {
        let options = match options {
            Some(value) => Some(parse(&value)?),
            None => None,
        };
        let response = self
            .inner
            .back_with_options(session_id, target_step_id, options)
            .map_err(js_error)?;
        to_js(&response)
    }

    pub fn complete(&self, session_id: &str, result: Option<JsValue>) -> Result<JsValue, JsValue> {
        let result = match result {
            Some(value) => parse(&value)?,
            None => Value::Null,
        };
        let completion = self
            .inner
            .complete_with(session_id, |_session| Ok(result))
            .map_err(js_error)?;
        to_js(&completion)
    }
}

#[wasm_bindgen]
pub struct WasmSystemOneClient {
    inner: Arc<RustClient>,
}

#[wasm_bindgen]
impl WasmSystemOneClient {
    #[wasm_bindgen(constructor)]
    pub fn new(
        endpoint: &str,
        model: &str,
        token: Option<String>,
        headers: Option<JsValue>,
        timeout_ms: Option<u32>,
    ) -> Result<WasmSystemOneClient, JsValue> {
        let mut config = SystemOneConfig::new(endpoint, model).map_err(js_error)?;
        config.token = token;
        if let Some(headers) = headers {
            config.headers = parse(&headers)?;
        }
        if let Some(timeout_ms) = timeout_ms {
            config.timeout_ms = u64::from(timeout_ms);
        }
        Ok(Self {
            inner: Arc::new(RustClient::new(config)),
        })
    }

    pub async fn capabilities(&self) -> Result<JsValue, JsValue> {
        let capabilities = self.inner.capabilities().await;
        to_js(&capabilities)
    }

    pub async fn decide(&self, state: &JsValue, questions: &JsValue) -> Result<JsValue, JsValue> {
        let state: Value = parse(state)?;
        let questions: BTreeMap<String, Question> = parse(questions)?;
        let response = self
            .inner
            .decide(state, questions)
            .await
            .map_err(js_error)?;
        to_js(&response)
    }
}
