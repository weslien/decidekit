mod types;

pub use types::*;

use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::{Arc, Mutex};
#[cfg(not(target_arch = "wasm32"))]
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Clone, Serialize)]
pub struct DecisionContext<'a> {
    pub intent: &'a str,
    pub step: &'a Step,
    pub answers: &'a BTreeMap<String, String>,
    pub metadata: &'a Value,
    pub options: &'a [OptionItem],
}

pub trait DecisionProvider: Send + Sync {
    fn suggest(&self, context: DecisionContext<'_>) -> CoreResult<Suggestion>;
}

pub trait SessionStore: Send + Sync {
    fn save(&self, session: &Session) -> CoreResult<()>;
    fn load(&self, session_id: &str) -> CoreResult<Session>;
}

#[derive(Default)]
pub struct MemoryStore {
    sessions: Mutex<BTreeMap<String, Session>>,
}

impl MemoryStore {
    pub fn new() -> Self {
        Self::default()
    }
}

impl MemoryStore {
    /// Return the only session in a single-fixture store, or the first by ID.
    pub fn latest(&self) -> CoreResult<Session> {
        let sessions = self
            .sessions
            .lock()
            .map_err(|_| CoreError::new(500, "session store lock poisoned"))?;
        sessions
            .values()
            .next()
            .cloned()
            .ok_or_else(|| CoreError::new(404, "interview session not found"))
    }
}

impl SessionStore for MemoryStore {
    fn save(&self, session: &Session) -> CoreResult<()> {
        let mut sessions = self
            .sessions
            .lock()
            .map_err(|_| CoreError::new(500, "session store lock poisoned"))?;
        sessions.insert(session.id.clone(), session.clone());
        Ok(())
    }

    fn load(&self, session_id: &str) -> CoreResult<Session> {
        let sessions = self
            .sessions
            .lock()
            .map_err(|_| CoreError::new(500, "session store lock poisoned"))?;
        sessions
            .get(session_id)
            .cloned()
            .ok_or_else(|| CoreError::new(404, "interview session not found"))
    }
}

pub struct RulesSelector;

impl DecisionProvider for RulesSelector {
    fn suggest(&self, context: DecisionContext<'_>) -> CoreResult<Suggestion> {
        let option = context
            .options
            .first()
            .ok_or_else(|| CoreError::new(422, "no valid options"))?;
        Ok(Suggestion {
            source: "rules".into(),
            model: "deterministic-rules".into(),
            option_id: option.id.clone(),
            probabilities: BTreeMap::new(),
            confidence: None,
            request_id: None,
            reason: Some(
                "Selected the first valid option using deterministic rules; not Clef.".into(),
            ),
        })
    }
}

pub struct UnavailableProvider;

impl DecisionProvider for UnavailableProvider {
    fn suggest(&self, _context: DecisionContext<'_>) -> CoreResult<Suggestion> {
        Err(CoreError::new(
            503,
            "no decision client configured and rules are disabled",
        ))
    }
}

#[derive(Default)]
pub struct ManualProvider {
    suggestion: Mutex<Option<Suggestion>>,
}

impl ManualProvider {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set(&self, suggestion: Suggestion) {
        if let Ok(mut current) = self.suggestion.lock() {
            *current = Some(suggestion);
        }
    }
}

impl DecisionProvider for ManualProvider {
    fn suggest(&self, _context: DecisionContext<'_>) -> CoreResult<Suggestion> {
        let mut current = self
            .suggestion
            .lock()
            .map_err(|_| CoreError::new(500, "manual provider lock poisoned"))?;
        current
            .take()
            .ok_or_else(|| CoreError::new(409, "a fresh suggestion is required for this step"))
    }
}

pub struct Interview {
    steps: Arc<Vec<Step>>,
    provider: Arc<dyn DecisionProvider>,
    store: Arc<dyn SessionStore>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Completion {
    pub session: Session,
    pub result: Value,
}

impl Interview {
    pub fn new<P, S>(steps: Vec<Step>, provider: P, store: S) -> Self
    where
        P: DecisionProvider + 'static,
        S: SessionStore + 'static,
    {
        Self {
            steps: Arc::new(steps),
            provider: Arc::new(provider),
            store: Arc::new(store),
        }
    }

    pub fn shared<P, S>(steps: Vec<Step>, provider: Arc<P>, store: Arc<S>) -> Self
    where
        P: DecisionProvider + 'static,
        S: SessionStore + 'static,
    {
        Self {
            steps: Arc::new(steps),
            provider,
            store,
        }
    }

    pub fn manual<S>(steps: Vec<Step>, store: Arc<S>) -> (Self, Arc<ManualProvider>)
    where
        S: SessionStore + 'static,
    {
        let provider = Arc::new(ManualProvider::new());
        (Self::shared(steps, provider.clone(), store), provider)
    }

    pub fn rules<S>(steps: Vec<Step>, store: S, allow_rules: bool) -> Self
    where
        S: SessionStore + 'static,
    {
        if allow_rules {
            Self::new(steps, RulesSelector, store)
        } else {
            Self::new(steps, UnavailableProvider, store)
        }
    }

    pub fn create(&self, intent: &str, metadata: Value) -> CoreResult<InterviewResponse> {
        if self.steps.is_empty() {
            return Err(CoreError::new(500, "at least one step is required"));
        }
        let session = Session {
            id: uuid::Uuid::new_v4().to_string(),
            intent: intent.chars().take(4000).collect(),
            metadata,
            step_index: 0,
            answers: BTreeMap::new(),
            events: Vec::new(),
            status: SessionStatus::Active,
            result: None,
        };
        self.store.save(&session)?;
        self.ask_internal(&session.id, None)
    }

    pub fn ask(&self, session_id: &str) -> CoreResult<InterviewResponse> {
        self.ask_internal(session_id, None)
    }

    pub fn ask_with_options(
        &self,
        session_id: &str,
        options: Vec<OptionItem>,
    ) -> CoreResult<InterviewResponse> {
        self.ask_internal(session_id, Some(options))
    }

    fn ask_internal(
        &self,
        session_id: &str,
        option_override: Option<Vec<OptionItem>>,
    ) -> CoreResult<InterviewResponse> {
        let mut session = self.store.load(session_id)?;
        if session.step_index >= self.steps.len() {
            return Ok(InterviewResponse {
                session,
                question: None,
                review: true,
            });
        }
        let step = self.steps[session.step_index].clone();
        let options = option_override.unwrap_or_else(|| step.options.clone());
        validate_options(&options)?;
        let context = DecisionContext {
            intent: &session.intent,
            step: &step,
            answers: &session.answers,
            metadata: &session.metadata,
            options: &options,
        };
        let suggestion = self.provider.suggest(context)?;
        validate_suggestion(&suggestion, &options)?;
        let question = QuestionView {
            step: step.id.clone(),
            title: if step.title.is_empty() {
                step.id.clone()
            } else {
                step.title.clone()
            },
            kind: step.question.kind.clone(),
            instructions: if step.question.instructions.is_empty() {
                step.title.clone()
            } else {
                step.question.instructions.clone()
            },
            options,
            suggestion: suggestion.clone(),
            progress: session.step_index + 1,
            total: self.steps.len() + 1,
        };
        session.events.push(Event {
            step: step.id,
            suggestion: Some(suggestion),
            selected_option: None,
            actor: question.suggestion.source.clone(),
            created_at_ms: current_time_ms(),
            kind: "question".into(),
        });
        self.store.save(&session)?;
        Ok(InterviewResponse {
            session,
            question: Some(question),
            review: false,
        })
    }

    pub fn answer(&self, session_id: &str, option_id: &str) -> CoreResult<InterviewResponse> {
        self.answer_with_options(session_id, option_id, None)
    }

    pub fn answer_with_options(
        &self,
        session_id: &str,
        option_id: &str,
        option_override: Option<Vec<OptionItem>>,
    ) -> CoreResult<InterviewResponse> {
        let mut session = self.store.load(session_id)?;
        if session.step_index >= self.steps.len() {
            return Err(CoreError::new(409, "interview is already in review"));
        }
        let step = self.steps[session.step_index].clone();
        let options = option_override
            .clone()
            .unwrap_or_else(|| step.options.clone());
        validate_options(&options)?;
        if !options.iter().any(|option| option.id == option_id) {
            return Err(CoreError::new(
                422,
                "option is not valid for the current state",
            ));
        }
        session
            .answers
            .insert(step.id.clone(), option_id.to_string());
        if let Some(event) = session.events.last_mut() {
            event.selected_option = Some(option_id.to_string());
        }
        session.step_index += 1;
        if session.step_index >= self.steps.len() {
            session.status = SessionStatus::Review;
        }
        self.store.save(&session)?;
        self.ask_internal(session_id, None)
    }

    pub fn back(&self, session_id: &str, target_step_id: &str) -> CoreResult<InterviewResponse> {
        self.back_with_options(session_id, target_step_id, None)
    }

    pub fn back_with_options(
        &self,
        session_id: &str,
        target_step_id: &str,
        option_override: Option<Vec<OptionItem>>,
    ) -> CoreResult<InterviewResponse> {
        let mut session = self.store.load(session_id)?;
        let target = self
            .steps
            .iter()
            .position(|step| step.id == target_step_id)
            .ok_or_else(|| CoreError::new(400, "unknown back target"))?;
        if target >= session.step_index {
            return Err(CoreError::new(
                409,
                "back target must be earlier than the current step",
            ));
        }
        for step in &self.steps[target..] {
            session.answers.remove(&step.id);
        }
        session.step_index = target;
        session.status = SessionStatus::Active;
        session.events.push(Event {
            step: target_step_id.to_string(),
            suggestion: None,
            selected_option: None,
            actor: "user".into(),
            created_at_ms: current_time_ms(),
            kind: "back".into(),
        });
        self.store.save(&session)?;
        self.ask_internal(session_id, option_override)
    }

    pub fn complete(&self, session_id: &str) -> CoreResult<Completion> {
        self.complete_with(session_id, |_session| Ok(Value::Null))
    }

    pub fn complete_with<F>(&self, session_id: &str, callback: F) -> CoreResult<Completion>
    where
        F: FnOnce(&Session) -> CoreResult<Value>,
    {
        let mut session = self.store.load(session_id)?;
        if session.status == SessionStatus::Completed {
            return Ok(Completion {
                result: session.result.clone().unwrap_or(Value::Null),
                session,
            });
        }
        if session.step_index < self.steps.len() {
            return Err(CoreError::new(409, "answer every step before completing"));
        }
        let result = callback(&session)?;
        session.result = Some(result.clone());
        session.status = SessionStatus::Completed;
        self.store.save(&session)?;
        Ok(Completion { session, result })
    }
}

fn validate_options(options: &[OptionItem]) -> CoreResult<()> {
    if options.is_empty() {
        return Err(CoreError::new(422, "no valid options for current step"));
    }
    let ids: BTreeSet<&str> = options.iter().map(|option| option.id.as_str()).collect();
    if ids.len() != options.len() {
        return Err(CoreError::new(500, "duplicate option IDs for current step"));
    }
    Ok(())
}

fn validate_suggestion(suggestion: &Suggestion, options: &[OptionItem]) -> CoreResult<()> {
    if !options
        .iter()
        .any(|option| option.id == suggestion.option_id)
    {
        return Err(CoreError::new(
            502,
            "suggestion is outside the valid interview state",
        ));
    }
    if suggestion.source.is_empty() {
        return Err(CoreError::new(502, "suggestion source is required"));
    }
    let ids: BTreeSet<&str> = options.iter().map(|option| option.id.as_str()).collect();
    for (option, probability) in &suggestion.probabilities {
        if !ids.contains(option.as_str()) {
            return Err(CoreError::new(
                502,
                "suggestion contains an unknown probability option",
            ));
        }
        if !probability.is_finite() || !(0.0..=1.0).contains(probability) {
            return Err(CoreError::new(
                502,
                "suggestion probability must be between zero and one",
            ));
        }
    }
    if let Some(confidence) = suggestion.confidence {
        if !confidence.is_finite() || !(0.0..=1.0).contains(&confidence) {
            return Err(CoreError::new(
                502,
                "suggestion confidence must be between zero and one",
            ));
        }
    }
    Ok(())
}

#[cfg(not(target_arch = "wasm32"))]
fn current_time_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
}

#[cfg(target_arch = "wasm32")]
fn current_time_ms() -> u128 {
    js_sys::Date::now() as u128
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn option(id: &str) -> OptionItem {
        OptionItem {
            id: id.into(),
            label: id.into(),
            description: String::new(),
            metadata: Value::Null,
        }
    }

    fn steps() -> Vec<Step> {
        vec![
            Step {
                id: "goal".into(),
                title: "Goal".into(),
                question: Question {
                    kind: QuestionType::Choice,
                    instructions: "Goal?".into(),
                    criteria: Criteria::default(),
                    options: vec![],
                    true_id: None,
                    false_id: None,
                },
                options: vec![option("spend"), option("status")],
            },
            Step {
                id: "filter".into(),
                title: "Filter".into(),
                question: Question {
                    kind: QuestionType::Choice,
                    instructions: "Filter?".into(),
                    criteria: Criteria::default(),
                    options: vec![],
                    true_id: None,
                    false_id: None,
                },
                options: vec![option("open"), option("pending")],
            },
        ]
    }

    struct LastOption;
    impl DecisionProvider for LastOption {
        fn suggest(&self, context: DecisionContext<'_>) -> CoreResult<Suggestion> {
            let option = context.options.last().unwrap();
            Ok(Suggestion {
                source: "mock".into(),
                model: "mock".into(),
                option_id: option.id.clone(),
                probabilities: BTreeMap::new(),
                confidence: None,
                request_id: None,
                reason: None,
            })
        }
    }

    #[test]
    fn confirmation_backtracking_and_idempotent_completion() {
        let interview = Interview::new(steps(), LastOption, MemoryStore::new());
        let created = interview.create("demo", json!({})).unwrap();
        let id = created.session.id;
        assert!(created.session.answers.is_empty());
        assert_eq!(created.question.unwrap().suggestion.option_id, "status");
        interview.answer(&id, "status").unwrap();
        let backed = interview.back(&id, "goal").unwrap();
        assert!(backed.session.answers.is_empty());
        assert!(interview.complete(&id).is_err());
        interview.answer(&id, "spend").unwrap();
        interview.answer(&id, "pending").unwrap();
        let first = interview
            .complete_with(&id, |session| Ok(json!({"answers": session.answers})))
            .unwrap();
        let second = interview
            .complete_with(&id, |_session| {
                panic!("idempotent completion invoked callback twice")
            })
            .unwrap();
        assert_eq!(first.result, second.result);
        assert_eq!(second.session.status, SessionStatus::Completed);
    }

    #[test]
    fn invalid_answer_does_not_mutate_session() {
        let interview = Interview::new(steps(), LastOption, MemoryStore::new());
        let id = interview.create("demo", json!({})).unwrap().session.id;
        let error = interview.answer(&id, "invalid").unwrap_err();
        assert_eq!(error.status, 422);
        assert!(interview.store.load(&id).unwrap().answers.is_empty());
    }

    #[test]
    fn dynamic_options_are_supported() {
        let interview = Interview::new(steps(), LastOption, MemoryStore::new());
        let id = interview.create("demo", json!({})).unwrap().session.id;
        let response = interview
            .ask_with_options(&id, vec![option("dynamic")])
            .unwrap();
        assert_eq!(response.question.unwrap().options[0].id, "dynamic");
    }

    #[test]
    fn unavailable_provider_never_falls_back() {
        let interview = Interview::rules(steps(), MemoryStore::new(), false);
        let error = interview.create("demo", json!({})).unwrap_err();
        assert_eq!(error.status, 503);
    }

    #[test]
    fn manual_provider_requires_a_fresh_suggestion_per_step() {
        let (interview, provider) = Interview::manual(steps(), Arc::new(MemoryStore::new()));
        let error = interview.create("demo", json!({})).unwrap_err();
        assert_eq!(error.status, 409);
        provider.set(Suggestion {
            source: "mock".into(),
            model: "mock".into(),
            option_id: "spend".into(),
            probabilities: BTreeMap::new(),
            confidence: None,
            request_id: None,
            reason: None,
        });
        let created = interview.create("demo", json!({})).unwrap();
        let id = created.session.id;
        let error = interview.answer(&id, "spend").unwrap_err();
        assert_eq!(error.status, 409);
    }
}
