export const navigation = [
  {
    group: 'Overview',
    label: 'Dashboard',
    to: '/',
    icon: 'i-lucide-layout-dashboard',
    description: 'Balances and activity at a glance.',
  },
  {
    group: 'Transactions',
    label: 'Parties',
    to: '/parties',
    icon: 'i-lucide-contact-round',
    description: 'Customers, suppliers, and their balances.',
  },
  {
    group: 'Transactions',
    label: 'Receivables',
    to: '/receivables',
    icon: 'i-lucide-arrow-down-left',
    description: 'Amounts customers owe the business.',
  },
  {
    group: 'Transactions',
    label: 'Payables',
    to: '/payables',
    icon: 'i-lucide-arrow-up-right',
    description: 'Amounts the business owes suppliers.',
  },
  {
    group: 'Transactions',
    label: 'Invoices',
    to: '/invoices',
    icon: 'i-lucide-file-text',
    description: 'Sales invoices and document history.',
  },
  {
    group: 'Transactions',
    label: 'Supplier bills',
    to: '/bills',
    icon: 'i-lucide-receipt-text',
    description: 'Supplier bills and purchase obligations.',
  },
  {
    group: 'Transactions',
    label: 'Payments',
    to: '/payments',
    icon: 'i-lucide-credit-card',
    description: 'Receipts, outgoing payments, and allocations.',
  },
  {
    group: 'Accounting',
    label: 'Ledgers',
    to: '/ledgers',
    icon: 'i-lucide-book-open',
    description: 'Date-wise party and account statements.',
  },
  {
    group: 'Accounting',
    label: 'Accounts',
    to: '/accounts',
    icon: 'i-lucide-landmark',
    description: 'Cash and bank accounts.',
  },
  {
    group: 'Accounting',
    label: 'Reports',
    to: '/reports',
    icon: 'i-lucide-chart-column',
    description: 'Aging, cash flow, and reconciliation.',
  },
  {
    group: 'Administration',
    label: 'Users',
    to: '/users',
    icon: 'i-lucide-users',
    description: 'Workspace access and permissions.',
  },
  {
    group: 'Administration',
    label: 'Settings',
    to: '/settings',
    icon: 'i-lucide-settings',
    description: 'Company identity and preferences.',
  },
] as const

export const businessDate = (date = new Date(), timeZone = 'Asia/Karachi') =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
