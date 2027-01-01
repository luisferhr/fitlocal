let activeScopePrefix = '';

type ApiKeyChangeListener = (state: ApiKeysState, isRemote: boolean) => void;
const listeners = new Set<ApiKeyChangeListener>();

export function setApiKeyUserScope(uid: string | null, isAdmin: boolean): void {
  if (!uid || isAdmin) {
    activeScopePrefix = '';
  } else {
    activeScopePrefix = `u_${uid}_`;
  }
}

function getStorageKeys() {
  return {
    gemini: `fitlocal_${activeScopePrefix}api_key_gemini`,
    usda: `fitlocal_${activeScopePrefix}api_key_usda`,
  };
}

export interface ApiKeysState {
  geminiApiKey: string;
  usdaApiKey: string;
}

export function getStoredApiKeys(): ApiKeysState {
  if (typeof window === 'undefined') {
    return { geminiApiKey: '', usdaApiKey: '' };
  }
  const keys = getStorageKeys();
  return {
    geminiApiKey: window.localStorage.getItem(keys.gemini) ?? '',
    usdaApiKey: window.localStorage.getItem(keys.usda) ?? '',
  };
}

function notifyListeners(isRemote: boolean): void {
  const snapshot = getStoredApiKeys();
  for (const listener of listeners) {
    try {
      listener(snapshot, isRemote);
    } catch {
      // Ignore listener errors
    }
  }
}

export function subscribeApiKeyChanges(
  listener: ApiKeyChangeListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function saveApiKey(provider: 'gemini' | 'usda', value: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = value.trim();
  const key = getStorageKeys()[provider];
  if (trimmed) {
    window.localStorage.setItem(key, trimmed);
  } else {
    window.localStorage.removeItem(key);
  }
  notifyListeners(false);
}

/**
 * Applies API keys synced from the user's own private Firestore vault without
 * re-emitting a local dirty upload event.
 */
export function applySyncedApiKeys(state: Partial<ApiKeysState>): void {
  if (typeof window === 'undefined') return;
  const keys = getStorageKeys();
  if (typeof state.geminiApiKey === 'string') {
    const g = state.geminiApiKey.trim();
    if (g) window.localStorage.setItem(keys.gemini, g);
    else window.localStorage.removeItem(keys.gemini);
  }
  if (typeof state.usdaApiKey === 'string') {
    const u = state.usdaApiKey.trim();
    if (u) window.localStorage.setItem(keys.usda, u);
    else window.localStorage.removeItem(keys.usda);
  }
  notifyListeners(true);
}

export function clearAllApiKeys(): void {
  if (typeof window === 'undefined') return;
  const keys = getStorageKeys();
  window.localStorage.removeItem(keys.gemini);
  window.localStorage.removeItem(keys.usda);
  notifyListeners(false);
}
