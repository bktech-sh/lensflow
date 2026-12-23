import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { requestId } from 'hono/request-id';
import { createAdminRoutes, type AdminRouteDeps } from './admin/routes.js';
import { createAuthRoutes, requireAuth, type AuthDeps } from './auth/routes.js';
import { createClientBookRoutes } from './clients/routes.js';
import { createGalleryRoutes, type GalleryDeps } from './galleries/routes.js';
import { createClientRoutes, type ClientDeps } from './galleries/client-routes.js';
import { createInvoiceRoutes, createPublicInvoiceRoutes } from './invoices/routes.js';
import { createNotificationRoutes, type NotificationRouteDeps } from './notifications/routes.js';
import { createStudioRoutes } from './studio/routes.js';

export interface AppDeps {
  /** Mengembalikan true bila database menjawab. Disuntikkan agar mudah diuji. */
  pingDb: () => Promise<boolean>;
  webOrigins: string[];
  auth: AuthDeps;
  galleries: Omit<GalleryDeps, 'authenticate'>;
  client: Omit<ClientDeps, 'webOrigin'>;
  notifications: Omit<NotificationRouteDeps, 'authenticate'>;
  admin?: Omit<AdminRouteDeps, 'authenticate' | 'clientIp' | 'now'>;
}

export function createApp({ pingDb, webOrigins, auth, galleries, client, notifications, admin }: AppDeps) {
  const app = new Hono();

  app.use('*', requestId());
  // same-site: web dan API boleh beda subdomain (app. dan api.) tapi harus satu situs, sama seperti syarat cookie refresh.
  // Bawaan Hono 'same-origin' membuat browser memblokir <img> dari web ke API.
  app.use('*', secureHeaders({ crossOriginResourcePolicy: 'same-site' }));
  app.use('/api/*', cors({ origin: webOrigins, credentials: true }));

  app.route('/api/auth', createAuthRoutes(auth));
  app.route('/api/s', createClientRoutes({ ...client, webOrigin: webOrigins[0] ?? '' }));
  app.route(
    '/api/galleries',
    createGalleryRoutes({ ...galleries, authenticate: requireAuth({ store: auth.store, jwtKey: auth.jwtKey, ...(auth.now ? { now: auth.now } : {}) }) })
  );

  app.route(
    '/api/clients',
    createClientBookRoutes({ store: galleries.store, authenticate: requireAuth({ store: auth.store, jwtKey: auth.jwtKey, ...(auth.now ? { now: auth.now } : {}) }) })
  );

  app.route('/api/i', createPublicInvoiceRoutes({ store: client.store, storage: client.storage, limiter: client.limiter, clientIp: client.clientIp, webOrigin: webOrigins[0] ?? '' }));
  app.route(
    '/api/invoices',
    createInvoiceRoutes({ store: galleries.store, ...(auth.now ? { now: auth.now } : {}), authenticate: requireAuth({ store: auth.store, jwtKey: auth.jwtKey, ...(auth.now ? { now: auth.now } : {}) }) })
  );

  app.route(
    '/api/studio',
    createStudioRoutes({ store: galleries.store, storage: galleries.storage, authenticate: requireAuth({ store: auth.store, jwtKey: auth.jwtKey, ...(auth.now ? { now: auth.now } : {}) }) })
  );

  app.route(
    '/api/settings/notifications',
    createNotificationRoutes({ ...notifications, authenticate: requireAuth({ store: auth.store, jwtKey: auth.jwtKey, ...(auth.now ? { now: auth.now } : {}) }) })
  );

  // Tanpa daftar admin, rutenya tidak dipasang sama sekali.
  if (admin && admin.emails.length > 0) {
    app.route(
      '/api/admin',
      createAdminRoutes({ ...admin, clientIp: auth.clientIp, ...(auth.now ? { now: auth.now } : {}), authenticate: requireAuth({ store: auth.store, jwtKey: auth.jwtKey, ...(auth.now ? { now: auth.now } : {}) }) })
    );
  }

  app.get('/health', (c) => c.json({ ok: true }));
  app.get('/health/db', async (c) => {
    try {
      return (await pingDb()) ? c.json({ ok: true }) : c.json({ ok: false }, 503);
    } catch {
      return c.json({ ok: false }, 503);
    }
  });

  app.notFound((c) => c.json({ error: 'tidak ditemukan' }, 404));
  app.onError((err, c) => {
    // Detail error hanya di log, tidak pernah ke klien.
    console.error(`[${c.get('requestId')}]`, err);
    return c.json({ error: 'terjadi kesalahan di server', requestId: c.get('requestId') }, 500);
  });

  return app;
}
