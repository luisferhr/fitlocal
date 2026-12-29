const STORAGE_KEYS = {
  gemini: 'fitlocal_api_key_gemini',
  usda: 'fitlocal_api_key_usda',
} as const;

export interface ApiKeysState {
  geminiApiKey: string;
  usdaApiKey: string;
}

export function getStoredApiKeys(): ApiKeysState {
  if (typeof window === 'undefined') {
    return { geminiApiKey: '', usdaApiKey: '' };
  }
  return {
    geminiApiKey: window.localStorage.getItem(STORAGE_KEYS.gemini) ?? '',
    usdaApiKey: window.localStorage.getItem(STORAGE_KEYS.usda) ?? '',
  };
}

export function saveApiKey(provider: 'gemini' | 'usda', value: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = value.trim();
  const key = STORAGE_KEYS[provider];
  if (trimmed) {
    window.localStorage.setItem(key, trimmed);
  } else {
    window.localStorage.removeItem(key);
  }
}

export function clearAllApiKeys(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(STORAGE_KEYS.gemini);
  window.localStorage.removeItem(STORAGE_KEYS.usda);
}
