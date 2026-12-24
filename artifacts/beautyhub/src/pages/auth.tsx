import { useLanguage } from '@/lib/language';
import type { ReactNode } from 'react';
import { SignIn, SignUp, useAuth } from '@clerk/react';
import { Redirect } from 'wouter';
import { basePath } from '@/lib/auth';
import { useQuery } from '@tanstack/react-query';
import { getBookingData } from '@/lib/booking';
import { statusOf } from '@/lib/api';

function AuthFrame({ children, kicker, title }: { children: ReactNode; kicker: string; title: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-12 md:grid-cols-[1fr_1fr] md:py-20">
      <div className="hidden md:block rise">
        <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{kicker}</p>
        <h1 className="mt-3 font-display text-6xl leading-[0.95]">{title}</h1>
        <ul className="mt-8 space-y-3 text-muted-foreground">
          <li>Profil und Benachrichtigungen an einem Ort.</li>
          <li>Termine verwalten und Lieblingsbetriebe speichern.</li>
          <li>Passwort vergessen? Die Wiederherstellung läuft direkt über das Anmeldefenster.</li>
        </ul>
      </div>
      <div className="flex justify-center rise" style={{ animationDelay: '120ms' }}>{children}</div>
    </div>
  );
}

export function SignInPage() {
  const { t } = useLanguage();
  return (
    <AuthFrame kicker={t("Anmelden", "Sign in")} title={<>{t("Schön, dass du ", "Glad to see you ")}<span className="italic text-primary">{t("wieder da bist.", "again.")}</span></>}>
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} fallbackRedirectUrl={`${basePath}/anmeldung-weiter`} />
    </AuthFrame>
  );
}

export function SignUpPage() {
  const { t } = useLanguage();
  return (
    <AuthFrame kicker={t("Registrieren", "Create account")} title={<>{t("Dein ", "Your ")}<span className="italic text-primary">{t("Privatkonto.", "personal account.")}</span></>}>
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} fallbackRedirectUrl={`${basePath}/anmeldung-weiter`} />
    </AuthFrame>
  );
}

/** Legacy Stage 1 URL: forwards to the real sign-in, or to the appropriate marketplace destination when already signed in. */
export function AnmeldenRedirect() {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return <div className="mx-auto mt-16 h-40 max-w-md animate-pulse rounded-2xl bg-muted" aria-busy="true" />;
  return <Redirect to={isSignedIn ? '/anmeldung-weiter' : '/sign-in'} replace />;
}

export function PostSignIn() {
  const { isSignedIn, isLoaded } = useAuth();
  const { t } = useLanguage();
  const route = useQuery({ queryKey: ['after-marketplace-sign-in'], enabled: !!isSignedIn, staleTime: 0,
    queryFn: async () => {
      const session = await getBookingData<{ role: string }>('/api/auth/session');
      if (session.role === 'business') return '/unternehmen';
      const memberships = await getBookingData<unknown[]>('/api/organizations');
      return memberships.length ? '/unternehmen' : '/';
    },
  });
  if (isLoaded && !isSignedIn) return <Redirect to="/sign-in" replace />;
  if (route.data) return <Redirect to={route.data} replace />;
  if (statusOf(route.error) === 403) return <Redirect to="/konto" replace />;
  return <main className="mx-auto max-w-xl px-5 py-12">
    {route.isError
      ? <button className="underline" onClick={() => route.refetch()}>{t('Erneut versuchen', 'Try again')}</button>
      : <p role="status">{t('Anmeldung wird abgeschlossen …', 'Completing sign-in…')}</p>}
  </main>;
}
