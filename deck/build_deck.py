"""Render deck.html to a 3-page PDF. Usage: python3 build_deck.py "Your Name" [out.pdf]"""
import asyncio, sys, pathlib, urllib.parse
from playwright.async_api import async_playwright
name = sys.argv[1] if len(sys.argv) > 1 else ''
out = sys.argv[2] if len(sys.argv) > 2 else 'RISA_Growth_APM_CampusFest.pdf'
here = pathlib.Path(__file__).resolve().parent
async def main():
    async with async_playwright() as p:
        import os
        exe = '/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
        b = await p.chromium.launch(executable_path=exe, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1600, 'height': 900})
        url = (here / 'deck.html').as_uri() + ('?name=' + urllib.parse.quote(name) if name else '')
        await pg.goto(url); await pg.wait_for_timeout(600)
        over = await pg.evaluate("[...document.querySelectorAll('.s')].map(s=>[s.scrollHeight,s.clientHeight])")
        print('page heights (scroll vs box):', over)
        await pg.pdf(path=str(here / out), width='1600px', height='900px', print_background=True, margin={'top': '0', 'bottom': '0', 'left': '0', 'right': '0'})
        for i in range(3):
            await pg.evaluate(f"window.scrollTo(0,{i*900})")
            await pg.screenshot(path=str(here / f'slide{i+1}.png'), clip={'x': 0, 'y': i*900, 'width': 1600, 'height': 900}, full_page=True)
        await b.close()
asyncio.run(main())
