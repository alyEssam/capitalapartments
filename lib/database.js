// lib/database.js - Multi-Phase Housing Swap Platform with Direct 1-to-1 Marketplace
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const { seedApartments } = require('./seed');

const dbPath = path.join(__dirname, '..', 'data', 'housing.db');
const dbDir = path.dirname(dbPath);

if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

// Remove old database to ensure pristine table schema if requested
if (process.env.RESET_DB === '1' && fs.existsSync(dbPath)) {
  try { fs.unlinkSync(dbPath); } catch(e) {}
}

const db = new DatabaseSync(dbPath);

// Enable WAL mode & foreign keys
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS apartments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    district TEXT NOT NULL,
    neighborhood TEXT NOT NULL,
    building TEXT NOT NULL,
    unit_number TEXT NOT NULL,
    area REAL NOT NULL,
    model TEXT NOT NULL,
    floor INTEGER NOT NULL,
    floor_label TEXT NOT NULL,
    distinction REAL DEFAULT 0,
    meter_price REAL NOT NULL,
    total_price REAL NOT NULL,
    national_property_id TEXT UNIQUE NOT NULL,
    original_owner_id INTEGER
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    national_id TEXT UNIQUE NOT NULL,
    phone TEXT NOT NULL,
    workplace TEXT,
    employee_code TEXT,
    lottery_rank INTEGER,
    random_priority_number INTEGER,
    birth_date TEXT,
    original_apartment_id INTEGER UNIQUE,
    wants_swap INTEGER DEFAULT 1,
    swap_status TEXT DEFAULT 'WANTS_SWAP',
    swap_desired_notes TEXT,
    swap_undesired_notes TEXT,
    confirmation_code TEXT,
    registered_at TEXT,
    updated_at TEXT,
    FOREIGN KEY (original_apartment_id) REFERENCES apartments(id)
  );

  CREATE TABLE IF NOT EXISTS preferences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    apartment_id INTEGER NOT NULL,
    rank INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (apartment_id) REFERENCES apartments(id),
    UNIQUE(user_id, rank),
    UNIQUE(user_id, apartment_id)
  );

  CREATE TABLE IF NOT EXISTS swap_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_timestamp TEXT NOT NULL,
    priority_rule TEXT NOT NULL,
    total_swapped INTEGER NOT NULL,
    total_participants INTEGER NOT NULL,
    is_published INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS swap_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    original_apartment_id INTEGER NOT NULL,
    assigned_apartment_id INTEGER NOT NULL,
    rank_achieved INTEGER NOT NULL,
    random_priority_number INTEGER,
    swap_type TEXT NOT NULL,
    cycle_id TEXT,
    FOREIGN KEY (run_id) REFERENCES swap_runs(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

    CREATE TABLE IF NOT EXISTS direct_swaps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user1_id INTEGER NOT NULL,
    user2_id INTEGER NOT NULL,
    apt1_id INTEGER NOT NULL,
    apt2_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    notes TEXT,
    FOREIGN KEY (user1_id) REFERENCES users(id),
    FOREIGN KEY (user2_id) REFERENCES users(id),
    FOREIGN KEY (apt1_id) REFERENCES apartments(id),
    FOREIGN KEY (apt2_id) REFERENCES apartments(id)
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_users_nid ON users(national_id);
  CREATE INDEX IF NOT EXISTS idx_prefs_user ON preferences(user_id);
  CREATE INDEX IF NOT EXISTS idx_apts_dist_nh ON apartments(district, neighborhood);
  CREATE INDEX IF NOT EXISTS idx_apts_bldg ON apartments(building);
  CREATE INDEX IF NOT EXISTS idx_apts_nat_id ON apartments(national_property_id);
`);

// Add columns if table existed prior
try { db.exec("ALTER TABLE users ADD COLUMN workplace TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN swap_status TEXT DEFAULT 'WANTS_SWAP';"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN direct_partner_user_id INTEGER;"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN direct_swap_notes TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN direct_partner_nid TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN direct_target_apartment_id INTEGER;"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN swap_desired_notes TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN swap_undesired_notes TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN target_district TEXT DEFAULT 'ANY';"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN target_floor TEXT DEFAULT 'ANY';"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN target_area TEXT DEFAULT 'ANY';"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN reject_ground INTEGER DEFAULT 0;"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN reject_last INTEGER DEFAULT 0;"); } catch(e) {}
try { db.exec("ALTER TABLE users ADD COLUMN reject_district TEXT DEFAULT 'NONE';"); } catch(e) {}
try { db.exec("ALTER TABLE preferences ADD COLUMN national_property_id TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE swap_results ADD COLUMN orig_national_property_id TEXT;"); } catch(e) {}
try { db.exec("ALTER TABLE swap_results ADD COLUMN assign_national_property_id TEXT;"); } catch(e) {}
try { db.exec("CREATE INDEX IF NOT EXISTS idx_prefs_nat_id ON preferences(national_property_id);"); } catch(e) {}
try {
  db.exec(`
    UPDATE preferences 
    SET national_property_id = (SELECT national_property_id FROM apartments WHERE apartments.id = preferences.apartment_id)
    WHERE national_property_id IS NULL;
    UPDATE swap_results
    SET orig_national_property_id = (SELECT national_property_id FROM apartments WHERE apartments.id = swap_results.original_apartment_id)
    WHERE orig_national_property_id IS NULL;
    UPDATE swap_results
    SET assign_national_property_id = (SELECT national_property_id FROM apartments WHERE apartments.id = swap_results.assigned_apartment_id)
    WHERE assign_national_property_id IS NULL;
  `);
} catch(e) {}


// Initialize settings with PHASE_1_DIRECT as default
db.exec(`
  INSERT OR IGNORE INTO settings (key, value) VALUES 
  ('status', 'REGISTRATION_OPEN'),
  ('system_phase', 'PHASE_1_DIRECT'),
  ('priority_rule', 'random_draw'),
  ('allow_cycles', 'true'),
  ('max_preferences', '20'),
  ('min_preferences', '3'),
  ('total_units', '1100'),
  ('total_candidates', '900'),
  ('admin_pin', 'Capital@Housing#2026!Adm')
`);

// Seed 1,100 official apartments
seedApartments(db);

const dbOps = {
  db,

  removeApartmentFromPreferences(aptId) {
    if (!aptId) return;
    const targetAptId = Number(aptId);

    const affectedUsers = db.prepare(`
      SELECT DISTINCT user_id FROM preferences WHERE apartment_id = ?
    `).all(targetAptId);

    if (affectedUsers.length === 0) return;

    db.prepare('DELETE FROM preferences WHERE apartment_id = ?').run(targetAptId);

    const getRemaining = db.prepare('SELECT id FROM preferences WHERE user_id = ? ORDER BY rank ASC');
    const updateRank = db.prepare('UPDATE preferences SET rank = ? WHERE id = ?');

    for (const u of affectedUsers) {
      const remaining = getRemaining.all(u.user_id);
      remaining.forEach((p, idx) => {
        updateRank.run(idx + 1, p.id);
      });
    }
  },

  cleanAllUnavailablePreferences() {
    const invalidPrefs = db.prepare(`
      SELECT p.id, p.user_id
      FROM preferences p
      LEFT JOIN apartments a ON p.apartment_id = a.id
      LEFT JOIN users u ON a.original_owner_id = u.id
      WHERE u.id IS NULL OR u.swap_status != 'WANTS_SWAP' OR u.original_apartment_id != a.id
    `).all();

    if (invalidPrefs.length === 0) return 0;

    const affectedUserIds = [...new Set(invalidPrefs.map(p => p.user_id))];

    db.prepare(`
      DELETE FROM preferences WHERE id IN (${invalidPrefs.map(p => p.id).join(',')})
    `).run();

    const getRemaining = db.prepare('SELECT id FROM preferences WHERE user_id = ? ORDER BY rank ASC');
    const updateRank = db.prepare('UPDATE preferences SET rank = ? WHERE id = ?');

    for (const uid of affectedUserIds) {
      const remaining = getRemaining.all(uid);
      remaining.forEach((p, idx) => {
        updateRank.run(idx + 1, p.id);
      });
    }
    return invalidPrefs.length;
  },

  getAllApartments() {
    return db.prepare(`
      SELECT a.*, 
             u.full_name as owner_name, 
             u.national_id as owner_nid,
             u.phone as owner_phone,
             u.workplace as owner_workplace,
             u.wants_swap as owner_wants_swap,
             u.swap_desired_notes as owner_desired_notes,
             u.swap_undesired_notes as owner_undesired_notes,
             u.registered_at as owner_registered_at,
             CASE 
               WHEN u.id IS NULL THEN NULL 
               WHEN u.swap_status IS NOT NULL THEN u.swap_status 
               WHEN u.wants_swap = 1 THEN 'WANTS_SWAP' 
               ELSE 'KEPT_ORIGINAL' 
             END as owner_swap_status,
             (SELECT COUNT(*) FROM preferences WHERE apartment_id = a.id) as demand_count,
             CASE
               WHEN a.model = 'G3-R' THEN 9
               WHEN a.model IN ('C', 'D', 'B1', 'B1-R', 'B3-R', 'C2-R', 'H1', 'H1-R', 'H3', 'H3-R', 'H5') THEN 7
               ELSE 5
             END as building_max_floor
      FROM apartments a
      LEFT JOIN users u ON a.original_owner_id = u.id
      ORDER BY a.id ASC
    `).all();
  },

  getApartmentById(id) {
    return db.prepare('SELECT * FROM apartments WHERE id = ?').get(id);
  },

  getApartmentByNationalPropertyId(natId) {
    return db.prepare('SELECT * FROM apartments WHERE national_property_id = ?').get(natId);
  },

  getUserById(id) {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id) || null;
  },

  getUserByNationalId(nid) {
    try { this.cleanAllUnavailablePreferences(); } catch(e) {}
    const user = db.prepare(`
      SELECT u.*, 
             a.code as apt_code, a.district as apt_district, a.neighborhood as apt_neighborhood,
             a.building as apt_building, a.floor as apt_floor, a.floor_label as apt_floor_label,
             a.unit_number as apt_unit, a.area as apt_area, a.model as apt_model,
             a.distinction as apt_distinction, a.meter_price as apt_meter_price,
             a.total_price as apt_total_price, a.national_property_id as apt_national_id,
             CASE
               WHEN a.model = 'G3-R' THEN 9
               WHEN a.model IN ('C', 'D', 'B1', 'B1-R', 'B3-R', 'C2-R', 'H1', 'H1-R', 'H3', 'H3-R', 'H5') THEN 7
               ELSE 5
             END as apt_building_max_floor
      FROM users u
      LEFT JOIN apartments a ON u.original_apartment_id = a.id
      WHERE u.national_id = ?
    `).get(nid);

    if (!user) return null;

    const prefs = db.prepare(`
      SELECT p.rank, a.*
      FROM preferences p
      JOIN apartments a ON p.apartment_id = a.id
      WHERE p.user_id = ?
      ORDER BY p.rank ASC
    `).all(user.id);

    let partnerInfo = null;
    let isDirectSwapLocked = false;

    if (user.direct_partner_user_id) {
      partnerInfo = db.prepare(`
        SELECT u.id, u.full_name, u.national_id, u.phone, u.workplace,
               a.district as apt_district, a.neighborhood as apt_neighborhood, a.building as apt_building, a.unit_number as apt_unit, a.floor_label as apt_floor_label, a.national_property_id as apt_national_id
        FROM users u
        LEFT JOIN apartments a ON u.original_apartment_id = a.id
        WHERE u.id = ?
      `).get(user.direct_partner_user_id) || null;
    }

    // Check if swap is confirmed in direct_swaps
    const activeSwapRecord = db.prepare(`
      SELECT ds.*, 
             u1.id as u1_id, u1.full_name as u1_name, u1.national_id as u1_nid, u1.phone as u1_phone, u1.workplace as u1_workplace,
             u2.id as u2_id, u2.full_name as u2_name, u2.national_id as u2_nid, u2.phone as u2_phone, u2.workplace as u2_workplace,
             a1.district as a1_dist, a1.neighborhood as a1_nh, a1.building as a1_bld, a1.unit_number as a1_unit, a1.floor_label as a1_fl, a1.national_property_id as a1_nat,
             a2.district as a2_dist, a2.neighborhood as a2_nh, a2.building as a2_bld, a2.unit_number as a2_unit, a2.floor_label as a2_fl, a2.national_property_id as a2_nat
      FROM direct_swaps ds
      JOIN users u1 ON ds.user1_id = u1.id
      JOIN users u2 ON ds.user2_id = u2.id
      JOIN apartments a1 ON ds.apt1_id = a1.id
      JOIN apartments a2 ON ds.apt2_id = a2.id
      WHERE ds.user1_id = ? OR ds.user2_id = ?
      ORDER BY ds.id DESC LIMIT 1
    `).get(user.id, user.id);

    if (activeSwapRecord) {
      isDirectSwapLocked = true;
      const isUser1 = activeSwapRecord.user1_id === user.id;
      partnerInfo = {
        id: isUser1 ? activeSwapRecord.u2_id : activeSwapRecord.u1_id,
        full_name: isUser1 ? activeSwapRecord.u2_name : activeSwapRecord.u1_name,
        national_id: isUser1 ? activeSwapRecord.u2_nid : activeSwapRecord.u1_nid,
        phone: isUser1 ? activeSwapRecord.u2_phone : activeSwapRecord.u1_phone,
        workplace: isUser1 ? activeSwapRecord.u2_workplace : activeSwapRecord.u1_workplace,
        apt_district: isUser1 ? activeSwapRecord.a2_dist : activeSwapRecord.a1_dist,
        apt_neighborhood: isUser1 ? activeSwapRecord.a2_nh : activeSwapRecord.a1_nh,
        apt_building: isUser1 ? activeSwapRecord.a2_bld : activeSwapRecord.a1_bld,
        apt_unit: isUser1 ? activeSwapRecord.a2_unit : activeSwapRecord.a1_unit,
        apt_floor_label: isUser1 ? activeSwapRecord.a2_fl : activeSwapRecord.a1_fl,
        apt_national_id: isUser1 ? activeSwapRecord.a2_nat : activeSwapRecord.a1_nat
      };
    } else if (user.swap_status === 'AGREED_DIRECT') {
      isDirectSwapLocked = true;
      if (user.direct_partner_user_id) {
        partnerInfo = db.prepare(`
          SELECT u.id, u.full_name, u.national_id, u.phone, u.workplace,
                 a.district as apt_district, a.neighborhood as apt_neighborhood, a.building as apt_building, a.unit_number as apt_unit, a.floor_label as apt_floor_label, a.national_property_id as apt_national_id
          FROM users u
          LEFT JOIN apartments a ON u.original_apartment_id = a.id
          WHERE u.id = ?
        `).get(user.direct_partner_user_id) || null;
      }
      if (!partnerInfo && (user.direct_target_apartment_id || user.direct_partner_nid)) {
        const targetApt = db.prepare("SELECT * FROM apartments WHERE id = ? OR national_property_id = ? OR code = ?")
          .get(user.direct_target_apartment_id || -1, user.direct_partner_nid || '', user.direct_partner_nid || '');
        if (targetApt) {
          partnerInfo = {
            id: null,
            full_name: 'الزميل المخصص له الشقة بموجب كراسة الشروط',
            phone: 'بانتظار تسجيل الزميل',
            workplace: 'العاصمة الإدارية',
            apt_district: targetApt.district,
            apt_neighborhood: targetApt.neighborhood,
            apt_building: targetApt.building,
            apt_unit: targetApt.unit_number,
            apt_floor_label: targetApt.floor_label,
            apt_national_id: targetApt.national_property_id
          };
        }
      }
    }

    return { 
      ...user, 
      partner: partnerInfo,
      isDirectSwapLocked,
      activeDirectSwapId: activeSwapRecord ? activeSwapRecord.id : null,
      preferences: prefs 
    };
  },

  getAllUsers() {
    return db.prepare(`
      SELECT u.*, 
             a.code as apt_code, a.district as apt_district, a.neighborhood as apt_neighborhood,
             a.building as apt_building, a.floor as apt_floor, a.floor_label as apt_floor_label,
             a.unit_number as apt_unit, a.area as apt_area, a.model as apt_model,
             a.distinction as apt_distinction, a.meter_price as apt_meter_price,
             a.national_property_id as apt_national_id,
             (SELECT COUNT(*) FROM preferences WHERE user_id = u.id) as preferences_count
      FROM users u
      LEFT JOIN apartments a ON u.original_apartment_id = a.id
      ORDER BY u.id DESC
    `).all();
  },

  extractBirthDateFromNID(nid) {
    if (!nid || nid.length !== 14) return null;
    const century = nid[0] === '2' ? '19' : (nid[0] === '3' ? '20' : null);
    if (!century) return null;
    const year = century + nid.substring(1, 3);
    const month = nid.substring(3, 5);
    const day = nid.substring(5, 7);
    return `${year}-${month}-${day}`;
  },

  saveUserRegistration(data) {
    const {
      fullName,
      nationalId,
      phone,
      workplace,
      employeeCode,
      lotteryRank,
      originalApartmentId,
      wantsSwap,
      swapStatus,
      preferences
    } = data;

    const swapDesiredNotes = data.swapDesiredNotes ? String(data.swapDesiredNotes).trim() : null;
    const swapUndesiredNotes = data.swapUndesiredNotes ? String(data.swapUndesiredNotes).trim() : null;
    const targetDistrict = data.targetDistrict || 'ANY';
    const targetFloor = data.targetFloor || 'ANY';
    const targetArea = data.targetArea || 'ANY';
    const rejectGround = data.rejectGround ? 1 : 0;
    const rejectLast = data.rejectLast ? 1 : 0;
    const rejectDistrict = data.rejectDistrict || 'NONE';
    const birthDate = this.extractBirthDateFromNID(nationalId);
    const now = new Date().toISOString();
    const confCode = 'SWAP-' + Math.floor(100000 + Math.random() * 900000);
    const randomDrawNumber = data.randomPriorityNumber || Math.floor(100000 + Math.random() * 900000);

    // Standardize swap status:
    // 'WANTS_SWAP' = أرغب في التبديل والتواصل المباشر
    // 'KEPT_ORIGINAL' = محتفظ بالشقة الأصلية
    // 'AGREED_DIRECT' = تم التوفيق الودي ولا أرغب في دخول القرعة التبادلية
    let finalStatus = swapStatus || (wantsSwap ? 'WANTS_SWAP' : 'KEPT_ORIGINAL');
    const isWantsSwapNumeric = finalStatus === 'WANTS_SWAP' ? 1 : 0;

    const existing = db.prepare('SELECT id, random_priority_number, original_apartment_id FROM users WHERE national_id = ?').get(nationalId);
    const currentUserId = existing ? existing.id : -1;
    // Strict validation: Once a direct swap is confirmed and active in direct_swaps,
    // the users CANNOT unilaterally revoke it or change their status or apartment.
    // Revocation can ONLY be done by Admin from the control panel.
    if (existing) {
      const activeSwap = db.prepare(`
        SELECT ds.*, 
               u1.id as u1_id, u1.full_name as u1_name, u1.national_id as u1_nid,
               u2.id as u2_id, u2.full_name as u2_name, u2.national_id as u2_nid
        FROM direct_swaps ds
        JOIN users u1 ON ds.user1_id = u1.id
        JOIN users u2 ON ds.user2_id = u2.id
        WHERE ds.user1_id = ? OR ds.user2_id = ?
      `).get(existing.id, existing.id);

      if (activeSwap) {
        const partnerName = activeSwap.user1_id === existing.id ? activeSwap.u2_name : activeSwap.u1_name;

        // Block changing swap status
        if (finalStatus !== "AGREED_DIRECT") {
          throw new Error(`عذراً، تم اعتماد وتفعيل التبادل الثنائي المباشر رسمياً بينك وبين الزميل: (${partnerName}). وفقاً لضوابط المنظومة، لا يمكن الرجوع عن التوافق أو تعديل الحالة إلا عبر تقديم طلب للجنة التبديل وإلغاء الاعتماد من لوحة إدارة المنصة أولاً.`);
        }

        // Block changing registered apartment
        if (originalApartmentId && Number(originalApartmentId) !== Number(existing.original_apartment_id)) {
          throw new Error(`عذراً، شقتك الأصلية مرتبطة باتفاق تبادل معتمد رسمياً مع الزميل: (${partnerName}). لا يمكن تغيير الشقة المسجلة إلا بعد إلغاء التوافق من قبل إدارة المنصة ولجنة التبديل.`);
        }

        finalStatus = "AGREED_DIRECT";
      }
    }

    // Strict validation: Prevent registering an apartment already claimed by another user
    if (originalApartmentId) {
      const alreadyClaimed = db.prepare(`
        SELECT u.id, u.full_name, u.workplace, a.unit_number, a.building, a.district, a.neighborhood
        FROM apartments a
        JOIN users u ON a.original_owner_id = u.id
        WHERE a.id = ? AND u.id != ?
      `).get(Number(originalApartmentId), currentUserId);

      if (alreadyClaimed) {
        throw new Error(`عذراً، هذه الشقة (مجاورة ${alreadyClaimed.neighborhood} - مبنى ${alreadyClaimed.building} - وحدة ${alreadyClaimed.unit_number}) مسجلة بالفعل بالمنصة باسم الزميل: ${alreadyClaimed.full_name} (${alreadyClaimed.workplace || 'جهة العمل غير محددة'}). لا يمكن تسجيل نفس الشقة لأكثر من موظف.`);
      }
    }

    let userId;
    let userRandomNum = randomDrawNumber;

    if (existing) {
      userId = existing.id;
      userRandomNum = existing.random_priority_number || randomDrawNumber;
      
      // Clear previous apartment owner if user changed their apartment
      if (existing.original_apartment_id && Number(existing.original_apartment_id) !== Number(originalApartmentId)) {
        db.prepare('UPDATE apartments SET original_owner_id = NULL WHERE id = ?').run(existing.original_apartment_id);
        this.removeApartmentFromPreferences(existing.original_apartment_id);
      }

      db.prepare(`
        UPDATE users SET 
          full_name = ?, phone = ?, workplace = ?, employee_code = ?, lottery_rank = ?, 
          random_priority_number = ?, birth_date = ?, original_apartment_id = ?, 
          wants_swap = ?, swap_status = ?, swap_desired_notes = ?, swap_undesired_notes = ?,
          target_district = ?, target_floor = ?, target_area = ?, reject_ground = ?, reject_last = ?, reject_district = ?,
          updated_at = ?
        WHERE id = ?
      `).run(
        fullName, phone, workplace || '', employeeCode || '', lotteryRank ? Number(lotteryRank) : null,
        userRandomNum, birthDate, originalApartmentId ? Number(originalApartmentId) : null,
        isWantsSwapNumeric, finalStatus, swapDesiredNotes, swapUndesiredNotes,
        targetDistrict, targetFloor, targetArea, rejectGround, rejectLast, rejectDistrict,
        now, userId
      );
    } else {
      const res = db.prepare(`
        INSERT INTO users (
          full_name, national_id, phone, workplace, employee_code, lottery_rank,
          random_priority_number, birth_date, original_apartment_id, wants_swap, swap_status,
          swap_desired_notes, swap_undesired_notes,
          target_district, target_floor, target_area, reject_ground, reject_last, reject_district,
          confirmation_code, registered_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        fullName, nationalId, phone, workplace || '', employeeCode || '', lotteryRank ? Number(lotteryRank) : null,
        userRandomNum, birthDate, originalApartmentId ? Number(originalApartmentId) : null,
        isWantsSwapNumeric, finalStatus, swapDesiredNotes, swapUndesiredNotes,
        targetDistrict, targetFloor, targetArea, rejectGround, rejectLast, rejectDistrict,
        confCode, now, now
      );
      userId = Number(res.lastInsertRowid);
    }

    if (originalApartmentId) {
      db.prepare('UPDATE apartments SET original_owner_id = ? WHERE id = ?')
        .run(userId, Number(originalApartmentId));

      // Check if another user was waiting for this exact apartment in AGREED_DIRECT
      const waitingUser = db.prepare("SELECT id FROM users WHERE direct_target_apartment_id = ? AND id != ? AND swap_status = 'AGREED_DIRECT'").get(Number(originalApartmentId), userId);
      if (waitingUser) {
        try {
          this.confirmDirectSwap(waitingUser.id, userId, "اعتماد آلي فوري: تسجيل صاحب الشقة المتفق عليها");
        } catch(e) {}
      }
    }

    // Save direct partner details
    const directPartnerNid = data.directPartnerNid ? String(data.directPartnerNid).trim() : null;
    const directSwapNotes = data.directSwapNotes ? String(data.directSwapNotes).trim() : null;
    db.prepare('UPDATE users SET direct_partner_nid = ?, direct_swap_notes = ? WHERE id = ?')
      .run(directPartnerNid, directSwapNotes, userId);

    // Mutual Handshake Check for AGREED_DIRECT
    if (finalStatus === 'AGREED_DIRECT' && directPartnerNid) {
      // Validate that directPartnerNid is NOT the user's own apartment or own personal info
      const userApt = originalApartmentId ? db.prepare("SELECT national_property_id, code FROM apartments WHERE id = ?").get(originalApartmentId) : null;
      const isOwnApt = userApt && (
        directPartnerNid === userApt.national_property_id ||
        directPartnerNid.toUpperCase() === userApt.code.toUpperCase() ||
        (directPartnerNid.length >= 8 && userApt.national_property_id && userApt.national_property_id.endsWith(directPartnerNid))
      );
      if (isOwnApt || directPartnerNid === nationalId || (phone && directPartnerNid === phone)) {
        throw new Error("عذراً، الرقم المدخل كطرف ثانٍ هو نفس بياناتك أو شقتك الأصلية! يرجى إدخال الرقم القومي أو الرقم العقاري لشقة الزميل الآخر المتفق معه للتبادل.");
      }
      let partner = db.prepare("SELECT * FROM users WHERE (national_id = ? OR phone = ?) AND id != ?")
        .get(directPartnerNid, directPartnerNid, userId);

      if (!partner) {
        const partnerApt = db.prepare("SELECT original_owner_id FROM apartments WHERE (national_property_id = ? OR code = ?) AND original_owner_id IS NOT NULL AND original_owner_id != ?")
          .get(directPartnerNid, directPartnerNid, userId);
        if (partnerApt && partnerApt.original_owner_id) {
          partner = db.prepare("SELECT * FROM users WHERE id = ?").get(partnerApt.original_owner_id);
        }
      }

      // Immediate bilateral confirmation: If partner user is found, pair them immediately!
      let targetApt = null;
      if (!partner) {
        targetApt = db.prepare("SELECT * FROM apartments WHERE (national_property_id = ? OR code = ? OR national_property_id LIKE ?) AND id != ?")
          .get(directPartnerNid, directPartnerNid, '%' + directPartnerNid, originalApartmentId || -1);
        if (targetApt && targetApt.original_owner_id && targetApt.original_owner_id != userId) {
          partner = db.prepare("SELECT * FROM users WHERE id = ?").get(targetApt.original_owner_id);
        }
      } else if (partner.original_apartment_id) {
        targetApt = db.prepare("SELECT * FROM apartments WHERE id = ?").get(partner.original_apartment_id);
      }

      if (partner && partner.original_apartment_id && Number(partner.original_apartment_id) !== Number(originalApartmentId)) {
        this.confirmDirectSwap(userId, partner.id, "اعتماد فوري: توافق ثنائي مباشر عبر المنصة");
      } else if (targetApt && Number(targetApt.id) !== Number(originalApartmentId)) {
        db.prepare('UPDATE users SET direct_partner_nid = ?, direct_target_apartment_id = ?, direct_swap_notes = ? WHERE id = ?')
          .run(targetApt.national_property_id, targetApt.id, directSwapNotes || 'توافق ودي مباشر مع الشقة المستهدفة', userId);
      }
    }

    // Save preferences only if active and present
    if (isWantsSwapNumeric === 0) {
      db.prepare('DELETE FROM preferences WHERE user_id = ?').run(userId);
      const aptToPurge = originalApartmentId || (existing && existing.original_apartment_id);
      if (aptToPurge) {
        this.removeApartmentFromPreferences(aptToPurge);
      }
      try {
        this.cleanAllUnavailablePreferences();
      } catch (e) {}
    } else if (Array.isArray(preferences)) {
      db.prepare('DELETE FROM preferences WHERE user_id = ?').run(userId);
      if (preferences.length > 0) {
        const insertPref = db.prepare(`
        INSERT INTO preferences (user_id, apartment_id, national_property_id, rank)
        VALUES (?, ?, ?, ?)
      `);

      const checkAptStmt = db.prepare(`
        SELECT a.id, a.national_property_id
        FROM apartments a
        JOIN users u ON a.original_owner_id = u.id
        WHERE a.id = ? AND u.swap_status = 'WANTS_SWAP' AND u.id != ?
      `);

      let currentRank = 1;
      preferences.slice(0, 20).forEach((aptId) => {
        if (Number(aptId) !== Number(originalApartmentId)) {
          const validApt = checkAptStmt.get(Number(aptId), userId);
          if (validApt) {
            insertPref.run(userId, validApt.id, validApt.national_property_id, currentRank++);
          }
        }
      });
      }
    }

    return this.getUserByNationalId(nationalId);
  },

  getStats() {
    const totalApts = db.prepare('SELECT COUNT(*) as c FROM apartments').get().c;
    const totalUsers = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
    const wantingSwap = db.prepare("SELECT COUNT(*) as c FROM users WHERE swap_status = 'WANTS_SWAP'").get().c;
    const keepingApt = db.prepare("SELECT COUNT(*) as c FROM users WHERE swap_status = 'KEPT_ORIGINAL'").get().c;
    const agreedDirect = db.prepare("SELECT COUNT(*) as c FROM users WHERE swap_status = 'AGREED_DIRECT'").get().c;
    const withPrefs = db.prepare('SELECT COUNT(DISTINCT user_id) as c FROM preferences').get().c;
    const totalSwappableApts = db.prepare("SELECT COUNT(*) as c FROM apartments a JOIN users u ON a.original_owner_id = u.id WHERE u.swap_status = 'WANTS_SWAP'").get().c;
    const systemPhase = this.getSetting('system_phase', 'PHASE_1_DIRECT');

    const mostWanted = db.prepare(`
      SELECT a.id, a.code, a.district, a.neighborhood, a.building, a.floor, a.floor_label,
             a.unit_number, a.model, a.area, a.meter_price, a.national_property_id,
             COUNT(p.id) as request_count,
             SUM(CASE WHEN p.rank = 1 THEN 1 ELSE 0 END) as rank1_count
      FROM apartments a
      JOIN preferences p ON a.id = p.apartment_id
      GROUP BY a.id
      ORDER BY request_count DESC, rank1_count DESC
      LIMIT 10
    `).all();

    const latestRun = db.prepare(`
      SELECT * FROM swap_runs ORDER BY id DESC LIMIT 1
    `).get();

    return {
      totalApts,
      totalUsers,
      wantingSwap,
      keepingApt,
      agreedDirect,
      withPrefs,
      totalSwappableApts,
      systemPhase,
      mostWanted,
      latestRun: latestRun || null
    };
  },

  getSetting(key, def = '') {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : def;
  },

  setSetting(key, value) {
    db.prepare(`
      INSERT INTO settings (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, String(value));
  },

  getAllSettings() {
    const rows = db.prepare('SELECT key, value FROM settings').all();
    const map = {};
    for (const r of rows) map[r.key] = r.value;
    return map;
  },

  resetAllData() {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      DELETE FROM preferences;
      DELETE FROM swap_results;
      DELETE FROM swap_runs;
      DELETE FROM direct_swaps;
      UPDATE apartments SET original_owner_id = NULL;
      DELETE FROM users;
      PRAGMA foreign_keys = ON;
    `);
    return { success: true, message: "تم إعادة ضبط وحذف جميع بيانات المشاركين والتوافقات والرغبات بنجاح" };
  },

  generateSampleParticipants(count = 900) {
    this.resetAllData();

    const apts = db.prepare('SELECT id, national_property_id, district, neighborhood, building, unit_number FROM apartments ORDER BY id ASC').all();
    const byPropId = new Map();
    const byUnitKey = new Map();
    for (const a of apts) {
      if (a.national_property_id) byPropId.set(String(a.national_property_id).trim(), a.id);
      byUnitKey.set(`${a.district}|${a.neighborhood}|${a.building}|${a.unit_number}`.toUpperCase(), a.id);
    }

    const lotteryPath = path.join(__dirname, '..', 'data', 'lottery_results.json');
    let lotteryPool = [];
    if (fs.existsSync(lotteryPath)) {
      const rawLottery = JSON.parse(fs.readFileSync(lotteryPath, 'utf8'));
      const seenAptIds = new Set();
      for (const rec of rawLottery) {
        const propKey = String(rec.national_property_id || '').trim();
        const unitKey = `${rec.district}|${rec.neighborhood}|${rec.building}|${rec.unit}`.toUpperCase();
        const aptId = byPropId.get(propKey) || byUnitKey.get(unitKey);
        if (aptId && !seenAptIds.has(aptId)) {
          seenAptIds.add(aptId);
          lotteryPool.push({
            aptId,
            fullName: rec.name,
            lotteryRank: Number(rec.seq) || (lotteryPool.length + 1)
          });
        }
      }
    }

    const firstNames = ['محمد', 'أحمد', 'محمود', 'علي', 'إبراهيم', 'طارق', 'خالد', 'ياسر', 'سامح', 'شريف', 'عمرو', 'هاني', 'وائل', 'حسام', 'كريم', 'عصام', 'أشرف', 'مدحت', 'وليد', 'ماجد'];
    const secondNames = ['عبد الرحمن', 'عبد العزيز', 'سعيد', 'صلاح', 'نبيل', 'كمال', 'فهمي', 'فاروق', 'عادل', 'عاطف', 'حسن', 'مصطفى', 'إسماعيل', 'فؤاد', 'جمال', 'صبري', 'عزت', 'توفيق'];
    const familyNames = ['السيد', 'خليل', 'عثمان', 'الشناوي', 'زكي', 'القاضي', 'عبد الفتاح', 'مراد', 'سالم', 'راغب', 'بدوي', 'نور', 'الجيار', 'عبد الله', 'منصور', 'المهدي', 'الشريف', 'حجازي'];

    const ministries = [
      "وزارة الإسكان والمرافق والمجتمعات العمرانية",
      "وزارة المالية",
      "وزارة التربية والتعليم والتعليم الفني",
      "وزارة الصحة والسكان",
      "وزارة النقل",
      "رئاسة مجلس الوزراء",
      "وزارة الخارجية",
      "وزارة الكهرباء والطاقة المتجددة",
      "وزارة الاتصالات وتكنولوجيا المعلومات",
      "وزارة البترول والثروة المعدنية",
      "وزارة التضامن الاجتماعي",
      "وزارة العدل",
      "وزارة التنمية المحلية",
      "وزارة التخطيط والتنمية الاقتصادية",
      "وزارة الشباب والرياضة",
      "وزارة الموارد المائية والري"
    ];

    const pool = lotteryPool.length > 0
      ? [...lotteryPool].sort(() => 0.5 - Math.random())
      : [...apts].sort(() => 0.5 - Math.random()).map((a, idx) => ({
          aptId: a.id,
          fullName: `${firstNames[idx % firstNames.length]} ${secondNames[(idx * 3) % secondNames.length]} ${familyNames[(idx * 7) % familyNames.length]}`,
          lotteryRank: idx + 1
        }));

    const targetCount = Math.min(count, pool.length);

    db.exec("BEGIN TRANSACTION;");
    try {
      for (let i = 0; i < targetCount; i++) {
        const entry = pool[i];
        const myAptId = entry.aptId;
        const fullName = entry.fullName;
        const workplace = ministries[(i * 2 + 3) % ministries.length];

        const birthYear = 1970 + Math.floor(Math.random() * 28);
        const birthMonth = String(1 + Math.floor(Math.random() * 12)).padStart(2, '0');
        const birthDay = String(1 + Math.floor(Math.random() * 28)).padStart(2, '0');
        const randDigits = String(1000 + Math.floor(Math.random() * 9000));
        const nid = `2${String(birthYear).substring(2)}${birthMonth}${birthDay}010${randDigits}`;
        const phone = `010${Math.floor(10000000 + Math.random() * 90000000)}`;
        const lotteryRank = entry.lotteryRank;
        const randomPriority = Math.floor(100000 + Math.random() * 900000);

        // Status distribution: ~72% want swap, ~14% agreed direct 1-to-1, ~14% kept original
        const randVal = Math.random();
        let status = 'WANTS_SWAP';
        if (randVal > 0.86) {
          status = 'AGREED_DIRECT';
        } else if (randVal > 0.72) {
          status = 'KEPT_ORIGINAL';
        }

        this.saveUserRegistration({
          fullName: fullName,
          nationalId: nid,
          phone: phone,
          workplace: workplace,
          employeeCode: `EMP-${1000 + i}`,
          lotteryRank: lotteryRank,
          randomPriorityNumber: randomPriority,
          originalApartmentId: myAptId,
          wantsSwap: status === 'WANTS_SWAP' ? 1 : 0,
          swapStatus: status,
          preferences: [] // Preferences assigned across entire pool in Stage 2
        });
      }

      // Automatically pair up all AGREED_DIRECT users into verified 1-to-1 direct swaps
      const agreedList = db.prepare(`
        SELECT id, original_apartment_id, full_name, national_id, phone, workplace 
        FROM users 
        WHERE swap_status = 'AGREED_DIRECT' 
        ORDER BY id ASC
      `).all();

      const pairCount = Math.floor(agreedList.length / 2);
      const now = new Date().toISOString();

      const insertDirectSwap = db.prepare(`
        INSERT INTO direct_swaps (user1_id, user2_id, apt1_id, apt2_id, created_at, notes)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      const linkUserPartner = db.prepare(`
        UPDATE users 
        SET direct_partner_user_id = ?, direct_swap_notes = ?, wants_swap = 0 
        WHERE id = ?
      `);

      for (let p = 0; p < pairCount; p++) {
        const u1 = agreedList[p * 2];
        const u2 = agreedList[p * 2 + 1];

        linkUserPartner.run(u2.id, `توافق ثنائي مباشر معتمد (كود: DSWAP-${1000 + p + 1})`, u1.id);
        linkUserPartner.run(u1.id, `توافق ثنائي مباشر معتمد (كود: DSWAP-${1000 + p + 1})`, u2.id);

        insertDirectSwap.run(
          u1.id,
          u2.id,
          u1.original_apartment_id,
          u2.original_apartment_id,
          now,
          `توافق ثنائي مباشر معتمد بين الزميلين (${u1.full_name}) و (${u2.full_name})`
        );
      }

      // If odd number, set leftover to KEPT_ORIGINAL
      if (agreedList.length % 2 !== 0) {
        const leftover = agreedList[agreedList.length - 1];
        db.prepare(`UPDATE users SET swap_status = 'KEPT_ORIGINAL', wants_swap = 0 WHERE id = ?`).run(leftover.id);
      }

      // Stage 2: Now that all users exist, assign desires across all available WANTS_SWAP apartments
      const wantsSwapApts = db.prepare(`
        SELECT a.id, a.national_property_id, a.original_owner_id
        FROM apartments a
        JOIN users u ON a.original_owner_id = u.id
        WHERE u.swap_status = 'WANTS_SWAP'
      `).all();

      const wantsSwapUsers = db.prepare(`
        SELECT id, original_apartment_id
        FROM users
        WHERE swap_status = 'WANTS_SWAP'
      `).all();

      const insertPrefStmt = db.prepare(`
        INSERT INTO preferences (user_id, apartment_id, national_property_id, rank)
        VALUES (?, ?, ?, ?)
      `);

      for (const u of wantsSwapUsers) {
        const prefCount = 10 + Math.floor(Math.random() * 11);
        const candidates = wantsSwapApts
          .filter(a => a.id !== u.original_apartment_id)
          .sort(() => 0.5 - Math.random())
          .slice(0, prefCount);

        let rank = 1;
        for (const cand of candidates) {
          insertPrefStmt.run(u.id, cand.id, cand.national_property_id, rank++);
        }
      }

      db.exec("COMMIT;");
    } catch (e) {
      db.exec("ROLLBACK;");
      throw e;
    }

    return { 
      count: targetCount, 
      message: `تم حصر وتوليد ${targetCount} موظفاً بنجاح مع جهات عملهم وشققهم الفائزة ورغباتهم من كراسة الشروط الرسمية (1,100 وحدة)` 
    };
  },

  findUserOrApartment(query) {
    if (!query) return null;
    const q = String(query).trim();
    const qUpper = q.toUpperCase();

    // 1. Search by apartment national_property_id or code
    const apt = db.prepare(`
      SELECT a.*, 
             u.id as user_id, u.full_name, u.national_id, u.phone, u.workplace, 
             u.swap_status, u.wants_swap, u.random_priority_number
      FROM apartments a
      LEFT JOIN users u ON a.original_owner_id = u.id
      WHERE UPPER(a.national_property_id) = ? OR UPPER(a.code) = ?
    `).get(qUpper, qUpper);

    if (apt) {
      return {
        type: 'apartment',
        apartment: {
          id: apt.id,
          code: apt.code,
          district: apt.district,
          neighborhood: apt.neighborhood,
          building: apt.building,
          unit_number: apt.unit_number,
          floor_label: apt.floor_label,
          model: apt.model,
          area: apt.area,
          meter_price: apt.meter_price,
          total_price: apt.total_price,
          national_property_id: apt.national_property_id
        },
        user: apt.user_id ? {
          id: apt.user_id,
          full_name: apt.full_name,
          national_id: apt.national_id,
          phone: apt.phone,
          workplace: apt.workplace,
          swap_status: apt.swap_status,
          wants_swap: apt.wants_swap,
          random_priority_number: apt.random_priority_number
        } : null
      };
    }

    // 2. Search by user national_id, phone, or name
    const user = db.prepare(`
      SELECT u.*, 
             a.id as apt_id, a.code as apt_code, a.district as apt_district, a.neighborhood as apt_neighborhood,
             a.building as apt_building, a.floor as apt_floor, a.floor_label as apt_floor_label,
             a.unit_number as apt_unit, a.area as apt_area, a.model as apt_model,
             a.meter_price as apt_meter_price, a.total_price as apt_total_price,
             a.national_property_id as apt_national_id
      FROM users u
      LEFT JOIN apartments a ON u.original_apartment_id = a.id
      WHERE u.id = ? OR u.national_id = ? OR u.phone = ? OR u.full_name = ?
    `).get(q, q, q, q);

    if (user) {
      return {
        type: 'user',
        user: {
          id: user.id,
          full_name: user.full_name,
          national_id: user.national_id,
          phone: user.phone,
          workplace: user.workplace,
          swap_status: user.swap_status,
          wants_swap: user.wants_swap,
          random_priority_number: user.random_priority_number
        },
        apartment: user.original_apartment_id ? {
          id: user.original_apartment_id,
          code: user.apt_code,
          district: user.apt_district,
          neighborhood: user.apt_neighborhood,
          building: user.apt_building,
          unit_number: user.apt_unit,
          floor_label: user.apt_floor_label,
          model: user.apt_model,
          area: user.apt_area,
          meter_price: user.apt_meter_price,
          total_price: user.apt_total_price,
          national_property_id: user.apt_national_id
        } : null
      };
    }

    return null;
  },

  confirmDirectSwap(q1, q2, notes = '') {
    const res1 = this.findUserOrApartment(q1);
    const res2 = this.findUserOrApartment(q2);

    if (!res1 || !res1.user || !res1.apartment) {
      throw new Error("تعذر العثور على بيانات الطرف الأول أو شقته المسجلة");
    }
    if (!res2 || !res2.user || !res2.apartment) {
      throw new Error("تعذر العثور على بيانات الطرف الثاني أو شقته المسجلة");
    }
    if (res1.user.id === res2.user.id) {
      throw new Error("لا يمكن إجراء تبادل لنفس الموظف مع نفسه!");
    }
    if (res1.apartment.id === res2.apartment.id) {
      throw new Error("الشقتان متطابقتان، لا يمكن التبادل!");
    }

    const now = new Date().toISOString();

    // Mark both users as AGREED_DIRECT, wants_swap = 0, and clear preferences
    db.prepare(`
      UPDATE users SET 
        swap_status = 'AGREED_DIRECT',
        wants_swap = 0,
        direct_partner_user_id = ?,
        direct_swap_notes = ?,
        updated_at = ?
      WHERE id = ?
    `).run(res2.user.id, notes || 'تم التوافق الودي المباشر معتمد من الإدارة', now, res1.user.id);

    db.prepare(`
      UPDATE users SET 
        swap_status = 'AGREED_DIRECT',
        wants_swap = 0,
        direct_partner_user_id = ?,
        direct_swap_notes = ?,
        updated_at = ?
      WHERE id = ?
    `).run(res1.user.id, notes || 'تم التوافق الودي المباشر معتمد من الإدارة', now, res2.user.id);

    // Delete any preferences so they are 100% excluded from one-to-many / TTC
    db.prepare("DELETE FROM preferences WHERE user_id IN (?, ?)").run(res1.user.id, res2.user.id);
    this.removeApartmentFromPreferences(res1.apartment.id);
    this.removeApartmentFromPreferences(res2.apartment.id);
    this.cleanAllUnavailablePreferences();

    // Check if swap already exists in direct_swaps
    const existingActiveSwap = db.prepare(`
      SELECT id FROM direct_swaps 
      WHERE (user1_id = ? AND user2_id = ?) OR (user1_id = ? AND user2_id = ?)
    `).get(res1.user.id, res2.user.id, res2.user.id, res1.user.id);

    if (!existingActiveSwap) {
      db.prepare(`
        INSERT INTO direct_swaps (user1_id, user2_id, apt1_id, apt2_id, created_at, notes)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(res1.user.id, res2.user.id, res1.apartment.id, res2.apartment.id, now, notes || '');
    }

    return {
      success: true,
      party1: this.getUserByNationalId(res1.user.national_id),
      party2: this.getUserByNationalId(res2.user.national_id),
      message: `تم بنجاح اعتماد التوافق الودي بين (${res1.user.full_name}) و (${res2.user.full_name}) وإغلاق الشقتين تماماً من أي قرعة تبادلية!`
    };
  },

  getPendingDirectSwaps() {
    return db.prepare(`
      SELECT u.id, u.full_name, u.national_id, u.phone, u.workplace, 
             u.swap_status, u.direct_partner_nid, u.direct_swap_notes, u.direct_partner_user_id,
             u.registered_at, u.updated_at,
             a.id as apt_id, a.code as apt_code, a.district as apt_district, 
             a.neighborhood as apt_neighborhood, a.building as apt_building, 
             a.unit_number as apt_unit, a.floor_label as apt_floor_label,
             a.national_property_id as apt_nat_id, a.area as apt_area, a.model as apt_model
      FROM users u
      LEFT JOIN apartments a ON u.original_apartment_id = a.id
      WHERE u.swap_status = 'AGREED_DIRECT' AND (u.direct_partner_user_id IS NULL OR u.direct_partner_user_id = '')
      ORDER BY u.id DESC
    `).all();
  },

  getDirectSwaps() {
    return db.prepare(`
      SELECT ds.*,
             u1.full_name as user1_name, u1.national_id as user1_nid, u1.phone as user1_phone, u1.workplace as user1_workplace,
             a1.district as a1_district, a1.neighborhood as a1_nh, a1.building as a1_bld, a1.unit_number as a1_unit, a1.floor_label as a1_floor, a1.area as a1_area, a1.national_property_id as a1_nat_id,
             u2.full_name as user2_name, u2.national_id as user2_nid, u2.phone as user2_phone, u2.workplace as user2_workplace,
             a2.district as a2_district, a2.neighborhood as a2_nh, a2.building as a2_bld, a2.unit_number as a2_unit, a2.floor_label as a2_floor, a2.area as a2_area, a2.national_property_id as a2_nat_id
      FROM direct_swaps ds
      JOIN users u1 ON ds.user1_id = u1.id
      JOIN users u2 ON ds.user2_id = u2.id
      JOIN apartments a1 ON ds.apt1_id = a1.id
      JOIN apartments a2 ON ds.apt2_id = a2.id
      ORDER BY ds.id DESC
    `).all();
  },

  cancelDirectSwap(swapId) {
    const swap = db.prepare("SELECT * FROM direct_swaps WHERE id = ?").get(swapId);
    if (!swap) throw new Error("لم يتم العثور على سجل التوافق الودي المطلوب");

    db.prepare(`
      UPDATE users SET 
        swap_status = 'WANTS_SWAP',
        wants_swap = 1,
        direct_partner_user_id = NULL,
        direct_swap_notes = NULL
      WHERE id IN (?, ?)
    `).run(swap.user1_id, swap.user2_id);

    db.prepare("DELETE FROM direct_swaps WHERE id = ?").run(swapId);
    return { success: true, message: "تم إلغاء التوافق الودي وإعادة فتح الشقتين للتبادل بنجاح" };
  },

  updateSingleUserStatus(query, newStatus) {
    const res = this.findUserOrApartment(query);
    if (!res || !res.user) {
      throw new Error("لم يتم العثور على الموظف أو الشقة المحددة");
    }

    const activeSwap = db.prepare("SELECT * FROM direct_swaps WHERE user1_id = ? OR user2_id = ?").get(res.user.id, res.user.id);
    if (activeSwap && newStatus !== 'AGREED_DIRECT') {
      throw new Error(`عذراً، هذا الموظف مرتبط باتفاق تبادل ثنائي معتمد برقم #${activeSwap.id}. يرجى التوجه لجدول "التبادلات الثنائية المباشرة المعتمدة" بالأعلى والضغط على زر (إلغاء التوافق) أولاً لفك الارتباط بين الزميلين رسمياً.`);
    }

    const wantsSwapNum = newStatus === 'WANTS_SWAP' ? 1 : 0;
    db.prepare(`
      UPDATE users SET 
        swap_status = ?,
        wants_swap = ?,
        updated_at = ?
      WHERE id = ?
    `).run(newStatus, wantsSwapNum, new Date().toISOString(), res.user.id);

    if (newStatus !== 'WANTS_SWAP') {
      db.prepare("DELETE FROM preferences WHERE user_id = ?").run(res.user.id);
      if (res.user.original_apartment_id) {
        this.removeApartmentFromPreferences(res.user.original_apartment_id);
      }
    }

    const labels = {
      'AGREED_DIRECT': 'تم التوافق الودي ولا أرغب في التبديل',
      'WANTS_SWAP': 'أرغب في التبديل وإتاحة شقتي للتواصل المباشر',
      'KEPT_ORIGINAL': 'محتفظ بالشقة الأصلية (لا أرغب في التبديل)'
    };

    return {
      success: true,
      user: this.getUserByNationalId(res.user.national_id),
      message: `تم تحديث حالة الموظف (${res.user.full_name}) إلى: "${labels[newStatus] || newStatus}" بنجاح!`
    };
  },


  parseUserCriteria(user, userApt = null) {
    const desired = (user.swap_desired_notes || '').toLowerCase();
    const undesired = (user.swap_undesired_notes || '').toLowerCase();

    const c = {
      targetDistrict: user.target_district || 'ANY',
      targetFloor: user.target_floor || 'ANY',
      targetArea: user.target_area || 'ANY',
      rejectGround: user.reject_ground === 1,
      rejectLast: user.reject_last === 1,
      rejectDistrict: user.reject_district || 'NONE',
      rejectSmaller: false,
      minArea: null,
      maxArea: null,
      preferBahry: false
    };

    // Parse dealbreakers from text
    if (undesired.includes('أرضي') || undesired.includes('ارضي') || undesired.includes('الارضي') || undesired.includes('الأرضي')) {
      c.rejectGround = true;
    }
    if (undesired.includes('أخير') || undesired.includes('اخير') || undesired.includes('الاخير') || undesired.includes('الأخير')) {
      c.rejectLast = true;
    }
    if (undesired.includes('عمارات عالية') || undesired.includes('عمارة عالية') || undesired.includes('أكثر من 5 أدوار') || undesired.includes('اكثر من 5 ادوار') || undesired.includes('فوق 5 أدوار')) {
      c.rejectTallBuildings = true;
    }
    if (undesired.includes('r5') || undesired.includes('جاردن سيتي') || undesired.includes('جاردينيا') || (undesired.includes('الخامس') && !undesired.includes('الدور الخامس') && !undesired.includes('دور خامس'))) {
      c.rejectDistrict = 'R5';
    } else if (undesired.includes('r3') || (undesired.includes('الثالث') && !undesired.includes('الدور الثالث') && !undesired.includes('دور ثالث'))) {
      c.rejectDistrict = 'R3';
    }

    // Min area from dealbreakers: only numbers >= 50 so we never catch floor numbers
    const minMatch = undesired.match(/أ?قل\s+من\s+(\d+)/);
    if (minMatch) {
      const val = parseInt(minMatch[1], 10);
      if (val >= 50) c.minArea = val;
    }

    if (undesired.includes('أقل من مساحتي') || undesired.includes('اقل من مساحتي')) {
      c.rejectSmaller = true;
    }

    // Parse desired criteria from text if not already set to specific value
    if (c.targetDistrict === 'ANY') {
      const hasR3 = desired.includes('r3') || (desired.includes('الثالث') && !desired.includes('الدور الثالث') && !desired.includes('دور ثالث'));
      const hasR5 = desired.includes('r5') || desired.includes('جاردن سيتي') || desired.includes('جاردينيا') || (desired.includes('الخامس') && !desired.includes('الدور الخامس') && !desired.includes('دور خامس'));
      if (hasR3 && !hasR5) c.targetDistrict = 'R3';
      else if (hasR5 && !hasR3) c.targetDistrict = 'R5';
    }

    if (desired.includes('عمارة 5 أدوار') || desired.includes('عمارات 5 أدوار') || desired.includes('ارتفاع منخفض') || desired.includes('5 أدوار فقط')) {
      c.preferFiveFloors = true;
    }
    if (desired.includes('عمارة 7 أدوار') || desired.includes('عمارات 7 أدوار') || desired.includes('7 أدوار')) {
      c.preferSevenFloors = true;
    }
    if (desired.includes('خامس متكرر') || desired.includes('الخامس متكرر')) {
      c.preferFifthRepeated = true;
    }

    if (c.targetFloor === 'ANY') {
      if (desired.includes('متكرر') || desired.includes('2 - 5') || desired.includes('2- 5') || desired.includes('2 - 4')) {
        c.targetFloor = 'REPEATED';
      } else if (desired.includes('أرضي') || desired.includes('ارضي')) {
        c.targetFloor = 'GROUND';
      } else if (desired.includes('أخير') || desired.includes('اخير')) {
        c.targetFloor = 'LAST';
      }
    }

    if (desired.includes('أكبر من شقتي') || desired.includes('اكبر من شقتي')) {
      c.targetArea = 'LARGER';
      if (userApt && userApt.area) {
        c.minArea = Math.max(c.minArea || 0, userApt.area);
      }
    } else if (desired.includes('متقاربة لمساحتي') || desired.includes('متقاربة')) {
      c.targetArea = 'SIMILAR';
    }

    // Area range from desired notes (e.g. 122-130, ما بين 122 حتى 130, من 122 الى 130, 122 حتى 130)
    const areaRangePatterns = [
      /(?:ما\s*بين|بين)\s*(\d{2,3})\s*(?:و|حتى|إلى|الى|لـ?)\s*(\d{2,3})/i,
      /من\s*(\d{2,3})\s*(?:إلى|الى|حتى|لـ?)\s*(\d{2,3})/i,
      /(\d{2,3})\s*(?:حتى|إلى|الى|لـ?)\s*(\d{2,3})/i,
      /(\d{2,3})\s*[-–—]\s*(\d{2,3})/
    ];

    for (const pat of areaRangePatterns) {
      const rm = desired.match(pat);
      if (rm) {
        const n1 = parseInt(rm[1], 10);
        const n2 = parseInt(rm[2], 10);
        if (n1 >= 50 && n2 >= 50) {
          c.minArea = Math.min(n1, n2);
          c.maxArea = Math.max(n1, n2);
          break;
        }
      }
    }

    // Single limits in desired notes (e.g. "أقل من 140", "أكبر من 130")
    if (!c.maxArea) {
      const maxMatch = desired.match(/(?:أ?قل\s+من|تحت|بحد\s+أقصى)\s+(\d{2,3})/);
      if (maxMatch && parseInt(maxMatch[1], 10) >= 50) {
        c.maxArea = parseInt(maxMatch[1], 10);
      }
    }
    if (!c.minArea) {
      const minDesiredMatch = desired.match(/(?:أ?كبر\s+من|أ?كثر\s+من|فوق|بحد\s+أدنى)\s+(\d{2,3})/);
      if (minDesiredMatch && parseInt(minDesiredMatch[1], 10) >= 50) {
        c.minArea = parseInt(minDesiredMatch[1], 10);
      }
    }

    // In undesired: "أكبر من 140" means reject > 140
    const undesMaxMatch = undesired.match(/(?:أ?كبر\s+من|أ?كثر\s+من|فوق)\s+(\d{2,3})/);
    if (undesMaxMatch && parseInt(undesMaxMatch[1], 10) >= 50) {
      c.maxArea = parseInt(undesMaxMatch[1], 10);
    }

    if (desired.includes('بحري') || desired.includes('فيو')) {
      c.preferBahry = true;
    }

    return c;
  },

  _maxFloorsCache: new Map(),

  getMaxFloorForBuilding(district, building, model) {
    if (model) {
      if (model === 'G3-R') return 9;
      if (['C', 'D', 'B1', 'B1-R', 'B3-R', 'C2-R', 'H1', 'H1-R', 'H3', 'H3-R', 'H5'].includes(model)) return 7;
      return 5;
    }
    const key = `${district}-${building}`;
    if (!this._maxFloorsCache.has(key)) {
      const row = db.prepare('SELECT model FROM apartments WHERE district = ? AND building = ? LIMIT 1').get(district, building);
      const bModel = row ? row.model : '';
      let maxF = 5;
      if (bModel === 'G3-R') maxF = 9;
      else if (['C', 'D', 'B1', 'B1-R', 'B3-R', 'C2-R', 'H1', 'H1-R', 'H3', 'H3-R', 'H5'].includes(bModel)) maxF = 7;
      this._maxFloorsCache.set(key, maxF);
    }
    return this._maxFloorsCache.get(key);
  },

  getApartmentFloorCategory(apt) {
    if (!apt) return { isGround: false, isLast: false, isRepeated: false, maxFloor: 5 };
    const maxFloor = apt.building_max_floor || this.getMaxFloorForBuilding(apt.district, apt.building, apt.model);
    const floor = Number(apt.floor);
    const isGround = (floor === 0 || floor === -1);
    const isLast = (floor === maxFloor && maxFloor > 0);
    const isRepeated = (floor > 0 && floor < maxFloor);
    return { isGround, isLast, isRepeated, maxFloor };
  },

  evaluateApartmentFit(userCriteria, userApt, candidateApt) {
    const reasons = [];
    const dealbreakers = [];

    // Reject smaller than my apartment dealbreaker
    if (userCriteria.rejectSmaller && userApt && candidateApt.area < userApt.area) {
      dealbreakers.push(`مساحة أقل من مساحة شقتك (${userApt.area}م²)`);
    }

    // If user explicitly requests "مساحة أكبر من شقتي", reject any candidate smaller than user apartment
    if (userCriteria.targetArea === 'LARGER' && userApt && candidateApt.area < userApt.area) {
      dealbreakers.push(`مساحة أقل من مساحة شقتك الحالية (${candidateApt.area}م² مقابل ${userApt.area}م²)`);
    }

    const candFloor = this.getApartmentFloorCategory(candidateApt);

    // Strict dealbreakers
    if (userCriteria.rejectTallBuildings && (candidateApt.building_max_floor || candFloor.maxFloor) > 5) {
      dealbreakers.push(`عمارة أكثر من 5 أدوار (${candidateApt.building_max_floor || candFloor.maxFloor} أدوار)`);
    }
    if (userCriteria.preferFifthRepeated && candidateApt.floor === 5 && candFloor.isLast) {
      dealbreakers.push('الدور الخامس أخير (المطلوب خامس متكرر)');
    }
    if (userCriteria.rejectGround && candFloor.isGround) {
      dealbreakers.push('دور أرضي مرفوض');
    }
    if (userCriteria.rejectLast && candFloor.isLast) {
      dealbreakers.push('دور أخير مرفوض');
    }
    if (userCriteria.rejectDistrict && userCriteria.rejectDistrict !== 'NONE' && candidateApt.district === userCriteria.rejectDistrict) {
      dealbreakers.push(`حي ${candidateApt.district} مرفوض`);
    }
    if (userCriteria.minArea && candidateApt.area < (userCriteria.minArea - 1)) {
      dealbreakers.push(`مساحة أقل من المطلوب (${userCriteria.minArea}م²)`);
    }
    if (userCriteria.maxArea && candidateApt.area > (userCriteria.maxArea + 1)) {
      dealbreakers.push(`مساحة أكبر من المطلوب (${userCriteria.maxArea}م²)`);
    }

    if (dealbreakers.length > 0) {
      return { score: 0, dealbreakers, reasons: [] };
    }

    let score = 50;

    // District matching
    if (userCriteria.targetDistrict !== 'ANY') {
      if (candidateApt.district === userCriteria.targetDistrict) {
        score += 25;
        reasons.push(`الحي المطلوب (${candidateApt.district})`);
      } else {
        score -= 30;
      }
    } else {
      score += 15;
    }

    // Height and floor preferences scoring
    if (userCriteria.preferFifthRepeated && candidateApt.floor === 5 && candFloor.isRepeated) {
      score += 25;
      reasons.push('الدور الخامس متكرر وليس أخير كما طلبت');
    }
    if (userCriteria.preferFiveFloors && (candidateApt.building_max_floor || candFloor.maxFloor) === 5) {
      score += 15;
      reasons.push('عمارة 5 أدوار (ارتفاع منخفض)');
    } else if (userCriteria.preferSevenFloors && (candidateApt.building_max_floor || candFloor.maxFloor) === 7) {
      score += 15;
      reasons.push('عمارة 7 أدوار');
    }

    // Floor matching (dynamic according to building floors)
    if (userCriteria.targetFloor === 'REPEATED') {
      if (candFloor.isRepeated) {
        score += 20;
        reasons.push('دور متكرر مرغوب');
      } else {
        score -= 20;
      }
    } else if (userCriteria.targetFloor === 'GROUND') {
      if (candFloor.isGround) {
        score += 20;
        reasons.push('دور أرضي مرغوب');
      } else {
        score -= 20;
      }
    } else if (userCriteria.targetFloor === 'LAST') {
      if (candFloor.isLast) {
        score += 20;
        reasons.push('دور أخير مرغوب');
      } else {
        score -= 20;
      }
    } else {
      score += 10;
    }

    // Area matching
    if (userCriteria.targetArea === 'LARGER') {
      if (candidateApt.area > userApt.area + 5) {
        score += 15;
        reasons.push(`مساحة أكبر (${candidateApt.area}م² مقابل ${userApt.area}م²)`);
      }
    } else if (userCriteria.targetArea === 'SIMILAR') {
      if (Math.abs(candidateApt.area - userApt.area) <= 12) {
        score += 15;
        reasons.push(`مساحة متقاربة (${candidateApt.area}م²)`);
      }
    } else if (userCriteria.targetArea === 'SMALLER') {
      if (candidateApt.area < userApt.area - 5) {
        score += 15;
        reasons.push(`مساحة أصغر (${candidateApt.area}م²)`);
      }
    } else {
      score += 10;
    }

    return { score: Math.min(100, Math.max(0, score)), dealbreakers: [], reasons };
  },

  getPartnerMismatchExplanation(candCriteria, candApt, myApt, fitCand) {
    const points = [];

    // 1. Check area limits
    if (candCriteria.minArea && myApt.area < (candCriteria.minArea - 1)) {
      points.push(`مساحة شقتك (${myApt.area}م²) أقل من الحد الأدنى الذي يطلبه الزميل (${candCriteria.minArea}م²)`);
    } else if (candCriteria.maxArea && myApt.area > (candCriteria.maxArea + 1)) {
      points.push(`مساحة شقتك (${myApt.area}م²) أكبر من الحد الأقصى الذي يطلبه الزميل (${candCriteria.maxArea}م²)`);
    } else if ((candCriteria.targetArea === 'LARGER' || candCriteria.rejectSmaller) && myApt.area < candApt.area) {
      points.push(`الزميل يطلب شقة مساحتها أكبر من شقته الحالية (${candApt.area}م²)، بينما شقتك مساحتها (${myApt.area}م²)`);
    } else if (candCriteria.targetArea === 'SMALLER' && myApt.area > candApt.area) {
      points.push(`الزميل يطلب شقة مساحتها أصغر من شقته الحالية (${candApt.area}م²)، بينما شقتك مساحتها (${myApt.area}م²)`);
    }

    // 2. Check district
    if (candCriteria.targetDistrict !== 'ANY' && myApt.district !== candCriteria.targetDistrict) {
      const targetName = candCriteria.targetDistrict === 'R3' ? 'الثالث R3' : 'جاردن سيتي R5';
      const myName = myApt.district === 'R3' ? 'الثالث R3' : 'جاردن سيتي R5';
      points.push(`الزميل يرغب في شقة بالحي (${targetName})، بينما شقتك في حي (${myName})`);
    }
    if (candCriteria.rejectDistrict && candCriteria.rejectDistrict !== 'NONE' && myApt.district === candCriteria.rejectDistrict) {
      const myName = myApt.district === 'R3' ? 'الثالث R3' : 'جاردن سيتي R5';
      points.push(`الزميل يرفض الانتقال إلى حي (${myName})`);
    }

    // 3. Check floor (dynamic according to building floors)
    const myFloor = this.getApartmentFloorCategory(myApt);

    if (candCriteria.rejectGround && myFloor.isGround) {
      points.push('الزميل يرفض الدور الأرضي');
    }
    if (candCriteria.rejectLast && myFloor.isLast) {
      points.push('الزميل يرفض الدور الأخير');
    }
    if (candCriteria.targetFloor === 'REPEATED' && !myFloor.isRepeated) {
      points.push(`الزميل يفضل دوراً متكرراً، بينما شقتك (${myApt.floor_label})`);
    } else if (candCriteria.targetFloor === 'GROUND' && !myFloor.isGround) {
      points.push(`الزميل يرغب في دور أرضي، بينما شقتك (${myApt.floor_label})`);
    } else if (candCriteria.targetFloor === 'LAST' && !myFloor.isLast) {
      points.push(`الزميل يرغب في دور أخير، بينما شقتك (${myApt.floor_label})`);
    }

    if (points.length === 0) {
      points.push('الزميل لديه تفضيلات إضافية لم تُطابق شقتك بالكامل');
    }

    return {
      reasons: points,
      advice: 'ولكن لا مانع من تجربة التواصل مع الزميل والتفاوض الودي معه، فربما يغير رأيه أو تناسبه شقتك!'
    };
  },

  getSmartRecommendations(query, overrides = {}) {
    let user = this.getUserByNationalId(query);
    if (!user) {
      const byId = db.prepare('SELECT national_id FROM users WHERE id = ?').get(Number(query));
      if (byId) user = this.getUserByNationalId(byId.national_id);
    }
    if (!user || !user.original_apartment_id) {
      return { success: false, message: "بيانات الموظف أو الشقة الأصلية غير متوفرة" };
    }

    if (overrides && typeof overrides === 'object') {
      user = { ...user, ...overrides };
    }

    const myApt = this.getApartmentById(user.original_apartment_id);
    if (!myApt) {
      return { success: false, message: "بيانات الشقة الأصلية غير مسجلة" };
    }

    const myCriteria = this.parseUserCriteria(user, myApt);

    const rawCandidates = db.prepare(`
      SELECT u.id, u.full_name, u.national_id, u.phone, u.workplace, u.swap_desired_notes, u.swap_undesired_notes,
             u.target_district, u.target_floor, u.target_area, u.reject_ground, u.reject_last, u.reject_district, u.registered_at as cand_registered_at,
             a.id as apt_id, a.code as apt_code, a.district as apt_district, a.neighborhood as apt_neighborhood,
             a.building as apt_building, a.unit_number as apt_unit, a.floor as apt_floor, a.floor_label as apt_floor_label,
             a.model as apt_model, a.area as apt_area, a.meter_price as apt_meter_price, a.total_price as apt_total_price,
             a.national_property_id as apt_national_id
      FROM users u
      JOIN apartments a ON u.original_apartment_id = a.id
      WHERE u.swap_status = 'WANTS_SWAP' 
        AND u.id != ? 
        AND u.direct_partner_user_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM direct_swaps ds WHERE ds.user1_id = u.id OR ds.user2_id = u.id)
    `).all(user.id);

    const recommendations = [];

    for (const cand of rawCandidates) {
      const candApt = {
        id: cand.apt_id,
        code: cand.apt_code,
        district: cand.apt_district,
        neighborhood: cand.apt_neighborhood,
        building: cand.apt_building,
        unit_number: cand.apt_unit,
        floor: cand.apt_floor,
        floor_label: cand.apt_floor_label,
        model: cand.apt_model,
        area: cand.apt_area,
        meter_price: cand.apt_meter_price,
        total_price: cand.apt_total_price,
        national_property_id: cand.apt_national_id,
        building_max_floor: this.getMaxFloorForBuilding(cand.apt_district, cand.apt_building, cand.apt_model)
      };

      const candCriteria = this.parseUserCriteria(cand, candApt);

      // Fit 1: How candApt fits ME
      const fitMe = this.evaluateApartmentFit(myCriteria, myApt, candApt);
      if (fitMe.score < 55) continue;

      // Fit 2: How myApt fits CAND
      const fitCand = this.evaluateApartmentFit(candCriteria, candApt, myApt);

      const isMutual = (fitMe.score >= 65 && fitCand.score >= 65);
      const overallScore = isMutual ? Math.round((fitMe.score + fitCand.score) / 2) : fitMe.score;

      let mismatchReasons = [];
      let mismatchAdvice = "";
      if (!isMutual) {
        const mismatch = this.getPartnerMismatchExplanation(candCriteria, candApt, myApt, fitCand);
        mismatchReasons = mismatch.reasons;
        mismatchAdvice = mismatch.advice;
      }

      const cleanPhone = (cand.phone || '').replace(/\D/g, '').replace(/^0/, '');
      const whatsappMsg = isMutual
        ? `السلام عليكم أ/ ${cand.full_name}، اطلعت على شقتك المعروضة بالمنصة (${candApt.district} مجاورة ${candApt.neighborhood} عمارة ${candApt.building} شقة ${candApt.unit_number})، وأنا شقتي (${myApt.district} مجاورة ${myApt.neighborhood} عمارة ${myApt.building} شقة ${myApt.unit_number} - ${myApt.floor_label} مساحة ${myApt.area}م²) تطابق رغباتك تماماً كـ (توافق مزدوج). هل يناسبك التنسيق للتبادل الودي المباشر 1-to-1؟`
        : `السلام عليكم أ/ ${cand.full_name}، اطلعت على شقتك المعروضة بالمنصة (${candApt.district} مجاورة ${candApt.neighborhood} عمارة ${candApt.building} شقة ${candApt.unit_number}) وتناسب رغبتي تماماً. أعرض عليك شقتي الحالية (${myApt.district} مجاورة ${myApt.neighborhood} عمارة ${myApt.building} شقة ${myApt.unit_number} - ${myApt.floor_label} مساحة ${myApt.area}م²) للتفاوض الودي وإمكانية التنسيق للتبادل إذا ناسبك الأمر.`;

      let isNewMatch = false;
      let registeredAgo = '';
      if (cand.cand_registered_at) {
        const candTime = new Date(cand.cand_registered_at).getTime();
        const diffHours = (Date.now() - candTime) / (1000 * 60 * 60);
        if (diffHours <= 72) {
          isNewMatch = true;
          if (diffHours < 1) registeredAgo = 'منذ قليل';
          else if (diffHours < 24) registeredAgo = `منذ ${Math.round(diffHours)} س`;
          else registeredAgo = `منذ ${Math.round(diffHours / 24)} يوم`;
        }
      }

      recommendations.push({
        candidateId: cand.id,
        candidateName: cand.full_name,
        candidateNid: cand.national_id,
        candidatePhone: cand.phone,
        candidateWorkplace: cand.workplace || '',
        candidateDesiredNotes: cand.swap_desired_notes || '',
        candidateUndesiredNotes: cand.swap_undesired_notes || '',
        candidateRegisteredAt: cand.cand_registered_at || '',
        isNewMatch: isNewMatch,
        registeredAgo: registeredAgo,
        whatsappUrl: `https://wa.me/20${cleanPhone}?text=${encodeURIComponent(whatsappMsg)}`,
        apartment: candApt,
        isMutualMatch: isMutual,
        matchScore: overallScore,
        scoreForMe: fitMe.score,
        scoreForPartner: fitCand.score,
        reasonsForMe: fitMe.reasons,
        reasonsForPartner: fitCand.reasons,
        mismatchReasons: mismatchReasons,
        mismatchAdvice: mismatchAdvice,
        badgeText: isMutual ? `🤝 توافق مزدوج (${overallScore}%)` : `⭐ شقة مرشحة (${overallScore}%)`
      });
    }

    recommendations.sort((a, b) => {
      if (a.isMutualMatch && !b.isMutualMatch) return -1;
      if (!a.isMutualMatch && b.isMutualMatch) return 1;
      return b.matchScore - a.matchScore;
    });

    const mutualCount = recommendations.filter(r => r.isMutualMatch).length;
    const newMatchesCount = recommendations.filter(r => r.isNewMatch).length;

    return {
      success: true,
      user: {
        id: user.id,
        name: user.full_name,
        nid: user.national_id,
        myApt: {
          id: myApt.id,
          district: myApt.district,
          neighborhood: myApt.neighborhood,
          building: myApt.building,
          unit_number: myApt.unit_number,
          floor_label: myApt.floor_label,
          floor: myApt.floor,
          area: myApt.area,
          code: myApt.code,
          national_property_id: myApt.national_property_id
        },
        criteria: myCriteria
      },
      totalRecommendations: recommendations.length,
      mutualCount,
      newMatchesCount,
      recommendations: recommendations.slice(0, 20)
    };
  },

  deleteUser(userId) {
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    if (!user) {
      throw new Error("الموظف غير موجود");
    }

    // 1. Release original apartment
    if (user.original_apartment_id) {
      db.prepare("UPDATE apartments SET original_owner_id = NULL WHERE id = ?").run(user.original_apartment_id);
    }
    db.prepare("UPDATE apartments SET original_owner_id = NULL WHERE original_owner_id = ?").run(user.id);

    // 2. Delete user's preferences
    db.prepare("DELETE FROM preferences WHERE user_id = ?").run(user.id);

    // 3. Delete user's swap results
    db.prepare("DELETE FROM swap_results WHERE user_id = ?").run(user.id);

    // 4. Handle direct swaps involving this user
    const dswaps = db.prepare("SELECT * FROM direct_swaps WHERE user1_id = ? OR user2_id = ?").all(user.id, user.id);
    for (const ds of dswaps) {
      const partnerId = ds.user1_id === user.id ? ds.user2_id : ds.user1_id;
      db.prepare("DELETE FROM direct_swaps WHERE id = ?").run(ds.id);
      db.prepare("UPDATE users SET swap_status = 'WANTS_SWAP' WHERE id = ?").run(partnerId);
    }

    // 5. Delete from users table
    db.prepare("DELETE FROM users WHERE id = ?").run(user.id);

    return {
      success: true,
      message: `تم حذف الموظف (${user.full_name}) وتحرير شقته الأصلية بالكامل بنجاح`
    };
  },

  updateAdminUser(userId, data) {
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    if (!user) {
      throw new Error("الموظف غير موجود");
    }

    if (!data.full_name || !data.full_name.trim()) {
      throw new Error("يرجى إدخال اسم الموظف");
    }
    if (!data.national_id || data.national_id.trim().length !== 14) {
      throw new Error("الرقم القومي يجب أن يتكون من 14 رقماً");
    }
    if (!data.phone || !data.phone.trim()) {
      throw new Error("يرجى إدخال رقم الهاتف");
    }

    const trimmedNid = data.national_id.trim();
    const existingNidUser = db.prepare("SELECT id, full_name FROM users WHERE national_id = ? AND id != ?").get(trimmedNid, userId);
    if (existingNidUser) {
      throw new Error(`الرقم القومي (${trimmedNid}) مسجل بالفعل لموظف آخر (${existingNidUser.full_name})`);
    }

    let birthDate = user.birth_date;
    if (trimmedNid !== user.national_id) {
      birthDate = dbOps.extractBirthDateFromNID(trimmedNid);
    }

    let newAptId = user.original_apartment_id;
    if (data.original_apartment_id && Number(data.original_apartment_id) !== Number(user.original_apartment_id)) {
      const targetAptId = Number(data.original_apartment_id);
      const targetApt = db.prepare("SELECT * FROM apartments WHERE id = ?").get(targetAptId);
      if (!targetApt) {
        throw new Error("الشقة المختارة غير موجودة بكراسة الشروط");
      }
      if (targetApt.original_owner_id && targetApt.original_owner_id !== userId) {
        const otherOwner = db.prepare("SELECT full_name FROM users WHERE id = ?").get(targetApt.original_owner_id);
        throw new Error(`هذه الشقة مسجلة بالفعل باسم موظف آخر (${otherOwner ? otherOwner.full_name : targetApt.original_owner_id})`);
      }

      // Release old apartment
      if (user.original_apartment_id) {
        db.prepare("UPDATE apartments SET original_owner_id = NULL WHERE id = ?").run(user.original_apartment_id);
      }
      // Assign new apartment
      db.prepare("UPDATE apartments SET original_owner_id = ? WHERE id = ?").run(userId, targetAptId);
      newAptId = targetAptId;
    }

    db.prepare(`
      UPDATE users
      SET full_name = ?,
          national_id = ?,
          phone = ?,
          workplace = ?,
          swap_status = ?,
          original_apartment_id = ?,
          birth_date = ?,
          swap_desired_notes = ?,
          swap_undesired_notes = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      data.full_name.trim(),
      trimmedNid,
      data.phone.trim(),
      (data.workplace || '').trim(),
      data.swap_status || user.swap_status,
      newAptId,
      birthDate,
      (data.swap_desired_notes || '').trim(),
      (data.swap_undesired_notes || '').trim(),
      userId
    );

    return {
      success: true,
      message: `تم تحديث بيانات الموظف (${data.full_name.trim()}) بنجاح`
    };
  },

  getAdvancedAnalytics() {
    // 1. Registered apartments by District
    const registeredByDistrict = db.prepare(`
      SELECT a.district, COUNT(*) as count
      FROM users u
      JOIN apartments a ON u.original_apartment_id = a.id
      GROUP BY a.district
      ORDER BY count DESC
    `).all();

    // 2. Preferences by District
    const preferencesByDistrict = db.prepare(`
      SELECT a.district, COUNT(p.id) as count,
             SUM(CASE WHEN p.rank = 1 THEN 1 ELSE 0 END) as rank1_count
      FROM preferences p
      JOIN apartments a ON p.apartment_id = a.id
      GROUP BY a.district
      ORDER BY count DESC
    `).all();

    // 3. Registered by Neighborhood
    const registeredByNeighborhood = db.prepare(`
      SELECT a.district, a.neighborhood, COUNT(*) as count
      FROM users u
      JOIN apartments a ON u.original_apartment_id = a.id
      GROUP BY a.district, a.neighborhood
      ORDER BY count DESC
    `).all();

    // 4. Preferences by Neighborhood
    const preferencesByNeighborhood = db.prepare(`
      SELECT a.district, a.neighborhood, COUNT(p.id) as count,
             SUM(CASE WHEN p.rank = 1 THEN 1 ELSE 0 END) as rank1_count
      FROM preferences p
      JOIN apartments a ON p.apartment_id = a.id
      GROUP BY a.district, a.neighborhood
      ORDER BY count DESC
    `).all();

    // 5. Registered by Floor Category
    const users = this.getAllUsers();
    const registeredFloors = { ground: 0, repeated: 0, last: 0 };
    users.forEach(u => {
      if (u.original_apartment_id) {
        const apt = this.getApartmentById(u.original_apartment_id);
        if (apt) {
          const cat = this.getApartmentFloorCategory(apt);
          if (cat.isGround) registeredFloors.ground++;
          else if (cat.isLast) registeredFloors.last++;
          else registeredFloors.repeated++;
        }
      }
    });

    // 6. Preferences by Floor Category
    const prefRows = db.prepare('SELECT apartment_id FROM preferences').all();
    const preferencesFloors = { ground: 0, repeated: 0, last: 0 };
    prefRows.forEach(p => {
      const apt = this.getApartmentById(p.apartment_id);
      if (apt) {
        const cat = this.getApartmentFloorCategory(apt);
        if (cat.isGround) preferencesFloors.ground++;
        else if (cat.isLast) preferencesFloors.last++;
        else preferencesFloors.repeated++;
      }
    });

    // 7. Registered by Area Bracket
    const registeredByArea = db.prepare(`
      SELECT 
        CASE 
          WHEN a.area < 115 THEN 'أقل من 115 م²'
          WHEN a.area BETWEEN 115 AND 135 THEN '115 - 135 م²'
          WHEN a.area BETWEEN 135.01 AND 155 THEN '136 - 155 م²'
          ELSE 'أكثر من 155 م²'
        END as bracket,
        COUNT(*) as count
      FROM users u
      JOIN apartments a ON u.original_apartment_id = a.id
      GROUP BY bracket
      ORDER BY count DESC
    `).all();

    // 8. Preferences by Area Bracket
    const preferencesByArea = db.prepare(`
      SELECT 
        CASE 
          WHEN a.area < 115 THEN 'أقل من 115 م²'
          WHEN a.area BETWEEN 115 AND 135 THEN '115 - 135 م²'
          WHEN a.area BETWEEN 135.01 AND 155 THEN '136 - 155 م²'
          ELSE 'أكثر من 155 م²'
        END as bracket,
        COUNT(p.id) as count,
        SUM(CASE WHEN p.rank = 1 THEN 1 ELSE 0 END) as rank1_count
      FROM preferences p
      JOIN apartments a ON p.apartment_id = a.id
      GROUP BY bracket
      ORDER BY count DESC
    `).all();

    // 9. Top Buildings Registered
    const topBuildingsRegistered = db.prepare(`
      SELECT a.district, a.building, COUNT(*) as count
      FROM users u
      JOIN apartments a ON u.original_apartment_id = a.id
      GROUP BY a.district, a.building
      ORDER BY count DESC
      LIMIT 12
    `).all();

    // 10. Top Buildings in Preferences
    const topBuildingsPreferences = db.prepare(`
      SELECT a.district, a.building, COUNT(p.id) as count,
             SUM(CASE WHEN p.rank = 1 THEN 1 ELSE 0 END) as rank1_count
      FROM preferences p
      JOIN apartments a ON p.apartment_id = a.id
      GROUP BY a.district, a.building
      ORDER BY count DESC
      LIMIT 12
    `).all();

    // 11. Top Most Wanted Individual Apartments
    const topWantedApartments = db.prepare(`
      SELECT a.id, a.code, a.district, a.neighborhood, a.building, a.floor_label,
             a.unit_number, a.model, a.area, a.meter_price, a.national_property_id,
             COUNT(p.id) as request_count,
             SUM(CASE WHEN p.rank = 1 THEN 1 ELSE 0 END) as rank1_count
      FROM apartments a
      JOIN preferences p ON a.id = p.apartment_id
      GROUP BY a.id
      ORDER BY request_count DESC, rank1_count DESC
      LIMIT 10
    `).all();

    return {
      registeredByDistrict,
      preferencesByDistrict,
      registeredByNeighborhood,
      preferencesByNeighborhood,
      registeredFloors,
      preferencesFloors,
      registeredByArea,
      preferencesByArea,
      topBuildingsRegistered,
      topBuildingsPreferences,
      topWantedApartments
    };
  },

};

module.exports = dbOps;
