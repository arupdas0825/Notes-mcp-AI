"""Run from the repository root with Playwright and Chromium."""
import os

import subprocess
import sys
import tempfile
import time
from playwright.sync_api import sync_playwright, expect

url = 'http://127.0.0.1:8124'
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    env = dict(os.environ,DATABASE=tmp+'/browser.sqlite',APP_ORIGIN=url,OPENAI_API_KEY='')
    server = subprocess.Popen([sys.executable,'-m','uvicorn','main:app','--port','8124','--no-access-log'],env=env)
    try:
        browser = pw.chromium.launch()
        p = browser.new_page()
        p.set_default_timeout(5000)
        p.on('pageerror',lambda err: print('Page error',err))
        p.on('dialog',lambda dialog: dialog.accept())
        time.sleep(1.8)
        p.goto(url)
        def click(name):
            p.get_by_role('button',name=name,exact=True).first.click()
        def fill(name,text):
            p.locator(f'[name="{name}"]').fill(text)
        fill('email','learner@example.org')
        fill('password','temporary passphrase')
        click('Get started →')
        click('＋ Workspace')
        fill('name','German Learning')
        click('Save workspace')
        click('＋ New note / Import')
        fill('title','Greetings')
        p.locator('#file').set_input_files(dict(name='lesson.txt',mimeType='text/plain',buffer='Hallo · হ্যালো <script>'.encode()))
        click('Save note')
        expect(p.locator('.entry')).to_contain_text('Day 1')
        expect(p.locator('#body')).to_have_value('Hallo · হ্যালো <script>')
        p.locator('#body').fill('Guten Morgen')
        expect(p.locator('#state')).to_have_text('Saved')
        p.reload()
        expect(p.locator('#body')).to_have_value('Guten Morgen')
        p.locator('#query').fill('Morgen')
        expect(p.locator('.entry')).to_contain_text('Guten Morgen')
        with p.expect_download() as d:
            click('Export .md')
        assert 'Guten Morgen' in d.value.path().read_text()
        click('MCP access · 0')
        click('Issue 24-hour token')
        click('Manage tokens')
        click('Revoke')
        expect(p.locator('#modal')).to_contain_text('No active tokens')
        click('Close')
        p.set_viewport_size(dict(width=390,height=844))
        click('← Notes')
        p.locator('.entry').click()
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        p.locator('#detail [data-action=trash]').click()
        click('☰ Menu')
        click('Sign out')
        click('Already registered? Sign in')
        fill('email','learner@example.org')
        fill('password','temporary passphrase')
        click('Sign in')
        click('☰ Menu')
        click('Trash')
        p.locator('.entry').click()
        click('Delete forever')
        expect(p.locator('.entry')).to_have_count(0)
        print('Desktop and mobile browser checks passed')
    finally:
        server.terminate()
        server.wait()
