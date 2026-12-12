import { cloudRequest } from './cloud';
import { ApiRequestError } from './request';

let countEndpointAvailable = true;

export async function getSellerUnreadCount(): Promise<{ count: number }> {
  if (countEndpointAvailable) {
    try {
      return await cloudRequest('/me/notifications/unread-count');
    } catch (error) {
      if (!(error instanceof ApiRequestError) || error.status !== 404) throw error;
      countEndpointAvailable = false;
    }
  }
  // Existing servers already expose recipient-scoped notifications. Read every
  // page so the badge stays accurate when unread messages exceed one page.
  let count = 0;
  for (let offset = 0; ; offset += 100) {
    const page: { read_at: string | null }[] = await cloudRequest(`/me/notifications?limit=100&offset=${offset}`);
    count += page.filter(notice => !notice.read_at).length;
    if (page.length < 100) return { count };
  }
}
