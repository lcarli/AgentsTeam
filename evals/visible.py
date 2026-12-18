"""Optional Chromium measurements for a trusted local checkout, not a CI dependency."""
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import perf_counter

from playwright.sync_api import sync_playwright


def delivery(browser, fixture, hook):
    with TemporaryDirectory(prefix="atlas-delivery-") as temp:
        root = Path(temp)
        evidence = root / ".agentsteam" / "evidence.json"
        evidence.parent.mkdir()
        shutil.copyfile(fixture / ".agentsteam" / evidence.name, evidence)
        shutil.copytree(fixture / "sessions", root / "sessions")
        shutil.copyfile(fixture / "index.json", root / "index.json")
        env = dict(os.environ, AGENTSTEAM_BOARD="on", AGENTSTEAM_BOARD_DIR=temp, COPILOT_HOME=temp)

        def render():
            subprocess.run(["node", hook, "render"], cwd=root, env=env, check=True)

        def tab_to(page, selector, reverse=False):
            for _ in range(40):
                if page.locator(selector + ":focus").count():
                    return
                page.keyboard.press("Shift+Tab" if reverse else "Tab")
            raise AssertionError("Unreachable by keyboard: " + selector)

        render()
        for live in (False, True):
            context = browser.new_context(offline=True, viewport={"width": 390 if not live else 1280, "height": 800})
            try:
                page = context.new_page()
                page.goto((root / ("board.html" if live else "board.snapshot.html")).as_uri())
                page.locator("main").wait_for(state="visible")
                page.evaluate("window.deliveryProbe = true")
                assert "1/1 requirements verified" in page.locator(".delivery:visible").inner_text()
                tab_to(page, '[data-conv-filter="2"]')
                page.keyboard.press("Enter")
                assert "No mapped requirements here" in page.locator(".delivery:visible").inner_text()
                tab_to(page, '[data-conv-filter="1"]')
                page.keyboard.press("Enter")
                target = "#evidence-1-AC-01"
                tab_to(page, target, reverse=True)
                page.keyboard.press("Enter")
                drawer = page.locator("#drawer")
                assert "4/4" in drawer.inner_text()
                if live:
                    spec = json.loads(evidence.read_text())
                    spec["artifacts"]["filter"] = "b" * 64
                    evidence.write_text(json.dumps(spec))
                    render()
                    page.wait_for_function("id => document.querySelector(id)?.textContent.includes('stale')", arg=target)
                    assert drawer.is_visible() and page.evaluate("window.deliveryProbe === true")
                page.keyboard.press("Escape")
                page.locator(target + ":focus").wait_for(timeout=3000)
                assert page.locator('[data-conv-filter="1"]').get_attribute("aria-pressed") == "true"
                assert page.locator(".delivery:visible").evaluate("el => el.scrollWidth <= el.clientWidth")
                if live:
                    assert "0/1 requirements verified" in page.locator(".delivery:visible").inner_text()
                print("Delivery navigation passed:", "live" if live else "snapshot", browser.version, flush=True)
            finally:
                context.close()


def visible(browser, checkout, count, samples):
    with TemporaryDirectory(prefix="atlas-visible-") as temp:
        root = Path(temp)
        board = root / "board"
        env = dict(os.environ, AGENTSTEAM_BOARD="on", AGENTSTEAM_BOARD_DIR=str(board),
                   COPILOT_HOME=str(root), AGENTSTEAM_MEMORY_HOME=str(root / "memory"))
        subprocess.run(["node", "-e", "require('./evals/benchmark.cjs').seed(process.argv[1], +process.argv[2])",
                        str(board), str(count)], cwd=checkout, env=env, check=True)
        hook = ["node", checkout / "scripts" / "board.cjs"]
        subprocess.run([*hook, "render"], cwd=root, env=env, check=True)
        session = board / "sessions" / "synthetic-1.jsonl"
        baseline = session.read_bytes()
        context = browser.new_context(offline=True)
        page = context.new_page()
        try:
            page.goto((board / "board.html").as_uri())
            page.locator("main").wait_for(state="visible")
            durations = []
            for i in range(samples + 1):
                session.write_bytes(baseline)
                label = f"Latency sample {i}."
                event = json.dumps({"cwd": temp, "sessionId": "synthetic-1", "timestamp": 1900000000000 + i,
                                    "toolName": "task", "toolCallId": f"trial-{i}", "agentType": "agentsteam:helena",
                                    "toolArgs": {"agent_type": "agentsteam:rafael", "description": label}})
                start = perf_counter()
                subprocess.run([*hook, "preToolUse"], cwd=root, input=event, text=True, env=env, check=True)
                page.wait_for_function("""label => [...document.querySelectorAll('[data-lane="progress"] .title')]
                    .some(el => el.getClientRects().length && el.textContent.includes(label))""", arg=label, timeout=15000)
                page.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))")
                if i:
                    durations.append((perf_counter() - start) * 1000)
            durations.sort()
            snapshot = context.new_page()
            snapshot.goto((board / "board.snapshot.html").as_uri())
            contents = """() => ['overview','stats','board','tasks','events','calls']
                .map(id => document.getElementById(id).innerHTML.replaceAll(' aria-current="true"', ''))"""
            for i, (before, after) in enumerate(zip(snapshot.evaluate(contents), page.evaluate(contents))):
                if before != after:
                    raise AssertionError(f"Incremental region {i} diverged: lengths {len(before)}, {len(after)}")
            return {"conversations": count, "samples": samples,
                    "visibleMs": {f"p{p}": round(durations[math.ceil(samples * p / 100) - 1], 2) for p in (50, 95)}}
        finally:
            context.close()


if __name__ == "__main__":
    if sys.argv[1:2] == ["--delivery"]:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            try:
                delivery(browser, Path(sys.argv[2]), Path(sys.argv[3]))
            finally:
                browser.close()
        sys.exit()
    checkout = Path(sys.argv[1]).resolve() if len(sys.argv) >= 2 else Path(__file__).resolve().parents[1]
    samples = int(sys.argv[2]) if len(sys.argv) >= 3 else 100
    if samples < 1:
        raise ValueError("Positive sample count required")
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            print("Chromium", browser.version, flush=True)
            for count in (list(map(int, sys.argv[3:])) or [1, 50, 200]):
                print(json.dumps(visible(browser, checkout, count, samples)), flush=True)
        finally:
            browser.close()
