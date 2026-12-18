"""Keyboard and seller checks for a reviewed local CRM fixture, offline."""
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright


def check(page, url, today):
    page.goto(url)
    seller = page.get_by_role("combobox", name="Seller")
    names = page.locator("tbody td:first-child")
    page.keyboard.press("Tab")
    expect(seller).to_be_focused()
    expect(names).to_have_text(["Customer 1", "Customer 2"] if today else ["Customer 1"])
    page.keyboard.press("ArrowDown")
    expect(names).to_have_text(["Customer 5"])
    page.keyboard.press("ArrowUp")
    page.keyboard.press("Tab")
    expect(page.get_by_role("button", name="Complete follow-up 1")).to_be_focused()
    page.keyboard.press("Enter")
    if today:
        expect(names).to_have_text(["Customer 2"])
        expect(page.get_by_role("button", name="Complete follow-up 2")).to_be_focused()
        page.keyboard.press("Space")
    expect(names).to_have_count(0)
    expect(seller).to_be_focused()
    expect(page.get_by_role("status")).to_have_text("0 open")
    page.keyboard.press("ArrowDown")
    expect(names).to_have_text(["Customer 5"])
    if today:
        page.reload()
        seller.focus()
        page.keyboard.press("Tab")
        page.keyboard.press("Tab")
        page.keyboard.press("Enter")
        expect(names).to_have_text(["Customer 1"])
        expect(page.get_by_role("button", name="Complete follow-up 1")).to_be_focused()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            page = browser.new_page(offline=True, timezone_id="America/Toronto")
            check(page, (Path(sys.argv[1]).resolve() / "index.html").as_uri(), sys.argv[2] == "2")
            print(f"Chromium {browser.version}: v{sys.argv[2]} keyboard, removal and focus passed")
        except AssertionError as error:
            print(error, file=sys.stderr)
            sys.exit(2)
        finally:
            browser.close()
