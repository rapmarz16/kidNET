import type { ChildSession, Wing } from '@kidnet/shared';
import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { PauseScreen, SleepScreen, WingRest } from './components/RestScreens.js';
import { SimPanel } from './components/SimPanel.js';
import { TopBar } from './components/TopBar.js';
import { SaveGrace, WindDownToast, useWindDownChime } from './components/WindDown.js';
import {
  kidnetNow,
  useAuth,
  useCapport,
  useHealth,
  useLiveSession,
  useLoadable,
  type Auth,
  type LiveSession,
} from './hooks.js';
import { currentWindDown, effectiveRemaining, isWingCapReached, windDownCopy } from './lib/session-view.js';
import { WING_COPY } from './lib/wings.js';
import { linkTo, navigate, parseRoute, usePathname, type Route } from './navigation.js';
import { KidHome, SearchPage, WingPage } from './pages/Catalog.js';
import { Credits } from './pages/Credits.js';
import { Gate } from './pages/Gate.js';
import { ParentPage } from './pages/parent/ParentPage.js';
import { Setup } from './pages/Setup.js';
import { StoryReader } from './pages/StoryReader.js';
import { Welcome } from './pages/Welcome.js';

/** How often a device that may not sign in checks whether a grown-up has let it in. */
const APPROVAL_POLL_MS = 4000;

export function App() {
  const route = parseRoute(usePathname());
  const health = useHealth();
  const capport = useCapport();
  const bootstrap = useLoadable(api.bootstrap);
  const auth = useAuth();
  const { identity, signedIn } = auth;
  const refreshAuth = useCallback(() => void auth.refresh(), [auth]);
  const [activeStory, setActiveStory] = useState<{ slug: string; wing: Wing; itemId: string } | null>(null);
  const storyMatch = route.page === 'story' && activeStory?.slug === route.slug ? activeStory : null;
  const activeWing =
    identity.role === 'child'
      ? route.page === 'wing'
        ? route.wing
        : route.page === 'story'
          ? (storyMatch?.wing ?? 'learn')
          : null
      : null;
  const activeItemId = identity.role === 'child' && route.page === 'story' ? (storyMatch?.itemId ?? null) : null;
  const session = useLiveSession({
    epoch: auth.epoch,
    enabled: identity.role !== 'loading',
    wing: activeWing,
    itemId: activeItemId,
    onSessionEnded: () => {
      // The device may have been blocked or bound differently, which decides what signing in looks like.
      void bootstrap.refresh().then(refreshAuth);
    },
    onStateChange: () => {
      if (identity.role === 'child') refreshAuth();
    },
  });
  const [simRefreshKey, setSimRefreshKey] = useState(0);
  const [welcomeBack, setWelcomeBack] = useState<{ profileId: string; notice: string } | null>(null);

  const { refresh: refreshBootstrap } = bootstrap;
  const approval = bootstrap.data?.device?.approvalStatus;
  const isWaiting = approval === 'pending' || approval === 'blocked' || bootstrap.data === null;
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(refreshBootstrap, APPROVAL_POLL_MS);
    return () => clearInterval(timer);
  }, [isWaiting, refreshBootstrap]);

  // Rules such as bindings may have changed while this page was in the background.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshBootstrap();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refreshBootstrap]);

  const onKidLogin = useCallback(
    (me: ChildSession) => {
      setWelcomeBack(null);
      signedIn({ role: 'child', me });
    },
    [signedIn],
  );

  const content = () => {
    if (bootstrap.data === null || identity.role === 'loading') {
      return <Connecting error={bootstrap.error} />;
    }
    const { timezone } = bootstrap.data;
    // Nobody can be signed in before setup, so a session proves it is done before bootstrap reloads.
    const setupCompleted = bootstrap.data.setupCompleted || identity.role !== 'guest';
    if (route.page === 'welcome') {
      return (
        <Welcome
          capport={capport}
          setupCompleted={setupCompleted}
          onAck={() => setSimRefreshKey((key) => key + 1)}
        />
      );
    }
    // The wizard stays up for its summary, after which it opens the dashboard itself.
    if (route.page === 'setup') {
      return (
        <Setup
          alreadyDone={setupCompleted}
          health={health.data}
          onFinished={() => {
            signedIn({ role: 'caregiver' });
            refreshBootstrap();
          }}
        />
      );
    }
    if (!setupCompleted) return <Redirect to="/setup" />;
    if (route.page === 'parent') {
      return (
        <ParentPage
          tab={route.tab}
          bootstrap={bootstrap.data}
          refreshBootstrap={refreshBootstrap}
          health={health}
          auth={auth}
          session={session}
        />
      );
    }
    if (route.page === 'credits' && identity.role !== 'child') return <Credits />;
    if (route.page === 'not-found') return <NotFound />;
    if (identity.role === 'child') {
      return (
        <KidPages
          key={identity.me.profile.id}
          route={route}
          storyWing={storyMatch?.wing ?? 'learn'}
          onStoryLoaded={setActiveStory}
          me={identity.me}
          session={session}
          timezone={timezone}
          auth={auth}
          isOwnDevice={(bootstrap.data.device?.bindingMode ?? 'none') !== 'none'}
          onUnlocked={setWelcomeBack}
          onSwitchKid={() => {
            setActiveStory(null);
            void auth.signOut().then(() => {
              refreshBootstrap();
              navigate('/');
            }, refreshAuth);
          }}
        />
      );
    }
    return (
      <>
        {health.data?.devSimEnabled && identity.role === 'guest' && <SandboxPreview session={session} />}
        <Gate
          bootstrap={bootstrap.data}
          isCaregiver={identity.role === 'caregiver'}
          welcomeBack={welcomeBack}
          onKidLogin={onKidLogin}
          onRetry={refreshBootstrap}
          onPasscodeReset={() => {
            signedIn({ role: 'caregiver' });
            refreshBootstrap();
            navigate('/parent');
          }}
        />
      </>
    );
  };

  return (
    <>
      {content()}
      {health.data?.devSimEnabled && (
        <SimPanel
          liveClock={session.clock}
          session={session}
          refreshKey={simRefreshKey}
          isSignedIn={identity.role === 'child' || identity.role === 'caregiver'}
          onChange={() => {
            health.refresh();
            capport.refresh();
            refreshBootstrap();
          }}
        />
      )}
    </>
  );
}

interface KidPagesProps {
  route: Route;
  storyWing: Wing;
  onStoryLoaded: (info: { slug: string; wing: Wing; itemId: string }) => void;
  me: ChildSession;
  session: LiveSession;
  timezone: string;
  auth: Auth;
  isOwnDevice: boolean;
  onUnlocked: (result: { profileId: string; notice: string }) => void;
  onSwitchKid: () => void;
}

function KidPages({
  route,
  storyWing,
  onStoryLoaded,
  me,
  session,
  timezone,
  auth,
  isOwnDevice,
  onUnlocked,
  onSwitchKid,
}: KidPagesProps) {
  const { accessibility, profile } = me;
  const wing = route.page === 'wing' ? route.wing : route.page === 'story' ? storyWing : null;
  // The live connection knows best; until it speaks, use what sign-in reported.
  const isLive = session.status !== null;
  const status = session.status ?? me.status;
  const total = isLive ? session.remainingTotal : me.remainingTotalSeconds;
  const wingRemaining = isLive ? session.wingRemaining : me.wingRemaining;
  const announced = isLive ? session.windDown : me.windDown;
  const left = effectiveRemaining(total, wingRemaining, wing, status, announced);
  const level = status === 'active' ? currentWindDown(announced, left) : null;
  useWindDownChime(level, accessibility.chimesEnabled);

  const page = () => {
    if (route.page === 'credits') return <Credits />;
    if (status === 'paused') return <PauseScreen />;
    if (wing && isWingCapReached(status, wing, total, wingRemaining)) return <WingRest wing={wing} />;
    if (status !== 'active') {
      return (
        <SleepScreen
          me={me}
          status={status}
          session={session}
          timezone={timezone}
          wing={wing}
          auth={auth}
          onUnlocked={onUnlocked}
        />
      );
    }
    if (route.page === 'story') {
      return <StoryReader key={route.slug} slug={route.slug} session={session} onLoaded={onStoryLoaded} />;
    }
    if (route.page === 'search') return <SearchPage me={me} session={session} timezone={timezone} />;
    if (wing === null) return <KidHome me={me} session={session} timezone={timezone} />;
    if (!profile.enabledWings.includes(wing)) {
      return (
        <main className="page">
          <section className="panel notice">
            <h1>{WING_COPY[wing].title} is closed for you</h1>
            <p className="lead">A grown-up can open it from the parent dashboard.</p>
            <a {...linkTo('/')}>Back to Home</a>
          </section>
        </main>
      );
    }
    return <WingPage key={wing} wing={wing} me={me} session={session} timezone={timezone} />;
  };

  return (
    <div className={`kid tier-${profile.ageTier} ${accessibility.dyslexiaFont ? 'easy-read' : ''}`}>
      <TopBar
        me={me}
        route={route}
        left={left}
        canSearch={status === 'active'}
        onSwitchKid={isOwnDevice ? undefined : onSwitchKid}
      />
      {level && level !== 'grace_2m' && (
        <WindDownToast key={level} level={level} hideDigits={accessibility.hideTimerDigits} />
      )}
      {page()}
      {level === 'grace_2m' && (
        <SaveGrace
          graceEndsAt={me.graceEndsAt}
          kidnetNow={(now) => kidnetNow(session, now)}
          hideDigits={accessibility.hideTimerDigits}
          isSaving={session.saveGraceCount > 0}
        />
      )}
      <footer className="kid-footer">
        <a {...linkTo('/credits')}>Credits</a>
      </footer>
    </div>
  );
}

/** Shows the simulator's quota sandbox, which only reaches pages where nobody is signed in. */
function SandboxPreview({ session }: { session: LiveSession }) {
  const level = session.status === 'active' ? session.windDown : null;
  useWindDownChime(level, true);
  if (session.status === null || (session.status === 'active' && level === null)) return null;
  const text = {
    active: level ? windDownCopy(level, false) : '',
    paused: 'Paused by a grown-up — see you soon!',
    locked_quota: 'That’s all your time for today.',
    locked_schedule: 'KidNet is sleeping right now.',
  }[session.status];
  return (
    <div className="toast-region" role="status">
      <div className="toast">
        <span>
          <strong>Simulator preview:</strong> {text}
          {level === 'grace_2m' && ` onSaveGrace() ran ${session.saveGraceCount}×.`}
        </span>
      </div>
    </div>
  );
}

function Redirect({ to }: { to: string }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return null;
}

function Connecting({ error }: { error: string | null }) {
  return (
    <main className="page">
      <section className="panel notice" role="status">
        <h1>{error ? 'Looking for KidNet…' : 'Opening KidNet…'}</h1>
        {error && <p>{error}</p>}
      </section>
    </main>
  );
}

function NotFound() {
  return (
    <main className="page">
      <section className="panel notice">
        <h1>This path leads nowhere</h1>
        <p className="lead">There is no page here.</p>
        <a {...linkTo('/')}>Back to Home</a>
      </section>
    </main>
  );
}
