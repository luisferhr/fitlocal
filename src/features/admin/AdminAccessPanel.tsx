import {
  Check,
  Clock,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  approveAccessRequest,
  deleteAccessRequest,
  grantUserAccess,
  rejectAccessRequest,
  removeAllowedUser,
  setUserAccessActive,
  subscribeAccessRequests,
  subscribeAllowedUsers,
  type AccessRequestRecord,
  type AllowedUserRecord,
} from '../../services/accessControl';

interface AdminAccessPanelProps {
  adminUid: string;
  onNotify: (msg: string) => void;
}

export function AdminAccessPanel({
  adminUid,
  onNotify,
}: AdminAccessPanelProps) {
  const [allowedUsers, setAllowedUsers] = useState<AllowedUserRecord[]>([]);
  const [requests, setRequests] = useState<AccessRequestRecord[]>([]);
  const [newEmail, setNewEmail] = useState('');
  const [newNote, setNewNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubAllowed = subscribeAllowedUsers(setAllowedUsers, (err) =>
      setError(err.message),
    );
    const unsubRequests = subscribeAccessRequests(setRequests, (err) =>
      setError(err.message),
    );
    return () => {
      unsubAllowed();
      unsubRequests();
    };
  }, []);

  async function handleAddEmail(e: FormEvent) {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setError(null);
    setBusy(true);
    try {
      await grantUserAccess(adminUid, newEmail, newNote);
      onNotify(`Acceso autorizado para ${newEmail.trim().toLowerCase()}.`);
      setNewEmail('');
      setNewNote('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo autorizar el correo.',
      );
    } finally {
      setBusy(false);
    }
  }

  const pendingRequests = requests.filter((r) => r.status === 'pending');

  return (
    <section className="space-y-4 rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/10 via-zinc-900 to-zinc-900 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-bold text-zinc-100">
            Panel Administrador — Accesos
          </h2>
        </div>
        {pendingRequests.length > 0 && (
          <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
            {pendingRequests.length} pendiente(s)
          </span>
        )}
      </div>

      <p className="text-[11px] leading-relaxed text-zinc-400">
        Solo tú controlas qué cuentas de Google pueden entrar a FitLocal.{' '}
        <strong className="text-zinc-200">
          Privacidad garantizada:
        </strong>{' '}
        sus comidas, pesos y entrenos se guardan únicamente en su propio teléfono y
        nunca son visibles aquí ni en Firebase.
      </p>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Pending Access Requests */}
      {pendingRequests.length > 0 && (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <Clock className="h-3.5 w-3.5" />
            Solicitudes pendientes ({pendingRequests.length})
          </p>
          {pendingRequests.map((req) => (
            <div
              key={req.uid}
              className="space-y-2 rounded-xl border border-amber-500/30 bg-zinc-950 p-3 text-xs"
            >
              <div>
                <p className="font-bold text-zinc-100">
                  {req.displayName || req.email}
                </p>
                <p className="text-[11px] text-zinc-400">{req.email}</p>
                {req.message && (
                  <p className="mt-1 text-[11px] italic text-zinc-300">
                    &ldquo;{req.message}&rdquo;
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await approveAccessRequest(adminUid, req);
                    onNotify(`Acceso aprobado para ${req.email}.`);
                  }}
                  className="flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-500 text-xs font-bold text-zinc-950"
                >
                  <Check className="h-3.5 w-3.5" />
                  Aprobar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await rejectAccessRequest(req);
                    onNotify(`Solicitud rechazada (${req.email}).`);
                  }}
                  className="flex h-9 items-center justify-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-bold text-rose-300"
                >
                  <X className="h-3.5 w-3.5" />
                  Rechazar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Manually Authorize New Email */}
      <form onSubmit={(e) => void handleAddEmail(e)} className="space-y-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
          <UserPlus className="h-3.5 w-3.5 text-emerald-400" />
          Autorizar nuevo correo de Google
        </p>
        <input
          type="email"
          required
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          placeholder="correo@gmail.com"
          className="h-10 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 outline-none focus:border-emerald-500"
        />
        <div className="flex gap-2">
          <input
            type="text"
            maxLength={160}
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder="Nota opcional (ej. Hermano, Gym)"
            className="h-10 min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-200 outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={busy}
            className="h-10 shrink-0 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            Autorizar
          </button>
        </div>
      </form>

      {/* Allowed Users List */}
      <div className="space-y-2 border-t border-zinc-800 pt-3">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
          <Users className="h-3.5 w-3.5 text-sky-400" />
          Correos autorizados ({allowedUsers.length})
        </p>

        {allowedUsers.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-800 p-3 text-center text-[11px] text-zinc-500">
            Solo tú (admin) tienes acceso por ahora. Agrega un correo arriba cuando
            quieras invitar a alguien.
          </p>
        ) : (
          <div className="space-y-1.5">
            {allowedUsers.map((u) => (
              <div
                key={u.email}
                className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-zinc-100">
                    {u.email}
                  </p>
                  {u.note && (
                    <p className="truncate text-[10px] text-zinc-400">
                      {u.note}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void setUserAccessActive(u.email, !u.active)
                    }
                    className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                      u.active
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {u.active ? 'Activo' : 'Pausado'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeAllowedUser(u.email)}
                    aria-label="Revocar y eliminar correo"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Handled requests cleanup */}
      {requests.some((r) => r.status !== 'pending') && (
        <div className="space-y-1.5 border-t border-zinc-800 pt-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            Historial de solicitudes
          </p>
          {requests
            .filter((r) => r.status !== 'pending')
            .map((req) => (
              <div
                key={req.uid}
                className="flex items-center justify-between rounded-lg bg-zinc-950/70 px-2.5 py-1.5 text-[11px]"
              >
                <span className="truncate text-zinc-400">
                  {req.email} ·{' '}
                  <strong
                    className={
                      req.status === 'approved'
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }
                  >
                    {req.status === 'approved' ? 'Aprobado' : 'Rechazado'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => void deleteAccessRequest(req.uid)}
                  className="text-zinc-500 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
        </div>
      )}
    </section>
  );
}
