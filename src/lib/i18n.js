import { scheduleLangSync } from './preferences.js';

const LANG_KEY = 'rv_lang';

export const SUPPORTED_LANGS = ['en', 'he'];
export const RTL_LANGS = ['he'];

export const LANG_LABELS = {
  en: 'English',
  he: 'עברית',
};

const DICT = {
  en: {
    // Login
    'login.title': 'ReceiptVault Pro',
    'login.subtitle': 'Scan, organize, and store your receipts securely',
    'login.signin': 'Sign in with Google',
    'login.loading': 'Loading...',
    'login.footer': 'Your receipts are stored in your personal Google Drive',
    'login.privacy': 'Privacy Policy',
    'login.terms': 'Terms of Service',
    'login.legal_join': ' and ',

    // Loading
    'app.loading': 'Loading ReceiptVault Pro...',

    // Home
    'home.welcome': 'Welcome back,',
    'home.add_receipt': 'Add Receipt',
    'home.add_receipt_sub': 'Scan or upload a new receipt',
    'home.latest': 'Latest Receipts',
    'home.view_all': 'View All',
    'home.empty': 'No receipts yet. Tap Add Receipt to get started!',
    'home.loading': 'Loading...',

    // PWA install banner
    'install.title': 'Install ReceiptVault',
    'install.sub': 'Add to your home screen for a faster, app-like experience.',
    'install.cta': 'Install',
    'install.dismiss': 'Dismiss',
    'install.ios_title': 'Add to Home Screen',
    'install.ios_step_1': 'Tap the Share button in Safari.',
    'install.ios_step_2': 'Scroll down and tap "Add to Home Screen".',
    'install.ios_step_3': 'Tap "Add" to confirm.',

    // Nav
    'nav.home': 'Home',
    'nav.receipts': 'Receipts',
    'nav.settings': 'Settings',
    'nav.admin': 'Admin',

    // Receipt detail / edit modal
    'modal.edit_receipt': 'Edit Receipt',
    'modal.merchant': 'Merchant Name',
    'modal.merchant_placeholder': 'Store name',
    'modal.datetime': 'Date & Time',
    'modal.amount': 'Total Amount',
    'modal.amount_required': 'Amount is required.',
    'modal.currency': 'Currency',
    'modal.group': 'Group / Project',
    'modal.status': 'Status',

    // Receipt status
    'status.unsubmitted': 'Unsubmitted',
    'status.submitted': 'Submitted',
    'status.refunded': 'Refunded',
    'status.rejected': 'Rejected',
    'modal.cancel': 'Cancel',
    'modal.save_changes': 'Save Changes',
    'modal.saving': 'Saving...',
    'modal.tap_expand': 'Tap to expand',
    'modal.download_image': 'Download Image',
    'modal.edit': 'Edit',
    'modal.delete_title': 'Delete receipt?',
    'modal.delete_msg': 'This will permanently delete the receipt from {merchant}.',
    'modal.delete_msg_generic': 'this entry',

    // Scanner
    'scanner.back': 'Back',
    'scanner.title': 'Scan Receipt',
    'scanner.gallery': 'From Gallery',
    'scanner.take_photo': 'Take Photo',
    'scanner.gallery_or_pdf': 'From Gallery / PDF',
    'scanner.launch_title': 'New receipt',
    'scanner.launch_sub': 'Use your camera or pick an existing photo or PDF. We\'ll detect the edges automatically.',
    'scanner.rendering_pdf': 'Rendering PDF…',
    'scanner.pdf_multipage_notice': 'PDF has {n} pages — only the first was imported.',
    'scanner.retake': 'Retake',
    'scanner.preview': 'Preview',
    'scanner.use_photo': 'Use Photo',
    'scanner.filter': 'Document Scan Filter',
    'scanner.straightening': 'Straightening receipt...',
    'scanner.saving': 'Saving...',
    'scanner.new_receipt': 'New Receipt',
    'scanner.save_receipt': 'Save Receipt',
    'scanner.hold_steady': 'Hold steady — receipt detected',
    'scanner.searching': 'Searching for receipt...',
    'scanner.blur_warning': 'Image looks blurry — hold steady or improve lighting',
    'scanner.blur_warning_after': 'This photo looks blurry. Consider retaking it.',
    'scanner.mode_straighten': 'Straighten',
    'scanner.mode_crop': 'Crop',

    // Pin editor
    'pin.cancel': 'Cancel',
    'pin.confirm': 'Confirm',
    'pin.adjust': 'Adjust Corners',
    'pin.hint': 'Drag the blue pins to the receipt corners',
    'pin.detecting': 'Detecting document edges...',
    'pin.loading_image': 'Loading image...',

    // Crop editor
    'crop.adjust': 'Crop Image',
    'crop.hint': 'Drag the rectangle edges or corners to crop',

    // Settings
    'settings.title': 'Settings',
    'settings.subtitle': 'Manage your preferences',
    'settings.dashboard': 'Dashboard',
    'settings.latest_count': 'Latest receipts to show',
    'settings.capture': 'Capture',
    'settings.camera_mode': 'Camera',
    'settings.camera_native': 'Native (best quality)',
    'settings.camera_live': 'Live Preview (lower resolution)',
    'settings.camera_hint': 'Native opens your phone\'s camera app for full-resolution photos. Live Preview keeps an in-app viewfinder with edge & blur overlays but captures at lower resolution.',
    'settings.my_groups': 'My Groups',
    'settings.new_group_placeholder': 'New group name...',
    'settings.add': 'Add',
    'settings.count_short': '#',
    'settings.logout': 'Log out',
    'settings.language': 'Language',
    'settings.lang_device': 'Device default',
    'settings.lang_en': 'English',
    'settings.lang_he': 'עברית (Hebrew)',
    'settings.appearance': 'Appearance',
    'settings.group_delete_title': 'Delete "{name}"?',
    'settings.group_delete_with_count': 'This group has {count} receipt(s). They\'ll keep the "{name}" label, but the group will be removed from your list.',
    'settings.group_delete_empty': 'This group will be removed from your list.',
    'settings.delete': 'Delete',

    // Receipt list (history)
    'history.title': 'Receipts',
    'history.select': 'Select',
    'history.done': 'Done',
    'history.filter': 'Filter',
    'history.sort.newest': 'Newest First',
    'history.sort.oldest': 'Oldest First',
    'history.sort.amount_desc': 'Highest Amount',
    'history.sort.amount_asc': 'Lowest Amount',
    'history.count_one': '{n} receipt',
    'history.count_many': '{n} receipts',
    'history.filters': 'Filters',
    'history.date_from': 'Date From',
    'history.date_to': 'Date To',
    'history.group': 'Group',
    'history.all_groups': 'All Groups',
    'history.min_amount': 'Min Amount',
    'history.max_amount': 'Max Amount',
    'history.status': 'Status',
    'history.set_status': 'Set status…',
    'history.applying': 'Applying…',
    'history.tab_receipts': 'Receipts',
    'history.tab_insights': 'Expense Insights',
    'history.export': 'Export',
    'history.exporting': 'Exporting…',
    'history.select_all': 'Select All',
    'history.empty_filter': 'No receipts match your filters',
    'history.bulk_delete_title_one': 'Delete {n} receipt?',
    'history.bulk_delete_title_many': 'Delete {n} receipts?',
    'history.bulk_delete_msg': 'This cannot be undone.',

    // Insights
    'insights.total_spent': 'Total spent',
    'insights.receipts': 'Receipts',
    'insights.avg': 'Avg / receipt',
    'insights.mixed': 'Mixed currencies detected — totals shown in {code}. Filter by group or date for a single-currency view.',
    'insights.by_month': 'By month',
    'insights.by_group': 'By group',
    'insights.no_dated': 'No dated receipts',
    'insights.empty': 'No receipts to analyse yet',
    'insights.range_3m': '3M',
    'insights.range_6m': '6M',
    'insights.range_12m': '12M',
    'insights.range_all': 'All',

    // Admin
    'admin.title': 'Admin Dashboard',
    'admin.subtitle': 'Manage users',
    'admin.tab_active': 'Active',
    'admin.tab_banned': 'Banned',
    'admin.loading': 'Loading users...',
    'admin.no_active': 'No active users',
    'admin.no_banned': 'No banned users',
    'admin.badge': 'Admin',
    'admin.ban': 'Ban',
    'admin.unban': 'Unban',

    // Banned screen
    'banned.title': 'Account Suspended',
    'banned.msg': 'Your access to ReceiptVault Pro has been suspended by an administrator.',
    'banned.contact': 'If you believe this is a mistake, please contact the administrator.',

    // Confirm dialog
    'confirm.working': 'Working…',
    'confirm.cancel': 'Cancel',
    'confirm.confirm': 'Confirm',
  },
  he: {
    // Login
    'login.title': 'ReceiptVault Pro',
    'login.subtitle': 'סרקו, ארגנו ושמרו את הקבלות שלכם בצורה מאובטחת',
    'login.signin': 'התחברות עם Google',
    'login.loading': 'טוען...',
    'login.footer': 'הקבלות שלך נשמרות ב-Google Drive האישי שלך',
    'login.privacy': 'מדיניות פרטיות',
    'login.terms': 'תנאי שימוש',
    'login.legal_join': ' ו',

    // Loading
    'app.loading': 'טוען את ReceiptVault Pro...',

    // Home
    'home.welcome': 'שלום שוב,',
    'home.add_receipt': 'הוסף קבלה',
    'home.add_receipt_sub': 'סרוק או העלה קבלה חדשה',
    'home.latest': 'קבלות אחרונות',
    'home.view_all': 'הצג הכל',
    'home.empty': 'אין קבלות עדיין. הקש על "הוסף קבלה" כדי להתחיל!',

    // PWA install banner
    'install.title': 'התקן את ReceiptVault',
    'install.sub': 'הוסף למסך הבית לחוויה מהירה כמו אפליקציה.',
    'install.cta': 'התקנה',
    'install.dismiss': 'סגור',
    'install.ios_title': 'הוספה למסך הבית',
    'install.ios_step_1': 'הקש על כפתור השיתוף ב-Safari.',
    'install.ios_step_2': 'גלול מטה והקש על "הוסף למסך הבית".',
    'install.ios_step_3': 'הקש על "הוסף" לאישור.',
    'home.loading': 'טוען...',

    // Nav
    'nav.home': 'בית',
    'nav.receipts': 'קבלות',
    'nav.settings': 'הגדרות',
    'nav.admin': 'ניהול',

    // Modal
    'modal.edit_receipt': 'עריכת קבלה',
    'modal.merchant': 'שם בית עסק',
    'modal.merchant_placeholder': 'שם החנות',
    'modal.datetime': 'תאריך ושעה',
    'modal.amount': 'סכום כולל',
    'modal.amount_required': 'יש להזין סכום.',
    'modal.currency': 'מטבע',
    'modal.group': 'קבוצה / פרויקט',
    'modal.status': 'סטטוס',

    // Receipt status
    'status.unsubmitted': 'לא הוגש',
    'status.submitted': 'הוגש',
    'status.refunded': 'הוחזר',
    'status.rejected': 'נדחה',
    'modal.cancel': 'ביטול',
    'modal.save_changes': 'שמור שינויים',
    'modal.saving': 'שומר...',
    'modal.tap_expand': 'הקש להגדלה',
    'modal.download_image': 'הורד תמונה',
    'modal.edit': 'ערוך',
    'modal.delete_title': 'למחוק קבלה?',
    'modal.delete_msg': 'פעולה זו תמחק לצמיתות את הקבלה מ-{merchant}.',
    'modal.delete_msg_generic': 'קבלה זו',

    // Scanner
    'scanner.back': 'חזרה',
    'scanner.title': 'סריקת קבלה',
    'scanner.gallery': 'מהגלריה',
    'scanner.take_photo': 'צילום',
    'scanner.gallery_or_pdf': 'מהגלריה / PDF',
    'scanner.launch_title': 'קבלה חדשה',
    'scanner.launch_sub': 'צלם דרך המצלמה או בחר תמונה או PDF קיים. נזהה את שולי הקבלה אוטומטית.',
    'scanner.rendering_pdf': 'מעבד את ה-PDF…',
    'scanner.pdf_multipage_notice': 'ה-PDF מכיל {n} עמודים — יובא רק העמוד הראשון.',
    'scanner.retake': 'צלם שוב',
    'scanner.preview': 'תצוגה מקדימה',
    'scanner.use_photo': 'השתמש בתמונה',
    'scanner.filter': 'מסנן סריקת מסמך',
    'scanner.straightening': 'מיישר את הקבלה...',
    'scanner.saving': 'שומר...',
    'scanner.new_receipt': 'קבלה חדשה',
    'scanner.save_receipt': 'שמור קבלה',
    'scanner.hold_steady': 'החזק יציב — הקבלה זוהתה',
    'scanner.searching': 'מחפש קבלה...',
    'scanner.blur_warning': 'התמונה נראית מטושטשת — החזק יציב או שפר את התאורה',
    'scanner.blur_warning_after': 'התמונה הזו נראית מטושטשת. כדאי לצלם שוב.',
    'scanner.mode_straighten': 'יישור',
    'scanner.mode_crop': 'חיתוך',

    // Pin editor
    'pin.cancel': 'ביטול',
    'pin.confirm': 'אישור',
    'pin.adjust': 'התאמת פינות',
    'pin.hint': 'גרור את הסיכות הכחולות אל פינות הקבלה',
    'pin.detecting': 'מזהה את שולי המסמך...',
    'pin.loading_image': 'טוען תמונה...',

    // Crop editor
    'crop.adjust': 'חיתוך תמונה',
    'crop.hint': 'גרור את שולי או פינות המלבן לחיתוך',

    // Settings
    'settings.title': 'הגדרות',
    'settings.subtitle': 'נהל את ההעדפות שלך',
    'settings.dashboard': 'לוח בקרה',
    'settings.latest_count': 'מספר קבלות אחרונות להצגה',
    'settings.capture': 'צילום',
    'settings.camera_mode': 'מצלמה',
    'settings.camera_native': 'מצלמת המכשיר (איכות גבוהה)',
    'settings.camera_live': 'תצוגה חיה (איכות נמוכה)',
    'settings.camera_hint': 'מצלמת המכשיר פותחת את אפליקציית המצלמה לקבלת תמונות באיכות מלאה. תצוגה חיה משאירה את החצובה בתוך האפליקציה עם זיהוי שוליים וטשטוש בזמן אמת, אך באיכות נמוכה יותר.',
    'settings.my_groups': 'הקבוצות שלי',
    'settings.new_group_placeholder': 'שם קבוצה חדשה...',
    'settings.add': 'הוסף',
    'settings.count_short': '#',
    'settings.logout': 'התנתק',
    'settings.language': 'שפה',
    'settings.lang_device': 'ברירת מחדל של המכשיר',
    'settings.lang_en': 'English',
    'settings.lang_he': 'עברית',
    'settings.appearance': 'מראה',
    'settings.group_delete_title': 'למחוק את "{name}"?',
    'settings.group_delete_with_count': 'בקבוצה זו יש {count} קבלות. הן ישמרו עם התווית "{name}", אך הקבוצה תוסר מהרשימה שלך.',
    'settings.group_delete_empty': 'הקבוצה תוסר מהרשימה שלך.',
    'settings.delete': 'מחק',

    // History
    'history.title': 'קבלות',
    'history.select': 'בחירה',
    'history.done': 'סיום',
    'history.filter': 'סינון',
    'history.sort.newest': 'מהחדש לישן',
    'history.sort.oldest': 'מהישן לחדש',
    'history.sort.amount_desc': 'מהיקר לזול',
    'history.sort.amount_asc': 'מהזול ליקר',
    'history.count_one': 'קבלה {n}',
    'history.count_many': '{n} קבלות',
    'history.filters': 'סינונים',
    'history.date_from': 'מתאריך',
    'history.date_to': 'עד תאריך',
    'history.group': 'קבוצה',
    'history.all_groups': 'כל הקבוצות',
    'history.min_amount': 'סכום מינימלי',
    'history.max_amount': 'סכום מקסימלי',
    'history.status': 'סטטוס',
    'history.set_status': 'עדכן סטטוס…',
    'history.applying': 'מעדכן…',
    'history.tab_receipts': 'קבלות',
    'history.tab_insights': 'סקירת הוצאות',
    'history.export': 'ייצוא',
    'history.exporting': 'מייצא…',
    'history.select_all': 'בחר הכל',
    'history.empty_filter': 'אין קבלות התואמות את הסינון',
    'history.bulk_delete_title_one': 'למחוק קבלה {n}?',
    'history.bulk_delete_title_many': 'למחוק {n} קבלות?',
    'history.bulk_delete_msg': 'פעולה זו אינה ניתנת לביטול.',

    // Insights
    'insights.total_spent': 'סך הוצאות',
    'insights.receipts': 'קבלות',
    'insights.avg': 'ממוצע לקבלה',
    'insights.mixed': 'זוהו מטבעות מעורבים — הסכומים מוצגים ב-{code}. סנן לפי קבוצה או תאריך לתצוגה במטבע יחיד.',
    'insights.by_month': 'לפי חודש',
    'insights.by_group': 'לפי קבוצה',
    'insights.no_dated': 'אין קבלות מתוארכות',
    'insights.empty': 'אין עדיין קבלות לניתוח',
    'insights.range_3m': '3 ח׳',
    'insights.range_6m': '6 ח׳',
    'insights.range_12m': '12 ח׳',
    'insights.range_all': 'הכל',

    // Admin
    'admin.title': 'לוח ניהול',
    'admin.subtitle': 'ניהול משתמשים',
    'admin.tab_active': 'פעילים',
    'admin.tab_banned': 'חסומים',
    'admin.loading': 'טוען משתמשים...',
    'admin.no_active': 'אין משתמשים פעילים',
    'admin.no_banned': 'אין משתמשים חסומים',
    'admin.badge': 'מנהל',
    'admin.ban': 'חסום',
    'admin.unban': 'בטל חסימה',

    // Banned screen
    'banned.title': 'החשבון הושעה',
    'banned.msg': 'הגישה שלך ל-ReceiptVault Pro הושעתה על ידי מנהל.',
    'banned.contact': 'אם נראה לך שמדובר בטעות, אנא צור קשר עם המנהל.',

    // Confirm dialog
    'confirm.working': 'מבצע…',
    'confirm.cancel': 'ביטול',
    'confirm.confirm': 'אישור',
  },
};

export function detectDeviceLang() {
  const candidates = [];
  if (typeof navigator !== 'undefined') {
    if (Array.isArray(navigator.languages)) candidates.push(...navigator.languages);
    if (navigator.language) candidates.push(navigator.language);
  }
  for (const raw of candidates) {
    if (!raw) continue;
    const base = String(raw).toLowerCase().split(/[-_]/)[0];
    if (SUPPORTED_LANGS.includes(base)) return base;
  }
  return 'en';
}

export function getStoredLangSetting() {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === 'en' || v === 'he' || v === 'device') return v;
  } catch { }
  return 'device';
}

export function setStoredLangSetting(value) {
  try {
    localStorage.setItem(LANG_KEY, value);
  } catch { }
  // Best-effort sync to Drive via the preferences bundle.
  try { scheduleLangSync(); } catch {}
}

export function resolveLang(setting) {
  if (setting === 'device' || !setting) return detectDeviceLang();
  if (SUPPORTED_LANGS.includes(setting)) return setting;
  return 'en';
}

export function isRTL(lang) {
  return RTL_LANGS.includes(lang);
}

export function translate(lang, key, params) {
  const table = DICT[lang] || DICT.en;
  let s = table[key];
  if (s == null) s = DICT.en[key] ?? key;
  if (params) {
    s = s.replace(/\{(\w+)\}/g, (_, name) => (params[name] != null ? String(params[name]) : ''));
  }
  return s;
}
