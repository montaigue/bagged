// Shown once after v1 data is migrated (spec amendment 12), or when the migration could not be saved.
import { store } from '../store.js';
import { sheet, toast } from '../ui.js';

export async function maybeShowWhatsNew() {
  const ready = await store.ready;
  const meta = await store.getMeta();
  if (ready.error) {
    const choice = await sheet({ title: 'Not enough space to update', body: 'Your v1 data is safe, and it works for this visit. Copy a backup so nothing is lost.',
      buttons: [{ label: 'Copy a backup', value: 'backup', kind: 'primary' }, { label: 'Not now', value: null }] });
    if (choice === 'backup') {
      try { await navigator.clipboard.writeText(await store.exportData()); toast('Backup copied. Paste it into a note or email to yourself.'); }
      catch (e) { location.hash = 'me-data'; }
    }
    return;
  }
  if (!ready.migrated || meta.whatsNewShown) return;
  await store.setMeta({ whatsNewShown: true });
  const n = (meta.unratedQueue || []).length;
  const choice = await sheet({ title: 'Your courses moved over',
    body: `New: every course gets a score out of 10, and your old order is kept for ties.${n ? ` Rate ${n} course${n === 1 ? '' : 's'} (about ${Math.max(1, Math.ceil(n / 10))} min).` : ''}`,
    buttons: n ? [{ label: 'Rate now', value: 'rate', kind: 'primary' }, { label: 'Later', value: null }] : [{ label: 'Got it', value: null, kind: 'primary' }] });
  if (choice === 'rate') location.hash = 'rate';
}
