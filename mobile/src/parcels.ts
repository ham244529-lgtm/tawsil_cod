import { Linking } from 'react-native';
import { Order, Shipment } from './types';
import { ORDER_STATUS_FR, SHIPMENT_STATUS_FR } from './labels';

/** Unified parcel view: seller order OR company shipment. */
export interface Parcel {
  kind: 'order' | 'shipment';
  id: string;
  code: string;
  status: string;
  statusLabel: string;
  clientName: string;
  phone: string;
  phone2?: string;
  city: string;
  address?: string;
  landmark?: string;
  amount: number; // COD to collect
  itemsLabel: string;
  createdAt: string;
  order?: Order;
  shipment?: Shipment;
}

export function orderToParcel(o: Order): Parcel {
  return {
    kind: 'order', id: o._id, code: o.number, status: o.status,
    statusLabel: ORDER_STATUS_FR[o.status] || o.status,
    clientName: o.client?.name || '', phone: o.client?.phone || '',
    phone2: o.client?.phone2, city: o.client?.city || '',
    address: o.client?.address, landmark: o.client?.landmark,
    amount: o.total,
    itemsLabel: (o.items || []).map((i) => `${i.name} ×${i.qty}`).join(' + '),
    createdAt: o.createdAt, order: o,
  };
}

export function shipmentToParcel(s: Shipment): Parcel {
  return {
    kind: 'shipment', id: s.id, code: s.code, status: s.status,
    statusLabel: s.statusLabel || SHIPMENT_STATUS_FR[s.status] || s.status,
    clientName: s.client?.name || '', phone: s.client?.phone || '',
    phone2: s.client?.phone2, city: s.client?.city || s.city || '',
    address: s.client?.address, landmark: s.client?.landmark,
    amount: s.codAmount,
    itemsLabel: (s.items || []).map((i) => `${i.name} ×${i.qty}`).join(' + '),
    createdAt: s.createdAt, shipment: s,
  };
}

export const ACTIVE_ORDER = ['preparee', 'en_livraison'];
export const ACTIVE_SHIPMENT = ['assigned', 'out_for_delivery'];

export function intlPhone(phone: string): string {
  const p = String(phone || '').replace(/[\s.\-()]/g, '');
  if (p.startsWith('+')) return p.slice(1);
  if (p.startsWith('00212')) return p.slice(2);
  if (p.startsWith('0')) return '212' + p.slice(1);
  return p;
}

export function callClient(phone: string) {
  Linking.openURL(`tel:${phone}`).catch(() => {});
}

export function whatsappClient(phone: string, message: string) {
  Linking.openURL(`https://wa.me/${intlPhone(phone)}?text=${encodeURIComponent(message)}`)
    .catch(() => {});
}

export function mapLink(p: Parcel) {
  const q = encodeURIComponent([p.address, p.landmark, p.city, 'Maroc'].filter(Boolean).join(', '));
  Linking.openURL(`geo:0,0?q=${q}`).catch(() =>
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`).catch(() => {}));
}
