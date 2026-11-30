import { useEffect, useState } from 'react';
import { UserRound } from 'lucide-react';
import { useAdminSession } from '../api';

export function ProfileAvatar({ photo, name, className = 'avatar', eager = false }: { photo?: string | null; name: string; className?: string; eager?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const source = photo && (/^https?:\/\//i.test(photo) || /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)) ? photo : '';
  useEffect(() => { setFailed(null); setLoaded(null); }, [source]);
  return <span className={`${className} profile-photo`}>
    {source && failed !== source && <img src={source} alt={`${name} profile`} loading={eager ? 'eager' : 'lazy'} decoding="async" fetchPriority={eager ? 'high' : 'auto'} onLoad={() => setLoaded(source)} onError={() => setFailed(source)} style={{ opacity: loaded === source ? 1 : 0 }} />}
    {(!source || failed === source || loaded !== source) && <UserRound aria-label={source && failed !== source ? `${name}: loading profile photo` : `${name}: no profile photo available`} size={20} />}
  </span>;
}
export function AdminAvatar() {
  const user = useAdminSession(state => state.user);
  return <ProfileAvatar photo={user?.profilePhoto} name={user?.name || 'Admin'} />;
}
