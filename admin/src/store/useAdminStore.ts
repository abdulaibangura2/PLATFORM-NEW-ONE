import { create } from 'zustand';
import type { Section } from '../data/mock';
type Preferences = {
  name: string;
  email: string;
  timeZone: string;
};
type AdminState = {
  section: Section;
  sidebarOpen: boolean;
  sidebarLocked: boolean;
  preferences: Preferences;
  navigate: (section: Section) => void;
  setSidebarOpen: (open: boolean) => void;
  setSidebarLocked: (locked: boolean) => void;
  savePreferences: (values: Preferences) => void;
};
export const useAdminStore = create<AdminState>(set => ({
  section: 'Dashboard',
  sidebarOpen: false,
  sidebarLocked: true,
  preferences: {
    name: 'John Doe',
    email: 'john@example.com',
    timeZone: 'Atlantic/Reykjavik'
  },
  navigate: section => set({
    section,
    sidebarOpen: false
  }),
  setSidebarOpen: sidebarOpen => set({
    sidebarOpen
  }),
  setSidebarLocked: sidebarLocked => set({ sidebarLocked }),
  savePreferences: preferences => set({
    preferences
  })
}));
