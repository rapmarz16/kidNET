const PHASE6_ROUTE = /^\/api\/admin\/(?:usb|maintenance|backup|system\/health)(?:\/|$)/;

/** The dashboard asks for these and copes when the server is too old to have them. Browsers still log the 404. */
export const isPhase6RouteMissing = (status, path) => status === 404 && PHASE6_ROUTE.test(path);
