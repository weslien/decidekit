use decidekit_wasm::{WasmInterview, WasmSystemOneClient};
use wasm_bindgen::JsValue;
use wasm_bindgen_test::*;

wasm_bindgen_test_configure!(run_in_browser);

fn json(value: &str) -> JsValue {
    js_sys::JSON::parse(value).unwrap()
}

fn steps() -> JsValue {
    json(
        r#"[
        {"id":"goal","title":"Goal","question":{"type":"choice","instructions":"Goal?","criteria":{}},"options":[{"id":"spend","label":"Spend","description":"","metadata":{}},{"id":"status","label":"Status","description":"","metadata":{}}]},
        {"id":"filter","title":"Filter","question":{"type":"choice","instructions":"Filter?","criteria":{}},"options":[{"id":"open","label":"Open","description":"","metadata":{}},{"id":"pending","label":"Pending","description":"","metadata":{}}]}
    ]"#,
    )
}

fn make_suggestion(option: &str) -> JsValue {
    json(&format!(
        r#"{{"source":"mock","model":"mock","option_id":"{option}","probabilities":{{"{option}":1.0}},"confidence":null,"request_id":null,"reason":null}}"#
    ))
}

#[wasm_bindgen_test]
fn interview_flow_uses_manual_suggestions() {
    let interview = WasmInterview::new(&steps()).unwrap();
    let error = match interview.create("demo", &json("{}")) {
        Ok(_) => panic!("expected missing suggestion error"),
        Err(error) => error,
    };
    assert!(error.as_string().unwrap().contains("fresh suggestion"));
    interview
        .set_suggestion(&make_suggestion("status"))
        .unwrap();
    let created = interview.create("demo", &json("{}")).unwrap();
    let session = js_sys::Reflect::get(&created, &JsValue::from_str("session")).unwrap();
    let id = js_sys::Reflect::get(&session, &JsValue::from_str("id"))
        .unwrap()
        .as_string()
        .unwrap();
    interview
        .set_suggestion(&make_suggestion("pending"))
        .unwrap();
    let answered = interview.answer(&id, "status", None).unwrap();
    let question = js_sys::Reflect::get(&answered, &JsValue::from_str("question")).unwrap();
    let suggestion = js_sys::Reflect::get(&question, &JsValue::from_str("suggestion")).unwrap();
    let option = js_sys::Reflect::get(&suggestion, &JsValue::from_str("option_id"))
        .unwrap()
        .as_string()
        .unwrap();
    assert_eq!(option, "pending");
    interview
        .set_suggestion(&make_suggestion("status"))
        .unwrap();
    let backed = interview.back(&id, "goal", None).unwrap();
    let session = js_sys::Reflect::get(&backed, &JsValue::from_str("session")).unwrap();
    let answers = js_sys::Reflect::get(&session, &JsValue::from_str("answers")).unwrap();
    assert_eq!(
        js_sys::JSON::stringify(&answers)
            .unwrap()
            .as_string()
            .unwrap(),
        "{}"
    );
}

#[wasm_bindgen_test]
fn client_constructor_validates_endpoint() {
    let error = match WasmSystemOneClient::new("not-a-url", "model", None, None, None) {
        Ok(_) => panic!("expected endpoint error"),
        Err(error) => error,
    };
    assert!(error.as_string().unwrap().contains("HTTP or HTTPS"));
}
