/**
 * Receipt status. Stored on the Drive file via appProperties.rv_status.
 * Existing files without rv_status are treated as 'unsubmitted'.
 */

export const STATUS_VALUES = ['unsubmitted', 'submitted', 'refunded', 'rejected'];
export const DEFAULT_STATUS = 'unsubmitted';

// Color per status. Used for the left-edge indicator on list items and the
// chip in the detail modal. Unsubmitted uses a very pale grey so undecided
// receipts read as "neutral" but you can still tell the indicator is there.
export const STATUS_COLORS = {
  unsubmitted: '#d1d5db', // light grey
  submitted:   '#f5b400', // gold
  refunded:    '#22a36b', // green
  rejected:    '#e53935', // red
};

export function normalizeStatus(s) {
  return STATUS_VALUES.includes(s) ? s : DEFAULT_STATUS;
}

export function statusLabelKey(s) {
  return `status.${normalizeStatus(s)}`;
}

export function statusColor(s) {
  return STATUS_COLORS[normalizeStatus(s)];
}
