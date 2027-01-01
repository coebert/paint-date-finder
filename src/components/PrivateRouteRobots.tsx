import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';
import { isPrivatePath, PRIVATE_ROBOTS } from '@/lib/privateRoutes';

/**
 * Route-level noindex for private pages. Mounted once in App outside the lazy
 * boundary, so it applies while a page chunk or the sign-in check is still
 * loading and whether or not anyone is signed in.
 */
export function PrivateRouteRobots() {
  const { pathname } = useLocation();
  if (!isPrivatePath(pathname)) return null;
  return (
    <Helmet>
      <meta name="robots" content={PRIVATE_ROBOTS} />
    </Helmet>
  );
}
