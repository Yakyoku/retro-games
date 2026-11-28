"""Mouse-only trip through the PC build. Start a local HTTP server before running."""
import argparse
import json
import os
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("origin", nargs="?", default="http://localhost:3000")
parser.add_argument("--chromium", default="/usr/bin/chromium")
parser.add_argument("--scale", type=float, default=0.45, help="Render scale for CPU-only Chromium")
args = parser.parse_args()
os.environ.setdefault("EGL_PLATFORM", "surfaceless")
os.environ.setdefault("LIBGL_ALWAYS_SOFTWARE", "1")
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=args.chromium, args=[
        "--use-gl=angle", "--use-angle=gl-egl", "--ignore-gpu-blocklist", "--disable-dev-shm-usage",
    ])
    page = browser.new_page(viewport={"width": 700, "height": 500}, device_scale_factor=args.scale)
    page.set_default_timeout(90000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(args.origin.rstrip("/") + "/experiments/01-pc/")
    page.wait_for_function("window.earthReady")

    def click(selector):
        page.locator(selector).first.click(force=True)

    def read(key):
        return page.evaluate("(key)=>JSON.parse(localStorage.getItem('hidden-world:earth-core:'+key))", key)

    click("#start")
    click(".choice")
    click("#menu")
    click("#dismiss")
    click("#photo")
    click("#snap")
    click("#dismiss")
    click("#fast")
    for zone, answer in enumerate([0, 1, 2, 0, 1, 2]):
        if zone:
            click(".choice")
        click("#scan")
        page.wait_for_function("document.querySelector('#toast')?.innerText.includes('とどいた')")
        click("#collect")
        if page.locator(".choice").count():
            click(f'.choice[data-index="{answer}"]')
        click("#dismiss")
        click("#book")
        assert page.locator("#sheet img").count() >= zone + 1
        click("#dismiss")
        page.wait_for_selector("#overlay", state="hidden")
        page.mouse.move(380, 155)
        page.mouse.down()
        try:
            page.wait_for_function("!document.querySelector('#overlay').hidden", timeout=600000)
        finally:
            page.mouse.up()
        print("layer", zone + 1, json.dumps(read("voyage")), flush=True)
    state = read("voyage")
    assert state["finished"] and state["samples"] == state["notes"] == 63
    assert "p0" in read("photos")
    page.reload()
    page.wait_for_function("window.earthReady")
    assert read("voyage") == state
    assert not errors, errors
    print("Mouse journey and persisted journal verified.")
    browser.close()
