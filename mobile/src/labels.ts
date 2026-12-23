/** FR primary UI, AR toggle for main labels (full AR screens = later phase). */

export type Lang = 'fr' | 'ar';

export const ORDER_STATUS_FR: Record<string, string> = {
  nouvelle: 'Nouvelle', confirmee: 'Confirmée', preparee: 'Préparée',
  en_livraison: 'En livraison', livree: 'Livrée', refusee: 'Refusée',
  retour_recue: 'Retour reçu', annulee: 'Annulée', injoignable: 'Injoignable',
};

export const SHIPMENT_STATUS_FR: Record<string, string> = {
  dispatched: 'Envoyé à la société', accepted: 'Accepté',
  rejected: 'Refusé par la société', assigned: 'Assigné au livreur',
  out_for_delivery: 'En livraison', delivered: 'Livré',
  refused: 'Refusé par le client', returned: 'Retour au hub',
  returned_to_seller: 'Retour reçu par le vendeur',
};

export const REFUSAL_REASONS: Array<{ value: string; fr: string }> = [
  { value: 'client_absent', fr: 'Client absent' },
  { value: 'prix', fr: 'Prix / pas d\'argent' },
  { value: 'pas_interesse', fr: 'Pas intéressé' },
  { value: 'fausse_commande', fr: 'Fausse commande' },
  { value: 'autre', fr: 'Autre' },
];

export const ATTEMPT_REASONS: Array<{ value: string; fr: string }> = [
  { value: 'absent', fr: 'Client absent' },
  { value: 'unreachable', fr: 'Injoignable (téléphone)' },
  { value: 'wrong_address', fr: 'Adresse incorrecte' },
  { value: 'refused', fr: 'Refus sur place' },
  { value: 'other', fr: 'Autre' },
];

const STRINGS = {
  home: { fr: 'Accueil', ar: 'الرئيسية' },
  parcels: { fr: 'Colis', ar: 'الطرود' },
  scan: { fr: 'Scanner', ar: 'مسح' },
  cash: { fr: 'Cash', ar: 'النقد' },
  queue: { fr: 'En attente', ar: 'في الانتظار' },
  settings: { fr: 'Réglages', ar: 'الإعدادات' },
  confirmQueue: { fr: 'À confirmer', ar: 'للتأكيد' },
  delivered: { fr: 'Livrée', ar: 'تم التسليم' },
  refused: { fr: 'Refusée', ar: 'مرفوض' },
  call: { fr: 'Appeler', ar: 'اتصال' },
  whatsapp: { fr: 'WhatsApp', ar: 'واتساب' },
  map: { fr: 'Itinéraire', ar: 'الطريق' },
  offline: { fr: 'Hors ligne — actions mises en attente', ar: 'غير متصل — الإجراءات في الانتظار' },
  syncNow: { fr: 'Synchroniser', ar: 'مزامنة' },
  logout: { fr: 'Se déconnecter', ar: 'تسجيل الخروج' },
  toCollect: { fr: 'À encaisser', ar: 'للتحصيل' },
  collectedToday: { fr: 'Encaissé aujourd\'hui', ar: 'تم تحصيله اليوم' },
  toReturn: { fr: 'À remettre', ar: 'للتسليم' },
} as const;

export type StringKey = keyof typeof STRINGS;
export function t(lang: Lang, key: StringKey): string {
  return STRINGS[key][lang] || STRINGS[key].fr;
}
