# Online Auction Admin

Standalone React + TypeScript + Vite admin frontend based on the supplied Admin Web Dashboard reference. No backend, authentication service, or database is included.

## Run

From the workspace root:

```sh
npm run admin
```

Or from this folder:

```sh
npm ci
npm run dev
```

Open the printed Vite local URL, normally `http://localhost:5173`.

## Structure

```text
src/
  components/   Chart and accessible modal
  data/         Typed demo fixtures and asynchronous adapters
  pages/        Dashboard, record tables, and settings
  store/        Zustand navigation and session preferences
  App.tsx       Admin shell and sidebar
  styles.css    Responsive dashboard styling
```

TanStack Query loads demo data. Zustand manages navigation and preferences. React Hook Form validates profile settings. All state is in memory and resets on reload. The dashboard's platform totals are illustrative; management pages show a small subset of sample records.

Dashboard includes the four reference metric cards, interactive growth chart with 6/12-month ranges and keyboard-accessible data points, and the recent activity table. The sidebar opens Users, Products, Auctions, Orders, Commissions, Reports, Settings, and Admins. Management tables support search, status filters, record details, and CSV export. Settings updates the sidebar profile for the current session. Layout adapts to desktop, tablet, and mobile widths.

Replace `src/data/mock.ts` adapter functions with API calls when a backend is ready. Demo payments, users, and commissions are fixtures. No live account, listing, order, or payment can be changed here. There is no production access control yet; do not use this preview as a secured admin system.

## Verify

```sh
npm run build
npm test
```

The smoke check renders the dashboard and management pages, checks fixture links, and verifies navigation and preference state. It does not replace browser or device visual testing.
