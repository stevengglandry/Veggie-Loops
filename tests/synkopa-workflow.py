"""Run with an HTTP server on :49341 and Python Playwright installed.
Set CHROMIUM_PATH to use a system Chromium; otherwise use Playwright's browser.
"""
import os
import wave
from playwright.sync_api import expect, sync_playwright

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    page = browser.new_page(accept_downloads=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("http://localhost:49341/VeggieLoops.html")
    page.locator("#bpm-input").fill("131")
    page.locator("#bpm-input").dispatch_event("change")
    page.once("dialog", lambda dialog: dialog.dismiss())
    page.locator("#load-demo-btn").click()
    expect(page.locator("#bpm-input")).to_have_value("131")
    page.once("dialog", lambda dialog: dialog.accept())
    page.locator("#load-demo-btn").click()
    expect(page.locator("#bpm-input")).to_have_value("120")
    assert page.evaluate("state.tracks.some(track => track.arp.enabled) && state.fxUnits.length > 0")
    assert page.evaluate("state.tracks[0].grid.some(row => row.some(step => step?.on))")

    with page.expect_download(timeout=20_000) as saved:
        page.locator("#wav-export-btn").click()
    assert saved.value.suggested_filename.endswith(".wav")
    with wave.open(saved.value.path().as_posix(), "rb") as audio:
        assert audio.getnchannels() == 2 and audio.getsampwidth() == 2
        assert audio.getnframes() == audio.getframerate() * 4
        assert any(audio.readframes(audio.getnframes()))

    scenes = page.locator("#scene-container button")
    scenes.nth(0).click(modifiers=["Shift"])
    scenes.nth(1).click(modifiers=["Shift"])
    page.locator("#chain-scene-picker").select_option("0")
    page.locator("#chain-add").click()
    page.locator("#chain-scene-picker").select_option("1")
    page.locator("#chain-add").click()
    blocks = page.locator("#chain-blocks li")
    blocks.nth(1).get_by_role("button", name="Move earlier", exact=False).click()
    expect(blocks.nth(0)).to_contain_text("Scene 2")
    blocks.nth(0).locator("input").fill("2")
    blocks.nth(0).locator("input").press("Tab")
    blocks.nth(0).get_by_role("button", name="Make Unique", exact=False).click()
    expect(blocks.nth(0)).to_contain_text("Scene 3")
    expect(blocks.nth(0).locator("input")).to_have_value("2")
    assert page.evaluate("state.scenes[1].tracks !== state.scenes[2].tracks")

    with page.expect_download() as saved:
        page.locator("#save-btn").click()
    session_path = saved.value.path()
    page.reload()
    page.locator("#session-load-input").set_input_files(session_path)
    expect(page.locator("#chain-blocks li")).to_have_count(2)
    expect(blocks.nth(0)).to_contain_text("Scene 3")
    expect(blocks.nth(0).locator("input")).to_have_value("2")

    page.locator("#chain-play").click()
    expect(page.locator("#chain-status")).to_contain_text("Playing Scene 3")
    expect(page.locator("#chain-status")).to_contain_text("Playing Scene 1", timeout=11_000)
    expect(page.locator("#chain-status")).to_have_text("Chain finished.", timeout=6_000)
    expect(page.locator("#play-btn")).to_have_text("PLAY")
    page.locator("#chain-play").click()
    expect(page.locator("#chain-play")).to_have_text("Stop Chain")
    page.locator("#chain-play").click()
    expect(page.locator("#chain-status")).to_have_text("Chain stopped.")
    assert not errors, errors
    browser.close()
    print("Passed: demo consent, WAV data and duration, Scene Chain editing, persistence and transport")
