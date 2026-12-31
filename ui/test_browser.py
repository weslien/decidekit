#!/usr/bin/env python3
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from test_server import make_server

ROOT = Path(__file__).resolve().parents[1]
SCREENSHOTS = ROOT / "ui/screenshots"
SCREENSHOTS.mkdir(exist_ok=True)


def start_flow(page, connected=False, endpoint=None):
    if connected:
        page.locator('#endpoint').fill(endpoint)
        page.locator('#model').fill('any-model')
        page.locator('#token').fill('dummy')
        page.locator('#allow-rules').uncheck()
    page.locator('[data-action="start"]').click()
    page.wait_for_function("document.querySelector('decidekit-interview').shadowRoot.querySelector('.option')", timeout=90000)


def answer_suggestions(page):
    for _ in range(3):
        page.locator('[data-action="use-suggestion"]').click()
        page.locator('[data-action="continue"]').click()
        page.wait_for_timeout(150)


def main():
    server = make_server()
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    endpoint = f"http://127.0.0.1:{server.server_port}/v1/systemone"
    url = f"http://127.0.0.1:{server.server_port}/index.html"
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, args=["--disable-dev-shm-usage", "--enable-unsafe-swiftshader"])
            page = browser.new_page(viewport={"width": 1440, "height": 1000})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(url, wait_until="domcontentloaded")
            page.wait_for_function("document.querySelector('decidekit-interview').shadowRoot.querySelector('[data-action=start]')", timeout=90000)
            start_flow(page)
            page.wait_for_function("document.querySelector('decidekit-interview').shadowRoot.querySelector('.badge').textContent.includes('Rules preview')", timeout=30000)
            answer_suggestions(page)
            page.wait_for_function("document.querySelector('decidekit-interview').shadowRoot.querySelector('[data-action=complete]')", timeout=30000)
            page.screenshot(path=str(SCREENSHOTS / "review-offline.png"), full_page=True)
            page.locator('[data-action="complete"]').click()
            page.wait_for_function("Array.from(document.querySelector('decidekit-interview').shadowRoot.querySelectorAll('.kicker')).some((element) => element.textContent.includes('COMPLETE'))", timeout=30000)
            page.screenshot(path=str(SCREENSHOTS / "offline-interview.png"), full_page=True)
            assert not errors, errors

            connected = browser.new_page(viewport={"width": 1440, "height": 1000})
            connected_errors = []
            connected.on("pageerror", lambda error: connected_errors.append(str(error)))
            connected.goto(url, wait_until="domcontentloaded")
            connected.wait_for_function("document.querySelector('decidekit-interview').shadowRoot.querySelector('[data-action=start]')", timeout=90000)
            start_flow(connected, connected=True, endpoint=endpoint)
            connected.wait_for_function("document.querySelector('decidekit-interview').shadowRoot.querySelector('.badge').textContent.includes('SystemOne')", timeout=90000)
            answer_suggestions(connected)
            connected.wait_for_function("document.querySelector('decidekit-interview').shadowRoot.querySelector('[data-action=complete]')", timeout=30000)
            connected.locator('[data-action="complete"]').click()
            connected.wait_for_function("Array.from(document.querySelector('decidekit-interview').shadowRoot.querySelectorAll('.kicker')).some((element) => element.textContent.includes('COMPLETE'))", timeout=30000)
            connected.screenshot(path=str(SCREENSHOTS / "connected-interview.png"), full_page=True)
            assert any(request["authorization"] == "Bearer dummy" for request in server.seen)
            assert not connected_errors, connected_errors

            mobile = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mobile_errors = []
            mobile.on("pageerror", lambda error: mobile_errors.append(str(error)))
            mobile.goto(url, wait_until="domcontentloaded")
            mobile.wait_for_function("document.querySelector('decidekit-interview').shadowRoot.querySelector('[data-action=start]')", timeout=90000)
            start_flow(mobile)
            answer_suggestions(mobile)
            mobile.wait_for_function("document.querySelector('decidekit-interview').shadowRoot.querySelector('[data-action=complete]')", timeout=30000)
            dimensions = mobile.evaluate("({width: innerWidth, scroll: document.documentElement.scrollWidth})")
            assert dimensions["scroll"] <= dimensions["width"], dimensions
            mobile.screenshot(path=str(SCREENSHOTS / "mobile-interview.png"), full_page=True)
            assert not mobile_errors, mobile_errors
            browser.close()
        print("Offline, connected HTTP, and mobile browser flows passed")
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


if __name__ == "__main__":
    main()
