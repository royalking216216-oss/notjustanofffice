export type NotificationState = "unsupported" | "default" | "granted" | "denied"

function isSupported() {
  return typeof window !== "undefined" && "Notification" in window
}

export function getNotificationState(): NotificationState {
  if (!isSupported()) return "unsupported"
  const permission = Notification.permission
  return permission === "granted" || permission === "denied" ? permission : "default"
}

export async function enableAppNotifications(): Promise<NotificationState> {
  if (!isSupported()) return "unsupported"
  try {
    const result = await Notification.requestPermission()
    return result === "granted" || result === "denied" ? result : "default"
  } catch {
    return getNotificationState()
  }
}

export function notifyUser(title: string, body: string, tag = "notjustanoffice") {
  if (!isSupported() || Notification.permission !== "granted") return false
  try {
    // Same tag replaces the previous notification, so autosave updates don't pile up.
    const notification = new Notification(title, {
      body,
      tag,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
    })
    notification.onclick = () => {
      window.focus()
      notification.close()
    }
    return true
  } catch {
    return false
  }
}
