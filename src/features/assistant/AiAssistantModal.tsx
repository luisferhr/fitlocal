import {
  Camera,
  Check,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  askFitLocalAssistant,
  executeAssistantAction,
  type AssistantAction,
} from '../../services/geminiAssistant';

interface AiAssistantModalProps {
  selectedDate: string;
  logicalToday: string;
  onClose: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageName?: string;
  actions?: Array<{
    action: AssistantAction;
    status: 'pending' | 'applied' | 'dismissed';
    resultText?: string;
  }>;
}

const QUICK_PROMPTS = [
  '¿Cómo me ha ido esta semana según mis registros?',
  'Cambia mi meta de proteína a 195g y calorías a 2100',
  'Registra hoy 0 pasos, turno noche, creatina y agua listos',
];

export function AiAssistantModal({
  selectedDate,
  logicalToday,
  onClose,
}: AiAssistantModalProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Soy tu asistente FitLocal. Puedo analizar tu semana real (déficit, macros, pasos, peso y entreno), cambiar tus metas o registrar comidas, pasos y medidas por ti (siempre con tu aprobación).',
    },
  ]);
  const [input, setInput] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handlePickImage(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    e.target.value = '';
    setImageFile(f);
  }

  async function sendPrompt(textOverride?: string) {
    const text = (textOverride ?? input).trim();
    if (!text && !imageFile) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text: text || '(Imagen adjunta)',
      imageName: imageFile?.name,
    };
    const fileToSend = imageFile;
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setImageFile(null);
    setLoading(true);

    try {
      const response = await askFitLocalAssistant({
        message: text,
        selectedDate,
        logicalToday,
        imageFile: fileToSend,
      });

      const assistantMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: response.reply,
        actions: response.actions.map((a) => ({
          action: a,
          status: 'pending',
        })),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error al consultar al asistente.',
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleApplyAction(messageId: string, actionIndex: number) {
    const msg = messages.find((m) => m.id === messageId);
    const item = msg?.actions?.[actionIndex];
    if (!item || item.status !== 'pending') return;

    try {
      const resultText = await executeAssistantAction(
        item.action,
        selectedDate,
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.id !== messageId
            ? m
            : {
                ...m,
                actions: m.actions?.map((a, idx) =>
                  idx === actionIndex
                    ? { ...a, status: 'applied', resultText }
                    : a,
                ),
              },
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo aplicar el cambio.',
      );
    }
  }

  function handleDismissAction(messageId: string, actionIndex: number) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== messageId
          ? m
          : {
              ...m,
              actions: m.actions?.map((a, idx) =>
                idx === actionIndex ? { ...a, status: 'dismissed' } : a,
              ),
            },
      ),
    );
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendPrompt();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-xs sm:items-center">
      <div className="flex h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-zinc-800 bg-zinc-950 sm:rounded-3xl lg:h-[82dvh] lg:max-w-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-100">
                Asistente IA FitLocal
              </h2>
              <p className="text-[10px] text-zinc-400">
                Lee tus registros locales · apruebas cada cambio
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-400 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${
                m.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-emerald-500 font-medium text-zinc-950'
                    : 'border border-zinc-800 bg-zinc-900 text-zinc-100'
                }`}
              >
                {m.imageName && (
                  <p className="mb-1 text-[10px] opacity-80">
                    📎 {m.imageName}
                  </p>
                )}
                {m.text}
              </div>

              {m.actions && m.actions.length > 0 && (
                <div className="mt-2 w-full space-y-2">
                  {m.actions.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-emerald-500/30 bg-zinc-900/90 p-3 text-xs"
                    >
                      <p className="font-bold text-emerald-300">
                        Acción propuesta
                      </p>
                      <p className="mt-0.5 text-zinc-200">
                        {item.action.summary}
                      </p>
                      {item.status === 'pending' && (
                        <div className="mt-2.5 flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleApplyAction(m.id, idx)}
                            className="flex h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-500 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Aprobar y aplicar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDismissAction(m.id, idx)}
                            className="h-9 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-xs font-semibold text-zinc-400"
                          >
                            Descartar
                          </button>
                        </div>
                      )}
                      {item.status === 'applied' && (
                        <p className="mt-2 font-semibold text-emerald-400">
                          ✓ {item.resultText}
                        </p>
                      )}
                      {item.status === 'dismissed' && (
                        <p className="mt-2 text-zinc-500">Descartado</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              Analizando tus registros…
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {messages.length === 1 && (
            <div className="space-y-1.5 pt-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                Ejemplos rápidos
              </p>
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendPrompt(q)}
                  className="block w-full rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-left text-xs text-zinc-300 hover:border-emerald-500/40 hover:text-zinc-100"
                >
                  {q}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Input Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-zinc-800 bg-zinc-950 px-3 pt-3 modal-safe-bottom"
        >
          {imageFile && (
            <div className="mb-2 flex items-center justify-between rounded-lg bg-zinc-900 px-2.5 py-1.5 text-[11px] text-emerald-300">
              <span className="truncate">📎 {imageFile.name}</span>
              <button
                type="button"
                onClick={() => setImageFile(null)}
                className="text-zinc-400 hover:text-rose-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-center gap-2">
            <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-emerald-300">
              <Camera className="h-4 w-4" />
              <input
                type="file"
                accept="image/*"
                onChange={handlePickImage}
                className="hidden"
              />
            </label>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ej. ¿Cómo me fue esta semana? o cambia mi meta…"
              className="h-11 min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100 outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={loading || (!input.trim() && !imageFile)}
              aria-label="Enviar"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-zinc-950 hover:bg-emerald-400 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
