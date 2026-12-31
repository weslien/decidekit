#!/usr/bin/env python3
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from test_server import make_server

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "website/screenshots"
SHOTS.mkdir(exist_ok=True)
STEPS = ["goal", "datasource", "filter", "shape", "versioning", "limit", "execution"]


def wait_step(page, index):
    page.wait_for_function("(index) => window.decidekitDemo?.state?.session?.step_index === index && !window.decidekitDemo.state.busy && window.decidekitDemo.state.suggestion", arg=index, timeout=90000)


def confirm(page):
    page.locator('[data-action="suggestion"]').click()
    page.locator('[data-action="confirm"]').click()


def assert_context(page, index):
    assert page.evaluate("window.decidekitDemo.state.error") is None
    context = page.evaluate("window.decidekitDemo.context")
    assert context["include_history"] is True
    assert context["current_step"] == STEPS[index]
    assert len(context["history"]) == index, (index, context["history"])
    assert len(context["answers"]) == index, (index, context["answers"])
    probabilities = page.evaluate("Object.values(window.decidekitDemo.state.suggestion.probabilities || {})")
    assert abs(sum(probabilities) - 1.0) < 0.0001, probabilities


def capture(page, name):
    page.evaluate("""() => {
        const root = document.documentElement;
        const previous = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        window.scrollTo(0, 0);
        root.style.scrollBehavior = previous;
    }""")
    page.wait_for_timeout(600)
    page.screenshot(path=str(SHOTS / name), full_page=True)


def complete_flow(page, backtrack=False, override=False, screenshots=True):
    for index in range(7):
        wait_step(page, index)
        assert_context(page, index)
        advanced = False
        if override and index == 2:
            page.locator('[data-option="open"]').click()
            assert page.evaluate("window.decidekitDemo.state.selected") == "open"
            assert page.locator('[data-option="open"]').get_attribute("aria-checked") == "true"
            page.locator('[data-action="confirm"]').click()
            wait_step(page, 3)
            changed = page.evaluate("window.decidekitDemo.context")
            assert changed["answers"]["filter"] == "open"
            assert changed["history"][-1]["option_id"] == "open"
            page.locator('[data-back="2"]').click()
            wait_step(page, 2)
            assert_context(page, 2)
            page.locator('[data-option="pending"]').click()
            page.locator('[data-action="confirm"]').click()
            wait_step(page, 3)
            assert_context(page, 3)
            advanced = True
        if backtrack and index == 3:
            page.locator('[data-back="1"]').click()
            wait_step(page, 1)
            assert page.evaluate("window.decidekitDemo.state.session.history.length") == 1
            assert page.evaluate("Object.keys(window.decidekitDemo.state.session.answers).length") == 1
            if screenshots:
                capture(page, "02-backtrack.png")
            confirm(page)
            wait_step(page, 2)
            confirm(page)
            wait_step(page, 3)
            assert_context(page, 3)
        if screenshots and index == 0:
            capture(page, "01-goal.png")
        if screenshots and index == 3:
            capture(page, "02-shape.png")
        if not advanced:
            confirm(page)
    page.wait_for_selector('[data-action="complete"]', timeout=90000)


def run_manual_flow(page, selections):
    for index, option_id in enumerate(selections):
        wait_step(page, index)
        assert_context(page, index)
        page.locator(f'[data-option="{option_id}"]').click()
        assert page.evaluate("window.decidekitDemo.state.selected") == option_id
        page.locator('[data-action="confirm"]').click()
    page.wait_for_selector('[data-action="complete"]', timeout=90000)


def main():
    server = make_server()
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    url = f"http://127.0.0.1:{server.server_port}/index.html"
    endpoint = f"http://127.0.0.1:{server.server_port}/v1/systemone"
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, args=[
                "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--enable-unsafe-webgpu",
                "--use-angle=swiftshader", "--enable-features=Vulkan",
            ])
            page = browser.new_page(viewport={"width": 1600, "height": 1100})
            errors = []
            external_requests = []
            origin = f"http://127.0.0.1:{server.server_port}"
            page.on("request", lambda request: external_requests.append(request.url) if request.url.startswith(("http://", "https://")) and not request.url.startswith(origin) else None)
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("console", lambda message: print("BROWSER", message.type, message.text) if message.type == "error" else None)
            page.goto(url, wait_until="domcontentloaded")
            page.wait_for_function("window.decidekitDemo?.ready === true", timeout=120000)
            print("ENGINE", page.evaluate("window.decidekitDemo.engine"))
            assert page.evaluate("document.querySelector('#raster').toDataURL().length") > 5000
            page.locator('[data-action="begin"]').click()
            complete_flow(page, backtrack=True, override=True)
            capture(page, "03-review.png")
            page.locator('[data-action="complete"]').click()
            page.wait_for_function("window.decidekitDemo.result?.rowCount === 3", timeout=120000)
            result = page.evaluate("window.decidekitDemo.result")
            print("RESULT", result["rowCount"], result["rows"], result["engine"])
            assert result["materialized"] is True
            assert [row["total_spent"] for row in result["rows"]] == [43000, 18000, 8000]
            assert "SUM" in result["sql"]
            capture(page, "04-result.png")
            assert not errors, errors
            assert not external_requests, external_requests
            page.close()

            remote = browser.new_page(viewport={"width": 1440, "height": 1000})
            remote_errors = []
            remote.on("pageerror", lambda error: remote_errors.append(str(error)))
            remote.goto(url, wait_until="domcontentloaded")
            remote.wait_for_function("window.decidekitDemo?.ready === true", timeout=120000)
            remote.locator('.remote-config summary').click()
            remote.locator('#endpoint').fill(endpoint)
            remote.locator('#model').fill('any-model')
            remote.locator('#token').fill('dummy')
            remote.locator('[data-action="begin"]').click()
            complete_flow(remote, screenshots=False)
            remote.locator('[data-action="complete"]').click()
            remote.wait_for_function("window.decidekitDemo.result?.rowCount === 2", timeout=120000)
            remote_result = remote.evaluate("window.decidekitDemo.result")
            print("REMOTE RESULT", remote_result["rowCount"], remote_result["materialized"])
            assert remote_result["materialized"] is False
            assert any(request["authorization"] == "Bearer dummy" for request in server.seen)
            assert any(request["payload"]["state"]["include_history"] is True for request in server.seen)
            assert any(len(request["payload"]["state"]["history"]) > 0 for request in server.seen)
            capture(remote, "05-remote.png")
            assert not remote_errors, remote_errors
            remote.close()

            reduced = browser.new_page(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
            reduced.goto(url, wait_until="domcontentloaded")
            reduced.wait_for_function("window.decidekitDemo?.ready === true", timeout=120000)
            assert reduced.evaluate("window.decidekitDemo.state.motion") is False
            assert reduced.evaluate("window.decidekitDemo.state.ascii.motion") is False
            assert reduced.evaluate("window.decidekitDemo.state.raster.engine.motion") is False
            assert reduced.locator('#motion-toggle').inner_text() == "MOTION: OFF"
            presets = reduced.evaluate("window.decidekitDemo.exampleIntents")
            for key, preset in presets.items():
                reduced.locator(f'[data-preset="{key}"]').click()
                assert reduced.locator('#intent').input_value() == preset["intent"]
                assert reduced.locator(f'[data-preset="{key}"]').get_attribute("aria-pressed") == "true"
                assert reduced.evaluate("window.decidekitDemo.state.started") is False
                assert reduced.locator('[data-preset][aria-pressed="true"]').count() == 1
            reduced.locator('[data-preset="spend"]').click()
            capture(reduced, "08-reduced.png")
            reduced.close()

            cpu = browser.new_page(viewport={"width": 1280, "height": 900})
            cpu_errors = []
            cpu.on("pageerror", lambda error: cpu_errors.append(str(error)))
            cpu.add_init_script("Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true });")
            cpu.goto(url, wait_until="domcontentloaded")
            cpu.wait_for_function("window.decidekitDemo?.ready === true", timeout=120000)
            engine = cpu.evaluate("window.decidekitDemo.engine")
            print("CPU ENGINE", engine)
            assert engine == {"raster": "cpu", "model": "cpu", "remote": False}
            assert "TinyCPU-1" in cpu.locator('#model-card').inner_text()
            assert "labeled CPU fallback" in cpu.locator('#model-card').inner_text()
            cpu.locator('[data-action="begin"]').click()
            complete_flow(cpu, screenshots=False)
            cpu.locator('[data-action="complete"]').click()
            cpu.wait_for_function("window.decidekitDemo.result?.rowCount === 3", timeout=120000)
            assert cpu.evaluate("window.decidekitDemo.result.materialized") is True
            capture(cpu, "07-cpu.png")
            assert not cpu_errors, cpu_errors
            cpu.close()

            examples = browser.new_page(viewport={"width": 1440, "height": 1000})
            example_errors = []
            examples.on("pageerror", lambda error: example_errors.append(str(error)))
            examples.goto(url, wait_until="domcontentloaded")
            examples.wait_for_function("window.decidekitDemo?.ready === true", timeout=120000)
            presets = examples.evaluate("window.decidekitDemo.exampleIntents")
            example_flows = [
                {
                    "key": "budget", "selections": ["budget", "metrics", "all", "customer", "pinned", "100", "preview"],
                    "rows": 7, "shot": "09-example-budget.png",
                },
                {
                    "key": "status", "selections": ["status", "onboarding", "all", "approval", "pinned", "100", "preview"],
                    "rows": 3, "shot": "10-example-status.png",
                },
                {
                    "key": "rows", "selections": ["rows", "telemetry", "all", "rows", "pinned", "100", "preview"],
                    "rows": 2, "shot": "11-example-rows.png",
                },
            ]
            for index, example in enumerate(example_flows):
                if index:
                    examples.locator('[data-action="restart"]').click()
                    examples.locator('#intro').wait_for(state="visible")
                key = example["key"]
                examples.locator(f'[data-preset="{key}"]').click()
                assert examples.locator('#intent').input_value() == presets[key]["intent"]
                examples.locator('[data-action="begin"]').click()
                run_manual_flow(examples, example["selections"])
                examples.locator('[data-action="complete"]').click()
                examples.wait_for_function("(count) => window.decidekitDemo.result?.rowCount === count", arg=example["rows"], timeout=120000)
                result = examples.evaluate("window.decidekitDemo.result")
                assert result["materialized"] is False
                assert not result["sql"].startswith("CREATE TABLE")
                if key == "budget":
                    assert [row["total_budget"] for row in result["rows"]] == [75000, 65000, 60000, 55000, 50000, 45000, 40000]
                elif key == "status":
                    assert {row["approval"]: row["row_count"] for row in result["rows"]} == {"Approved": 1, "Pending": 2, "Not started": 1}
                else:
                    assert result["columns"] == ["project", "example", "event_type", "document_id"]
                print("EXAMPLE", key, result["rowCount"], result["rows"])
                capture(examples, example["shot"])
                assert examples.locator('.timeline-step').count() == 8
                assert "REVIEW" in examples.locator('.timeline-step').last.inner_text()
                assert examples.locator('.timeline-step.current').evaluate("(element) => getComputedStyle(element).opacity") == "1"
                positions = examples.evaluate("""() => ({
                    last: document.querySelector('.timeline-step:last-child').getBoundingClientRect().bottom,
                    card: document.querySelector('.rail-card').getBoundingClientRect().top,
                })""")
                assert positions["last"] <= positions["card"] + 1, positions
            assert not example_errors, example_errors
            examples.close()

            mobile = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mobile_errors = []
            mobile.on("pageerror", lambda error: mobile_errors.append(str(error)))
            mobile.goto(url, wait_until="domcontentloaded")
            mobile.wait_for_function("window.decidekitDemo?.ready === true", timeout=120000)
            assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth")
            mobile.locator('.example-presets').screenshot(path=str(SHOTS / "12-mobile-presets.png"))
            mobile.locator('[data-action="begin"]').click()
            complete_flow(mobile, screenshots=False)
            mobile.locator('[data-action="complete"]').click()
            mobile.wait_for_function("window.decidekitDemo.result?.rowCount === 3", timeout=120000)
            dimensions = mobile.evaluate("""() => ({
                width: innerWidth,
                scroll: document.documentElement.scrollWidth,
                timelineScroll: document.querySelector('#timeline').scrollWidth,
                timelineClient: document.querySelector('#timeline').clientWidth,
                contextScroll: document.querySelector('#context').scrollHeight,
                contextClient: document.querySelector('#context').clientHeight,
                stages: [...document.querySelectorAll('.timeline-step')].map((element) => {
                    const rect = element.getBoundingClientRect();
                    return { left: rect.left, right: rect.right };
                }),
            })""")
            assert dimensions["scroll"] <= dimensions["width"], dimensions
            assert dimensions["timelineScroll"] <= dimensions["timelineClient"] + 1, dimensions
            assert dimensions["contextScroll"] <= dimensions["contextClient"] + 1, dimensions
            assert all(stage["left"] >= -1 and stage["right"] <= dimensions["width"] + 1 for stage in dimensions["stages"]), dimensions
            capture(mobile, "06-mobile-result.png")
            assert not mobile_errors, mobile_errors
            mobile.close()
            browser.close()
        print("Static WebGPU/CPU, four example flows, manual override, context, backtrack, remote auth, reduced-motion, DuckDB, and mobile checks passed")
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


if __name__ == "__main__":
    main()
