import type { BoardChild } from '@kidnet/shared';
import { formatMinutes } from './time.js';
import { WING_COPY } from './wings.js';

export type BoardTone = 'active' | 'quiet' | 'paused' | 'asleep';

/** One line saying what a child is doing now. */
export function boardStatus(child: BoardChild): { tone: BoardTone; text: string } {
  if (child.status === 'paused') return { tone: 'paused', text: 'Paused' };
  if (child.status === 'locked_schedule') return { tone: 'asleep', text: 'Asleep — outside allowed hours' };
  if (child.status === 'locked_quota') return { tone: 'asleep', text: 'Asleep — out of time' };
  if (!child.isSignedIn) return { tone: 'quiet', text: 'Not signed in' };
  if (child.isIdle) return { tone: 'quiet', text: 'Idle' };
  if (child.windDown === 'grace_2m') return { tone: 'active', text: 'Saving work' };
  return {
    tone: 'active',
    text: child.currentWing ? `In ${WING_COPY[child.currentWing].title}` : 'On the home page',
  };
}

export function boardTime(child: BoardChild): string {
  return child.remainingTotalSeconds === null ? 'No limit' : `${formatMinutes(child.remainingTotalSeconds)} left`;
}

const AUDIT_LABELS: Record<string, string> = {
  setup_completed: 'KidNet was set up',
  profile_created: 'Added a child',
  profile_updated: 'Changed a child’s rules',
  profile_archived: 'Archived a child',
  profile_paused: 'Paused a child',
  profile_resumed: 'Resumed a child',
  all_paused: 'Paused everyone',
  bonus_granted: 'Gave bonus time',
  bedtime_override: 'Changed a bedtime override',
  device_updated: 'Changed a device',
  device_policy_changed: 'Changed the new-device rule',
  override_set: 'Allowed or blocked an activity',
  override_removed: 'Removed an activity override',
  content_updated: 'Changed an activity',
  content_bulk_updated: 'Updated content library items',
  clock_sync: 'Set the clock',
  parent_login_lockout: 'Too many wrong passcodes',
  passcode_recovered: 'Chose a new passcode after a reset',
  physical_passcode_reset: 'Cleared passcode with reset file',
  creation_deleted: 'Deleted a creation',
  fridge_item_removed: 'Removed an item from The Family Fridge',
  fridge_item_deleted: 'Removed an item from The Family Fridge',
  fridge_cleared: 'Cleared The Family Fridge',
  gazette_approved: 'Approved a Daily Acorn story',
  gazette_archived: 'Archived a Daily Acorn story',
  gazette_deleted: 'Deleted a Daily Acorn story',
  usb_kidpack_installed: 'Installed a content pack from USB',
  usb_zim_installed: 'Installed an encyclopedia from USB',
  usb_byo_installed: 'Installed your own games from USB',
  usb_ejected: 'Ejected a USB drive',
  maintenance_opened: 'Opened an Ethernet maintenance window',
  maintenance_closed: 'Closed the Ethernet maintenance window',
  backup_exported: 'Downloaded a backup',
  backup_restored: 'Restored a backup',
};

export function auditLabel(action: string): string {
  const known = AUDIT_LABELS[action];
  if (known) return known;
  const words = action.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
