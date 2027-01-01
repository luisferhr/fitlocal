import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { FITLOCAL_DB_NAME, switchUserDatabase } from '../../db/dexie';
import { ensureDatabaseSeeded } from '../../db/seed';
import {
  cancelOwnAccessRequest,
  checkUserAccess,
  submitAccessRequest,
  subscribeOwnAccessRequest,
  type AccessRequestRecord,
} from '../../services/accessControl';
import {
  consumePendingNativeAuth,
  isNativeAndroid,
  openNativeExternalAuth,
  subscribeNativeAuthCallback,
  type NativeAuthPayload,
} from '../../services/androidBackground';
import { setApiKeyUserScope } from '../../services/apiKeys';
import {
  auth,
  isAdminUser,
  signInWithGoogle,
  signInWithGoogleReturningTokens,
  signInWithGoogleTokens,
  signOutGoogle,
} from '../../services/firebase';

export interface AuthenticatedContext {
  user: User;
  isAdmin: boolean;
}

interface AuthGateProps {
  children: (ctx: AuthenticatedContext) => ReactNode;
}

const LIVE_WEB_URL = 'https://luisferhr.github.io/fitlocal/';
const APK_LOGIN_BRIDGE_URL = `${LIVE_WEB_URL}?apk_login=1`;

function getOfflineGrantKey(uid: string): string {
  return `fitlocal_offline_grant_${uid}`;
}

export function AuthGate({ children }: AuthGateProps) {
  const isApkBridgeMode =
    typeof window !== 'undefined' &&
    !isNativeAndroid() &&
    new URLSearchParams(window.location.search).get('apk_login') === '1';

  if (isApkBridgeMode) {
    return <ApkBrowserAuthBridge />;
  }

  return <MainAuthGate>{children}</MainAuthGate>;
}

/**
 * Rendered in Chrome Custom Tab when launched from FitLocal Android APK (?apk_login=1).
 * Runs Google Sign-In in real Chrome (avoiding Android WebView popup freeze/disallowed_useragent)
 * and redirects back to the APK via com.fitlocal.app://auth-callback#...
 */
function ApkBrowserAuthBridge() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deepLinkUrl, setDeepLinkUrl] = useState<string | null>(null);
  const [signedEmail, setSignedEmail] = useState<string | null>(null);

  async function handleStartApkSignIn() {
    setError(null);
    setLoading(true);
    try {
      const { user, idToken, accessToken } =
        await signInWithGoogleReturningTokens();
      if (!idToken && !accessToken) {
        throw new Error('No se recibieron credenciales de Google.');
      }
      const hashParts: string[] = [];
      if (idToken) hashParts.push(`id_token=${encodeURIComponent(idToken)}`);
      if (accessToken) {
        hashParts.push(`access_token=${encodeURIComponent(accessToken)}`);
      }
      const callbackUrl = `com.fitlocal.app://auth-callback#${hashParts.join('&')}`;
      setSignedEmail(user.email ?? null);
      setDeepLinkUrl(callbackUrl);
      window.location.href = callbackUrl;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar el inicio de sesión con Google.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-zinc-950 px-5 py-8 text-zinc-50">
      <div className="w-full max-w-sm space-y-5 rounded-3xl border border-zinc-800 bg-zinc-900/90 p-6 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 ring-1 ring-emerald-500/35">
          <span className="text-xl font-black text-emerald-400">FL</span>
        </div>
        <div>
          <h1 className="text-lg font-black text-zinc-50">
            Conectar cuenta a FitLocal APK
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Inicia sesión con tu cuenta de Google en Chrome y volverás
            automáticamente a la app instalada.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        {deepLinkUrl ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              Sesión iniciada como <strong>{signedEmail}</strong>. Si la app no se
              abrió sola, toca el botón abajo:
            </div>
            <a
              href={deepLinkUrl}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-zinc-950"
            >
              <span>Volver a FitLocal APK</span>
              <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        ) : (
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleStartApkSignIn()}
            className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-zinc-50 text-sm font-bold text-zinc-950 hover:bg-zinc-200 active:scale-[0.98] disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <GoogleIcon />
            )}
            <span>{loading ? 'Conectando…' : 'Continuar con Google'}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function MainAuthGate({ children }: AuthGateProps) {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [checkingAccess, setCheckingAccess] = useState(false);
  const [accessState, setAccessState] = useState<{
    allowed: boolean;
    isAdmin: boolean;
    dbReady: boolean;
    offlineFallback?: boolean;
  }>({ allowed: false, isAdmin: false, dbReady: false });

  const [authError, setAuthError] = useState<string | null>(null);
  const [showBrowserFallback, setShowBrowserFallback] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [myRequest, setMyRequest] = useState<AccessRequestRecord | null>(null);
  const [requestMsg, setRequestMsg] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);
  const [reqFeedback, setReqFeedback] = useState<string | null>(null);

  const isEmbedded =
    typeof window !== 'undefined' && window.self !== window.top;

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthLoading(false);
      if (firebaseUser) {
        setSigningIn(false);
      } else {
        setAccessState({ allowed: false, isAdmin: false, dbReady: false });
        setMyRequest(null);
      }
    });
    return () => unsub();
  }, []);

  // Native Android APK: receive Google OAuth tokens back from Chrome Custom Tab
  useEffect(() => {
    if (!isNativeAndroid()) return;

    let inFlight = false;
    let lastTokenKey = '';

    async function applyNativeTokens(payload: NativeAuthPayload) {
      if (!payload.idToken && !payload.accessToken) return;
      const tokenKey = `${payload.idToken ?? ''}:${payload.accessToken ?? ''}`;
      if (inFlight || tokenKey === lastTokenKey) return;
      inFlight = true;
      lastTokenKey = tokenKey;
      setAuthError(null);
      setSigningIn(true);
      try {
        await signInWithGoogleTokens(payload.idToken, payload.accessToken);
      } catch (err) {
        lastTokenKey = '';
        setAuthError(
          `No se pudo completar el inicio de sesión en Android: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      } finally {
        inFlight = false;
        setSigningIn(false);
      }
    }

    const checkPending = async () => {
      const pending = await consumePendingNativeAuth();
      if (pending) {
        await applyNativeTokens(pending);
      } else if (!inFlight) {
        // If user cancelled Custom Tab and returned to the app, stop the spinner
        setSigningIn(false);
      }
    };

    const unsubListener = subscribeNativeAuthCallback((payload) => {
      void applyNativeTokens(payload);
    });

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void checkPending();
      }
    };

    void checkPending();
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);

    return () => {
      unsubListener();
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, []);

  async function verifyAccess(targetUser: User) {
    setCheckingAccess(true);
    setAuthError(null);
    const admin = isAdminUser(targetUser);

    try {
      const result = await checkUserAccess(targetUser);
      if (result.allowed) {
        window.localStorage.setItem(getOfflineGrantKey(targetUser.uid), 'true');
        const dbName = result.isAdmin
          ? FITLOCAL_DB_NAME
          : `${FITLOCAL_DB_NAME}_${targetUser.uid}`;
        switchUserDatabase(dbName);
        setApiKeyUserScope(targetUser.uid, result.isAdmin);
        await ensureDatabaseSeeded({ isAdmin: result.isAdmin });
        setAccessState({
          allowed: true,
          isAdmin: result.isAdmin,
          dbReady: true,
        });
      } else {
        window.localStorage.removeItem(getOfflineGrantKey(targetUser.uid));
        setAccessState({ allowed: false, isAdmin: false, dbReady: false });
      }
    } catch (err) {
      const hadOfflineGrant =
        admin ||
        window.localStorage.getItem(getOfflineGrantKey(targetUser.uid)) ===
          'true';
      const msg = err instanceof Error ? err.message : String(err);
      const isNetworkOffline =
        !navigator.onLine ||
        /offline|unavailable|network|failed to fetch/i.test(msg);

      if (hadOfflineGrant && isNetworkOffline) {
        const dbName = admin
          ? FITLOCAL_DB_NAME
          : `${FITLOCAL_DB_NAME}_${targetUser.uid}`;
        switchUserDatabase(dbName);
        setApiKeyUserScope(targetUser.uid, admin);
        await ensureDatabaseSeeded({ isAdmin: admin });
        setAccessState({
          allowed: true,
          isAdmin: admin,
          dbReady: true,
          offlineFallback: true,
        });
      } else {
        setAuthError(
          'No se pudo verificar el permiso de acceso. Revisa tu conexión e inténtalo de nuevo.',
        );
        setAccessState({ allowed: false, isAdmin: false, dbReady: false });
      }
    } finally {
      setCheckingAccess(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    void verifyAccess(user);
  }, [user?.uid]);

  useEffect(() => {
    if (!user || accessState.allowed || checkingAccess) return;
    const unsub = subscribeOwnAccessRequest(user.uid, (req) => {
      setMyRequest(req);
      if (req?.status === 'approved') {
        void verifyAccess(user);
      }
    });
    return () => unsub();
  }, [user?.uid, accessState.allowed, checkingAccess]);

  async function handleGoogleLogin() {
    setAuthError(null);
    setSigningIn(true);

    // Native Android APK: launch real Chrome Custom Tab instead of WebView popup
    if (isNativeAndroid()) {
      try {
        await openNativeExternalAuth(APK_LOGIN_BRIDGE_URL);
      } catch (err) {
        setSigningIn(false);
        setShowBrowserFallback(true);
        setAuthError(
          err instanceof Error
            ? err.message
            : 'No se pudo abrir Google Chrome para iniciar sesión.',
        );
      }
      return;
    }

    try {
      await signInWithGoogle();
    } catch (err) {
      const code =
        typeof err === 'object' && err && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      const msg = err instanceof Error ? err.message : String(err);
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain' ||
        /disallowed_useragent/i.test(msg)
      ) {
        setShowBrowserFallback(true);
        setAuthError(
          code === 'auth/unauthorized-domain'
            ? 'Dominio en propagación o no autorizado. Espera unos segundos o abre la app en Google Chrome.'
            : 'El popup de Google fue bloqueado o cerrado. Intenta de nuevo o abre FitLocal en Google Chrome.',
        );
      } else {
        setAuthError(`Error al iniciar sesión: ${msg}`);
      }
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSendRequest(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSubmittingReq(true);
    setReqFeedback(null);
    setAuthError(null);
    try {
      await submitAccessRequest(user, requestMsg);
      setRequestMsg('');
      setReqFeedback(
        'Solicitud enviada. El administrador podrá aprobarla desde su panel.',
      );
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'No se pudo enviar la solicitud.',
      );
    } finally {
      setSubmittingReq(false);
    }
  }

  if (
    authLoading ||
    (user && (checkingAccess || (accessState.allowed && !accessState.dbReady)))
  ) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-zinc-950 px-6 text-center text-zinc-300">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 ring-1 ring-emerald-500/30">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
        </div>
        <p className="text-sm font-semibold text-zinc-100">
          {authLoading ? 'Verificando sesión…' : 'Preparando tu espacio privado…'}
        </p>
      </div>
    );
  }

  if (!user) {
    const isCapacitorLocal =
      typeof window !== 'undefined' &&
      (isNativeAndroid() ||
        window.location.hostname === 'localhost' ||
        window.location.protocol === 'capacitor:');
    const standaloneUrl =
      typeof window !== 'undefined' &&
      window.location.protocol.startsWith('http') &&
      !isCapacitorLocal
        ? window.location.href.replace('127.0.0.1', 'localhost')
        : LIVE_WEB_URL;

    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-zinc-950 px-5 py-8 text-zinc-50">
        <div className="w-full max-w-sm space-y-5 rounded-3xl border border-zinc-800 bg-zinc-900/80 p-6 shadow-2xl">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 ring-1 ring-emerald-500/35">
              <span className="text-xl font-black tracking-tight text-emerald-400">
                FL
              </span>
            </div>
            <h1 className="mt-3 text-xl font-black tracking-tight text-zinc-50">
              FitLocal
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Acceso privado por invitación. Inicia sesión con tu cuenta de Google
              para entrar a tu espacio personal.
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-100">
            <div className="flex items-center gap-2 font-bold text-emerald-300">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Privacidad 100 % local
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-emerald-200/80">
              Tus comidas, entrenos, pasos y medidas se guardan exclusivamente en la
              memoria local de tu teléfono (aislados por cuenta). Ni siquiera el
              administrador puede ver tus registros.
            </p>
          </div>

          {authError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-300">
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={() => void handleGoogleLogin()}
            className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-zinc-50 text-sm font-bold text-zinc-950 transition-colors hover:bg-zinc-200 active:scale-[0.98] disabled:opacity-50"
          >
            {signingIn ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <GoogleIcon />
            )}
            <span>{signingIn ? 'Conectando…' : 'Continuar con Google'}</span>
          </button>

          {(isEmbedded || showBrowserFallback) && (
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 text-xs font-semibold text-emerald-300 hover:border-emerald-500/40"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Abrir en navegador para iniciar sesión
            </a>
          )}
        </div>
      </div>
    );
  }

  if (!accessState.allowed) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-zinc-950 px-5 py-8 text-zinc-50">
        <div className="w-full max-w-sm space-y-4 rounded-3xl border border-zinc-800 bg-zinc-900/80 p-6">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="mt-3 text-lg font-bold text-zinc-50">
              Acceso por invitación
            </h1>
            <p className="mt-1 text-xs text-zinc-400">
              Conectado como{' '}
              <span className="font-semibold text-zinc-200">{user.email}</span>
            </p>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              Esta app es privada y el administrador debe autorizar tu correo antes
              de ingresar.
            </p>
          </div>

          {authError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {authError}
            </div>
          )}

          {reqFeedback && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              {reqFeedback}
            </div>
          )}

          {myRequest?.status === 'pending' && (
            <div className="space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <Clock className="h-4 w-4" />
                Solicitud pendiente de aprobación
              </div>
              {myRequest.message && (
                <p className="text-zinc-300">
                  Mensaje: &ldquo;{myRequest.message}&rdquo;
                </p>
              )}
              <button
                type="button"
                onClick={() => void cancelOwnAccessRequest(user.uid)}
                className="text-[11px] font-semibold text-zinc-400 underline hover:text-rose-300"
              >
                Retirar solicitud
              </button>
            </div>
          )}

          {myRequest?.status === 'rejected' && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs">
              <div className="flex items-center gap-2 font-bold text-rose-300">
                <XCircle className="h-4 w-4" />
                Solicitud rechazada
              </div>
              <p className="mt-1 text-zinc-300">
                El administrador no aprobó el acceso para esta cuenta.
              </p>
            </div>
          )}

          {myRequest?.status === 'approved' && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-300">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="h-4 w-4" />
                ¡Acceso aprobado! Toca verificar para entrar.
              </div>
            </div>
          )}

          {(!myRequest || myRequest.status === 'pending') && (
            <form
              onSubmit={(e) => void handleSendRequest(e)}
              className="space-y-2.5"
            >
              <textarea
                rows={2}
                maxLength={240}
                value={requestMsg}
                onChange={(e) => setRequestMsg(e.target.value)}
                placeholder="Mensaje opcional para el administrador (ej. Hola, soy…)"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-xs text-zinc-100 outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={submittingReq}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {submittingReq ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {myRequest?.status === 'pending'
                  ? 'Actualizar mensaje de solicitud'
                  : 'Solicitar acceso'}
              </button>
            </form>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => void verifyAccess(user)}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 text-xs font-semibold text-zinc-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Verificar acceso
            </button>
            <button
              type="button"
              onClick={() => void signOutGoogle()}
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 text-xs font-semibold text-zinc-400 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children({ user, isAdmin: accessState.isAdmin })}</>;
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.94 1.19 15.23 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
      />
    </svg>
  );
}
