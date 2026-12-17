// Arrow keys move the choice inside any [role=radiogroup] (the rating sheet's tiers and 1-to-5 dot scales).
// Uses root.onkeydown, not addEventListener, so each new sheet replaces the last one's handler instead of stacking.
export function radioKeys(root, onPick) {
  root.onkeydown = e => {
    const group = e.target.closest('[role=radiogroup]');
    if (!group || !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const radios = [...group.querySelectorAll('[role=radio]')];
    const i = radios.indexOf(e.target.closest('[role=radio]'));
    const next = radios[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + radios.length) % radios.length];
    onPick(next);
  };
}
