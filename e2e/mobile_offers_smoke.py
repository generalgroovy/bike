"""Use real touch coordinates so a displaced second tap cannot be hidden by a locator."""
import unittest

from playwright.sync_api import expect
import playtest_smoke as desk


class MobileOffersAcceptance(unittest.TestCase):
    setUpClass = classmethod(desk.PlaytestAcceptance.setUpClass.__func__)
    tearDownClass = classmethod(desk.PlaytestAcceptance.tearDownClass.__func__)
    tearDown = desk.PlaytestAcceptance.tearDown
    network_guard = desk.PlaytestAcceptance.network_guard
    game = desk.PlaytestAcceptance.game
    dispatch_snapshot = desk.PlaytestAcceptance.dispatch_snapshot

    def setUp(self):
        self.context = self.browser.new_context(
            viewport={'width': 390, 'height': 730}, has_touch=True, is_mobile=True, reduced_motion='reduce')
        self.addCleanup(self.context.close)
        self.errors, self.external, self.failed_responses = [], [], []
        self.page = self.context.new_page()
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.on('response', lambda r: self.failed_responses.append(r.url) if r.status >= 400 else None)
        self.context.route('**/*', self.network_guard)
        self.page.goto(self.base + '/index.html?city=berlin&mode=training&seed=BERLIN-1')
        expect(self.page.locator('#intro')).to_be_visible(timeout=60000)

    def preview_with_finger(self):
        page = self.page
        before = self.dispatch_snapshot()
        button = page.locator('[data-radio=open]')
        box = button.bounding_box()
        x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        nav = page.locator('.mobile-desk-nav').bounding_box()
        self.assertLessEqual(box['y'] + box['height'], nav['y'])
        page.touchscreen.tap(x, y)
        expect(page.locator('#broadcast-preview')).to_be_visible()
        self.assertEqual(self.dispatch_snapshot(), before)
        rider = page.locator('#forecast-rider').bounding_box()
        row = page.locator('.radio-choices').bounding_box()
        self.assertGreaterEqual(rider['y'], row['y'] + row['height'])
        self.assertLessEqual(rider['y'] + rider['height'], nav['y'])
        target = button.bounding_box()
        self.assertTrue(button.evaluate(
            '(button, [x, y]) => button.contains(document.elementFromPoint(x, y))', [x, y]),
            f'Send call moved away from {(x, y)} on {page.viewport_size}: {box} to {target}')
        return x, y

    def test_map_shortcut_exposes_the_first_call_even_on_a_short_screen(self):
        page = self.page
        page.locator('#prepare-shift').tap()
        expect(page.locator('#game-canvas')).to_be_in_viewport()
        link = page.locator('.mobile-desk-nav a[href="#contract-title"]')
        before = self.dispatch_snapshot()
        # A wider system font used to push the second tap below Send call.
        for width, height, font in [(320, 568, ''), (320, 568, 'DejaVu Sans, monospace'), (390, 750, '')]:
            page.set_viewport_size({'width': width, 'height': height})
            page.evaluate('font => document.documentElement.style.fontFamily = font', font)
            expect(link).to_have_text('Offer D0')
            link.tap()
            coach = page.locator('#first-call-detail').bounding_box()
            self.assertGreaterEqual(coach['y'], page.locator('.desk-toolbar').bounding_box()['height'])
            self.assertEqual(self.dispatch_snapshot(), before)
            point = self.preview_with_finger()
            coach = page.locator('#first-call-detail').bounding_box()
            self.assertGreaterEqual(coach['y'], page.locator('.desk-toolbar').bounding_box()['height'])
            if width == 320:
                page.locator('#cancel-preview').tap()
        page.touchscreen.tap(*point)
        self.assertEqual(self.game('g.actions'), [{'type':'radio', 'channel':'open', 'tick':0, 'jobId':'d0'}])
        expect(link).to_have_text('Offer')
        expect(page.locator('#follow-call')).to_contain_text('Next unsent')
        page.locator('#follow-call').tap()
        expect(page.locator('#contract-title')).to_have_text('Job D1')
        self.assertEqual(self.game('g.radioUsed()'),1)

    def test_two_taps_on_a_no_fit_preview_do_not_pass_an_optional_offer(self):
        page = self.page
        page.locator('#open-advanced').tap()
        page.locator('[data-advanced=returns]').tap()
        outbound = page.locator('#special-choices [data-leg=out]')
        outbound.tap()
        page.touchscreen.tap(*self.preview_with_finger())
        page.locator('#pause').tap()
        expect(outbound).to_contain_text('Riding', timeout=8000)
        page.locator('#pause').tap()
        page.locator('.mobile-desk-nav a[href="#work-title"]').tap()
        solo = page.locator('#special-choices [data-leg=single]')
        solo.tap()
        job_id = self.game('g.selectedDeliveryId')
        point = self.preview_with_finger()
        expect(page.locator('#forecast-rider')).to_have_text('No likely volunteer')
        page.touchscreen.tap(*point)
        self.assertEqual(self.game('g.selectedDeliveryId'), job_id)
        expect(solo).to_contain_text('On air')
        page.locator('#pass-offer').tap()
        expect(solo).to_contain_text('Passed')


if __name__ == '__main__':
    unittest.main(verbosity=2)
