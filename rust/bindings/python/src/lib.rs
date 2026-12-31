use decidekit_client::{
    Capabilities, DecisionResponse, SystemOneClient as RustClient, SystemOneConfig,
};
use decidekit_core::{
    CoreError, CoreResult, DecisionContext, DecisionProvider, Interview, MemoryStore, OptionItem,
    Session, Step, Suggestion,
};
use pyo3::exceptions::PyRuntimeError;
use pyo3::prelude::*;
use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::fmt::Display;
use std::sync::Arc;
use tokio::runtime::Runtime;

fn py_error(error: impl Display) -> PyErr {
    PyRuntimeError::new_err(error.to_string())
}

fn core_error(error: CoreError) -> PyErr {
    PyRuntimeError::new_err(error.to_string())
}

fn provider_error(error: PyErr) -> CoreError {
    CoreError::new(500, error.to_string())
}

fn to_py<T>(py: Python<'_>, value: &T) -> PyResult<Py<PyAny>>
where
    T: Serialize + ?Sized,
{
    let json = serde_json::to_string(value).map_err(py_error)?;
    Ok(py.import("json")?.call_method1("loads", (json,))?.unbind())
}

fn from_py<T>(py: Python<'_>, value: &Bound<'_, PyAny>) -> PyResult<T>
where
    T: DeserializeOwned,
{
    let json = py
        .import("json")?
        .call_method1("dumps", (value,))?
        .extract::<String>()?;
    serde_json::from_str(&json).map_err(py_error)
}

struct PythonProvider {
    callback: Py<PyAny>,
}

impl DecisionProvider for PythonProvider {
    fn suggest(&self, context: DecisionContext<'_>) -> CoreResult<Suggestion> {
        Python::with_gil(|py| {
            let context_value = to_py(py, &context).map_err(provider_error)?;
            let step_value = to_py(py, context.step).map_err(provider_error)?;
            let options_value = to_py(py, context.options).map_err(provider_error)?;
            let result = self
                .callback
                .call1(py, (context_value, step_value, options_value))
                .map_err(provider_error)?;
            from_py(py, result.bind(py)).map_err(provider_error)
        })
    }
}

#[pyclass(name = "RustInterview", module = "decidekit_rust")]
struct RustInterview {
    inner: Arc<Interview>,
}

#[pymethods]
impl RustInterview {
    #[new]
    #[pyo3(signature = (steps, provider=None, allow_rules=false))]
    fn new(
        steps: &Bound<'_, PyAny>,
        provider: Option<Py<PyAny>>,
        allow_rules: bool,
    ) -> PyResult<Self> {
        Python::with_gil(|py| {
            let steps: Vec<Step> = from_py(py, steps)?;
            let inner = match provider {
                Some(callback) => {
                    Interview::new(steps, PythonProvider { callback }, MemoryStore::new())
                }
                None => Interview::rules(steps, MemoryStore::new(), allow_rules),
            };
            Ok(Self {
                inner: Arc::new(inner),
            })
        })
    }

    #[pyo3(signature = (intent, metadata=None))]
    fn create(
        &self,
        py: Python<'_>,
        intent: &str,
        metadata: Option<&Bound<'_, PyAny>>,
    ) -> PyResult<Py<PyAny>> {
        let metadata = match metadata {
            Some(value) => from_py(py, value)?,
            None => Value::Null,
        };
        let response = self.inner.create(intent, metadata).map_err(core_error)?;
        to_py(py, &response)
    }

    fn ask(&self, py: Python<'_>, session_id: &str) -> PyResult<Py<PyAny>> {
        let response = self.inner.ask(session_id).map_err(core_error)?;
        to_py(py, &response)
    }

    #[pyo3(signature = (session_id, options=None))]
    fn ask_with_options(
        &self,
        py: Python<'_>,
        session_id: &str,
        options: Option<&Bound<'_, PyAny>>,
    ) -> PyResult<Py<PyAny>> {
        let options: Option<Vec<OptionItem>> = match options {
            Some(value) => Some(from_py(py, value)?),
            None => None,
        };
        let response = match options {
            Some(options) => self.inner.ask_with_options(session_id, options),
            None => self.inner.ask(session_id),
        }
        .map_err(core_error)?;
        to_py(py, &response)
    }

    #[pyo3(signature = (session_id, option_id, options=None))]
    fn answer(
        &self,
        py: Python<'_>,
        session_id: &str,
        option_id: &str,
        options: Option<&Bound<'_, PyAny>>,
    ) -> PyResult<Py<PyAny>> {
        let options: Option<Vec<OptionItem>> = match options {
            Some(value) => Some(from_py(py, value)?),
            None => None,
        };
        let response = self
            .inner
            .answer_with_options(session_id, option_id, options)
            .map_err(core_error)?;
        to_py(py, &response)
    }

    #[pyo3(signature = (session_id, target_step_id, options=None))]
    fn back(
        &self,
        py: Python<'_>,
        session_id: &str,
        target_step_id: &str,
        options: Option<&Bound<'_, PyAny>>,
    ) -> PyResult<Py<PyAny>> {
        let options: Option<Vec<OptionItem>> = match options {
            Some(value) => Some(from_py(py, value)?),
            None => None,
        };
        let response = self
            .inner
            .back_with_options(session_id, target_step_id, options)
            .map_err(core_error)?;
        to_py(py, &response)
    }

    #[pyo3(signature = (session_id, callback=None))]
    fn complete(
        &self,
        py: Python<'_>,
        session_id: &str,
        callback: Option<Py<PyAny>>,
    ) -> PyResult<Py<PyAny>> {
        let completion = match callback {
            Some(callback) => self
                .inner
                .complete_with(session_id, |session: &Session| {
                    Python::with_gil(|py| {
                        let session_value = to_py(py, session).map_err(provider_error)?;
                        let result = callback
                            .call1(py, (session_value,))
                            .map_err(provider_error)?;
                        from_py(py, result.bind(py)).map_err(provider_error)
                    })
                })
                .map_err(core_error)?,
            None => self.inner.complete(session_id).map_err(core_error)?,
        };
        to_py(py, &completion)
    }
}

#[pyclass(name = "RustSystemOneClient", module = "decidekit_rust")]
struct RustSystemOneClient {
    inner: Arc<RustClient>,
    runtime: Arc<Runtime>,
}

#[pymethods]
impl RustSystemOneClient {
    #[new]
    #[pyo3(signature = (endpoint, model, token=None, headers=None, timeout_ms=20000))]
    fn new(
        endpoint: &str,
        model: &str,
        token: Option<String>,
        headers: Option<&Bound<'_, PyAny>>,
        timeout_ms: u64,
    ) -> PyResult<Self> {
        Python::with_gil(|py| {
            let mut config = SystemOneConfig::new(endpoint, model).map_err(core_error)?;
            config.token = token;
            config.timeout_ms = timeout_ms;
            if let Some(headers) = headers {
                config.headers = from_py(py, headers)?;
            }
            let runtime = Runtime::new().map_err(py_error)?;
            Ok(Self {
                inner: Arc::new(RustClient::new(config)),
                runtime: Arc::new(runtime),
            })
        })
    }

    fn capabilities(&self, py: Python<'_>) -> PyResult<Py<PyAny>> {
        let client = self.inner.clone();
        let runtime = self.runtime.clone();
        let capabilities: Capabilities =
            py.allow_threads(move || runtime.block_on(client.capabilities()));
        to_py(py, &capabilities)
    }

    fn decide(
        &self,
        py: Python<'_>,
        state: &Bound<'_, PyAny>,
        questions: &Bound<'_, PyAny>,
    ) -> PyResult<Py<PyAny>> {
        let state: Value = from_py(py, state)?;
        let questions: BTreeMap<String, decidekit_core::Question> = from_py(py, questions)?;
        let client = self.inner.clone();
        let runtime = self.runtime.clone();
        let response: CoreResult<DecisionResponse> =
            py.allow_threads(move || runtime.block_on(client.decide(state, questions)));
        let response = response.map_err(core_error)?;
        to_py(py, &response)
    }
}

#[pymodule]
fn decidekit_rust(module: &Bound<'_, PyModule>) -> PyResult<()> {
    module.add_class::<RustInterview>()?;
    module.add_class::<RustSystemOneClient>()?;
    Ok(())
}
