export const STATUS = {
  nouvelle: 'Nouvelle', confirmee: 'Confirmée', preparee: 'Préparée',
  en_livraison: 'En livraison', livree: 'Livrée', refusee: 'Refusée',
  retour_recue: 'Retour reçue', annulee: 'Annulée', injoignable: 'Injoignable',
};
export const NEXT = {
  nouvelle: ['confirmee', 'injoignable', 'annulee'],
  injoignable: ['confirmee', 'annulee'],
  confirmee: ['preparee', 'annulee'],
  preparee: ['en_livraison'],
  en_livraison: ['livree', 'refusee'],
  refusee: ['retour_recue'],
  livree: [], retour_recue: [], annulee: [],
};
export const SOURCES = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook',
  tiktok: 'TikTok', site_web: 'Site web', appel: 'Appel', autre: 'Autre',
};
export const REFUSALS = {
  prix: 'Prix', pas_interesse: 'Pas intéressé', fausse_commande: 'Fausse commande',
  client_absent: 'Client absent', autre: 'Autre',
};
export const mad = (n) => `${Number(n || 0).toLocaleString('fr-MA')} MAD`;

/** wa.me link: Moroccan 06… -> 2126… */
export function waLink(phone, text) {
  let p = String(phone || '').replace(/\D/g, '');
  if (p.startsWith('0')) p = '212' + p.slice(1);
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

export function whatsappTemplate(order, settings = {}) {
  const shop = settings.shopName || 'notre boutique';
  const items = order.items.map((i) => `${i.name} x${i.qty}`).join(', ');
  const base = {
    confirmation: `Salam ${order.client.name}, hna ${shop}. Commande ${order.number}: ${items}. ` +
      `Total à payer à la livraison: ${order.total} MAD. ` +
      `Adresse: ${order.client.city}, ${order.client.address}${order.client.landmark ? ' (' + order.client.landmark + ')' : ''}. ` +
      `Confirmez-vous la commande? Répondez OUI ou NON. Choukran!`,
    confirmee: `Salam ${order.client.name}, commande ${order.number} confirmée ✅ ` +
      `Préparez ${order.total} MAD à la livraison. Choukran!`,
    en_livraison: `Salam ${order.client.name}, votre colis ${order.number} est en route 🚚 ` +
      `Le livreur va vous appeler. Montant à préparer: ${order.total} MAD.`,
    livree: `Choukran ${order.client.name}! Commande ${order.number} livrée ✅ ` +
      `Vous avez 7 jours pour tout retour (loi 31-08), contactez-nous ici.`,
  };
  return base[order.status] || base.confirmation;
}

export function darijaScript(order, settings = {}) {
  const shop = settings.shopName || 'la boutique';
  const items = order.items.map((i) => `${i.name}${i.variant ? ' (' + i.variant + ')' : ''} x${i.qty}`).join(', ');
  return [
    `1. « Salam, hna ${shop}, kan3ayto 3la la commande dyalek ${order.number}. »`,
    `2. Vérifier le produit: ${items}.`,
    `3. Vérifier l'adresse: ${order.client.city}, ${order.client.address}${order.client.landmark ? ', repère: ' + order.client.landmark : ''}. Demander un repère si vague.`,
    `4. « Le total li ghadi tkhallas melli ywslek le colis: ${order.total} MAD (livraison ${order.deliveryFee} MAD comprise). »`,
    `5. « Ghadi nkounou 3ndek f 24–48h inchaAllah. Wach nconfirmiw la commande? » — attendre un OUI clair.`,
  ];
}

export function ageLabel(dateStr) {
  const h = (Date.now() - new Date(dateStr).getTime()) / 3600000;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 24) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} j`;
}
