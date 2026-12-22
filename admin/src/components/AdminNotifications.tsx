import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { api } from '../api';
import { Modal } from './Modal';

type Notice = { id: string; title: string; created_at: string; read_at: string | null; target?: { actor_role?: string } };
export function AdminNotifications() {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Notice | null>(null);
  const [locallyRead, setLocallyRead] = useState<Set<string>>(() => new Set());
  const query = useQuery({ queryKey: ['admin-notifications'], queryFn: () => api<Notice[]>('/admin/notifications?unread_only=true'), refetchInterval: 2000, refetchIntervalInBackground: true });
  const unreadNotices = query.data?.filter(notice => !notice.read_at && !locallyRead.has(notice.id)) ?? [];
  const unreadCount = unreadNotices.length;
  async function openNotice(notice: Notice) {
    setSelected(notice);
    if (notice.read_at) return;
    const readAt = new Date().toISOString();
    setSelected({ ...notice, read_at: readAt });
    setLocallyRead(current => new Set(current).add(notice.id));
    client.setQueryData<Notice[]>(['admin-notifications'], current => current?.map(item => item.id === notice.id ? { ...item, read_at: readAt } : item));
    try {
      await api(`/me/notifications/${notice.id}/read`, { method: 'POST', body: '{}' });
      await query.refetch();
    } catch {
      setLocallyRead(current => { const next = new Set(current); next.delete(notice.id); return next; });
      client.setQueryData<Notice[]>(['admin-notifications'], current => current?.map(item => item.id === notice.id ? { ...item, read_at: null } : item));
      setSelected(current => current?.id === notice.id ? notice : current);
    }
  }
  return <><button type="button" className="secondary-button notifications-button" aria-label={`Notifications (${unreadCount} unread)`} onClick={() => setOpen(true)}><Bell size={22} strokeWidth={1.8} aria-hidden="true" />{unreadCount > 0 && <span className="notification-count" aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span>}</button>
  {open && <Modal title="Notifications" onClose={() => { setOpen(false); setSelected(null); }}>{query.isError ? <p role="alert">Could not load notifications.</p> : query.isPending ? <p>Loading...</p> : unreadNotices.length === 0 ? <p>No unread notifications.</p> : unreadNotices.map(notice => <button type="button" className="notification-item notification-item-button is-unread" key={notice.id} onClick={() => void openNotice(notice)}><strong>{notice.title}</strong>{notice.target?.actor_role && <p>{notice.target.actor_role === 'seller' ? 'Seller/vendor activity' : 'Customer/buyer activity'}</p>}<time dateTime={notice.created_at}>{new Date(notice.created_at).toLocaleString()}</time><span className="notification-read-state">Unread</span></button>)}</Modal>}
  {selected && <Modal title="Notification details" onClose={() => setSelected(null)}><div className="notification-detail"><h3>{selected.title}</h3>{selected.target?.actor_role && <p>Activity from: {selected.target.actor_role === 'seller' ? 'Seller/vendor' : 'Customer/buyer'}</p>}<p>Date and time: {new Date(selected.created_at).toLocaleString()}</p><p>Status: {selected.read_at ? 'Read' : 'Unread'}</p><button type="button" className="secondary-button" onClick={() => setSelected(null)}>Back to notifications</button></div></Modal>}</>;
}
