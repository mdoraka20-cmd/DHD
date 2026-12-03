import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection } from 'firebase/firestore';
import fs from 'fs';

let testEnv: RulesTestEnvironment;

const validPayload = {
  settings: {
    heading: 'একতা ক্ষুদ্র ব্যবসায়ী সমবায় সমিতি লিঃ',
    subheading: 'অনুমোদিত সমিতি',
    address: 'মিরপুর, ঢাকা',
    mobile: '01711-000000',
    note: 'নোট',
    share_price: '500',
    logo: '',
    signature: '',
    reg_no: 'REG-1',
    email: 'test@dhd.orsit.xyz',
  },
  members: [{ id: 1, name: 'Test Member', address: 'Dhaka', mobile: '017', active: 1, created: '2026-01-01' }],
  payments: [],
  entries: [],
  users: [{ username: 'admin', role: 'admin', perms: ['members'], can_delete: true, active: true, created: '2026-01-01', has_pw: true, passwordHash: 'admin' }],
  license: { expiry: '2027-01-01', days_left: 90, expired: false, tampered: false, msg: 'Active', show_scroll: true, scroll_text: '' },
  updatedAt: '2026-12-03T12:00:00.000Z',
};

async function runTests() {
  testEnv = await initializeTestEnvironment({
    projectId: 'bold-research-kw1rw',
    firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') },
  });

  const ctx = testEnv.unauthenticatedContext();
  const db = ctx.firestore();

  // Valid create & get on isolated tenant scope
  await assertSucceeds(setDoc(doc(db, 'samiti_store', 'dhd_orsit_xyz'), validPayload));
  await assertSucceeds(getDoc(doc(db, 'samiti_store', 'dhd_orsit_xyz')));

  // Dirty Dozen Tests
  // 1. Cross-tenant get
  await assertFails(getDoc(doc(db, 'samiti_store', 'state')));
  // 2. Cross-tenant write
  await assertFails(setDoc(doc(db, 'samiti_store', 'other_domain'), validPayload));
  // 3. Collection list scraping
  await assertFails(getDocs(collection(db, 'samiti_store')));
  // 4. Document deletion
  await assertFails(deleteDoc(doc(db, 'samiti_store', 'dhd_orsit_xyz')));
  // 5. Unauthorized collection write
  await assertFails(setDoc(doc(db, 'admins', 'attacker'), { isAdmin: true }));
  // 6. Shadow top-level field
  await assertFails(setDoc(doc(db, 'samiti_store', 'dhd_orsit_xyz'), { ...validPayload, ghostField: true }));
  // 7. Shadow nested settings field
  await assertFails(setDoc(doc(db, 'samiti_store', 'dhd_orsit_xyz'), { ...validPayload, settings: { ...validPayload.settings, hacked: true } }));
  // 8. Missing required field
  const { users: _omitUsers, ...missingUsers } = validPayload;
  await assertFails(setDoc(doc(db, 'samiti_store', 'dhd_orsit_xyz'), missingUsers));
  // 9. Empty users array
  await assertFails(updateDoc(doc(db, 'samiti_store', 'dhd_orsit_xyz'), { users: [] }));
  // 10. Type poisoning
  await assertFails(updateDoc(doc(db, 'samiti_store', 'dhd_orsit_xyz'), { members: 'invalid-string' }));
  // 11. Array element poisoning
  await assertFails(updateDoc(doc(db, 'samiti_store', 'dhd_orsit_xyz'), { members: ['not-a-map'] }));
  // 12. Oversized string DoW
  await assertFails(updateDoc(doc(db, 'samiti_store', 'dhd_orsit_xyz'), { updatedAt: 'x'.repeat(100) }));

  await testEnv.cleanup();
}

export { runTests };
