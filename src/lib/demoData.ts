import type {
  AuditLog,
  Category,
  EventItem,
  Member,
  Student,
  TaskItem,
  Transaction,
  WorkspaceData,
} from '../types/ledger';
import { getCurrentMonthIST, getPreviousMonth, getTodayIST } from './format';

export function buildDefaultCategories(timestamp: string): Category[] {
  const defs: Array<{
    id: string;
    name: string;
    kind: 'income' | 'expense';
    isMess?: boolean;
    isDeposit?: boolean;
    isSystem?: boolean;
  }> = [
    { id: 'cat_inc_student_fee', name: 'Student Monthly Fee', kind: 'income', isSystem: true },
    { id: 'cat_inc_admission', name: 'Admission Fee', kind: 'income', isSystem: true },
    { id: 'cat_inc_mess', name: 'Mess Fee', kind: 'income', isMess: true },
    { id: 'cat_inc_event', name: 'Event Contribution', kind: 'income' },
    { id: 'cat_inc_deposit', name: 'Refundable Security Deposit', kind: 'income', isDeposit: true, isSystem: true },
    { id: 'cat_inc_other', name: 'Other Income', kind: 'income' },

    { id: 'cat_exp_veg', name: 'Vegetables & Produce', kind: 'expense', isMess: true },
    { id: 'cat_exp_oil', name: 'Cooking Oils', kind: 'expense', isMess: true },
    { id: 'cat_exp_milk', name: 'Milk & Dairy', kind: 'expense', isMess: true },
    { id: 'cat_exp_groceries', name: 'Groceries & Provisions', kind: 'expense', isMess: true },
    { id: 'cat_exp_lpg', name: 'LPG Gas Cylinders', kind: 'expense', isMess: true },
    { id: 'cat_exp_elec', name: 'Electricity & Water', kind: 'expense' },
    { id: 'cat_exp_rent', name: 'Building Rent', kind: 'expense' },
    { id: 'cat_exp_salary', name: 'Staff Salaries', kind: 'expense' },
    { id: 'cat_exp_event', name: 'Hostel Events', kind: 'expense' },
    { id: 'cat_exp_maint', name: 'Maintenance & Repairs', kind: 'expense' },
    { id: 'cat_exp_wifi', name: 'Wi-Fi & Internet', kind: 'expense' },
    { id: 'cat_exp_deposit_refund', name: 'Deposit Refund', kind: 'expense', isDeposit: true, isSystem: true },
    { id: 'cat_exp_settlement', name: 'Partner Settlement', kind: 'expense', isSystem: true },
    { id: 'cat_exp_misc', name: 'Miscellaneous', kind: 'expense' },
  ];

  return defs.map((d) => ({
    ...d,
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
}

export function createEmptyWorkspaceData(params: {
  hostelName: string;
  adminName: string;
  adminEmail: string;
  address?: string;
  phone?: string;
  upiId?: string;
}): WorkspaceData {
  const now = new Date().toISOString();
  const cleanEmail = params.adminEmail.trim().toLowerCase() || 'owner@hostel.local';
  const admin: Member = {
    id: 'mem_admin_1',
    name: params.adminName.trim() || 'Managing Partner',
    email: cleanEmail,
    role: 'admin',
    canViewPnL: true,
    phone: params.phone?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };

  return {
    settings: {
      id: 'settings_main',
      hostelName: params.hostelName.trim() || 'My Hostel',
      address: params.address?.trim() || '',
      phone: params.phone?.trim() || '',
      upiId: params.upiId?.trim() || '',
      currency: 'INR',
      defaultMonthlyFee: 7500,
      defaultSecurityDeposit: 5000,
      lockedMonths: [],
      updatedAt: now,
    },
    members: [admin],
    categories: buildDefaultCategories(now),
    events: [],
    students: [],
    transactions: [],
    tasks: [],
    auditLogs: [
      {
        id: 'audit_init_1',
        timestamp: now,
        actorEmail: cleanEmail,
        actorName: admin.name,
        action: 'CREATE_WORKSPACE',
        entityType: 'workspace',
        summary: `Created workspace "${params.hostelName.trim() || 'My Hostel'}"`,
      },
    ],
    receiptManifest: [],
  };
}

export function createSampleDemoWorkspace(): { data: WorkspaceData; activeEmail: string } {
  const now = new Date().toISOString();
  const currMonth = getCurrentMonthIST();
  const prev1 = getPreviousMonth(currMonth);
  const prev2 = getPreviousMonth(prev1);
  const prev3 = getPreviousMonth(prev2);
  const today = getTodayIST();
  const currDay = Number(today.slice(8, 10)) || 15;
  const clampedDay = (d: number) => String(Math.min(Math.max(1, d), Math.max(1, currDay))).padStart(2, '0');

  const members: Member[] = [
    {
      id: 'mem_ramesh',
      name: 'Ramesh Reddy',
      email: 'ramesh@srisaihostel.in',
      role: 'admin',
      canViewPnL: true,
      phone: '9848011223',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem_kiran',
      name: 'Kiran Kumar',
      email: 'kiran@srisaihostel.in',
      role: 'write',
      canViewPnL: true,
      phone: '9989022334',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem_suresh',
      name: 'Suresh Nair',
      email: 'suresh@srisaihostel.in',
      role: 'write',
      canViewPnL: false,
      phone: '9701033445',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem_auditor',
      name: 'Anitha Rao',
      email: 'anitha@srisaihostel.in',
      role: 'view',
      canViewPnL: true,
      phone: '9866044556',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const categories = buildDefaultCategories(now);

  const events: EventItem[] = [
    {
      id: 'evt_annual_fest',
      name: 'Winter Cultural & Dinner Night',
      month: currMonth,
      budget: 18000,
      notes: 'Special biryani dinner, sound system, and stage lighting for residents.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'evt_freshers',
      name: 'Freshers Welcome Meetup',
      month: prev1,
      budget: 12000,
      notes: 'Snacks, welcome kits, and hostel orientation games.',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const students: Student[] = [
    { id: 'stu_1', name: 'Arjun Venkatesh', phone: '9849100001', roomNumber: '101', bedNumber: 'A', monthlyFee: 8000, securityDeposit: 5000, joinDate: `${prev3}-02`, active: true },
    { id: 'stu_2', name: 'Karthik Sharma', phone: '9849100002', roomNumber: '101', bedNumber: 'B', monthlyFee: 8000, securityDeposit: 5000, joinDate: `${prev3}-01`, active: true },
    { id: 'stu_3', name: 'Pranav Kulkarni', phone: '9849100003', roomNumber: '102', bedNumber: 'A', monthlyFee: 7500, securityDeposit: 5000, joinDate: `${prev3}-05`, active: true },
    { id: 'stu_4', name: 'Nikhil Gowda', phone: '9849100004', roomNumber: '102', bedNumber: 'B', monthlyFee: 7500, securityDeposit: 5000, joinDate: `${prev2}-01`, active: true },
    { id: 'stu_5', name: 'Sai Charan', phone: '9849100005', roomNumber: '103', bedNumber: 'A', monthlyFee: 8500, securityDeposit: 6000, joinDate: `${prev3}-01`, active: true },
    { id: 'stu_6', name: 'Vikram Deshmukh', phone: '9849100006', roomNumber: '103', bedNumber: 'B', monthlyFee: 8500, securityDeposit: 6000, joinDate: `${prev3}-03`, active: true },
    { id: 'stu_7', name: 'Manoj Tiwari', phone: '9849100007', roomNumber: '201', bedNumber: 'A', monthlyFee: 7200, securityDeposit: 5000, joinDate: `${prev2}-04`, active: true },
    { id: 'stu_8', name: 'Rohith Reddy', phone: '9849100008', roomNumber: '201', bedNumber: 'B', monthlyFee: 7200, securityDeposit: 5000, joinDate: `${prev2}-04`, active: true },
    { id: 'stu_9', name: 'Aditya Menon', phone: '9849100009', roomNumber: '202', bedNumber: 'A', monthlyFee: 7500, securityDeposit: 5000, joinDate: `${prev1}-02`, active: true },
    { id: 'stu_10', name: 'Deepak Joshi', phone: '9849100010', roomNumber: '202', bedNumber: 'B', monthlyFee: 7500, securityDeposit: 5000, joinDate: `${prev1}-02`, active: true },
    { id: 'stu_11', name: 'Harshvardhan Patel', phone: '9849100011', roomNumber: '203', bedNumber: 'A', monthlyFee: 9000, securityDeposit: 6000, joinDate: `${currMonth}-01`, active: true },
    { id: 'stu_12', name: 'Tarun Varma', phone: '9849100012', roomNumber: '203', bedNumber: 'B', monthlyFee: 9000, securityDeposit: 6000, joinDate: `${prev3}-01`, active: true },
  ].map((s) => ({ ...s, createdAt: now, updatedAt: now }));

  const txList: Transaction[] = [];
  let seq = 1;
  const pushTx = (
    partial: Omit<Transaction, 'id' | 'month' | 'createdAt' | 'updatedAt' | 'createdByEmail'> & {
      createdByEmail?: string;
    }
  ) => {
    txList.push({
      id: `tx_demo_${seq++}`,
      ...partial,
      month: partial.date.slice(0, 7),
      createdByEmail: partial.createdByEmail ?? 'ramesh@srisaihostel.in',
      createdAt: now,
      updatedAt: now,
    });
  };

  // Historical full months (prev3, prev2, prev1)
  const historyMonths: Array<{ m: string; veg: number; groc: number; elec: number; maint: number }> = [
    { m: prev3, veg: 11200, groc: 14500, elec: 6800, maint: 2400 },
    { m: prev2, veg: 12100, groc: 15200, elec: 7400, maint: 3800 },
    { m: prev1, veg: 11800, groc: 16000, elec: 7900, maint: 2900 },
  ];

  historyMonths.forEach(({ m, veg, groc, elec, maint }) => {
    // Student fee payments in bulk (full collection for prior months)
    students.slice(0, m === prev3 ? 8 : m === prev2 ? 10 : 11).forEach((stu, idx) => {
      pushTx({
        date: `${m}-${String(Math.min(10, 2 + (idx % 7))).padStart(2, '0')}`,
        type: 'income',
        categoryId: 'cat_inc_student_fee',
        amount: stu.monthlyFee,
        description: `${stu.name} — Room ${stu.roomNumber}${stu.bedNumber} fee`,
        paymentMode: idx % 3 === 0 ? 'cash' : idx % 3 === 1 ? 'upi' : 'bank',
        studentId: stu.id,
        forMonth: m,
      });
    });

    pushTx({ date: `${m}-05`, type: 'expense', categoryId: 'cat_exp_rent', amount: 34000, description: 'Hostel building monthly rent', paymentMode: 'bank', vendor: 'Lakshmi Properties' });
    pushTx({ date: `${m}-06`, type: 'expense', categoryId: 'cat_exp_salary', amount: 19500, description: 'Cook & housekeeping salaries', paymentMode: 'bank' });
    pushTx({ date: `${m}-08`, type: 'expense', categoryId: 'cat_exp_veg', amount: veg, description: 'Fresh vegetables & greens wholesale', paymentMode: 'cash', vendor: 'Bowenpally Mandi' });
    pushTx({ date: `${m}-10`, type: 'expense', categoryId: 'cat_exp_groceries', amount: groc, description: 'Rice bags, dal, spices & dry provisions', paymentMode: 'upi', vendor: 'Metro Wholesale' });
    pushTx({ date: `${m}-12`, type: 'expense', categoryId: 'cat_exp_milk', amount: 5400, description: 'Morning & evening milk supply', paymentMode: 'upi', vendor: 'Vijaya Dairy' });
    pushTx({ date: `${m}-14`, type: 'expense', categoryId: 'cat_exp_oil', amount: 3800, description: 'Sunflower & groundnut cooking oil tins', paymentMode: 'upi', vendor: 'Sri Balaji Traders' });
    pushTx({ date: `${m}-16`, type: 'expense', categoryId: 'cat_exp_lpg', amount: 3600, description: '2 commercial LPG cylinders', paymentMode: 'cash', vendor: 'HP Gas Agency' });
    pushTx({ date: `${m}-18`, type: 'expense', categoryId: 'cat_exp_elec', amount: elec, description: 'TSSPDCL electricity & tanker water', paymentMode: 'upi' });
    pushTx({ date: `${m}-20`, type: 'expense', categoryId: 'cat_exp_wifi', amount: 1800, description: 'Dual-band fiber broadband (300 Mbps)', paymentMode: 'upi', vendor: 'ACT Fibernet' });
    pushTx({ date: `${m}-23`, type: 'expense', categoryId: 'cat_exp_maint', amount: maint, description: 'Plumbing & electrical fixture repairs', paymentMode: 'cash' });
  });

  // Freshers event in prev1
  pushTx({ date: `${prev1}-19`, type: 'income', categoryId: 'cat_inc_event', amount: 6000, description: 'Student contributions for Freshers Meetup', paymentMode: 'upi', eventId: 'evt_freshers' });
  pushTx({ date: `${prev1}-21`, type: 'expense', categoryId: 'cat_exp_event', amount: 9800, description: 'Snacks, cake, & sound setup', paymentMode: 'upi', eventId: 'evt_freshers', vendor: 'Bakers Inn' });

  // Current month student payments: mix of Paid, Partial, Pending
  students.slice(0, 6).forEach((stu, idx) => {
    pushTx({
      date: `${currMonth}-${clampedDay(2 + idx)}`,
      type: 'income',
      categoryId: 'cat_inc_student_fee',
      amount: stu.monthlyFee,
      description: `${stu.name} — Room ${stu.roomNumber}${stu.bedNumber} monthly fee`,
      paymentMode: idx % 2 === 0 ? 'upi' : 'bank',
      studentId: stu.id,
      forMonth: currMonth,
    });
  });
  // Partial payments for 2 students
  pushTx({
    date: `${currMonth}-${clampedDay(6)}`,
    type: 'income',
    categoryId: 'cat_inc_student_fee',
    amount: 4000,
    description: 'Manoj Tiwari — partial fee installment',
    paymentMode: 'cash',
    studentId: 'stu_7',
    forMonth: currMonth,
  });
  pushTx({
    date: `${currMonth}-${clampedDay(8)}`,
    type: 'income',
    categoryId: 'cat_inc_student_fee',
    amount: 3500,
    description: 'Rohith Reddy — partial fee installment',
    paymentMode: 'upi',
    studentId: 'stu_8',
    forMonth: currMonth,
  });

  // Refundable deposit (EXCLUDED from P&L!)
  pushTx({
    date: `${currMonth}-${clampedDay(1)}`,
    type: 'deposit',
    categoryId: 'cat_inc_deposit',
    amount: 6000,
    description: 'Harshvardhan Patel — refundable security deposit',
    paymentMode: 'upi',
    studentId: 'stu_11',
  });
  pushTx({
    date: `${currMonth}-${clampedDay(1)}`,
    type: 'income',
    categoryId: 'cat_inc_admission',
    amount: 1500,
    description: 'Harshvardhan Patel — one-time admission fee',
    paymentMode: 'upi',
    studentId: 'stu_11',
  });

  // Current month expenses including out-of-pocket partner spends and a deliberate spike in Vegetables & Electricity
  pushTx({ date: `${currMonth}-${clampedDay(2)}`, type: 'expense', categoryId: 'cat_exp_rent', amount: 34000, description: 'Hostel building monthly rent', paymentMode: 'bank', vendor: 'Lakshmi Properties' });
  pushTx({ date: `${currMonth}-${clampedDay(3)}`, type: 'expense', categoryId: 'cat_exp_salary', amount: 19500, description: 'Cook, warden assistant & cleaning salaries', paymentMode: 'bank' });
  pushTx({ date: `${currMonth}-${clampedDay(4)}`, type: 'expense', categoryId: 'cat_exp_veg', amount: 16400, description: 'Vegetables wholesale (price spike in tomatoes & onions)', paymentMode: 'cash', vendor: 'Bowenpally Mandi', paidByEmail: 'kiran@srisaihostel.in' });
  pushTx({ date: `${currMonth}-${clampedDay(6)}`, type: 'expense', categoryId: 'cat_exp_groceries', amount: 17200, description: '25 kg Sona Masoori rice x 4, dal, wheat flour', paymentMode: 'upi', vendor: 'Metro Wholesale', paidByEmail: 'kiran@srisaihostel.in' });
  pushTx({ date: `${currMonth}-${clampedDay(7)}`, type: 'expense', categoryId: 'cat_exp_milk', amount: 5600, description: 'Dairy & curd monthly supply', paymentMode: 'upi', vendor: 'Vijaya Dairy' });
  pushTx({ date: `${currMonth}-${clampedDay(9)}`, type: 'expense', categoryId: 'cat_exp_oil', amount: 4200, description: 'Cooking oils (refined sunflower & mustard)', paymentMode: 'cash', vendor: 'Sri Balaji Traders', paidByEmail: 'suresh@srisaihostel.in' });
  pushTx({ date: `${currMonth}-${clampedDay(10)}`, type: 'expense', categoryId: 'cat_exp_lpg', amount: 3900, description: 'Commercial LPG cylinder refills', paymentMode: 'cash', vendor: 'HP Gas Agency', paidByEmail: 'suresh@srisaihostel.in' });
  pushTx({ date: `${currMonth}-${clampedDay(11)}`, type: 'expense', categoryId: 'cat_exp_elec', amount: 10900, description: 'Electricity bill (heavy geyser usage)', paymentMode: 'upi' });
  pushTx({ date: `${currMonth}-${clampedDay(12)}`, type: 'expense', categoryId: 'cat_exp_wifi', amount: 1800, description: 'ACT Fibernet monthly broadband', paymentMode: 'upi', vendor: 'ACT Fibernet' });
  pushTx({ date: `${currMonth}-${clampedDay(13)}`, type: 'expense', categoryId: 'cat_exp_maint', amount: 3450, description: 'RO water filter cartridge & bathroom tap', paymentMode: 'upi', paidByEmail: 'kiran@srisaihostel.in' });

  // One partial settlement back to Kiran
  pushTx({
    date: `${currMonth}-${clampedDay(14)}`,
    type: 'settlement',
    categoryId: 'cat_exp_settlement',
    amount: 15000,
    description: 'Partial reimbursement to Kiran Kumar',
    paymentMode: 'upi',
    settledToEmail: 'kiran@srisaihostel.in',
  });

  // Current month event entries
  pushTx({ date: `${currMonth}-${clampedDay(12)}`, type: 'income', categoryId: 'cat_inc_event', amount: 8400, description: 'Resident contributions — Winter Cultural Night', paymentMode: 'upi', eventId: 'evt_annual_fest' });
  pushTx({ date: `${currMonth}-${clampedDay(14)}`, type: 'expense', categoryId: 'cat_exp_event', amount: 12600, description: 'Advance catering & lighting for Winter Night', paymentMode: 'upi', eventId: 'evt_annual_fest', vendor: 'Deccan Caterers' });

  const tasks: TaskItem[] = [
    {
      id: 'task_1',
      title: 'Refill 2 commercial LPG cylinders',
      description: 'Kitchen reserve cylinder is nearly empty. Call HP Gas distributor before noon.',
      categoryId: 'cat_exp_lpg',
      priority: 'high',
      status: 'pending',
      dueDate: today,
      assignedToEmail: 'suresh@srisaihostel.in',
      estimatedAmount: 3800,
      createdByEmail: 'ramesh@srisaihostel.in',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'task_2',
      title: 'Fix leaking geyser pipe in Room 202',
      description: 'Call plumber Srinivas to replace washer and test water heater.',
      categoryId: 'cat_exp_maint',
      priority: 'high',
      status: 'in_progress',
      dueDate: today,
      assignedToEmail: 'kiran@srisaihostel.in',
      estimatedAmount: 850,
      createdByEmail: 'ramesh@srisaihostel.in',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'task_3',
      title: 'Buy bulk rice & dal for next fortnight',
      description: 'Check Metro Wholesale offer for 4 bags of Sona Masoori rice.',
      categoryId: 'cat_exp_groceries',
      priority: 'medium',
      status: 'pending',
      dueDate: `${currMonth}-25`,
      assignedToEmail: 'kiran@srisaihostel.in',
      estimatedAmount: 9200,
      createdByEmail: 'ramesh@srisaihostel.in',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'task_4',
      title: 'Collect pending monthly fees from Rooms 202 & 203',
      description: 'Send polite WhatsApp reminders to Aditya, Deepak, Harshvardhan, and Tarun.',
      categoryId: 'cat_inc_student_fee',
      priority: 'medium',
      status: 'done',
      dueDate: `${currMonth}-10`,
      assignedToEmail: 'ramesh@srisaihostel.in',
      createdByEmail: 'ramesh@srisaihostel.in',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'audit_demo_1',
      timestamp: now,
      actorEmail: 'ramesh@srisaihostel.in',
      actorName: 'Ramesh Reddy',
      action: 'LOCK_MONTH',
      entityType: 'month_lock',
      entityId: prev1,
      summary: `Locked books for ${prev1}`,
    },
    {
      id: 'audit_demo_2',
      timestamp: now,
      actorEmail: 'ramesh@srisaihostel.in',
      actorName: 'Ramesh Reddy',
      action: 'LOAD_DEMO',
      entityType: 'workspace',
      summary: 'Loaded Sri Sai Boys & PG Hostel sample ledger',
    },
  ];

  return {
    activeEmail: 'ramesh@srisaihostel.in',
    data: {
      settings: {
        id: 'settings_main',
        hostelName: 'Sri Sai Boys & PG Hostel',
        address: 'Plot 14, Madhapur Main Road, Hyderabad, Telangana 500081',
        phone: '+91 98480 11223',
        upiId: 'srisaihostel@upi',
        currency: 'INR',
        defaultMonthlyFee: 7500,
        defaultSecurityDeposit: 5000,
        lockedMonths: [prev1, prev2, prev3],
        updatedAt: now,
      },
      members,
      categories,
      events,
      students,
      transactions: txList,
      tasks,
      auditLogs,
      receiptManifest: [],
    },
  };
}
