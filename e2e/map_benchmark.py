"""Compare the geographic layer to the pre-0.24 renderer on one game in Chromium.

Run from a checkout with the baseline commit in its history. Prints JSON.
Timing is informational. A pixel difference at a sampled pan fails the run.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
import threading

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
BASE = '57484cadd789e2654823ed50389d4d0f57366971'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def do_GET(self):
        if self.path not in self.baseline:
            return super().do_GET()
        blob = self.baseline[self.path]
        self.send_response(200)
        self.send_header('Content-type', 'text/javascript')
        self.send_header('Content-Length', str(len(blob)))
        self.end_headers()
        self.wfile.write(blob)


# Both use today's data, simulation, camera and assets. Only the two renderer
# modules differ. Timings exclude initial map preparation and the instrumented pan.
BENCHMARK = """async () => {
    const { loadBerlinCity } = await import('./src/inner-ring-city.js');
    const { BerlinPlaytest } = await import('./src/game-berlin-playtest.js');
    const city = await loadBerlinCity();
    const game = new BerlinPlaytest({ city, seed: 'BERLIN-1' });
    const depot = game.nodeById(game.depotNodeId);
    const variants = await Promise.all(['?base', ''].map(async suffix => {
        const { Renderer } = await import('./src/render.js' + suffix);
        const { drawGeographicMap } = await import('./src/render-geographic.js' + suffix);
        const canvas = document.createElement('canvas');
        canvas.getBoundingClientRect = () => ({width: 900, height: 650});
        const r = new Renderer(canvas, game, {nativeMap: false, minimumMapBand: 'district'});
        r.buildingDetails = null;
        drawGeographicMap(r);
        return { r, paint: () => drawGeographicMap(r), name: suffix ? 'baseline' : 'working' };
    }));
    const slices = [];
    for (const scale of [0.14, 0.7, 1.5, 3.2]) {
        const differences = [];
        for (const variant of variants) {
            const {r} = variant;
            r.offsetX = 450 - depot.x * scale;
            r.offsetY = 325 - depot.y * scale;
            r.scale = scale;
            r.zoom = scale / r.fitScale;
            variant.paint();
            variant.times = [];
            variant.measured = variant.drawn = 0;
        }
        for (let i = 0; i < 12; i++) {
            for (const variant of i % 2 ? [...variants].reverse() : variants) {
                const {r} = variant;
                r.offsetX += 6;
                const c = r.geographicLayers.canvas.getContext('2d');
                if (i === 0) {
                    const proto = CanvasRenderingContext2D.prototype;
                    c.measureText = (...a) => { variant.measured++; return proto.measureText.apply(c, a); };
                    c.fillText = (...a) => { variant.drawn++; return proto.fillText.apply(c, a); };
                    variant.paint();
                    delete c.measureText;
                    delete c.fillText;
                } else {
                    variant.paint();
                    variant.times.push(r.renderStats.mapPaintMs);
                }
            }
            if ([0, 5, 11].includes(i)) {
                const [a, b] = variants.map(v => v.r.geographicLayers.canvas.toDataURL());
                if (a !== b) differences.push(i);
            }
        }
        slices.push({scale, differences, results: variants.map(({name, measured, drawn, times}) =>
            ({ name, measured, drawn, medianMs: times.sort((a,b) => a-b)[5] }))});
    }
    for (const {r} of variants) r.dispose();
    return slices;
}"""


def main():
    Handler.baseline = {}
    for path in ('src/render.js', 'src/render-geographic.js'):
        data = subprocess.check_output(['git', 'show', f'{BASE}:{path}'], cwd=ROOT)
        Handler.baseline['/' + path + '?base'] = data.replace(
            b'./render-geographic.js', b'./render-geographic.js?base')
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(ROOT))) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(args=['--disable-gpu'])
                page = browser.new_page(viewport={'width': 1400, 'height': 900})
                page.goto(f'http://127.0.0.1:{server.server_port}/privacy.html')
                slices = page.evaluate(BENCHMARK)
                print(json.dumps({'chromium': browser.version, 'baseline': BASE, 'slices': slices}, indent=2))
                browser.close()
        finally:
            server.shutdown()
            thread.join(timeout=5)
    if any(s['differences'] for s in slices):
        raise SystemExit('Sampled geographic layer changed. Inspect the reported pan indices.')


if __name__ == '__main__':
    main()
