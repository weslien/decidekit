use decidekit_core::*;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex};

#[derive(Debug, Deserialize)]
struct ProviderFixture {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    suggestions: BTreeMap<String, Suggestion>,
    #[serde(default)]
    error_status: Option<u16>,
    #[serde(default)]
    error_message: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Action {
    action: String,
    #[serde(default)]
    option_id: Option<String>,
    #[serde(default)]
    step: Option<String>,
    #[serde(default)]
    options: Option<Vec<OptionItem>>,
    #[serde(default)]
    result: Option<Value>,
    #[serde(default)]
    suggestion: Option<Suggestion>,
}

#[derive(Debug, Deserialize)]
struct Expected {
    #[serde(default)]
    status: Option<SessionStatus>,
    #[serde(default)]
    answers: Option<BTreeMap<String, String>>,
    #[serde(default)]
    event_count: Option<usize>,
    #[serde(default)]
    step_index: Option<usize>,
    #[serde(default)]
    result: Option<Value>,
    #[serde(default)]
    error_status: Option<u16>,
    #[serde(default)]
    review: Option<bool>,
    #[serde(default)]
    actors: Option<Vec<String>>,
    #[serde(default)]
    seen_option_ids: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
struct Fixture {
    name: String,
    intent: String,
    #[serde(default)]
    metadata: Value,
    steps: Vec<Step>,
    provider: ProviderFixture,
    actions: Vec<Action>,
    expected: Expected,
}

#[derive(Debug, Serialize)]
struct FixtureReport {
    fixture: String,
    passed: bool,
    mismatches: Vec<String>,
}

struct FixtureProvider {
    suggestions: Arc<Mutex<BTreeMap<String, Suggestion>>>,
    error: Option<CoreError>,
}

impl DecisionProvider for FixtureProvider {
    fn suggest(&self, context: DecisionContext<'_>) -> CoreResult<Suggestion> {
        if let Some(error) = &self.error {
            return Err(error.clone());
        }
        let suggestions = self
            .suggestions
            .lock()
            .map_err(|_| CoreError::new(500, "fixture provider lock poisoned"))?;
        suggestions.get(&context.step.id).cloned().ok_or_else(|| {
            CoreError::new(
                502,
                format!("no fixture suggestion for {}", context.step.id),
            )
        })
    }
}

#[derive(Default)]
struct State {
    session: Option<Session>,
    review: bool,
    result: Value,
    seen_option_ids: Vec<String>,
    actors: Vec<String>,
}

impl State {
    fn record(&mut self, response: InterviewResponse) {
        self.review = response.review;
        if let Some(question) = response.question {
            self.seen_option_ids
                .extend(question.options.iter().map(|option| option.id.clone()));
            self.actors.push(question.suggestion.source.clone());
        }
        self.session = Some(response.session);
    }
}

fn run_fixture(fixture: &Fixture) -> FixtureReport {
    let store = Arc::new(MemoryStore::new());
    let suggestions = Arc::new(Mutex::new(fixture.provider.suggestions.clone()));
    let interview = match fixture.provider.kind.as_str() {
        "rules" => Interview::shared(
            fixture.steps.clone(),
            Arc::new(RulesSelector),
            store.clone(),
        ),
        "unavailable" => Interview::shared(
            fixture.steps.clone(),
            Arc::new(UnavailableProvider),
            store.clone(),
        ),
        _ => Interview::shared(
            fixture.steps.clone(),
            Arc::new(FixtureProvider {
                suggestions: suggestions.clone(),
                error: fixture.provider.error_status.map(|status| {
                    CoreError::new(
                        status,
                        fixture
                            .provider
                            .error_message
                            .clone()
                            .unwrap_or_else(|| "provider error".into()),
                    )
                }),
            }),
            store.clone(),
        ),
    };
    let mut state = State::default();
    let mut session_id = String::new();
    let mut failure = None;

    for action in &fixture.actions {
        if let Some(suggestion) = &action.suggestion {
            let step_id = action.step.clone().unwrap_or_default();
            suggestions
                .lock()
                .unwrap()
                .insert(step_id, suggestion.clone());
        }
        let result = match action.action.as_str() {
            "create" => interview
                .create(&fixture.intent, fixture.metadata.clone())
                .map(|response| {
                    session_id = response.session.id.clone();
                    state.record(response);
                }),
            "answer" => interview
                .answer_with_options(
                    &session_id,
                    action.option_id.as_deref().unwrap_or(""),
                    action.options.clone(),
                )
                .map(|response| state.record(response)),
            "ask_with_options" => interview
                .ask_with_options(&session_id, action.options.clone().unwrap_or_default())
                .map(|response| state.record(response)),
            "back" => interview
                .back_with_options(
                    &session_id,
                    action.step.as_deref().unwrap_or(""),
                    action.options.clone(),
                )
                .map(|response| state.record(response)),
            "complete" => interview
                .complete_with(&session_id, |_session| {
                    Ok(action.result.clone().unwrap_or(Value::Null))
                })
                .map(|completion| {
                    state.review = true;
                    state.result = completion.result;
                    state.session = Some(completion.session);
                }),
            _ => Err(CoreError::new(
                400,
                format!("unknown fixture action {}", action.action),
            )),
        };
        if let Err(error) = result {
            failure = Some(error);
            break;
        }
    }

    let mut mismatches = Vec::new();
    if let Some(error) = failure {
        if fixture.expected.error_status != Some(error.status) {
            mismatches.push(format!(
                "expected error {:?}, got HTTP {}: {}",
                fixture.expected.error_status, error.status, error.message
            ));
        }
    } else if let Some(status) = fixture.expected.error_status {
        mismatches.push(format!(
            "expected HTTP {}, but all actions succeeded",
            status
        ));
    }

    if state.session.is_none() {
        state.session = store.latest().ok();
    }
    if let Some(session) = &state.session {
        if let Some(status) = &fixture.expected.status {
            if &session.status != status {
                mismatches.push(format!(
                    "expected status {:?}, got {:?}",
                    status, session.status
                ));
            }
        }
        if let Some(answers) = &fixture.expected.answers {
            if &session.answers != answers {
                mismatches.push(format!(
                    "expected answers {:?}, got {:?}",
                    answers, session.answers
                ));
            }
        }
        if let Some(count) = fixture.expected.event_count {
            if session.events.len() != count {
                mismatches.push(format!(
                    "expected {} events, got {}",
                    count,
                    session.events.len()
                ));
            }
        }
        if let Some(index) = fixture.expected.step_index {
            if session.step_index != index {
                mismatches.push(format!(
                    "expected step index {}, got {}",
                    index, session.step_index
                ));
            }
        }
    } else {
        mismatches.push("no session was created".into());
    }
    if let Some(result) = &fixture.expected.result {
        if &state.result != result {
            mismatches.push(format!("expected result {}, got {}", result, state.result));
        }
    }
    if let Some(review) = fixture.expected.review {
        if state.review != review {
            mismatches.push(format!("expected review {}, got {}", review, state.review));
        }
    }
    if let Some(actors) = &fixture.expected.actors {
        if &state.actors != actors {
            mismatches.push(format!(
                "expected actors {:?}, got {:?}",
                actors, state.actors
            ));
        }
    }
    if let Some(option_ids) = &fixture.expected.seen_option_ids {
        if &state.seen_option_ids != option_ids {
            mismatches.push(format!(
                "expected option IDs {:?}, got {:?}",
                option_ids, state.seen_option_ids
            ));
        }
    }

    FixtureReport {
        fixture: fixture.name.clone(),
        passed: mismatches.is_empty(),
        mismatches,
    }
}

fn main() {
    let directory = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "contracts".into());
    let mut paths: Vec<_> = fs::read_dir(&directory)
        .unwrap_or_else(|error| panic!("cannot read {}: {}", directory, error))
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| path.extension().and_then(|extension| extension.to_str()) == Some("json"))
        .collect();
    paths.sort();
    let mut failures = 0;
    let mut total = 0;
    for path in paths {
        if !path.is_file() {
            continue;
        }
        total += 1;
        let fixture: Fixture = serde_json::from_str(&fs::read_to_string(&path).unwrap())
            .unwrap_or_else(|error| panic!("invalid fixture {}: {}", path.display(), error));
        let report = run_fixture(&fixture);
        if !report.passed {
            failures += 1;
        }
        println!("{}", serde_json::to_string(&report).unwrap());
    }
    println!(
        "{}/{} fixtures passed in {}",
        total - failures,
        total,
        Path::new(&directory).display()
    );
    if failures > 0 || total == 0 {
        std::process::exit(1);
    }
}
