"""Postcard acceptance: opening, a real simulated shift, exact retry and local keepsakes."""
import json
import re
import unittest
from pathlib import Path
from playwright.sync_api import expect
import playtest_smoke as desk

REPORTS = desk.ROOT / 'reports' / 'browser' / 'postcards'


class PostcardAcceptance(unittest.TestCase):
    city = 'berlin'
    setUpClass = classmethod(desk.PlaytestAcceptance.setUpClass.__func__)
    tearDownClass = classmethod(desk.PlaytestAcceptance.tearDownClass.__func__)
    setUp = desk.PlaytestAcceptance.setUp
    tearDown = desk.PlaytestAcceptance.tearDown
    network_guard = desk.PlaytestAcceptance.network_guard
    game = desk.PlaytestAcceptance.game
    start = desk.PlaytestAcceptance.start
    wait_rider_acceptance = desk.PlaytestAcceptance.wait_rider_acceptance
    dispatch_snapshot = desk.PlaytestAcceptance.dispatch_snapshot

    def remember_prepared_desk(self):
        return self.page.evaluate('''async()=>{
            const {Game}=await import('/src/game.js');
            const {Renderer}=await import('/src/render.js');
            window.preparedDesk={Game,Renderer,game:Game.lastInstance,renderer:Renderer.lastInstance,
                record:JSON.stringify(Game.lastInstance.exportRun()),
                created:performance.getEntriesByName('send-it:game-created').length};
            return {record:Game.lastInstance.exportRun(),created:preparedDesk.created};
        }''')

    def prepared_desk_state(self):
        return self.page.evaluate('''()=>({
            sameGame:preparedDesk.Game.lastInstance===preparedDesk.game,
            sameRenderer:preparedDesk.Renderer.lastInstance===preparedDesk.renderer,
            sameRecord:JSON.stringify(preparedDesk.Game.lastInstance.exportRun())===preparedDesk.record,
            paused:preparedDesk.Game.lastInstance.paused,
            created:performance.getEntriesByName('send-it:game-created').length
        })''')

    def test_first_call_teaches_preview_confirm_start_then_gets_out_of_the_way(self):
        REPORTS.mkdir(parents=True, exist_ok=True)
        for width in [1280, 390, 320]:
            self.page.set_viewport_size({'width':width, 'height':720})
            expect(self.page.locator('#prepare-shift')).to_be_visible()
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), width)
            self.page.screenshot(path=str(REPORTS / f'setup-{width}.png'))
        self.page.set_viewport_size({'width':1280, 'height':720})
        self.start()
        expect(self.page.locator('#first-call-coach')).to_have_attribute('data-step', 'preview')
        expect(self.page.locator('#first-call-action')).to_be_hidden()
        before = self.dispatch_snapshot()
        radio = self.page.locator('[data-radio="open"]')
        radio.focus()
        expect(radio).to_be_focused()
        self.assertEqual(self.dispatch_snapshot(), before)
        self.page.keyboard.press('Enter')
        expect(self.page.locator('#first-call-coach')).to_have_attribute('data-step', 'confirm')
        expect(self.page.locator('#forecast-state')).to_have_text('PREVIEW · NOT SENT')
        expect(radio.locator('strong')).to_have_text('Send call ↗')
        expect(self.page.locator('#first-call-action')).to_be_hidden()
        self.assertEqual(self.game('g.radioUsed()'), 0)
        for width in [1280, 390, 320]:
            self.page.set_viewport_size({'width':width, 'height':720})
            if width != 1280:
                # Re-open through the actual control so mobile uses its normal
                # preview reveal position, with no test-only scrolling shortcut.
                self.page.locator('#cancel-preview').click()
                radio.click()
            expect(self.page.locator('#forecast-state')).to_have_text('PREVIEW · NOT SENT')
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), width)
            self.assertEqual(self.dispatch_snapshot(), before)
            self.page.screenshot(path=str(REPORTS / f'preview-{width}.png'))
        self.page.set_viewport_size({'width':1280, 'height':720})
        radio.focus()
        self.page.keyboard.press('Enter')
        expect(self.page.locator('#first-call-coach')).to_have_attribute('data-step', 'start')
        self.assertTrue(self.game("g.couriers.every(c=>c.phase==='idle')"))
        self.page.locator('#pause').focus()
        expect(self.page.locator('#pause')).to_be_focused()
        self.page.keyboard.press('Enter')
        self.wait_rider_acceptance()
        expect(self.page.locator('#radio-event-label')).to_have_text('ACCEPTED')
        owner = self.game("(()=>{const c=g.courierById(g.deliveryById('d0').courierId);return {id:c.id,name:c.name,bike:c.bikeType};})()")
        reply = self.page.locator('#radio-lines .radio-bubble[data-speaker="rider"]')
        expect(reply).to_have_attribute('data-rider', owner['id'])
        expect(reply.locator('strong')).to_contain_text(owner['name'])
        expect(reply.locator('svg.bike-icon')).to_have_count(1)
        expect(reply.locator('svg.bike-icon')).to_have_attribute('data-bike-type', owner['bike'])
        expect(self.page.locator('#delivery-target')).to_have_text('1 / 6 delivered', timeout=45000)
        expect(self.page.locator('#first-call-coach')).to_be_hidden()
        self.page.locator('#pause').click()
        REPORTS.mkdir(parents=True, exist_ok=True)
        self.page.screenshot(path=str(REPORTS / 'first-delivery.png'))

    def test_unchanged_prepare_reuses_the_unopened_desk_but_new_shift_never_does(self):
        # setUp enters without a district parameter. Training's normalized
        # locality must also be selected, otherwise unchanged setup rebuilds.
        self.assertEqual(self.game('g.startRegion'), 'mitte')
        self.assertEqual(self.page.locator('#start-region').input_value(), 'mitte')
        initial = self.remember_prepared_desk()
        self.assertEqual(initial['created'], 1)
        self.start()
        reused = self.prepared_desk_state()
        self.assertEqual(reused, {
            'sameGame':True, 'sameRenderer':True, 'sameRecord':True,
            'paused':True, 'created':initial['created']
        })
        self.assertEqual(self.game('g.exportRun()'), initial['record'])
        self.page.locator('#desk-menu summary').click()
        self.page.locator('#new-shift').click()
        expect(self.page.locator('#intro')).to_be_visible()
        self.page.locator('#prepare-shift').click()
        expect(self.page.locator('#intro')).to_be_hidden()
        fresh = self.prepared_desk_state()
        self.assertFalse(fresh['sameGame'])
        self.assertFalse(fresh['sameRenderer'])
        self.assertFalse(fresh['sameRecord'])
        self.assertTrue(fresh['paused'])
        self.assertEqual(fresh['created'], initial['created'] + 1)
        self.assertEqual(self.game('g.tick'), 0)
        self.assertNotEqual(self.game('g.seed'), initial['record']['seed'])
        REPORTS.mkdir(parents=True, exist_ok=True)
        (REPORTS / 'prepare-reuse.json').write_text(json.dumps({
            'noDistrictResolvedTo':'mitte', 'unchangedPrepare':reused,
            'explicitNewShift':fresh
        }, indent=2), encoding='utf-8')
        self.page.evaluate('delete window.preparedDesk')

    def test_changed_initial_mode_or_locality_builds_the_requested_desk(self):
        for field, value, mode, locality in [
            ('#shift-length', 'standard', 'standard', 'mitte'),
            ('#start-region', 'moabit', 'training', 'moabit'),
        ]:
            with self.subTest(field=field):
                if field == '#start-region':
                    # A fresh initial setup is necessary: explicit New shift
                    # has a separate force-new rule and cannot prove this guard.
                    self.page.goto(self.base + '/?seed=BERLIN-1&mode=training&city=berlin&district=mitte')
                    expect(self.page.locator('#intro')).to_be_visible(timeout=30000)
                initial = self.remember_prepared_desk()
                self.page.locator(field).select_option(value)
                self.assertTrue(self.prepared_desk_state()['sameRecord'])
                self.page.locator('#prepare-shift').click()
                expect(self.page.locator('#intro')).to_be_hidden()
                changed = self.prepared_desk_state()
                self.assertFalse(changed['sameGame'])
                self.assertFalse(changed['sameRenderer'])
                self.assertTrue(changed['paused'])
                self.assertEqual(changed['created'], initial['created'] + 1)
                self.assertEqual(self.game('g.mode'), mode)
                self.assertEqual(self.game('g.startRegion'), locality)
                self.assertEqual(self.game('g.seed'), initial['record']['seed'])
                self.assertEqual(self.game('g.ruleset'), initial['record']['ruleset'])
                self.assertEqual(self.game('g.tick'), 0)
                self.page.evaluate('delete window.preparedDesk')

    def test_stamps_modal_holds_clock_without_recording_actions_and_fits_small_screens(self):
        self.start('standard')
        self.page.locator('#pause').click()
        self.page.locator('#postcard-progress').click()
        expect(self.page.locator('#postcard-dialog')).to_be_visible()
        before = self.dispatch_snapshot()
        self.page.wait_for_timeout(350)
        self.assertEqual(self.dispatch_snapshot(), before)
        self.assertFalse(self.game('g.paused'), 'Read-only inspection must not append a pause action')
        for width in [1280, 390, 320]:
            self.page.set_viewport_size({'width':width, 'height':720})
            self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), width)
            boxes = self.page.locator('.postcard-stamp').evaluate_all('els=>els.map(e=>({left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,clip:e.scrollWidth>e.clientWidth+1}))')
            for box in boxes:
                self.assertGreaterEqual(box['left'], 0)
                self.assertLessEqual(box['right'], width)
                self.assertFalse(box['clip'])
        self.page.keyboard.press('Escape')
        expect(self.page.locator('#postcard-dialog')).to_be_hidden()
        self.page.wait_for_timeout(250)
        self.assertGreater(self.game('g.tick'), before['tick'])

    def test_completed_shift_produces_map_postcard_album_download_and_exact_retry(self):
        self.start()
        initial = self.game('({seed:g.seed,mode:g.mode,ruleset:g.ruleset,startRegion:g.startRegion,jobs:g.deliveries})')
        # Advance production fixed steps with an ordinary offer policy. No fake
        # completions, stamps, courier assignments or final outcome are injected.
        self.game("g.dispatch({type:'pause',paused:false})")
        for batch in range(12):
            finished = self.game('''(()=>{for(let i=0;i<1200&&!g.gameOver;i++){
                if(g.upgradePending)g.dispatch({type:'upgrade',id:'legs'});
                if(i%30===0){for(const d of g.activeDeliveries().filter(d=>d.status==='waiting'&&!d.called)){
                    if(g.radioUsed()>=g.radioSlots)break;
                    g.dispatch({type:'radio',jobId:d.id,channel:'open'});
                }}g.update(1/60);
            }return g.gameOver;})()''')
            if finished:
                break
        self.assertTrue(finished, 'Production shift reached its real end')
        expect(self.page.locator('#review-dialog')).to_be_visible(timeout=30000)
        expect(self.page.locator('.postcard-image')).to_be_visible()
        self.assertTrue(self.page.locator('.postcard-image').evaluate('el=>el.complete&&el.naturalWidth===960'))
        record = self.game('g.exportRun()')
        self.assertGreater(record['review']['completed'], 0)
        example = self.page.locator('#shift-debrief .debrief-example')
        expect(example).to_be_visible()
        job_id = example.get_attribute('data-job')
        self.assertTrue(self.game(f"!!g.deliveryById('{job_id}')"))
        expect(self.page.locator('table.debrief-comparison')).to_have_count(0)
        collection = self.page.evaluate("JSON.parse(localStorage.getItem('send-it:postcards:v1'))")
        self.assertEqual(len(collection), 1)
        self.assertEqual(collection[0]['completed'], record['review']['completed'])
        REPORTS.mkdir(parents=True, exist_ok=True)
        (REPORTS / 'full-shift.json').write_text(json.dumps(record, indent=2), encoding='utf-8')
        self.page.screenshot(path=str(REPORTS / 'shift-review.png'), full_page=True)
        with self.page.expect_download() as received:
            self.page.locator('#download-postcard').click()
        download = received.value
        self.assertTrue(download.suggested_filename.endswith('.svg'))
        download.save_as(str(REPORTS / 'berlin-postcard.svg'))
        self.assertIn('data-stop="delivery"', (REPORTS / 'berlin-postcard.svg').read_text(encoding='utf-8'))
        self.page.locator('#copy-challenge').click()
        expect(self.page.locator('#challenge-status')).to_contain_text(re.compile('copied|Copy this link'))
        self.page.locator('#retry').click()
        self.assertEqual(self.game('({seed:g.seed,mode:g.mode,ruleset:g.ruleset,startRegion:g.startRegion,jobs:g.deliveries})'), initial)
        self.assertTrue(self.game('g.paused'))
        self.page.locator('#postcard-progress').click()
        self.page.locator('#postcard-album summary').click()
        expect(self.page.locator('#postcard-collection li')).to_have_count(1)

    def test_retry_compares_the_previous_card_and_distinguishes_unbroadcast_misses(self):
        self.start()
        for attempt in range(2):
            # Real fixed steps, no calls. The riders may leave with open work.
            self.game("""(()=>{g.dispatch({type:'pause',paused:false});
                for(let i=0;i<12000&&!g.gameOver;i++){
                    if(g.upgradePending)g.dispatch({type:'upgrade',id:'legs'});
                    g.update(1/60);
                }return true;})()""")
            expect(self.page.locator('#review-dialog')).to_be_visible(timeout=30000)
            self.assertGreater(self.game('g.failed'), 0)
            expect(self.page.locator('.debrief-causes [data-kind=never-called] dd')).to_have_text(str(self.game('g.failed')))
            expect(self.page.locator('.debrief-comparison')).to_have_count(attempt)
            if not attempt:
                self.page.locator('#retry').click()
        expect(self.page.locator('.debrief-comparison')).to_contain_text('Previous best')
        for width in [1280,390,320]:
            self.page.set_viewport_size({'width':width,'height':720})
            self.page.locator('#shift-debrief').scroll_into_view_if_needed()
            self.assertTrue(self.page.locator('#review-dialog').evaluate('el=>el.scrollWidth<=el.clientWidth+1'))
            self.page.screenshot(path=str(REPORTS/f'debrief-{width}.png'))

    def test_legacy_link_retry_and_explicit_next_shift_keep_correct_rules(self):
        self.page.goto(self.base + '/?city=berlin&district=mitte&seed=OLD-RIDE&mode=training&ruleset=berlin-dispatch-v6')
        expect(self.page.locator('#intro')).to_be_visible(timeout=30000)
        self.start()
        self.assertEqual(self.game('g.ruleset'), 'berlin-dispatch-v6')
        # End-state fixture isolates the retry/next-choice UI from shift balance.
        self.game("g.finishShift('target-missed')")
        expect(self.page.locator('#review-dialog')).to_be_visible()
        self.page.locator('#retry').click()
        self.assertEqual(self.game('g.ruleset'), 'berlin-dispatch-v6')
        self.assertEqual(self.game('g.seed'), 'OLD-RIDE')
        self.game("g.finishShift('target-missed')")
        expect(self.page.locator('#review-dialog')).to_be_visible()
        self.page.locator('#next-shift').click()
        self.page.wait_for_timeout(350)
        expect(self.page.locator('#intro')).to_be_visible()
        expect(self.page.locator('#review-dialog')).to_be_hidden()
        self.assertEqual(self.page.locator('#shift-length').input_value(), 'training')

    def test_blocked_local_storage_still_delivers_downloadable_postcard(self):
        self.start()
        self.page.evaluate("()=>{Storage.prototype.setItem=function(){throw new DOMException('blocked','SecurityError')};}")
        self.game("g.finishShift('target-missed')")
        expect(self.page.locator('#review-dialog')).to_be_visible()
        expect(self.page.locator('#postcard-save-status')).to_contain_text('storage is unavailable')
        expect(self.page.locator('#download-postcard')).to_be_enabled()
        expect(self.page.locator('.postcard-image')).to_be_visible()


    def test_puzzle_book_real_gold_rewind_and_saved_score(self):
        REPORTS.mkdir(parents=True, exist_ok=True)
        self.page.set_viewport_size({'width':320,'height':640})
        self.page.locator('#open-puzzles').click()
        expect(self.page.locator('.puzzle-ticket')).to_have_count(3)
        self.assertTrue(self.page.locator('#puzzle-book').evaluate('el=>el.scrollWidth<=el.clientWidth+1'))
        self.page.locator('[data-puzzle=encore]').click()
        expect(self.page.locator('#delivery-target')).to_have_text('€0 / €54 net')
        expect(self.page.locator('#first-call-coach')).to_be_hidden()
        self.assertTrue(self.game('g.paused && g.tick===0'))
        self.page.screenshot(path=str(REPORTS/'encore-phone.png'))
        self.page.set_viewport_size({'width':1280,'height':720})
        self.page.locator('[data-job=d1] .job-select').click()
        before=self.dispatch_snapshot()
        self.page.locator('[data-radio=open]').click()
        self.page.locator('#show-tour').click()
        self.assertEqual(self.dispatch_snapshot(),before)
        tour="async()=>{const {Renderer}=await import('/src/render.js');return Renderer.lastInstance.offerPreview?.legs.length??0;}"
        self.assertEqual(self.page.evaluate(tour),2)
        self.page.screenshot(path=str(REPORTS/'encore-preview.png'))
        self.page.locator('#cancel-preview').click()
        self.assertEqual(self.page.evaluate(tour),0)
        desk.PlaytestAcceptance.broadcast(self)
        self.page.locator('[data-job=d2] .job-select').click()
        desk.PlaytestAcceptance.broadcast(self)
        for _ in range(10):
            if self.page.locator('#review-dialog').is_visible():
                break
            self.page.locator('#advance').click()
            self.assertTrue(self.game('g.paused'))
        expect(self.page.locator('#result-description')).to_contain_text('Gold! €58')
        self.assertEqual(self.game('g.shiftReview().passed'),1)
        self.page.locator('[data-rewind=d2]').click()
        self.assertEqual(self.game('[g.tick,g.paused,g.selectedDeliveryId,g.calledDeliveries().map(d=>d.id)]'),[0,True,'d2',['d1']])
        self.page.reload()
        expect(self.page.locator('#resume-summary')).to_contain_text('Puzzle',timeout=30000)
        self.page.locator('#resume-saved').click()
        expect(self.page.locator('#contract-title')).to_have_text('Job D2')
        self.assertEqual(self.game('g.calledDeliveries().map(d=>d.id)'),['d1'])
        self.page.locator('#desk-menu summary').click()
        self.page.locator('#new-shift').click()
        self.page.locator('#open-puzzles').click()
        expect(self.page.locator('[data-puzzle=encore]')).to_contain_text('Best €58')
        self.page.locator('#close-puzzles').click()
        self.page.locator('#prepare-shift').click()
        expect(self.page.locator('#puzzle-strip')).to_be_hidden()
        self.assertEqual(self.game('g.ruleset'),'berlin-dispatch-v10')

    def test_shared_puzzle_wait_for_announced_offer_and_rewind_after_time_has_passed(self):
        self.page.goto(self.base+'/?puzzle=soundcheck')
        expect(self.page.locator('#setup-title')).to_have_text('Soundcheck',timeout=30000)
        self.page.locator('#prepare-shift').click()
        expect(self.page.locator('#puzzle-coming')).to_contain_text('24 kg')
        self.page.locator('[data-job=d2] .job-select').click()
        desk.PlaytestAcceptance.open_offer_options(self)
        self.page.locator('#preferred-rider').select_option('c0')
        desk.PlaytestAcceptance.broadcast(self)
        expect(self.page.locator('#advance')).to_be_visible()
        self.page.locator('#advance').focus()
        self.page.keyboard.down('Enter')
        self.page.keyboard.down('Enter')
        self.page.keyboard.up('Enter')
        self.assertLess(self.game('g.elapsed'),2)
        expect(self.page.locator('.job-card[data-job=d2]')).to_have_attribute('data-status','claimed')
        self.page.keyboard.press('j')
        expect(self.page.locator('#parcel-note')).to_contain_text('Bass cabinet')
        self.assertTrue(self.game('g.paused && g.elapsed >= 12 && g.elapsed < 12.02'))
        desk.PlaytestAcceptance.broadcast(self)
        self.page.locator('#advance').click()
        self.page.locator('[data-job=d1] .job-select').click()
        desk.PlaytestAcceptance.broadcast(self)
        for _ in range(10):
            if self.page.locator('#review-dialog').is_visible():
                break
            self.page.locator('#advance').click()
        expect(self.page.locator('#result-description')).to_contain_text('Gold! €92')
        self.page.locator('[data-rewind=d3]').click()
        self.assertTrue(self.game('g.paused && g.elapsed >= 12 && g.elapsed < 12.02'))
        self.assertEqual(self.game('g.deliveries.map(d=>d.status)'), ['waiting','waiting','claimed','waiting'])
        self.assertEqual(self.game('g.radioUsed()'),0)
        self.page.reload()
        expect(self.page.locator('#intro')).to_be_visible(timeout=30000)
        self.page.locator('#regular-shift').click()
        expect(self.page.locator('#shift-length')).to_be_visible()
        self.page.locator('#prepare-shift').click()
        self.page.locator('#replace-dialog button[value=cancel]').click()
        self.page.locator('#resume-saved').click()
        expect(self.page.locator('#parcel-note')).to_contain_text('Bass cabinet')
        self.assertTrue(self.game('g.elapsed >= 12 && g.elapsed < 12.02'))

    def test_ordinary_desk_cycles_unsent_jobs_then_pauses_on_new_work(self):
        self.start()
        self.page.keyboard.press('n')
        expect(self.page.locator('#contract-title')).to_have_text('Job D1')
        expect(self.page.locator('.job-card[data-job=d1] .job-select')).to_be_focused()
        expect(self.page.locator('#parcel-note')).to_be_visible()
        expect(self.page.locator('#advance')).to_be_hidden()
        desk.PlaytestAcceptance.broadcast(self)
        self.page.locator('#next-unsent').click()
        expect(self.page.locator('#contract-title')).to_have_text('Job D0')
        desk.PlaytestAcceptance.broadcast(self)
        for _ in range(10):
            if self.game('g.deliveries.length>2'):
                break
            self.page.locator('#advance').click()
        expect(self.page.locator('#contract-title')).to_have_text('Job D2')
        expect(self.page.locator('#advance')).to_be_hidden()
        self.assertTrue(self.game('g.paused && g.tick>0 && !g.deliveries[2].called'))


    def test_puzzle_clock_pauses_for_timed_work_without_overwriting_a_draft(self):
        self.page.locator('#open-puzzles').click()
        self.page.locator('[data-puzzle=night-market]').click()
        self.page.locator('#speed').click()
        self.page.locator('[data-radio=open]').click()
        self.page.locator('#pause').click()
        expect(self.page.locator('#advance-status')).to_contain_text('Bread crate arrived',timeout=20000)
        self.assertTrue(self.game('g.elapsed >= 9 && g.elapsed < 9.04 && g.paused'))
        self.assertEqual(self.game('g.radioUsed()'),0)
        expect(self.page.locator('#contract-title')).to_have_text('Job D0')
        expect(self.page.locator('#broadcast-preview')).to_be_visible()
        self.page.locator('#cancel-preview').click()
        self.page.locator('[data-job=d3] .job-select').click()
        expect(self.page.locator('#parcel-note')).to_contain_text('Bread crate')
        self.assertTrue(self.game('g.paused && g.actions.at(-1).paused'))

    def test_training_keeps_the_first_delivery_simple_then_offers_a_real_return(self):
        self.start()
        expect(self.page.locator('#special-board')).to_be_hidden()
        desk.PlaytestAcceptance.broadcast(self)
        self.page.locator('#next-unsent').click()
        desk.PlaytestAcceptance.broadcast(self)
        for _ in range(20):
            if self.game('g.opportunities.length'):
                break
            if self.page.locator('#advance').is_visible():
                self.page.locator('#advance').click()
            else:
                desk.PlaytestAcceptance.broadcast(self)
        expect(self.page.locator('#first-call-coach')).to_be_hidden()
        expect(self.page.locator('#special-choices [data-leg=out]')).to_be_enabled()
        expect(self.page.locator('#special-choices [data-leg=back]')).to_be_disabled()
        self.assertTrue(self.game('g.paused && g.completed>0 && g.elapsed>=34'))
        self.assertTrue(self.game('g.opportunities[0].jobs[0].dropoffId === g.opportunities[0].jobs[1].pickupId'))
        self.assertEqual(self.game('g.config.target'), 6)
        self.page.locator('#special-choices [data-leg=out]').click()
        expect(self.page.locator('#pass-offer')).to_be_visible()
        rep = self.game('g.reputation')
        self.page.locator('#pass-offer').click()
        self.assertEqual(self.game('g.reputation'), rep)
        expect(self.page.locator('#special-choices [data-leg=out]')).to_contain_text('Passed')

    def test_advanced_pass_survives_reload_and_timed_return_preserves_a_preview(self):
        self.page.set_viewport_size({'width':320,'height':660})
        self.page.locator('#open-advanced').press('Enter')
        expect(self.page.locator('#advanced-choices button')).to_have_count(3)
        self.page.locator('[data-advanced=returns]').press('Enter')
        expect(self.page.locator('#intro')).to_be_hidden()
        expect(self.page.locator('#delivery-target')).to_contain_text('€590 net')
        self.page.locator('#special-choices [data-leg=single]').click()
        self.page.locator('#pass-offer').click()
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), 320)
        self.page.reload()
        expect(self.page.locator('#resume-summary')).to_contain_text('Round trip',timeout=30000)
        self.page.locator('#resume-saved').click()
        expect(self.page.locator('#special-choices [data-leg=single]')).to_contain_text('Passed')
        self.page.locator('#special-choices [data-leg=out]').click()
        self.page.locator('#speed').click()
        self.page.locator('[data-radio=open]').click()
        selected = self.game('g.selectedDeliveryId')
        self.page.locator('#pause').click()
        expect(self.page.locator('#special-choices [data-leg=back]')).to_be_enabled(timeout=22000)
        self.assertTrue(self.game('g.paused && g.radioUsed()===0'))
        self.assertEqual(self.game('g.selectedDeliveryId'),selected)
        expect(self.page.locator('#broadcast-preview')).to_be_visible()
        expect(self.page.locator('#preview-comparison')).to_contain_text('Return €52')
        expect(self.page.locator('#arrival-notice')).to_contain_text('D4 Return €52 arrived')
        self.page.locator('#arrival-notice').click()
        self.assertTrue(self.game('g.paused && g.radioUsed()===0 && g.selectedDeliveryId==="d4"'))
        self.assertLessEqual(self.page.evaluate('document.documentElement.scrollWidth'), 320)

    def test_daily_challenge_pins_a_date_and_reloads_the_same_desk(self):
        self.page.goto(self.base + '/?daily=challenge')
        expect(self.page.locator('#intro')).to_be_visible(timeout=30000)
        location = self.page.url
        self.assertNotIn('daily=', location)
        self.assertRegex(location, r'seed=CHALLENGE-\d{4}-\d{2}-\d{2}')
        opening = self.game('g.exportRun()')
        self.assertIn(opening['ruleset'], ['berlin-returns-v2','berlin-freight-v2','berlin-windows-v2'])
        self.page.reload()
        expect(self.page.locator('#intro')).to_be_visible(timeout=30000)
        self.assertEqual(self.game('g.exportRun()'), opening)
        self.page.locator('#prepare-shift').click()
        expect(self.page.locator('#advanced-objective')).to_be_attached()
        expect(self.page.locator('#delivery-target')).to_contain_text('net')
        self.assertEqual(self.page.url, location)

    def test_advanced_finish_review_and_branch_at_a_missed_decision(self):
        self.page.locator('#open-advanced').click()
        self.page.locator('[data-advanced=freight]').click()
        expect(self.page.locator('#special-choices [data-leg=late]')).to_contain_text('24 kg')
        # Accelerate real simulation ticks using the public action vocabulary.
        result = self.game("""(()=>{
          g.dispatch({type:'pause',paused:false});
          for(let i=0;i<19000&&!g.gameOver;i++){
            if(g.upgradePending)g.dispatch({type:'upgrade',id:'legs'});
            if(i%60===0)for(const d of g.activeDeliveries()){
              if(d.status!=='waiting'||d.called||g.radioUsed()>=g.radioSlots)continue;
              if(d.leg==='early'&&d.weightKg>12)continue;
              if(!d.specialRun||d.leg==='early'){
                const fit=g.deliveryFeasibility(d).candidates.find(c=>c.rider.bikeType!=='cargo');
                if(fit)g.dispatch({type:'prefer',jobId:d.id,riderId:fit.rider.id});
                else if(d.specialRun||d.deadlineAt-g.elapsed>38)continue;
              }
              g.dispatch({type:'radio',jobId:d.id,channel:'open'});
            }
            g.update(1/60);
          }
          const run=g.opportunities[1];
          return {review:g.shiftReview(),tick:run.tick,actions:g.actions.slice(0,run.actionCount)};
        })()""")
        self.assertEqual(result['review']['outcome'], 'success')
        expect(self.page.locator('#review-dialog')).to_be_visible()
        expect(self.page.locator('#result-description')).to_contain_text('Goal reached')
        expect(self.page.locator('#special-recap li')).to_have_count(5)
        self.assertEqual(result['review']['tipsEarned'], 101)
        expect(self.page.locator('#special-recap')).to_contain_text('tip earned')
        self.page.locator('[data-rewind-run="2"]').click()
        expect(self.page.locator('#review-dialog')).to_be_hidden()
        expect(self.page.locator('#advance-status')).to_contain_text('Rewound')
        self.assertTrue(self.game('g.paused && !g.gameOver'))
        self.assertEqual(self.game('g.tick'), result['tick'])
        self.assertEqual(self.game('g.actions.slice(0,g.opportunities[1].actionCount)'),result['actions'])
        expect(self.page.locator('#special-choices [data-leg=early]')).to_be_enabled()
        expect(self.page.locator('#tip-condition')).to_contain_text('One rider')
        self.page.locator('#special-choices [data-leg=early]').click()
        self.page.locator('[data-radio=open]').click()
        expect(self.page.locator('#preview-comparison')).to_contain_text('€40 tip')


if __name__ == '__main__':
    unittest.main(verbosity=2)
