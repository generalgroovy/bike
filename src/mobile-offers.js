const $ = selector => document.querySelector(selector);
const topEdge = () => $('.desk-toolbar').getBoundingClientRect().bottom + 8;
const bottomEdge = () => $('.mobile-desk-nav').getBoundingClientRect().top - 8;

// Keep the map usable on first open. The existing shortcut still only navigates.
export function renderMobileOfferCue(prompt) {
  const link = $('.mobile-desk-nav a[href="#contract-title"]');
  const guide = innerWidth <= 850 && ['select', 'preview', 'confirm'].includes(prompt?.action);
  const label = guide && prompt.action === 'preview' ? 'Offer ' + prompt.jobId.toUpperCase()
    : guide && prompt.action === 'select' ? 'First call' : 'Offer';
  if (link.textContent !== label) link.textContent = label;
  if (guide) link.classList.add('coach-target');
}

export function mobileOfferTop(title) {
  const coach = $('#first-call-coach');
  const start = (coach.hidden ? title : coach).getBoundingClientRect().top;
  const actions = $('#job-actions');
  if (!actions.getClientRects().length || actions.dataset.preview === 'true'
      || (!coach.hidden && coach.dataset.step === 'select')) return start;
  // Leave room for the preview label, rider and a wrapped channel label.
  // Reserve it before the tap so the confirmation stays under the finger.
  const room = bottomEdge() - topEdge();
  const previewSpace = Math.min(76, room / 4);
  return Math.max(start, $('.radio-choices').getBoundingClientRect().bottom + previewSpace - room);
}

export function revealMobilePreview(render) {
  const choices = $('.radio-choices');
  const button = choices.querySelector('button');
  const before = button.getBoundingClientRect().top;
  render();
  // Preserve the tap position as the coach and button padding change. Scrolling
  // the entire preview into view can put Pass directly under the second tap.
  const movement = button.getBoundingClientRect().top - before;
  const rider = $('#forecast-rider').getBoundingClientRect();
  const stickyBottom = topEdge() + choices.getBoundingClientRect().height;
  const shift = Math.min(rider.top - stickyBottom, Math.max(movement, rider.bottom - bottomEdge()));
  if (Math.abs(shift) >= 1) window.scrollBy({top:shift, behavior:'instant'});
}
