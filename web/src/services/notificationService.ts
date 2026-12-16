import { NotificationItem } from '../types/models';
import { mockAdapter } from './mockAdapter';

/**
 * NotificationService — Simulated Browser Adapter.
 *
 * Browsers cannot directly subscribe to raw UDP sockets. Once the Go backend
 * exposes a browser-compatible notification transport (e.g. SSE, REST feed, or
 * WebSocket bridge), swap the implementation here without touching UI components.
 */
export class NotificationService {
  public readonly isSimulated = true;

  public async listNotifications(): Promise<NotificationItem[]> {
    return mockAdapter.listNotifications();
  }

  public async markAsRead(id: string): Promise<NotificationItem[]> {
    return mockAdapter.markNotificationRead(id);
  }

  public async markAllAsRead(): Promise<NotificationItem[]> {
    return mockAdapter.markAllNotificationsRead();
  }

  public async simulateChapterRelease(): Promise<NotificationItem> {
    return mockAdapter.simulateIncomingChapterRelease();
  }
}

export const notificationService = new NotificationService();
