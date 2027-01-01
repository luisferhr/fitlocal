let activeScopePrefix = '';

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

export function saveApiKey(provider: 'gemini' | 'usda', value: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = value.trim();
  const key = getStorageKeys()[provider];
  if (trimmed) {
    window.localStorage.setItem(key, trimmed);
  } else {
    window.localStorage.removeItem(key);
  }
}

export function clearAllApiKeys(): void {
  if (typeof window === 'undefined') return;
  const keys = getStorageKeys();
  window.localStorage.removeItem(keys.gemini);
  window.localStorage.removeItem(keys.usda);
}
