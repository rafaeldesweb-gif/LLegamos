import { Capacitor, registerPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Haptics } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';

export const ARRIVAL_NOTIFICATION_ID = 7101;
export const isNativeApp = () => Capacitor.isNativePlatform();
export const nativeGeolocation = Geolocation;
export const nativeBackgroundGeolocation = registerPlugin('BackgroundGeolocation');

let actionTypesReady = false;
let notificationActionListenerReady = false;

export async function requestNativePermissions() {
  if (!isNativeApp()) return { native: false, location: 'web', notifications: 'web' };
  const location = await Geolocation.requestPermissions();
  const notifications = await LocalNotifications.requestPermissions();
  if (Capacitor.getPlatform() === 'android' && !actionTypesReady) {
    try {
      await LocalNotifications.createChannel({ id: 'arrival-alerts', name: 'Avisos de llegada', description: 'Avisos de proximidad a una parada', importance: 5, sound: 'default', vibration: true, lights: true, lightColor: '#ff9162' });
      await LocalNotifications.registerActionTypes({ types: [{ id: 'ARRIVAL_ALERT', actions: [{ id: 'stop-alert', title: 'Detener', foreground: true }] }] });
      actionTypesReady = true;
    } catch { /* iOS no utiliza canales Android */ }
  }
  if (!notificationActionListenerReady) {
    try {
      await LocalNotifications.addListener('localNotificationActionPerformed', event => window.dispatchEvent(new CustomEvent('llegamos-native-alert-action', { detail: event.actionId })));
      notificationActionListenerReady = true;
    } catch { /* el puente nativo puede no estar listo todavía */ }
  }
  return { native: true, location: location.location, notifications: notifications.display };
}

export async function notifyNativeArrival({ stopName, distance, time }) {
  if (!isNativeApp()) return false;
  const permission = await LocalNotifications.checkPermissions();
  if (permission.display !== 'granted') return false;
  await LocalNotifications.schedule({ notifications: [{ id: ARRIVAL_NOTIFICATION_ID, title: `Aviso: ${stopName}`, body: `${distance} · ${time} para llegar`, channelId: 'arrival-alerts', sound: 'default', actionTypeId: 'ARRIVAL_ALERT', extra: { type: 'arrival-alert', stopName }, ongoing: true, autoCancel: false, foreground: false, allowWhileIdle: true, isExactNotification: false }] });
  try { await Haptics.vibrate({ duration: 500 }); } catch { /* el dispositivo puede no disponer de vibración */ }
  return true;
}

export async function cancelNativeArrival() {
  if (!isNativeApp()) return;
  try { await LocalNotifications.cancel({ notifications: [{ id: ARRIVAL_NOTIFICATION_ID }] }); } catch { /* notificación ya cerrada */ }
}
