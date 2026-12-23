const NOTIF_ENABLED_STORAGE_KEY = 'ngflow_desktop_notif_enabled_v1';

export type DesktopNotificationPermission = NotificationPermission | 'unsupported';

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let sharedAudioCtx: AudioContext | null = null;

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

/**
 * Unlocks Web Audio on the first user gesture so subsequent real-time
 * Firestore notification chimes always play reliably without autoplay blocks.
 */
export function unlockInboxAudio(): void {
  try {
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => undefined);
    }
  } catch {
    // ignore audio unlock errors
  }
}

export function isDesktopNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getDesktopNotificationPermission(): DesktopNotificationPermission {
  if (!isDesktopNotificationSupported()) return 'unsupported';
  return window.Notification.permission;
}

export function loadDesktopNotificationEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(NOTIF_ENABLED_STORAGE_KEY);
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveDesktopNotificationEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(NOTIF_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }
  if (!swRegistrationPromise) {
    const base = import.meta.env.BASE_URL || '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    const swUrl = `${normalizedBase}sw-notify.js`;
    swRegistrationPromise = navigator.serviceWorker
      .register(swUrl, { scope: normalizedBase })
      .then(async (reg) => {
        try {
          await navigator.serviceWorker.ready;
        } catch {
          // ignore ready errors
        }
        return reg;
      })
      .catch(() => null);
  }
  return swRegistrationPromise;
}

export function watchDesktopNotificationPermission(
  onChange: (permission: DesktopNotificationPermission) => void
): () => void {
  if (typeof window === 'undefined' || !isDesktopNotificationSupported()) {
    return () => undefined;
  }

  let cancelled = false;
  let permStatus: PermissionStatus | null = null;

  const syncFromWindow = () => {
    if (!cancelled) {
      onChange(getDesktopNotificationPermission());
    }
  };

  if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
    navigator.permissions
      .query({ name: 'notifications' as PermissionName })
      .then((status) => {
        if (cancelled) return;
        permStatus = status;
        status.onchange = syncFromWindow;
      })
      .catch(() => undefined);
  }

  const handleWindowSync = () => syncFromWindow();
  window.addEventListener('focus', handleWindowSync);
  document.addEventListener('visibilitychange', handleWindowSync);

  return () => {
    cancelled = true;
    if (permStatus) {
      permStatus.onchange = null;
    }
    window.removeEventListener('focus', handleWindowSync);
    document.removeEventListener('visibilitychange', handleWindowSync);
  };
}

export async function requestDesktopNotificationPermission(): Promise<DesktopNotificationPermission> {
  if (!isDesktopNotificationSupported()) return 'unsupported';
  try {
    void registerNotificationServiceWorker();
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

export function playInboxChime(): void {
  try {
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;
    const triggerTone = () => {
      try {
        const now = ctx.currentTime;
        const osc1 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(660, now);
        osc1.frequency.setValueAtTime(880, now + 0.09);

        gain1.gain.setValueAtTime(0.0001, now);
        gain1.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
        gain1.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

        osc1.connect(gain1);
        gain1.connect(ctx.destination);
        osc1.start(now);
        osc1.stop(now + 0.27);
      } catch {
        // ignore audio scheduling errors
      }
    };

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(triggerTone)
        .catch(() => undefined);
    } else {
      triggerTone();
    }
  } catch {
    // autoplay or audio context unavailable
  }
}

export async function sendDesktopNotification(options: {
  title: string;
  body: string;
  tag: string;
  ticketId?: string;
  sectionId?: string;
  requireInteraction?: boolean;
  onClick?: () => void;
}): Promise<boolean> {
  if (!isDesktopNotificationSupported()) return false;
  if (window.Notification.permission !== 'granted') return false;

  const isBackgroundOrUnfocused =
    typeof document !== 'undefined' &&
    (document.visibilityState !== 'visible' || !document.hasFocus());
  const shouldPersist = Boolean(options.requireInteraction) || isBackgroundOrUnfocused;

  // Prefer ServiceWorkerRegistration.showNotification so alerts deliver reliably when minimized or idle
  try {
    const reg =
      (await registerNotificationServiceWorker()) ||
      ('serviceWorker' in navigator
        ? await navigator.serviceWorker.getRegistration().catch(() => null)
        : null);

    const base = import.meta.env.BASE_URL || '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    const iconUrl = `${normalizedBase}assets/eprod-favicon.svg`;

    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(options.title, {
        body: options.body,
        icon: iconUrl,
        badge: iconUrl,
        tag: options.tag,
        renotify: true,
        requireInteraction: shouldPersist,
        silent: false,
        data: {
          ticketId: options.ticketId || '',
          sectionId: options.sectionId || '',
          url: window.location.href,
        },
      } as NotificationOptions);
      return true;
    }
  } catch {
    // Fallback to window.Notification below
  }

  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const iconUrl = `${normalizedBase}assets/eprod-favicon.svg`;

  try {
    const notif = new window.Notification(options.title, {
      body: options.body,
      icon: iconUrl,
      tag: options.tag,
      renotify: true,
      requireInteraction: shouldPersist,
      silent: false,
    } as NotificationOptions);

    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus restrictions
      }
      options.onClick?.();
      notif.close();
    };

    if (!shouldPersist) {
      window.setTimeout(() => {
        notif.close();
      }, 10000);
    }

    return true;
  } catch {
    return false;
  }
}
