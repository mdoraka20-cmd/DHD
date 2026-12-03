import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  Member,
  PaymentItem,
  ReceiptFormItem,
  Entry,
  Settings,
  UserAccount,
  LicenseInfo,
  SamitiStoreData,
  PaymentMethod,
} from '../types/samiti';
import { todayIso } from '../utils/bengali';
import { Language, translations } from '../utils/translations';

interface SamitiContextType {
  data: SamitiStoreData;
  currentUser: UserAccount | null;
  setCurrentUser: (user: UserAccount | null) => void;
  logout: () => void;
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: keyof typeof translations['bn']) => string;
  // Member actions
  addMember: (member: Omit<Member, 'id' | 'created' | 'active'>) => Member;
  updateMember: (id: number, member: Partial<Member>) => void;
  deleteMember: (id: number) => void;
  permanentDeleteMember: (id: number) => void;
  restoreMember: (id: number) => void;
  // Receipt actions
  addReceipt: (
    memberId: number,
    method: PaymentMethod,
    date: string,
    comment: string,
    items: ReceiptFormItem[]
  ) => number;
  updateReceipt: (
    receiptId: number,
    memberId: number,
    method: PaymentMethod,
    date: string,
    comment: string,
    items: ReceiptFormItem[]
  ) => void;
  deleteReceipt: (receiptId: number) => void;
  // Entry actions (Income / Expense)
  addEntry: (entry: Omit<Entry, 'id'>) => void;
  updateEntry: (id: number, entry: Omit<Entry, 'id'>) => void;
  deleteEntry: (id: number) => void;
  // Settings & System
  updateSettings: (newSettings: Partial<Settings>) => void;
  updateLicense: (
    expiry: string,
    msg: string,
    show_scroll?: boolean,
    scroll_text?: string
  ) => void;
  wipeData: (options: { members?: boolean; payments?: boolean; entries?: boolean }) => void;
  restoreBackup: (importedData: SamitiStoreData) => boolean;
  resetToDemo: () => void;
  // User Management
  addUser: (username: string, perms: string[], canDelete: boolean) => boolean;
  renameUser: (oldUsername: string, newUsername: string) => boolean;
  editUserAccount: (
    oldUsername: string,
    newUsername: string,
    updates?: Partial<UserAccount>
  ) => boolean;
  updateUser: (username: string, updates: Partial<UserAccount>) => void;
  deleteUser: (username: string) => void;
  changePassword: (username: string, newPasswordHash: string) => void;
  // Helpers
  can: (perm: string) => boolean;
  canDelete: () => boolean;
  getMemberById: (id: number) => Member | undefined;
  getReceiptsGrouped: () => { receipt_id: number; items: PaymentItem[] }[];
}

// Isolated tenant scope for dhd.orsit.xyz so updates never conflict with the original user
const DOMAIN_SCOPE = 'dhd_orsit_xyz';
const STORAGE_KEY = `samiti_manager_data_v2_${DOMAIN_SCOPE}`;
const LANG_STORAGE_KEY = `samiti_manager_lang_v1_${DOMAIN_SCOPE}`;
const FIRESTORE_COLLECTION = 'samiti_store';
const FIRESTORE_DOC_ID = DOMAIN_SCOPE;
const FIRESTORE_DOC_PATH = `${FIRESTORE_COLLECTION}/${FIRESTORE_DOC_ID}`;

const getInitialExpiry = () => {
  const d = new Date();
  d.setDate(d.getDate() + 90);
  return d.toISOString().slice(0, 10);
};

const DEFAULT_SETTINGS: Settings = {
  heading: 'একতা ক্ষুদ্র ব্যবসায়ী সমবায় সমিতি লিঃ',
  subheading: 'গণপ্রজাতন্ত্রী বাংলাদেশ সরকার কর্তৃক অনুমোদিত (রেজি নং: এস-১২৯৩৪)',
  address: 'বাড়ি #১২, রোড #০৪, সেকশন-১০, মিরপুর, ঢাকা-১২১৬',
  mobile: '০১৭১১-৯৮৭৬৫৪, ০১৮২২-৩৩৪৪৫৫',
  note: 'পরবর্তী নির্দিষ্ট তারিখের পূর্বেই আপনার কিস্তি/চাঁদা পরিশোধ করুন। অনলাইন রিসিট সংরক্ষণ করুন।',
  share_price: '৫০০',
  logo: '',
  signature: '',
  reg_no: 'REG-2018-MIR-12934',
  email: 'ekota.samiti.bd@gmail.com',
};

const DEFAULT_USERS: UserAccount[] = [
  {
    username: 'admin',
    role: 'admin',
    perms: ['members', 'collect', 'income', 'expense', 'reports', 'settings'],
    can_delete: true,
    active: true,
    created: '2026-01-01',
    has_pw: true,
    passwordHash: 'admin',
  },
  {
    username: 'cashier',
    role: 'user',
    perms: ['members', 'collect', 'reports'],
    can_delete: false,
    active: true,
    created: '2026-03-15',
    has_pw: true,
    passwordHash: '1234',
  },
];

const DEFAULT_MEMBERS: Member[] = [
  {
    id: 1,
    name: 'মো: রফিকুল ইসলাম',
    address: 'ব্লক-সি, মিরপুর-১০, ঢাকা',
    mobile: '০১৭১১-২৩৪৫৬৭',
    active: 1,
    created: '2026-01-10',
    share_count: 2,
    nid: '১৯৮৫২৬৯২৪৫১২৮৭',
    nominee: 'মোসা: সালমা বেগম (স্ত্রী)',
  },
  {
    id: 2,
    name: 'মোছা: নাসরিন আক্তার',
    address: 'মধ্য পাইকপাড়া, মিরপুর, ঢাকা',
    mobile: '০১৮২২-৩৪৫৬৭৮',
    active: 1,
    created: '2026-01-12',
    share_count: 1,
    nid: '১৯৯০২৬১২৪৫৯৯১২',
    nominee: 'তানভীর আহমেদ (ছেলে)',
  },
  {
    id: 3,
    name: 'কাজী মোস্তাফিজুর রহমান',
    address: 'পূর্ব কাজীপাড়া, মিরপুর, ঢাকা',
    mobile: '০১৯৩৩-৪৫৬৭৮৯',
    active: 1,
    created: '2026-01-15',
    share_count: 3,
    nid: '১৯৭৮২৬৮৭৫৪০১২৩',
    nominee: 'ফারহানা রহমান (স্ত্রী)',
  },
  {
    id: 4,
    name: 'আবদুল হালিম শেখ',
    address: 'পশ্চিম শেওড়াপাড়া, মিরপুর, ঢাকা',
    mobile: '০১৫৪৪-৫৬৭৮৯০',
    active: 1,
    created: '2026-02-01',
    share_count: 1,
    nid: '১৯৮২১২৫৬৭৮৯৩৪৫',
    nominee: 'রেহানা পারভীন (স্ত্রী)',
  },
  {
    id: 5,
    name: 'শাহাদাত হোসেন বাবলু',
    address: 'কালশী রোড, মিরপুর-১২, ঢাকা',
    mobile: '০১৬৫৫-৬৭৮৯০১',
    active: 1,
    created: '2026-02-15',
    share_count: 2,
    nid: '১৯৮৮২৬১২৩৪৭৮৯০',
    nominee: 'মো: সাইফুল ইসলাম (ভাই)',
  },
  {
    id: 6,
    name: 'সুলতানা রাজিয়া',
    address: 'সেনপাড়া পর্বতা, মিরপুর, ঢাকা',
    mobile: '০১৭৬৬-৭৮৯০১X',
    active: 1,
    created: '2026-03-01',
    share_count: 1,
    nid: '১৯৯২৪৫১২৭৮৯২৩৪',
    nominee: 'সাব্বির আহমেদ (স্বামী)',
  },
];

const DEFAULT_PAYMENTS: PaymentItem[] = [
  {
    id: 1,
    receipt_id: 1001,
    member_id: 1,
    amount: 1000,
    month: '2026-10',
    method: 'cash',
    comment: 'অক্টোবর মাসের নিয়মিত চাঁদা (২ শেয়ার)',
    date: '2026-10-05',
    category: 'chanda',
    description: 'মাসিক চাঁদা (অক্টোবর ২০২৬)',
    qty: 2,
    price: 500,
    late_fee: 0,
  },
  {
    id: 2,
    receipt_id: 1001,
    member_id: 1,
    amount: 200,
    month: '2026-10',
    method: 'cash',
    comment: '',
    date: '2026-10-05',
    category: 'other',
    description: 'কল্যাণ তহবিল অনুদান',
    qty: 1,
    price: 200,
    late_fee: 0,
  },
  {
    id: 3,
    receipt_id: 1002,
    member_id: 2,
    amount: 500,
    month: '2026-10',
    method: 'bkash',
    comment: 'বিকাশ ট্রান্সফার ফি সমিতি বহন করেছে',
    date: '2026-10-08',
    category: 'chanda',
    description: 'মাসিক চাঁদা (অক্টোবর ২০২৬)',
    qty: 1,
    price: 500,
    late_fee: 0,
  },
  {
    id: 4,
    receipt_id: 1003,
    member_id: 3,
    amount: 1550,
    month: '2026-10',
    method: 'bank',
    comment: 'ইসলামী ব্যাংক ট্রান্সফার (Txn: IBBL-94827)',
    date: '2026-10-12',
    category: 'chanda',
    description: 'মাসিক চাঁদা (অক্টোবর ২০২৬) - ৩ শেয়ার + লেট ফি',
    qty: 3,
    price: 500,
    late_fee: 50,
  },
  {
    id: 5,
    receipt_id: 1004,
    member_id: 4,
    amount: 500,
    month: '2026-09',
    method: 'cash',
    comment: 'সেপ্টেম্বর বকেয়া কিস্তি পরিশোধ',
    date: '2026-09-25',
    category: 'chanda',
    description: 'মাসিক চাঁদা (সেপ্টেম্বর ২০২৬)',
    qty: 1,
    price: 500,
    late_fee: 0,
  },
  {
    id: 6,
    receipt_id: 1005,
    member_id: 5,
    amount: 1000,
    month: '2026-10',
    method: 'bkash',
    comment: 'নিয়মিত চাঁদা',
    date: '2026-10-15',
    category: 'chanda',
    description: 'মাসিক চাঁদা (অক্টোবর ২০২৬)',
    qty: 2,
    price: 500,
    late_fee: 0,
  },
];

const DEFAULT_ENTRIES: Entry[] = [
  {
    id: 1,
    type: 'income',
    title: 'নতুন সদস্য ভর্তি ও ফরম ফি (৩ জন)',
    amount: 1500,
    method: 'cash',
    comment: 'রশিদ বহি #০২ হতে আদায়',
    date: '2026-10-02',
  },
  {
    id: 2,
    type: 'income',
    title: 'ব্যাংক একাউন্ট মুনাফা / লাভ্যাংশ জমা',
    amount: 3450,
    method: 'bank',
    comment: 'সোনালী ব্যাংক মিরপুর শাখা সেভিংস হিসাব',
    date: '2026-10-10',
  },
  {
    id: 3,
    type: 'expense',
    title: 'অফিস ঘর ভাড়া (অক্টোবর ২০২৬)',
    amount: 3000,
    method: 'bank',
    comment: 'মালিক মো: সালাহউদ্দিন এর ব্যাংক হিসাবে জমা',
    date: '2026-10-06',
  },
  {
    id: 4,
    type: 'expense',
    title: 'অফিস বিদ্যুৎ বিল ও ওয়াইফাই ইন্টারনেট ফি',
    amount: 1250,
    method: 'bkash',
    comment: 'ডেসকো বিল ও ইন্টারনেট প্রোভাইডার বিল',
    date: '2026-10-14',
  },
  {
    id: 5,
    type: 'expense',
    title: 'মাসিক সাধারণ মিটিং আপ্যায়ন ও নাস্তা খরচ',
    amount: 850,
    method: 'cash',
    comment: 'বিসমিল্লাহ সুইটস থেকে মিষ্টি ও নাস্তা',
    date: '2026-10-18',
  },
];

const DEFAULT_LICENSE: LicenseInfo = {
  expiry: getInitialExpiry(),
  days_left: 90,
  expired: false,
  tampered: false,
  msg: 'সফটওয়্যারের মেয়াদ শেষ হয়ে আসছে। রিনিউ করতে ডেভেলপারের সাথে যোগাযোগ করুন (Os Technology - md.oraka@gmail.com)।',
  show_scroll: true,
  scroll_text: '',
};

const getDefaultStoreData = (): SamitiStoreData => ({
  settings: { ...DEFAULT_SETTINGS },
  members: [...DEFAULT_MEMBERS],
  payments: [...DEFAULT_PAYMENTS],
  entries: [...DEFAULT_ENTRIES],
  users: [...DEFAULT_USERS],
  license: { ...DEFAULT_LICENSE },
});

// Recalculate license days
const checkLicense = (lic: LicenseInfo): LicenseInfo => {
  const today = new Date();
  const exp = new Date(lic.expiry);
  const rawDiff = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const diffDays = Number.isFinite(rawDiff) ? Math.trunc(rawDiff) : 0;
  return {
    ...lic,
    days_left: diffDays,
    expired: diffDays < 0,
  };
};

// Ensure outgoing payload strictly adheres to firestore.rules & firebase-blueprint.json
const sanitizeStorePayload = (payload: SamitiStoreData) => {
  const rawSettings = payload.settings || DEFAULT_SETTINGS;
  const safeSettings: Settings = {
    heading: String(rawSettings.heading ?? DEFAULT_SETTINGS.heading).slice(0, 300),
    subheading: String(rawSettings.subheading ?? '').slice(0, 500),
    address: String(rawSettings.address ?? '').slice(0, 500),
    mobile: String(rawSettings.mobile ?? '').slice(0, 150),
    note: String(rawSettings.note ?? '').slice(0, 1000),
    share_price: String(rawSettings.share_price ?? '500').slice(0, 50),
    logo: String(rawSettings.logo ?? '').slice(0, 500000),
    signature: String(rawSettings.signature ?? '').slice(0, 500000),
    reg_no: String(rawSettings.reg_no ?? '').slice(0, 120),
    email: String(rawSettings.email ?? '').slice(0, 150),
  };

  const rawLic = checkLicense(payload.license || DEFAULT_LICENSE);
  const safeLicense: LicenseInfo = {
    expiry: String(rawLic.expiry ?? getInitialExpiry()).slice(0, 32),
    days_left: Number.isFinite(rawLic.days_left) ? Math.trunc(rawLic.days_left) : 0,
    expired: Boolean(rawLic.expired),
    tampered: Boolean(rawLic.tampered),
    msg: String(rawLic.msg ?? DEFAULT_LICENSE.msg).slice(0, 1000),
    show_scroll: rawLic.show_scroll !== undefined ? Boolean(rawLic.show_scroll) : true,
    scroll_text: String(rawLic.scroll_text ?? '').slice(0, 1000),
  };

  return {
    settings: safeSettings,
    members: Array.isArray(payload.members) ? payload.members.slice(0, 5000) : [],
    payments: Array.isArray(payload.payments) ? payload.payments.slice(0, 20000) : [],
    entries: Array.isArray(payload.entries) ? payload.entries.slice(0, 20000) : [],
    users:
      Array.isArray(payload.users) && payload.users.length > 0
        ? payload.users.slice(0, 200)
        : [...DEFAULT_USERS],
    license: safeLicense,
    updatedAt: new Date().toISOString().slice(0, 64),
  };
};

const SamitiContext = createContext<SamitiContextType | undefined>(undefined);

export const SamitiProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [data, setData] = useState<SamitiStoreData>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.license && parsed.license.expiry) {
          parsed.license = checkLicense(parsed.license);
        }
        if (Array.isArray(parsed.users)) {
          parsed.users = parsed.users.map((u: UserAccount) => {
            if (u.role === 'admin' && !u.passwordHash) {
              return { ...u, passwordHash: 'admin' };
            }
            return u;
          });
        }
        return parsed;
      }
    } catch (e) {
      console.error('Failed to parse saved data from localStorage', e);
    }
    return getDefaultStoreData();
  });

  const dataRef = useRef<SamitiStoreData>(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  // Screen requires manual login on each visit
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);

  const logout = () => {
    setCurrentUser(null);
  };

  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'en' || saved === 'bn') return saved;
    } catch {}
    return 'bn';
  });

  const setLang = (newLang: Language) => {
    setLangState(newLang);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, newLang);
    } catch {}
  };

  const t = (key: keyof typeof translations['bn']): string => {
    const dict = translations[lang] || translations.bn;
    return dict[key] || translations.bn[key] || String(key);
  };

  // Helper to persist to Firestore (strictly isolated to FIRESTORE_DOC_PATH)
  const saveToCloud = (nextData: SamitiStoreData) => {
    try {
      const docRef = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
      setDoc(docRef, sanitizeStorePayload(nextData)).catch((err) => {
        try {
          handleFirestoreError(err, OperationType.WRITE, FIRESTORE_DOC_PATH);
        } catch (loggedErr) {
          console.error('Cloud sync failed (local copy preserved):', loggedErr);
        }
      });
    } catch (err) {
      console.error('Error invoking Firestore write:', err);
    }
  };

  // Unified atomic updater for dataRef, React state, localStorage, and Firestore cloud
  const updateData = (updater: (prev: SamitiStoreData) => SamitiStoreData) => {
    const next = updater(dataRef.current);
    dataRef.current = next;
    setData(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (e) {
      console.error('Failed to save to localStorage', e);
    }
    saveToCloud(next);
  };

  // Real-time synchronization across all tabs, browsers, IPs, and mobile devices for this domain scope
  useEffect(() => {
    const docRef = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
    const unsub = onSnapshot(
      docRef,
      (docSnap) => {
        if (docSnap.exists()) {
          // Skip redundant local echo while keeping remote updates instant
          if (docSnap.metadata.hasPendingWrites) {
            return;
          }
          const cloudData = docSnap.data() as any;
          if (cloudData && Array.isArray(cloudData.users)) {
            const syncedData: SamitiStoreData = {
              settings: cloudData.settings ? { ...DEFAULT_SETTINGS, ...cloudData.settings } : DEFAULT_SETTINGS,
              members: Array.isArray(cloudData.members) ? cloudData.members : [],
              payments: Array.isArray(cloudData.payments) ? cloudData.payments : [],
              entries: Array.isArray(cloudData.entries) ? cloudData.entries : [],
              users: Array.isArray(cloudData.users) && cloudData.users.length > 0 ? cloudData.users : DEFAULT_USERS,
              license: cloudData.license ? checkLicense(cloudData.license) : DEFAULT_LICENSE,
            };

            // Ensure admin has default password if unassigned
            syncedData.users = syncedData.users.map((u: UserAccount) => {
              if (u.role === 'admin' && !u.passwordHash) {
                return { ...u, passwordHash: 'admin' };
              }
              return u;
            });

            dataRef.current = syncedData;
            setData(syncedData);
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(syncedData));
            } catch {}

            // Sync active user session permissions / active status immediately
            setCurrentUser((prevUser) => {
              if (!prevUser) return null;
              const matched = syncedData.users.find((u) => u.username === prevUser.username);
              if (matched) {
                return matched.active ? matched : null;
              }
              return null;
            });
          }
        } else if (!docSnap.metadata.fromCache) {
          // Cloud document truly does not exist on server yet: seed initial store data
          const initial = dataRef.current.users.length > 0 ? dataRef.current : getDefaultStoreData();
          setDoc(docRef, sanitizeStorePayload(initial)).catch((err) => {
            try {
              handleFirestoreError(err, OperationType.WRITE, FIRESTORE_DOC_PATH);
            } catch (loggedErr) {
              console.error('Initial cloud seed failed:', loggedErr);
            }
          });
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, FIRESTORE_DOC_PATH);
        } catch (loggedErr) {
          console.error('Cloud listener error:', loggedErr);
        }
      }
    );

    // Same-browser cross-tab instant sync fallback
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed && Array.isArray(parsed.users)) {
            if (parsed.license?.expiry) {
              parsed.license = checkLicense(parsed.license);
            }
            dataRef.current = parsed;
            setData(parsed);
            setCurrentUser((prevUser) => {
              if (!prevUser) return null;
              const matched = parsed.users.find((u: UserAccount) => u.username === prevUser.username);
              return matched && matched.active ? matched : null;
            });
          }
        } catch {}
      } else if (e.key === LANG_STORAGE_KEY && (e.newValue === 'bn' || e.newValue === 'en')) {
        setLangState(e.newValue);
      }
    };
    window.addEventListener('storage', handleStorageSync);

    return () => {
      unsub();
      window.removeEventListener('storage', handleStorageSync);
    };
  }, []);

  const can = (perm: string): boolean => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;
    return currentUser.perms.includes(perm as any);
  };

  const canDelete = (): boolean => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;
    return currentUser.can_delete !== false;
  };

  const getMemberById = (id: number): Member | undefined => {
    return data.members.find((m) => m.id === id);
  };

  const getReceiptsGrouped = () => {
    const map = new Map<number, PaymentItem[]>();
    data.payments.forEach((p) => {
      const items = map.get(p.receipt_id) || [];
      items.push(p);
      map.set(p.receipt_id, items);
    });

    return Array.from(map.entries())
      .map(([receipt_id, items]) => ({
        receipt_id,
        items: items.sort((a, b) => a.id - b.id),
      }))
      .sort((a, b) => {
        const dateA = a.items[0]?.date || '';
        const dateB = b.items[0]?.date || '';
        if (dateA !== dateB) return dateA < dateB ? 1 : -1;
        return b.receipt_id - a.receipt_id;
      });
  };

  // Member CRUD
  const addMember = (m: Omit<Member, 'id' | 'created' | 'active'>): Member => {
    const nextId = data.members.length > 0 ? Math.max(...data.members.map((x) => x.id)) + 1 : 1;
    const newMember: Member = {
      ...m,
      id: nextId,
      active: 1,
      created: todayIso(),
    };
    updateData((prev) => ({
      ...prev,
      members: [...prev.members, newMember],
    }));
    return newMember;
  };

  const updateMember = (id: number, updates: Partial<Member>) => {
    updateData((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === id ? { ...m, ...updates } : m)),
    }));
  };

  const deleteMember = (id: number) => {
    updateData((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === id ? { ...m, active: 0 } : m)),
    }));
  };

  const permanentDeleteMember = (id: number) => {
    updateData((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.id !== id),
      payments: prev.payments.filter((p) => p.member_id !== id),
    }));
  };

  const restoreMember = (id: number) => {
    updateData((prev) => ({
      ...prev,
      members: prev.members.map((m) => (m.id === id ? { ...m, active: 1 } : m)),
    }));
  };

  // Receipt CRUD
  const addReceipt = (
    memberId: number,
    method: PaymentMethod,
    date: string,
    comment: string,
    items: ReceiptFormItem[]
  ): number => {
    const nextReceiptId =
      data.payments.length > 0
        ? Math.max(...data.payments.map((p) => p.receipt_id), 1000) + 1
        : 1001;

    let nextPaymentId =
      data.payments.length > 0 ? Math.max(...data.payments.map((p) => p.id)) + 1 : 1;

    const newPaymentItems: PaymentItem[] = items.map((it, idx) => {
      const q = Number(it.qty) || 1;
      const pr = Number(it.price) || 0;
      const lf = Number(it.late_fee) || 0;
      const amount = q * pr + lf;
      const month = it.category === 'other' ? date.slice(0, 7) : it.month || date.slice(0, 7);

      return {
        id: nextPaymentId++,
        receipt_id: nextReceiptId,
        member_id: memberId,
        amount,
        month,
        method,
        comment: idx === 0 ? comment : '',
        date: date || todayIso(),
        category: it.category,
        description: it.description || 'মাসিক চাঁদা',
        qty: q,
        price: pr,
        late_fee: lf,
      };
    });

    updateData((prev) => ({
      ...prev,
      payments: [...prev.payments, ...newPaymentItems],
    }));

    return nextReceiptId;
  };

  const updateReceipt = (
    receiptId: number,
    memberId: number,
    method: PaymentMethod,
    date: string,
    comment: string,
    items: ReceiptFormItem[]
  ) => {
    let nextPaymentId =
      data.payments.length > 0 ? Math.max(...data.payments.map((p) => p.id)) + 1 : 1;

    const newItems: PaymentItem[] = items.map((it, idx) => {
      const q = Number(it.qty) || 1;
      const pr = Number(it.price) || 0;
      const lf = Number(it.late_fee) || 0;
      const amount = q * pr + lf;
      const month = it.category === 'other' ? date.slice(0, 7) : it.month || date.slice(0, 7);

      return {
        id: nextPaymentId++,
        receipt_id: receiptId,
        member_id: memberId,
        amount,
        month,
        method,
        comment: idx === 0 ? comment : '',
        date: date || todayIso(),
        category: it.category,
        description: it.description || 'মাসিক চাঁদা',
        qty: q,
        price: pr,
        late_fee: lf,
      };
    });

    updateData((prev) => ({
      ...prev,
      payments: [...prev.payments.filter((p) => p.receipt_id !== receiptId), ...newItems],
    }));
  };

  const deleteReceipt = (receiptId: number) => {
    updateData((prev) => ({
      ...prev,
      payments: prev.payments.filter((p) => p.receipt_id !== receiptId),
    }));
  };

  // Income / Expense CRUD
  const addEntry = (entry: Omit<Entry, 'id'>) => {
    const nextId = data.entries.length > 0 ? Math.max(...data.entries.map((e) => e.id)) + 1 : 1;
    const newEntry: Entry = {
      ...entry,
      id: nextId,
    };
    updateData((prev) => ({
      ...prev,
      entries: [newEntry, ...prev.entries],
    }));
  };

  const updateEntry = (id: number, entry: Omit<Entry, 'id'>) => {
    updateData((prev) => ({
      ...prev,
      entries: prev.entries.map((e) => (e.id === id ? { ...entry, id } : e)),
    }));
  };

  const deleteEntry = (id: number) => {
    updateData((prev) => ({
      ...prev,
      entries: prev.entries.filter((e) => e.id !== id),
    }));
  };

  // Settings & System
  const updateSettings = (newSettings: Partial<Settings>) => {
    updateData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...newSettings },
    }));
  };

  const updateLicense = (
    expiry: string,
    msg: string,
    show_scroll?: boolean,
    scroll_text?: string
  ) => {
    updateData((prev) => ({
      ...prev,
      license: checkLicense({
        ...prev.license,
        expiry,
        msg: msg || prev.license.msg,
        show_scroll: show_scroll !== undefined ? show_scroll : (prev.license.show_scroll ?? true),
        scroll_text: scroll_text !== undefined ? scroll_text : (prev.license.scroll_text ?? ''),
      }),
    }));
  };

  const wipeData = (options: { members?: boolean; payments?: boolean; entries?: boolean }) => {
    updateData((prev) => ({
      ...prev,
      members: options.members ? [] : prev.members,
      payments: options.payments ? [] : prev.payments,
      entries: options.entries ? [] : prev.entries,
    }));
  };

  const restoreBackup = (importedData: SamitiStoreData): boolean => {
    if (currentUser?.role !== 'admin') return false;
    try {
      if (
        !importedData ||
        !importedData.settings ||
        !Array.isArray(importedData.members) ||
        !Array.isArray(importedData.payments)
      ) {
        return false;
      }
      const restoredUsers =
        Array.isArray(importedData.users) && importedData.users.length > 0
          ? importedData.users
          : DEFAULT_USERS;
      const full = {
        settings: { ...DEFAULT_SETTINGS, ...importedData.settings },
        members: importedData.members,
        payments: importedData.payments,
        entries: importedData.entries || [],
        users: restoredUsers,
        license: checkLicense(importedData.license || DEFAULT_LICENSE),
      };
      updateData(() => full);
      const restoredAdmin = restoredUsers.find((u) => u.role === 'admin') || restoredUsers[0];
      if (restoredAdmin) {
        setCurrentUser(restoredAdmin);
      }
      return true;
    } catch {
      return false;
    }
  };

  const resetToDemo = () => {
    if (currentUser?.role !== 'admin') return;
    const demo = getDefaultStoreData();
    updateData(() => demo);
    setCurrentUser(demo.users[0]);
  };

  // User Management
  const addUser = (username: string, perms: string[], canDel: boolean): boolean => {
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || data.users.some((u) => u.username === cleanUser)) {
      return false;
    }
    const newUser: UserAccount = {
      username: cleanUser,
      role: 'user',
      perms: perms as any,
      can_delete: canDel,
      active: true,
      created: todayIso(),
      has_pw: false,
    };
    updateData((prev) => ({
      ...prev,
      users: [...prev.users, newUser],
    }));
    return true;
  };

  const editUserAccount = (
    oldUsername: string,
    newUsername: string,
    updates?: Partial<UserAccount>
  ): boolean => {
    const cleanNew = newUsername.trim().toLowerCase();
    if (!cleanNew || cleanNew.length < 2) {
      return false;
    }
    if (dataRef.current.users.some((u) => u.username === cleanNew && u.username !== oldUsername)) {
      return false;
    }
    updateData((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.username === oldUsername ? { ...u, ...updates, username: cleanNew } : u
      ),
    }));
    setCurrentUser((prev) =>
      prev && prev.username === oldUsername ? { ...prev, ...updates, username: cleanNew } : prev
    );
    return true;
  };

  const renameUser = (oldUsername: string, newUsername: string): boolean => {
    return editUserAccount(oldUsername, newUsername);
  };

  const updateUser = (username: string, updates: Partial<UserAccount>) => {
    updateData((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.username === username ? { ...u, ...updates } : u)),
    }));
    setCurrentUser((prev) =>
      prev && prev.username === username ? { ...prev, ...updates } : prev
    );
  };

  const deleteUser = (username: string) => {
    const target = data.users.find((u) => u.username === username);
    if (!target || target.role === 'admin') return;
    updateData((prev) => ({
      ...prev,
      users: prev.users.filter((u) => u.username !== username),
    }));
  };

  const changePassword = (username: string, newPasswordHash: string) => {
    updateData((prev) => {
      const updatedUsers = prev.users.map((u) =>
        u.username === username ? { ...u, has_pw: true, passwordHash: newPasswordHash } : u
      );
      return {
        ...prev,
        users: updatedUsers,
      };
    });

    setCurrentUser((prev) => {
      if (prev && prev.username === username) {
        return { ...prev, has_pw: true, passwordHash: newPasswordHash };
      }
      return prev;
    });
  };

  return (
    <SamitiContext.Provider
      value={{
        data,
        currentUser,
        setCurrentUser,
        logout,
        lang,
        setLang,
        t,
        addMember,
        updateMember,
        deleteMember,
        permanentDeleteMember,
        restoreMember,
        addReceipt,
        updateReceipt,
        deleteReceipt,
        addEntry,
        updateEntry,
        deleteEntry,
        updateSettings,
        updateLicense,
        wipeData,
        restoreBackup,
        resetToDemo,
        addUser,
        renameUser,
        editUserAccount,
        updateUser,
        deleteUser,
        changePassword,
        can,
        canDelete,
        getMemberById,
        getReceiptsGrouped,
      }}
    >
      {children}
    </SamitiContext.Provider>
  );
};

export const useSamiti = () => {
  const context = useContext(SamitiContext);
  if (!context) {
    throw new Error('useSamiti must be used within a SamitiProvider');
  }
  return context;
};
