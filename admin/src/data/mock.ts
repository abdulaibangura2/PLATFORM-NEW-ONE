import { api } from '../api';
export type Section = 'Dashboard' | 'Users' | 'Buyers' | 'Sellers' | 'Products' | 'Auctions' | 'Orders' | 'Payments' | 'Wallet' | 'Delivery Fees' | 'Conversations' | 'Reports' | 'Settings' | 'Admins';
export type RecordItem = { photo?: string; id: string; name: string; detail: string; status: string; amount?: number; created_at?: string | null };
export type Activity = { photo?: string; id: string; user: string; action: string; time: string; section: Section; recordId: string };
export const navigation: Section[] = ['Dashboard', 'Sellers', 'Buyers', 'Products', 'Orders', 'Payments', 'Wallet', 'Delivery Fees', 'Conversations', 'Reports', 'Settings', 'Admins'];
export type Overview = { stats: {label:string;value:string;change:string}[]; growth:{month:string;value:number}[]; activity:Activity[] };
export function getOverview() { return api<Overview>('/admin/overview'); }
export function getRecords(section: Section,offset=0) { return api<RecordItem[]>(`/admin/records/${encodeURIComponent(section)}?limit=100&offset=${offset}`); }
export function money(amount: number) { return `NLE ${amount.toLocaleString('en-US')}`; }

export function getOverviewSummary() { return api<Pick<Overview, 'stats'>>('/admin/overview?summary_only=true'); }
