// Compare the same rider and route through the desk's read-only planner. A
// faster ride can still end at the same time if a delivery window is closed.
function sampleRoute(game) {
  if (!game.logistics) return null;
  const active = game.couriers.map(rider => ({ rider, tour: game.riderTour(rider) }))
    .filter(({ tour }) => tour.feasible && tour.tourSeconds > 0)
    .sort((a, b) => b.tour.tourSeconds - a.tour.tourSeconds)[0];
  if (active) return { rider: active.rider, forecast: desk => desk.riderTour(active.rider) };

  const waiting = game.activeDeliveries().filter(job => job.status === 'waiting');
  const selected = waiting.find(job => job.id === game.selectedDeliveryId);
  for (const job of selected ? [selected, ...waiting.filter(d => d !== selected)] : waiting) {
    const rider = game.deliveryFeasibility(job)?.best?.rider;
    if (rider) return { rider, job, forecast: desk => desk.offerConsequences(rider, job) };
  }
  return null;
}

export function upgradeExamples(game) {
  const used = game.radioUsed(), free = game.radioSlots - used;
  const radio = `${used}/${game.radioSlots} used · ${free} → ${free + 1} free${free === 1 ? ' · room for Priority' : ''}`;
  const route = sampleRoute(game);
  if (!route) {
    const tired = game.couriers.filter(r => !r.offDuty).sort((a, b) => b.fatigue - a.fatigue)[0];
    const energy = tired && game.riderEndurance(tired);
    return { radio, rest: tired ? `${tired.name} has ${energy.current}/${energy.max} endurance now` : 'Helps on future rides',
      legs: 'A 60s ride takes about 54s before stops' };
  }

  const { rider, job, forecast } = route;
  const label = job ? `If ${rider.name} takes ${job.id.toUpperCase()}` : `${rider.name}’s route`;
  // Only shadow the two modifiers used by BerlinPlaytest.applyUpgrade.
  // No dispatch, RNG, clock changes or writes to the live rider.
  const preview = modifiers => forecast(Object.create(game, {
    modifiers: { value: { ...game.modifiers, ...modifiers } }
  }));
  const now = forecast(game);
  const rest = preview({ fatigue: game.modifiers.fatigue * .75 });
  const faster = preview({ speed: game.modifiers.speed * 1.12 });
  const before = Math.ceil(now.tourSeconds), after = Math.ceil(faster.tourSeconds);
  const current = now.endurance.projected, saved = rest.endurance.projected;
  return {
    radio,
    rest: `${label} · ~${current}${current === saved ? '' : ' → ' + saved} endurance left${current === saved ? ' either way' : ''}`,
    legs: before === after ? `${label} · ~${before}s either way${faster.itinerary.some(s => s.waitSeconds > 0) ? ' (window)' : ''}`
      : `${label} · ~${before}s → ${after}s to finish`
  };
}

export function createUpgradeDesk({ choose, onOpen, render }) {
  const dialog = document.querySelector('#upgrade-dialog');
  const list = document.querySelector('#upgrade-list');
  let shift, inspecting = false;

  function inspect(event) {
    event.preventDefault();
    inspecting = true;
    dialog.close();
    document.querySelector('#pause').focus({ preventScroll: true });
  }
  document.querySelector('#inspect-upgrade').addEventListener('click', inspect);
  dialog.addEventListener('cancel', inspect);

  return {
    open() { inspecting = false; render(); },
    update(game, blocked) {
      if (shift !== game || !game.upgradePending) {
        shift = game;
        inspecting = false;
        if (dialog.open) dialog.close();
      }
      if (!game.upgradePending || inspecting || blocked || dialog.open) return;
      onOpen();
      const examples = upgradeExamples(game);
      list.replaceChildren();
      for (const { id, title, desc } of game.getUpgradeChoices()) {
        const button = document.createElement('button');
        const name = document.createElement('strong');
        const detail = document.createElement('small');
        const example = document.createElement('span');
        name.textContent = title;
        detail.textContent = desc;
        example.textContent = examples[id];
        button.append(name, detail, example);
        button.addEventListener('click', () => choose(id));
        list.append(button);
      }
      dialog.showModal();
    }
  };
}
