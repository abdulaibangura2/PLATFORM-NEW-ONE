import { AdminAvatar } from './components/ProfileAvatar';
import { getAuctions } from './components/AuctionControls';
import { getOverviewSummary } from './data/mock';
import {AuctionControls} from './components/PlatformControls';
import { Orders } from './pages/Orders';
import { Payments } from './pages/Payments';
import { Products } from './pages/Products';
import { AdminLogin } from './components/AdminLogin';
import { Buyers } from './pages/Buyers';
import { Sellers } from './pages/Sellers';
import { api, useAdminSession } from './api';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { House, Users, ShoppingBag, Gavel, ClipboardList, CreditCard, Truck, UsersRound, ChartNoAxesCombined, Settings as SettingsIcon, ShieldCheck, Menu, X, ChevronRight, PanelLeftClose, PanelLeftOpen, MessagesSquare, type LucideIcon } from 'lucide-react';
import { navigation, type Section } from './data/mock';
import { useAdminStore } from './store/useAdminStore';
import { AdminReport, Dashboard, SellerApplication, getDashboardDisputes, getDashboardOrders } from './pages/Dashboard';
import { Records } from './pages/Records';
import { Settings } from './pages/Settings';
import { ConversationMonitor } from './components/PlatformControls';
import { DeliveryFees } from './pages/DeliveryFees';
import { Reports } from './pages/Reports';
const icons: Record<Section, LucideIcon> = {
  Dashboard: House,
  Sellers: UsersRound,
  Buyers: Users,
  Users,
  Products: ShoppingBag,
  Auctions: Gavel,
  Orders: ClipboardList,
  Payments: CreditCard,
  'Delivery Fees': Truck,
  Conversations: MessagesSquare,
  Reports: ChartNoAxesCombined,
  Settings: SettingsIcon,
  Admins: ShieldCheck
};
export default function App() {
  const session = useAdminSession();
  const queryClient = useQueryClient();
  const {
    section,
    navigate,
    sidebarOpen,
    setSidebarOpen,
    sidebarLocked,
    setSidebarLocked,
    preferences
  } = useAdminStore();
  useEffect(() => {
    document.title = `${section} · Online Auction Admin`;
  }, [section]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [setSidebarOpen]);
  useEffect(() => {
    if (!session.user) return;
    const main = document.getElementById('main-content');
    if (!main) return;
    let header: HTMLElement | null = null;
    const measure = () => {
      const height = `${Math.ceil(header?.getBoundingClientRect().height ?? 0)}px`;
      if (main.style.getPropertyValue('--fixed-header-height') !== height) {
        main.style.setProperty('--fixed-header-height', height);
      }
    };
    const resize = new ResizeObserver(measure);
    const connect = () => {
      const next = main.querySelector<HTMLElement>('.dashboard-topbar, .orders-topbar, .products-topbar');
      if (next === header) return;
      resize.disconnect();
      header = next;
      if (header) resize.observe(header);
      measure();
    };
    const mutations = new MutationObserver(connect);
    mutations.observe(main, { childList: true, subtree: true });
    connect();
    return () => { mutations.disconnect(); resize.disconnect(); main.style.removeProperty('--fixed-header-height'); };
  }, [session.user, section]);
  useEffect(() => {
    if (!session.user) return;
    const loadProductSummary = async () => {
      const [all, active] = await Promise.all([
        api<{ total: number }>('/admin/products?limit=1&offset=0'),
        api<{ total: number }>('/admin/products?limit=1&offset=0&status=published')
      ]);
      return { total: all.total, active: active.total };
    };
    void queryClient.prefetchQuery({ queryKey: ['admin-products', 'summary'], queryFn: loadProductSummary, staleTime: 30000, gcTime: 30 * 60 * 1000 });
    void queryClient.prefetchQuery({ queryKey: ['admin-products', '', '', 0], queryFn: () => api('/admin/products?limit=24&offset=0'), staleTime: 30000, gcTime: 30 * 60 * 1000 });
  }, [session.user, queryClient]);
  useEffect(() => {
    if (!session.user) return;
    const options = { staleTime: 20000, gcTime: 30 * 60 * 1000 };
    void queryClient.prefetchQuery({ queryKey: ['admin-dashboard-report'], queryFn: () => api<AdminReport>('/admin/reports'), ...options });
    void queryClient.prefetchQuery({ queryKey: ['admin-dashboard-orders'], queryFn: getDashboardOrders, ...options });
    void queryClient.prefetchQuery({ queryKey: ['admin-dashboard-disputes'], queryFn: getDashboardDisputes, ...options });
    void queryClient.prefetchQuery({ queryKey: ['admin-dashboard-pending-applications'], queryFn: () => api<SellerApplication[]>('/admin/seller-applications?status=pending&limit=5&offset=0'), ...options });
  }, [session.user, queryClient]);
  function preloadSection(target: Section) {
    if (target === 'Dashboard' || target === 'Reports' || target === 'Users') {
      void queryClient.prefetchQuery({ queryKey: ['admin-overview-summary'], queryFn: getOverviewSummary, staleTime: 10000, gcTime: 30 * 60 * 1000 });
    } else if (target === 'Products') {
      void queryClient.prefetchQuery({ queryKey: ['admin-products', 'summary'], queryFn: async () => {
        const [all, active] = await Promise.all([
          api<{ total: number }>('/admin/products?limit=1&offset=0'),
          api<{ total: number }>('/admin/products?limit=1&offset=0&status=published')
        ]);
        return { total: all.total, active: active.total };
      }, staleTime: 30000, gcTime: 30 * 60 * 1000 });
      void queryClient.prefetchQuery({ queryKey: ['admin-products', '', '', 0], queryFn: () => api('/admin/products?limit=24&offset=0'), staleTime: 30000, gcTime: 30 * 60 * 1000 });
    } else if (target === 'Auctions') {
      void queryClient.prefetchQuery({ queryKey: ['admin-auctions', 'all'], queryFn: ({ signal }) => getAuctions(signal), staleTime: 10000, gcTime: 30 * 60 * 1000 });
    }
  }
  if (!session.user) return <AdminLogin />;
  return <div className={`app ${sidebarLocked ? 'sidebar-locked' : 'sidebar-unlocked'}`}><a href="#main-content" className="skip-link">Skip to content</a><header className="mobile-header"><button className="icon-button" aria-label="Open navigation" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(true)}><Menu size={23} /></button><span>ONLINE AUCTION <b>ADMIN</b></span></header>{sidebarOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}<aside className={`sidebar ${sidebarOpen ? 'is-open' : ''}`} aria-label="Admin sidebar"><div className="brand-row"><button className="brand" aria-label="Online Auction Platform dashboard" onClick={() => navigate('Dashboard')}><span className="brand-copy">ONLINE AUCTION<strong>PLATFORM</strong></span></button><button className="icon-button close-nav" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}><X size={21} /></button></div><nav aria-label="Main navigation">{navigation.map(item => {
          const Icon = icons[item];
          return <button type="button" key={item} aria-label={item} title={item} className={`nav-link ${item === 'Dashboard' ? 'dashboard-nav-link' : ''} ${item === 'Auctions' ? 'auctions-nav-link' : ''} ${item === 'Orders' ? 'orders-nav-link' : ''} ${item === 'Payments' ? 'payments-nav-link' : ''} ${item === 'Conversations' ? 'conversations-nav-link' : ''} ${item === 'Settings' ? 'settings-nav-link' : ''} ${item === 'Reports' ? 'reports-nav-link' : ''} ${item === 'Admins' ? 'admins-nav-link' : ''} ${item === section ? 'active' : ''}`} aria-current={item === section ? 'page' : undefined} onMouseEnter={() => preloadSection(item)} onFocus={() => preloadSection(item)} onClick={() => navigate(item)}><Icon size={18} strokeWidth={1.8} /><span>{item}</span></button>;
    })}</nav><div className="sidebar-bottom"><div className="workspace-label"><span />Connected workspace</div><button className="admin-profile" onClick={() => navigate('Settings')} aria-label="Edit admin profile"><AdminAvatar /><span className="admin-profile-copy"><strong>{preferences.name}</strong><span>Administrator</span></span><ChevronRight size={15} /></button></div></aside><button type="button" className="admin-sidebar-toggle" aria-label={sidebarLocked ? 'Collapse sidebar' : 'Expand sidebar'} aria-pressed={sidebarLocked} title={sidebarLocked ? 'Collapse sidebar' : 'Expand sidebar'} onClick={() => setSidebarLocked(!sidebarLocked)}>{sidebarLocked ? <PanelLeftClose size={18} strokeWidth={1.8} aria-hidden="true" /> : <PanelLeftOpen size={18} strokeWidth={1.8} aria-hidden="true" />}</button><main id="main-content" tabIndex={-1} className={`main-content ${section === 'Dashboard' ? 'dashboard-main' : (section === 'Products' || section === 'Auctions' || section === 'Payments' || section === 'Delivery Fees') ? 'products-main' : section === 'Conversations' ? 'conversations-main' : section === 'Settings' ? 'settings-main' : section === 'Reports' ? 'reports-main' : section === 'Admins' ? 'admins-main' : ''}`}>{section === 'Dashboard' ? <Dashboard /> : section === 'Reports' ? <Reports /> : section === 'Auctions'?<AuctionControls/>:section === 'Orders' ? <Orders /> : section === 'Payments' ? <Payments /> : section === 'Delivery Fees' ? <DeliveryFees /> : section === 'Conversations' ? <ConversationMonitor /> : section === 'Products' ? <Products /> : section === 'Sellers' ? <Sellers /> : section === 'Buyers' ? <Buyers /> : section === 'Settings' ? <Settings /> : <Records key={section} section={section} />}</main></div>;
}
