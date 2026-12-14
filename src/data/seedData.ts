import { Dealer, FollowUp, HQ, Route, Visit } from '../types';

export const TODAY_ISO = '2026-12-04';

export interface SeedBundle {
  hqs: HQ[];
  routes: Route[];
  dealers: Dealer[];
  visits: Visit[];
  followUps: FollowUp[];
}

/**
 * Deterministic Indian pharmaceutical fixture bundle used by unit tests.
 * Production user onboarding starts with a clean empty workspace (no pre-seeded data).
 */
export function buildUserSeedData(
  uid: string,
  displayName: string
): SeedBundle {
  const safePrefix = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'user';
  const id = (kind: string, n: number) => `${kind}_${safePrefix}_${n}`;

  const hq1Id = id('hq', 1);
  const hq2Id = id('hq', 2);

  const rt1Id = id('rt', 1);
  const rt2Id = id('rt', 2);
  const rt3Id = id('rt', 3);
  const rt4Id = id('rt', 4);

  const dlr1Id = id('dlr', 1);
  const dlr2Id = id('dlr', 2);
  const dlr3Id = id('dlr', 3);
  const dlr4Id = id('dlr', 4);
  const dlr5Id = id('dlr', 5);
  const dlr6Id = id('dlr', 6);

  const vis1Id = id('vis', 1);
  const vis2Id = id('vis', 2);
  const vis3Id = id('vis', 3);
  const vis4Id = id('vis', 4);
  const vis5Id = id('vis', 5);
  const vis6Id = id('vis', 6);
  const vis7Id = id('vis', 7);
  const vis8Id = id('vis', 8);

  const hqs: HQ[] = [
    {
      id: hq1Id,
      code: 'HQ-VNS-01',
      name: 'Varanasi Central HQ',
      city: 'Varanasi',
      state: 'Uttar Pradesh',
      address: 'Lanka Main Road, Near BHU Gate',
      ownerId: uid,
    },
    {
      id: hq2Id,
      code: 'HQ-PRY-02',
      name: 'Prayagraj Regional HQ',
      city: 'Prayagraj',
      state: 'Uttar Pradesh',
      address: 'Civil Lines, MG Marg',
      ownerId: uid,
    },
  ];

  const routes: Route[] = [
    {
      id: rt1Id,
      code: 'RT-101',
      name: 'Lanka – BHU Loop',
      hqId: hq1Id,
      hqName: 'Varanasi Central HQ',
      assignedUserId: uid,
      assignedUserName: displayName,
      visitDay: 'Friday',
      status: 'Active',
      ownerId: uid,
    },
    {
      id: rt2Id,
      code: 'RT-102',
      name: 'Sigra – Mahmoorganj Corridor',
      hqId: hq1Id,
      hqName: 'Varanasi Central HQ',
      assignedUserId: uid,
      assignedUserName: displayName,
      visitDay: 'Monday',
      status: 'Active',
      ownerId: uid,
    },
    {
      id: rt3Id,
      code: 'RT-201',
      name: 'Civil Lines Beat',
      hqId: hq2Id,
      hqName: 'Prayagraj Regional HQ',
      assignedUserId: uid,
      assignedUserName: displayName,
      visitDay: 'Wednesday',
      status: 'Active',
      ownerId: uid,
    },
    {
      id: rt4Id,
      code: 'RT-202',
      name: 'Naini – Jhunsi Route',
      hqId: hq2Id,
      hqName: 'Prayagraj Regional HQ',
      assignedUserId: uid,
      assignedUserName: displayName,
      visitDay: 'Thursday',
      status: 'Active',
      ownerId: uid,
    },
  ];

  const dealers: Dealer[] = [
    {
      id: dlr1Id,
      code: 'DLR-1042',
      name: 'Kashi Medical Distributors',
      contactName: 'Ananya Deshmukh',
      phone: '+91 98390 14801',
      email: 'ananya@kashimedical.in',
      city: 'Varanasi',
      address: 'B-31/24 Lanka Crossing',
      routeId: rt1Id,
      routeName: 'Lanka – BHU Loop',
      hqId: hq1Id,
      hqName: 'Varanasi Central HQ',
      tier: 'Platinum',
      creditStatus: 'Good',
      visitCadenceDays: 7,
      notes: 'High-volume stockist near BHU. Prefers morning check-ins before 11:00.',
      ownerId: uid,
    },
    {
      id: dlr2Id,
      code: 'DLR-1089',
      name: 'Vishwanath Pharma Agency',
      contactName: 'Rajesh Tiwari',
      phone: '+91 98390 19204',
      email: 'rajesh@vishwanathpharma.in',
      city: 'Varanasi',
      address: 'C-21/4 Sigra Main Road',
      routeId: rt2Id,
      routeName: 'Sigra – Mahmoorganj Corridor',
      hqId: hq1Id,
      hqName: 'Varanasi Central HQ',
      tier: 'Gold',
      creditStatus: 'Good',
      visitCadenceDays: 14,
      notes: 'Expanding cold-chain storage rack; interested in Q1 ethical range.',
      ownerId: uid,
    },
    {
      id: dlr3Id,
      code: 'DLR-1104',
      name: 'Triveni Health Care Agencies',
      contactName: 'Sunita Verma',
      phone: '+91 94152 13708',
      email: 'sunita@trivenihealthcare.in',
      city: 'Prayagraj',
      address: '42 Sardar Patel Marg, Civil Lines',
      routeId: rt3Id,
      routeName: 'Civil Lines Beat',
      hqId: hq2Id,
      hqName: 'Prayagraj Regional HQ',
      tier: 'Platinum',
      creditStatus: 'Good',
      visitCadenceDays: 14,
      notes: 'Anchor distributor for Prayagraj Regional HQ.',
      ownerId: uid,
    },
    {
      id: dlr4Id,
      code: 'DLR-1127',
      name: 'Ganga Valley Chemists',
      contactName: 'Alok Srivastava',
      phone: '+91 94152 16409',
      email: 'alok@gangavalleychemists.in',
      city: 'Prayagraj',
      address: '18 Mirzapur Road, Naini',
      routeId: rt4Id,
      routeName: 'Naini – Jhunsi Route',
      hqId: hq2Id,
      hqName: 'Prayagraj Regional HQ',
      tier: 'Gold',
      creditStatus: 'Review',
      visitCadenceDays: 14,
      notes: '30-day credit GST invoice reconciliation pending for November dispatch.',
      ownerId: uid,
    },
    {
      id: dlr5Id,
      code: 'DLR-1153',
      name: 'Sarnath Drug House',
      contactName: 'Priya Nair',
      phone: '+91 98391 18105',
      email: 'priya@sarnathdrughouse.in',
      city: 'Varanasi',
      address: 'D-59/12 Mahmoorganj Road',
      routeId: rt2Id,
      routeName: 'Sigra – Mahmoorganj Corridor',
      hqId: hq1Id,
      hqName: 'Varanasi Central HQ',
      tier: 'Standard',
      creditStatus: 'Good',
      visitCadenceDays: 21,
      notes: 'Seasonal demand increases ahead of winter clinic schedule.',
      ownerId: uid,
    },
    {
      id: dlr6Id,
      code: 'DLR-1234',
      name: 'Assi Ghat Pharmacy & Co.',
      contactName: 'Vikas Dubey',
      phone: '+91 98391 15902',
      email: 'vikas@assighatpharmacy.in',
      city: 'Varanasi',
      address: 'B-1/128 Assi Road',
      routeId: rt1Id,
      routeName: 'Lanka – BHU Loop',
      hqId: hq1Id,
      hqName: 'Varanasi Central HQ',
      tier: 'Standard',
      creditStatus: 'Good',
      visitCadenceDays: 21,
      notes: 'Overdue for a regular beat check-in.',
      ownerId: uid,
    },
  ];

  const visits: Visit[] = [
    {
      id: vis1Id,
      dealerId: dlr1Id,
      routeId: rt1Id,
      hqId: hq1Id,
      date: '2026-12-04',
      scheduledTime: '09:30',
      purpose: 'Order Collection',
      status: 'Completed',
      checkInTime: '09:28',
      checkOutTime: '10:15',
      orderValue: 184000,
      notes: 'Confirmed December restock across 14 SKUs. Cold-chain stock healthy.',
      outcome: 'Signed PO #4419 for immediate dispatch.',
      ownerId: uid,
    },
    {
      id: vis2Id,
      dealerId: dlr2Id,
      routeId: rt2Id,
      hqId: hq1Id,
      date: '2026-12-04',
      scheduledTime: '11:30',
      purpose: 'Display Inspection',
      status: 'In Progress',
      checkInTime: '11:34',
      checkOutTime: '',
      orderValue: 0,
      notes: 'Reviewing counter display placement with Rajesh.',
      outcome: '',
      ownerId: uid,
    },
    {
      id: vis3Id,
      dealerId: dlr5Id,
      routeId: rt2Id,
      hqId: hq1Id,
      date: '2026-12-04',
      scheduledTime: '14:30',
      purpose: 'New Lineup Pitch',
      status: 'Scheduled',
      checkInTime: '',
      checkOutTime: '',
      orderValue: 0,
      notes: 'Share Q1 formulation samples and rate card.',
      outcome: '',
      ownerId: uid,
    },
    {
      id: vis4Id,
      dealerId: dlr4Id,
      routeId: rt4Id,
      hqId: hq2Id,
      date: '2026-12-04',
      scheduledTime: '16:15',
      purpose: 'Payment Follow-up',
      status: 'Scheduled',
      checkInTime: '',
      checkOutTime: '',
      orderValue: 0,
      notes: 'Reconcile GST Invoice #INV-8821 (₹62,500) and confirm NEFT remittance schedule.',
      outcome: '',
      ownerId: uid,
    },
    {
      id: vis5Id,
      dealerId: dlr3Id,
      routeId: rt3Id,
      hqId: hq2Id,
      date: '2026-12-02',
      scheduledTime: '13:00',
      purpose: 'Stock Audit',
      status: 'Completed',
      checkInTime: '12:55',
      checkOutTime: '13:50',
      orderValue: 112500,
      notes: 'Audited 38 slow-moving strips; flagged 4 near-expiry batches for rotation.',
      outcome: 'Replenishment order placed for top movers.',
      ownerId: uid,
    },
    {
      id: vis6Id,
      dealerId: dlr1Id,
      routeId: rt1Id,
      hqId: hq1Id,
      date: '2026-11-26',
      scheduledTime: '10:30',
      purpose: 'Stock Audit',
      status: 'Completed',
      checkInTime: '10:25',
      checkOutTime: '11:10',
      orderValue: 142000,
      notes: 'Monthly stock count completed with zero variance.',
      outcome: 'Inventory count reconciled.',
      ownerId: uid,
    },
    {
      id: vis7Id,
      dealerId: dlr6Id,
      routeId: rt1Id,
      hqId: hq1Id,
      date: '2026-11-12',
      scheduledTime: '11:00',
      purpose: 'Quarterly Review',
      status: 'Completed',
      checkInTime: '11:05',
      checkOutTime: '11:55',
      orderValue: 54000,
      notes: 'Steady local demand. Needs follow-up beat visit in early December.',
      outcome: 'Q4 target confirmed.',
      ownerId: uid,
    },
    {
      id: vis8Id,
      dealerId: dlr3Id,
      routeId: rt3Id,
      hqId: hq2Id,
      date: '2026-12-08',
      scheduledTime: '14:00',
      purpose: 'New Lineup Pitch',
      status: 'Scheduled',
      checkInTime: '',
      checkOutTime: '',
      orderValue: 0,
      notes: 'Present 2027 pediatric product range to purchasing team.',
      outcome: '',
      ownerId: uid,
    },
  ];

  const followUps: FollowUp[] = [
    {
      id: id('fu', 1),
      dealerId: dlr4Id,
      visitId: vis4Id,
      title: 'Send revised credit note for GST Invoice #INV-8821',
      dueDate: '2026-12-02',
      priority: 'High',
      completed: false,
      completedDate: '',
      ownerId: uid,
    },
    {
      id: id('fu', 2),
      dealerId: dlr6Id,
      visitId: vis7Id,
      title: 'Schedule overdue December route check-in with Vikas',
      dueDate: '2026-12-03',
      priority: 'High',
      completed: false,
      completedDate: '',
      ownerId: uid,
    },
    {
      id: id('fu', 3),
      dealerId: dlr1Id,
      visitId: vis1Id,
      title: 'Share LR transport slip for PO #4419 dispatch',
      dueDate: '2026-12-04',
      priority: 'Normal',
      completed: false,
      completedDate: '',
      ownerId: uid,
    },
    {
      id: id('fu', 4),
      dealerId: dlr3Id,
      visitId: vis5Id,
      title: 'Process expiry return note for 4 slow-moving batches',
      dueDate: '2026-12-06',
      priority: 'Normal',
      completed: false,
      completedDate: '',
      ownerId: uid,
    },
    {
      id: id('fu', 5),
      dealerId: dlr2Id,
      visitId: vis2Id,
      title: 'Confirm counter display stand delivery with Rajesh',
      dueDate: '2026-11-28',
      priority: 'Normal',
      completed: true,
      completedDate: '2026-11-29',
      ownerId: uid,
    },
  ];

  return { hqs, routes, dealers, visits, followUps };
}
