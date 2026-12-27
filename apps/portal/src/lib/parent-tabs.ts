/** The dashboard's sections, in the order of docs/02 §5.3. `board` lives at `/parent` itself. */
export const PARENT_TABS = [
  { id: 'board', label: 'Family Board' },
  { id: 'profiles', label: 'Profiles & Rules' },
  { id: 'devices', label: 'Devices' },
  { id: 'content', label: 'Content Library' },
  { id: 'creations', label: 'Creations' },
  { id: 'usb', label: 'USB & Maintenance' },
  { id: 'system', label: 'System Health' },
] as const;

export type ParentTab = (typeof PARENT_TABS)[number]['id'];

export const parentPath = (tab: ParentTab): string => (tab === 'board' ? '/parent' : `/parent/${tab}`);
