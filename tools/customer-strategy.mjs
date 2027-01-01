// Follow the displayed tip. Chase an express only while a predicted rider
// can make it, then use remaining capacity. For a pair invite the rider
// who would qualify based on the actual first claim. No future information.
export function readOffer(g, job) {
  const run = g.opportunities[job.specialRun - 1];
  if (!run?.tip) return !['single', 'early'].includes(job.leg);
  const { kind, by } = run.tip;
  if (kind === 'express') {
    if (job.leg === run.tip.legs[0]) {
      const row = g.deliveryFeasibility(job).best;
      if (!row || row.finishIn + g.elapsed > by) return false;
      return g.dispatch({ type: 'prefer', jobId: job.id, riderId: row.rider.id });
    }
    const first = g.deliveryById(run.jobs.find(spec => spec.leg === run.tip.legs[0]).jobId);
    if (!first) return false;
    if (first.status === 'waiting' && first.called && g.elapsed < by) return false;
    return true;
  }
  if (job.leg === 'single') return false;
  const first = g.deliveryById(run.jobs.at(-2).jobId);
  const other = first.id === job.id ? null : first.courierId;
  const { candidates } = g.deliveryFeasibility(job);
  const fit = candidates.find(({ rider }) => !other || (rider.id === other) === (kind === 'soloist'));
  if (fit) return g.dispatch({ type: 'prefer', jobId: job.id, riderId: fit.rider.id });
  return job.deadlineAt - g.elapsed < 25;
}
