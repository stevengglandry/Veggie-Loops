"""Run with VeggieLoops served on :49341 and Python Playwright installed."""
import os
import wave
from playwright.sync_api import expect, sync_playwright

URL = "http://localhost:49341/VeggieLoops.html"

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    phone = browser.new_context(**p.devices["Pixel 7"], accept_downloads=True)
    page = phone.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(URL)
    expect(page.locator("#mobile-studio")).to_be_visible()
    expect(page.locator("body > main")).to_be_hidden()
    assert page.evaluate("document.documentElement.scrollWidth === window.innerWidth")
    expect(page.locator("#mobile-step-grid button").first).to_be_visible()
    assert page.locator("#mobile-step-grid button").first.bounding_box()["height"] >= 44
    initial = page.locator("#mobile-step-grid button").first.get_attribute("aria-pressed")
    page.locator("#mobile-step-grid button").first.tap()
    expect(page.locator("#mobile-step-grid button").first).to_have_attribute(
        "aria-pressed", "false" if initial == "true" else "true")
    page.locator("#mobile-undo").tap()
    expect(page.locator("#mobile-step-grid button").first).to_have_attribute("aria-pressed", initial)

    page.get_by_role("button", name="Project", exact=True).tap()
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="Load demo beat", exact=True).tap()
    expect(page.locator("#mobile-track option")).to_have_count(3)
    page.get_by_role("button", name="Steps", exact=True).tap()
    page.locator("#mobile-bar").select_option("1")
    second_bar = page.get_by_role("button", name="Step 2, bar 2", exact=True)
    second_bar.tap()
    assert page.evaluate("state.tracks[0].grid[Number(document.querySelector('#mobile-lane').value)][17].on") == (
        second_bar.get_attribute("aria-pressed") == "true")
    page.locator("#mobile-play").tap()
    expect(page.locator("#mobile-play")).to_have_text("Stop")
    expect(page.locator("#mobile-step-grid .mobile-now")).to_have_count(1, timeout=6_000)
    page.locator("#mobile-play").tap()
    expect(page.locator("#mobile-play")).to_have_text("Play")

    page.get_by_role("button", name="Pads", exact=True).tap()
    expect(page.locator("#mobile-pad-grid button")).to_have_count(16)
    page.locator("#mobile-pad-grid button").first.tap()
    assert page.evaluate("audioCtx.state === 'running'")
    page.locator("#mobile-bank").tap()
    expect(page.locator("#mobile-bank")).to_have_text("Bank B")

    page.get_by_role("button", name="Scenes", exact=True).tap()
    page.locator("#mobile-scene-save").tap()
    expect(page.locator("#mobile-scene-info")).to_have_text("Saved Scene 1.")
    page.locator("#chain-add").tap()
    expect(page.locator("#chain-blocks li")).to_have_count(1)
    page.locator("#chain-play").tap()
    expect(page.locator("#mobile-play")).to_have_text("Stop")
    page.locator("#chain-play").tap()
    expect(page.locator("#mobile-play")).to_have_text("Play")
    page.get_by_role("button", name="Project", exact=True).tap()
    with page.expect_download(timeout=20_000) as saved:
        page.get_by_role("button", name="Export loop WAV", exact=True).tap()
    with wave.open(saved.value.path().as_posix(), "rb") as audio:
        assert audio.getnframes() == 4 * audio.getframerate()
        assert any(audio.readframes(audio.getnframes()))
    for width in (320, 360, 430):
        page.set_viewport_size({"width": width, "height": 790})
        for view in ("Steps", "Pads", "Scenes", "Project"):
            page.get_by_role("button", name=view, exact=True).tap()
            assert page.evaluate("document.documentElement.scrollWidth === window.innerWidth"), (width, view)
    assert not errors, errors
    desktop = browser.new_page(viewport={"width": 1440, "height": 900})
    desktop.goto(URL)
    expect(desktop.locator("#mobile-studio")).to_be_hidden()
    expect(desktop.locator("body > main")).to_be_visible()
    browser.close()
    print("Passed: narrow Android viewports, step edit and undo, playback, pads, scenes, WAV, desktop layout")
