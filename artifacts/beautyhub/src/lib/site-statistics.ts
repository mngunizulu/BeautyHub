export const statisticsChoiceKey = 'bookity-site-statistics-v1';

type SiteEvent = 'home_view' | 'services_view' | 'business_view' | 'availability_checked' | 'booking_confirmed' | 'booking_failed';

export function recordSiteEvent(event: SiteEvent) {
  try {
    if (localStorage.getItem(statisticsChoiceKey) !== 'allowed') return;
  } catch { return; }
  void fetch(import.meta.env.BASE_URL.replace(/\/$/, '') + '/api/site-statistics', {
    method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event }),
  }).catch(() => undefined);
}
