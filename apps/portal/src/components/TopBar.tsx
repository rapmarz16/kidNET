import type { ChildSession } from '@kidnet/shared';
import { WING_COPY } from '../lib/wings.js';
import { linkTo, type Route } from '../navigation.js';
import { WingArt } from './Art.js';
import { Avatar } from './Avatar.js';
import { SearchBox } from './SearchBox.js';
import { TimePill } from './TimePill.js';

interface TopBarProps {
  me: ChildSession;
  route: Route;
  left: number | null;
  /** Off while time is up or KidNet is paused, when there is nothing to open. */
  canSearch: boolean;
  /** Omitted on a child's own device. */
  onSwitchKid?: () => void;
}

export function TopBar({ me, route, left, canSearch, onSwitchKid }: TopBarProps) {
  const { profile, accessibility } = me;
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a className="topbar-home" {...linkTo('/')} aria-current={route.page === 'home' ? 'page' : undefined}>
          <Avatar avatarKey={profile.avatarKey} color={profile.accentColor} name={profile.name} size={40} />
          <span>Home</span>
        </a>
        <nav aria-label="Wings">
          {profile.enabledWings.map((wing) => (
            <a
              key={wing}
              className={`wing-tab wing-${wing}`}
              {...linkTo(`/wing/${wing}`)}
              aria-current={route.page === 'wing' && route.wing === wing ? 'page' : undefined}
            >
              <WingArt wing={wing} className="wing-tab-art" />
              <span>{WING_COPY[wing].title}</span>
            </a>
          ))}
        </nav>
        {canSearch && <SearchBox isSearchPage={route.page === 'search'} />}
        <div className="topbar-end">
          <TimePill left={left} hideDigits={accessibility.hideTimerDigits} />
          {onSwitchKid && (
            <button type="button" onClick={onSwitchKid}>
              Switch Kid
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
