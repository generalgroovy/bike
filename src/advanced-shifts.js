// Fixed desks and daily challenges share these rules. A new scoring model
// needs a new ruleset so a saved or shared run keeps its original target.
export const CLASSIC_ADVANCED_SHIFTS = Object.freeze([
  {
    id: 'returns', ruleset: 'berlin-returns-v1', name: 'Round trip',
    district: 'mitte', area: 'Mitte', seed: 'ROUND-TRIP', goal: 530, gold: 630,
    brief: 'Take the big fee or link two jobs for a paid ride back.',
    hint: 'Look for a drop-off that doubles as your next pickup. Compare both fees with the single trip.'
  },
  {
    id: 'freight', ruleset: 'berlin-freight-v1', name: 'Heavy lift',
    district: 'kreuzberg', area: 'Kreuzberg', seed: 'HEAVY-LIFT', goal: 510, gold: 620,
    brief: 'Take a job now or keep the cargo bike free for a heavier load.',
    hint: 'Check the weight of the next shipment. Only Brian can carry more than 12 kg.'
  },
  {
    id: 'windows', ruleset: 'berlin-windows-v1', name: 'After hours',
    district: 'neukoelln', area: 'Neukölln', seed: 'AFTER-HOURS', goal: 520, gold: 600,
    brief: 'Time a late handover to catch a lucrative return trip.',
    hint: 'Check when the doors open. A rider waiting to hand over a parcel still carries its weight.'
  }
].map(shift => Object.freeze({ ...shift, city: 'berlin', mode: 'standard' })));

const targets = {
  returns: { goal: 590, gold: 630, hint: 'Compare the one-stop fee with two fares and a tip. Check who accepted the first leg.' },
  freight: { goal: 570, gold: 620, hint: 'Compare both loads. A low fee can hide an express tip. Check the bike and delivery time.' },
  windows: { goal: 610, gold: 650, hint: 'Check the doors and the tip clock separately. Riders carry the parcel until handover.' }
};

export const ADVANCED_SHIFTS = Object.freeze(CLASSIC_ADVANCED_SHIFTS.map(shift =>
  Object.freeze({ ...shift, ...targets[shift.id], ruleset: 'berlin-' + shift.id + '-v2', clientTips: true })));

export const ALL_ADVANCED_SHIFTS = Object.freeze([...CLASSIC_ADVANCED_SHIFTS, ...ADVANCED_SHIFTS]);
export const advancedByRuleset = ruleset => ALL_ADVANCED_SHIFTS.find(shift => shift.ruleset === ruleset);
