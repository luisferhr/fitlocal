import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

interface KeepAlivePlugin {
  startService(): Promise<{ running: boolean }>;
  stopService(): Promise<{ running: boolean }>;
  getStatus(): Promise<{ running: boolean; ignoringBatteryOptimizations: boolean }>;
  requestIgnoreBatteryOptimizations(): Promise<{ requested: boolean }>;
}

const KeepAlive = registerPlugin<KeepAlivePlugin>('KeepAlive');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function getBackgroundStatus(): Promise<{
  isNative: boolean;
  running: boolean;
  ignoringBatteryOptimizations: boolean;
}> {
  if (!isNativeAndroid()) {
    return { isNative: false, running: false, ignoringBatteryOptimizations: false };
  }
  try {
    const status = await KeepAlive.getStatus();
    return { isNative: true, ...status };
  } catch {
    return { isNative: true, running: false, ignoringBatteryOptimizations: false };
  }
}

export async function startBackgroundKeepAlive(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    await LocalNotifications.requestPermissions();
  } catch {
    // Ignore permission prompt error
  }
  try {
    const res = await KeepAlive.startService();
    return Boolean(res.running);
  } catch {
    return false;
  }
}

export async function stopBackgroundKeepAlive(): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await KeepAlive.stopService();
    return Boolean(res.running);
  } catch {
    return false;
  }
}

export async function requestBatteryOptimizationExemption(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await KeepAlive.requestIgnoreBatteryOptimizations();
  } catch {
    // Ignore if unavailable
  }
}

export async function sendTestLocalNotification(): Promise<boolean> {
  if (isNativeAndroid()) {
    try {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') return false;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 100000),
            title: 'FitLocal activo en segundo plano',
            body: 'Notificaciones locales listas para ayuno, creatina, descanso y cierre de pasos.',
            schedule: { at: new Date(Date.now() + 1500) },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }
  // Browser Web Notification fallback
  if (typeof window !== 'undefined' && 'Notification' in window) {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      new Notification('FitLocal', {
        body: 'Notificación de prueba desde FitLocal.',
      });
      return true;
    }
  }
  return false;
}
