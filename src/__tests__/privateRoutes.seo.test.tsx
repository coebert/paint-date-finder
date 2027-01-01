import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { render, waitFor, cleanup, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';

const auth: { user: unknown; loading: boolean } = { user: null, loading: false };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth, signOut: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() } } }));

import Account from '@/pages/Account';
import Privacy from '@/pages/Privacy';
import Support from '@/pages/Support';
import { PrivateRouteRobots } from '@/components/PrivateRouteRobots';
import { isPrivatePath } from '@/lib/privateRoutes';

const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content');
const at = (path: string, ui: React.ReactNode) =>
  render(<HelmetProvider><MemoryRouter initialEntries={[path]}><PrivateRouteRobots />{ui}</MemoryRouter></HelmetProvider>);

const read = (p: string) => readFileSync(resolve(p), 'utf-8');
const appRoutes = [...read('src/App.tsx').matchAll(/<Route\s+path=["']([^"']+)["']/g)].map((m) => m[1]);

afterEach(() => { cleanup(); document.head.innerHTML = ''; auth.user = null; auth.loading = false; });

describe('private routes are noindex,follow', () => {
  it('/account signed out', async () => {
    at('/account', <Account />);
    expect(screen.getByText(/You are not signed in/)).toBeInTheDocument();
    await waitFor(() => expect(robots()).toBe('noindex,follow'));
  });

  it('/account while the sign-in check is loading', async () => {
    auth.loading = true;
    at('/account', <Account />);
    await waitFor(() => expect(robots()).toBe('noindex,follow'));
  });

  it('/account signed in still works and stays noindex', async () => {
    auth.user = { id: 'u1', email: 'synthetic@example.invalid' };
    at('/account', <Account />);
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeInTheDocument();
    await waitFor(() => expect(robots()).toBe('noindex,follow'));
  });

  it.each(['/account', '/alerts', '/reset-password', '/admin', '/admin/flags', '/submissions'])(
    '%s is noindex before its page has loaded',
    async (path) => {
      at(path, null);
      await waitFor(() => expect(robots()).toBe('noindex,follow'));
    },
  );

  it('no page sets nofollow', () => {
    for (const f of ['src/pages/ResetPassword.tsx', 'src/layouts/AdminLayout.tsx', 'src/pages/Account.tsx', 'src/pages/Alerts.tsx']) {
      expect(read(f)).not.toMatch(/nofollow/);
    }
  });
});

describe('public pages stay indexable', () => {
  it.each([['/privacy', <Privacy key="p" />], ['/support', <Support key="s" />]])('%s is index,follow', async (path, ui) => {
    at(path, ui);
    await waitFor(() => expect(robots()).toBe('index,follow'));
  });

  it('the route guard adds nothing on public paths', () => {
    at('/', null);
    expect(robots()).toBeUndefined();
  });

  it('every public route in the app is treated as public', () => {
    const expectedPublic = ['/', '/teams', '/cpps', '/privacy', '/support', '/teams/:id', '/field-layout', '/events/:id',
      '/venues/:slug', '/looking-for-a-game', '/paintball', '/paintball/city/:slug', '/paintball/:slug'];
    for (const p of expectedPublic) {
      expect(appRoutes).toContain(p);
      expect(isPrivatePath(p)).toBe(false);
    }
    expect(appRoutes.filter((p) => p !== '*' && !isPrivatePath(p)).sort()).toEqual([...expectedPublic].sort());
    expect(isPrivatePath('/administrators-guide')).toBe(false);
  });
});

describe('sitemap and robots.txt', () => {
  const sitemapPaths = [...read('public/sitemap.xml').matchAll(/<loc>https:\/\/findawalkon\.com([^<]*)<\/loc>/g)].map((m) => m[1] || '/');

  it('sitemap lists no private route and keeps public ones', () => {
    expect(sitemapPaths.filter(isPrivatePath)).toEqual([]);
    for (const p of ['/', '/teams', '/cpps', '/privacy', '/support', '/paintball']) expect(sitemapPaths).toContain(p);
  });

  it('robots.txt does not block private routes, so their noindex can be read', () => {
    const disallowed = [...read('public/robots.txt').matchAll(/^Disallow:\s*(\S+)/gim)].map((m) => m[1]);
    expect(disallowed.filter(isPrivatePath)).toEqual([]);
  });
});
