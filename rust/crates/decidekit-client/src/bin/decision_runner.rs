use decidekit_client::{Answer, SystemOneClient, SystemOneConfig};
use decidekit_core::Question;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::mpsc::{self, Receiver};
use std::thread;
use std::time::Duration;

#[derive(Debug, Deserialize)]
struct DecisionFixture {
    name: String,
    state: Value,
    question_id: String,
    question: Question,
    response: Value,
    expected: ExpectedDecision,
    #[serde(default)]
    remove_fields: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct ExpectedDecision {
    #[serde(default)]
    option_id: Option<String>,
    #[serde(default)]
    probabilities: Option<BTreeMap<String, f64>>,
    #[serde(default)]
    confidence: Option<f64>,
    #[serde(default)]
    error_status: Option<u16>,
}

#[derive(Debug, Serialize)]
struct FixtureReport {
    fixture: String,
    passed: bool,
    mismatches: Vec<String>,
}

#[derive(Debug)]
struct RecordedRequest {
    path: String,
    authorization: Option<String>,
    tenant: Option<String>,
    payload: Value,
}

fn read_request(mut stream: &TcpStream) -> std::io::Result<RecordedRequest> {
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    let mut data = Vec::new();
    let mut buffer = [0_u8; 4096];
    let mut expected_length = None;
    loop {
        let count = stream.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        data.extend_from_slice(&buffer[..count]);
        if expected_length.is_none() {
            if let Some(header_end) = find_bytes(&data, b"\r\n\r\n") {
                let headers = String::from_utf8_lossy(&data[..header_end]);
                let content_length = headers
                    .lines()
                    .find_map(|line| {
                        let (name, value) = line.split_once(':')?;
                        if name.eq_ignore_ascii_case("content-length") {
                            value.trim().parse::<usize>().ok()
                        } else {
                            None
                        }
                    })
                    .unwrap_or(0);
                expected_length = Some(header_end + 4 + content_length);
            }
        }
        if expected_length.is_some_and(|length| data.len() >= length) {
            break;
        }
    }
    let text = String::from_utf8_lossy(&data);
    let (head, body) = text.split_once("\r\n\r\n").unwrap_or((text.as_ref(), ""));
    let mut lines = head.lines();
    let request_line = lines.next().unwrap_or("");
    let path = request_line
        .split_whitespace()
        .nth(1)
        .unwrap_or("")
        .to_string();
    let mut authorization = None;
    let mut tenant = None;
    for line in lines {
        if let Some((name, value)) = line.split_once(':') {
            if name.eq_ignore_ascii_case("authorization") {
                authorization = Some(value.trim().to_string());
            }
            if name.eq_ignore_ascii_case("x-tenant") {
                tenant = Some(value.trim().to_string());
            }
        }
    }
    let payload = if body.is_empty() {
        Value::Null
    } else {
        serde_json::from_str(body).unwrap_or_else(|_| Value::String(body.to_string()))
    };
    Ok(RecordedRequest {
        path,
        authorization,
        tenant,
        payload,
    })
}

fn find_bytes(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack
        .windows(needle.len())
        .position(|window| window == needle)
}

fn start_server(response: Value) -> (String, Receiver<RecordedRequest>, thread::JoinHandle<()>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    let (sender, receiver) = mpsc::channel();
    let handle = thread::spawn(move || {
        for _ in 0..2 {
            let (mut stream, _) = listener.accept().unwrap();
            let request = read_request(&stream).unwrap();
            let path = request.path.clone();
            sender.send(request).unwrap();
            let body_value = if path == "/v1/models" {
                serde_json::json!({"data": [{"id": "any-model", "capabilities": ["decisions"]}]})
            } else {
                response.clone()
            };
            let body = serde_json::to_vec(&body_value).unwrap();
            write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).unwrap();
            stream.write_all(&body).unwrap();
        }
    });
    (format!("http://{address}/v1/systemone"), receiver, handle)
}

fn compare_answer(answer: &Answer, expected: &ExpectedDecision, mismatches: &mut Vec<String>) {
    if let Some(option_id) = &expected.option_id {
        if &answer.suggestion.option_id != option_id {
            mismatches.push(format!(
                "expected option {option_id}, got {}",
                answer.suggestion.option_id
            ));
        }
    }
    if let Some(probabilities) = &expected.probabilities {
        for (option, probability) in probabilities {
            let actual = answer.suggestion.probabilities.get(option).copied();
            if actual.is_none() || (actual.unwrap() - probability).abs() > 1e-9 {
                mismatches.push(format!(
                    "expected probability {option}={probability}, got {actual:?}"
                ));
            }
        }
    }
    if let Some(confidence) = expected.confidence {
        if answer.suggestion.confidence != Some(confidence) {
            mismatches.push(format!(
                "expected confidence {confidence}, got {:?}",
                answer.suggestion.confidence
            ));
        }
    }
}

async fn run_fixture(fixture: &DecisionFixture) -> FixtureReport {
    let (endpoint, requests, handle) = start_server(fixture.response.clone());
    let config = SystemOneConfig::new(endpoint, "any-model")
        .unwrap()
        .with_token("dummy")
        .with_header("X-Tenant", "example");
    let client = SystemOneClient::new(config);
    let capabilities = client.capabilities().await;
    let result = client
        .decide(
            fixture.state.clone(),
            BTreeMap::from([(fixture.question_id.clone(), fixture.question.clone())]),
        )
        .await;
    let mut recorded = Vec::new();
    for _ in 0..2 {
        if let Ok(request) = requests.recv_timeout(Duration::from_secs(5)) {
            recorded.push(request);
        }
    }
    handle.join().unwrap();
    let mut mismatches = Vec::new();
    if !capabilities.available {
        mismatches.push(format!(
            "capabilities unavailable: {:?}",
            capabilities.reason
        ));
    }
    if recorded.len() != 2 {
        mismatches.push(format!(
            "expected two HTTP requests, got {}",
            recorded.len()
        ));
    } else {
        if recorded[0].path != "/v1/models" {
            mismatches.push(format!("unexpected capabilities path {}", recorded[0].path));
        }
        if recorded[1].path != "/v1/systemone" {
            mismatches.push(format!("unexpected decision path {}", recorded[1].path));
        }
        for request in &recorded {
            if request.authorization.as_deref() != Some("Bearer dummy") {
                mismatches.push("authorization header mismatch".into());
            }
            if request.tenant.as_deref() != Some("example") {
                mismatches.push("tenant header mismatch".into());
            }
        }
        let payload = &recorded[1].payload;
        let question = payload
            .get("questions")
            .and_then(|questions| questions.get(&fixture.question_id));
        for field in &fixture.remove_fields {
            if question.and_then(|question| question.get(field)).is_some() {
                mismatches.push(format!("wire field {field} was not removed"));
            }
        }
    }
    match result {
        Ok(response) => {
            if let Some(status) = fixture.expected.error_status {
                mismatches.push(format!("expected HTTP {status}, but decision succeeded"));
            } else if let Some(answer) = response.answers.get(&fixture.question_id) {
                compare_answer(answer, &fixture.expected, &mut mismatches);
            } else {
                mismatches.push("response did not contain the requested answer".into());
            }
        }
        Err(error) => {
            if fixture.expected.error_status != Some(error.status) {
                mismatches.push(format!(
                    "expected error {:?}, got HTTP {}: {}",
                    fixture.expected.error_status, error.status, error.message
                ));
            }
        }
    }
    FixtureReport {
        fixture: fixture.name.clone(),
        passed: mismatches.is_empty(),
        mismatches,
    }
}

#[tokio::main]
async fn main() {
    let directory = std::env::args()
        .nth(1)
        .unwrap_or_else(|| "contracts/decisions".into());
    let mut paths: Vec<_> = fs::read_dir(&directory)
        .unwrap()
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
        let fixture: DecisionFixture =
            serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        let report = run_fixture(&fixture).await;
        if !report.passed {
            failures += 1;
        }
        println!("{}", serde_json::to_string(&report).unwrap());
    }
    println!(
        "{}/{} decision fixtures passed in {}",
        total - failures,
        total,
        directory
    );
    if failures > 0 || total == 0 {
        std::process::exit(1);
    }
}
