/**
 * Minimal i18n (Phase 1): French default, Arabic for navigation + dashboard
 * labels with RTL switching. Structure is extensible: add keys per language
 * and use t(lang, key) — full-screen translation is Phase 2 work, stated
 * honestly in the Phase 1 report.
 */
export const STRINGS = {
  fr: {
    nav_accueil: 'Accueil', nav_confirmer: 'Confirmer', nav_commandes: 'Commandes',
    nav_livraisons: 'Livraisons', nav_produits: 'Produits', nav_scanner: 'Scanner',
    nav_cash: 'Cash', nav_mon_cash: 'Mon cash', nav_finance: 'Finance',
    nav_stats: 'Stats', nav_reglages: 'Réglages', logout: 'Sortir',
    nav_partenaires: 'Partenaires', nav_expeditions: 'Expéditions',
    nav_societe: 'Société', nav_equipe: 'Équipe', nav_colis: 'Mes colis',
    hello: 'Salam', to_confirm: 'À confirmer', in_delivery: 'En livraison',
    cash_today: "Cash collecté aujourd'hui", to_return: 'À remettre au vendeur',
    delivery_rate: 'Taux de livraison', net_profit: 'Profit net estimé',
    seller_due: 'Dû au vendeur (registre)', outstanding: 'Cash en attente de remise',
    discrepancies: 'Écarts enregistrés', quick_actions: 'Actions rapides',
    scan_ticket: 'Scanner un ticket', orders: 'Commandes', cash_day: 'Cash du jour',
    last_orders: 'Dernières commandes', loading: 'Chargement de tes données…',
  },
  ar: {
    nav_accueil: 'الرئيسية', nav_confirmer: 'التأكيد', nav_commandes: 'الطلبات',
    nav_livraisons: 'التوصيلات', nav_produits: 'المنتجات', nav_scanner: 'المسح',
    nav_cash: 'النقد', nav_mon_cash: 'نقدي', nav_finance: 'المالية',
    nav_stats: 'الإحصائيات', nav_reglages: 'الإعدادات', logout: 'خروج',
    nav_partenaires: 'الشركاء', nav_expeditions: 'الشحنات',
    nav_societe: 'الشركة', nav_equipe: 'الفريق', nav_colis: 'طرودي',
    hello: 'سلام', to_confirm: 'في انتظار التأكيد', in_delivery: 'قيد التوصيل',
    cash_today: 'النقد المحصّل اليوم', to_return: 'المبلغ الواجب تسليمه للبائع',
    delivery_rate: 'نسبة التوصيل', net_profit: 'الربح الصافي التقديري',
    seller_due: 'المستحق للبائع (السجل)', outstanding: 'نقد في انتظار التسليم',
    discrepancies: 'الفروقات المسجلة', quick_actions: 'إجراءات سريعة',
    scan_ticket: 'مسح تذكرة', orders: 'الطلبات', cash_day: 'نقد اليوم',
    last_orders: 'آخر الطلبات', loading: 'جارٍ تحميل بياناتك…',
  },
};

export function t(lang, key) {
  return (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.fr[key] || key;
}

const LANG_KEY = 'wassel_lang';
export function getLang() {
  try { return localStorage.getItem(LANG_KEY) === 'ar' ? 'ar' : 'fr'; } catch { return 'fr'; }
}
export function saveLang(lang) {
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* private mode */ }
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

/** Main Moroccan cities for the order form / fee settings (free text stays allowed). */
export const MOROCCAN_CITIES = [
  'Casablanca', 'Rabat', 'Salé', 'Marrakech', 'Agadir', 'Tanger', 'Fès', 'Meknès',
  'Oujda', 'Nador', 'Berkane', 'Kénitra', 'Tétouan', 'Mohammedia', 'El Jadida',
  'Béni Mellal', 'Khouribga', 'Safi', 'Aït Melloul', 'Laâyoune', 'Dakhla',
  'Essaouira', 'Larache', 'Al Hoceima', 'Taza', 'Errachidia', 'Ouarzazate',
  'Guelmim', 'Settat', 'Berrechid', 'Khémisset', 'Ifrane', 'Azrou', 'Midelt',
  'Taourirt', 'Jerada', 'Figuig', 'Ouezzane', 'Chefchaouen', 'Asilah',
  'Martil', 'Fnideq', 'Ksar El Kébir', 'Sidi Slimane', 'Sidi Kacem', 'Tiflet',
  'Youssoufia', 'Sidi Bennour', 'Azemmour', 'Taroudant', 'Tiznit', 'Tan-Tan',
  'Smara', 'Boujdour', 'Zagora', 'Tinghir', 'Azilal', 'Khenifra', 'Ifrane',
];
