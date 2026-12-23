/** Shapes returned by the existing Phase 1+2 backend (reused as-is). */

export type Role = 'vendeur' | 'livreur' | 'company';

export interface User {
  id: string; name: string; email: string; phone?: string;
  role: Role; sellerId: string | null; active?: boolean;
  commissionPerDelivery?: number;
}

export interface Membership {
  orgId: string; type: 'seller' | 'company'; name: string;
  code: string | null; role: 'owner' | 'dispatcher' | 'member' | 'livreur';
  status: string;
}

export interface Session { user: User; memberships: Membership[] }

export interface Client {
  name: string; phone: string; phone2?: string; city: string;
  address?: string; landmark?: string;
}

export interface OrderItem { name: string; variant?: string; qty: number; unitPrice?: number }

export interface Order {
  _id: string; number: string; status: string; client: Client;
  items: OrderItem[]; total: number; deliveryFee?: number;
  cashReceived?: number | null; commission?: number | null;
  livreurId?: string | null; refusalReason?: string | null;
  deliveryAttempts?: number; rescheduleDate?: string | null;
  createdAt: string; deliveredAt?: string | null;
  ageHours?: number; waitingAlert?: boolean; attempts?: number;
  risk?: { score: number; level: string; reasons: string[] };
  source?: string;
}

export interface Shipment {
  id: string; code: string; status: string; statusLabel: string;
  orderId: string; orderStatus: string | null;
  sellerOrgId: string; companyOrgId: string; partnershipId: string;
  codAmount: number; city: string;
  feeSnapshot?: { totalFee?: number } | null;
  assignedCourierId: string | null;
  cashCollected?: number | null; refusalReason?: string | null;
  attempts?: Array<{ reason: string; rescheduleDate?: string | null; at?: string }>;
  client: Client; items: OrderItem[]; createdAt: string;
  deliveredAt?: string | null;
}

export interface Product {
  _id: string; barcode: string; name: string; variant?: string;
  price: number; stock: number; reserved: number; available?: number;
}

export interface Handover {
  _id: string; amountReported: number; amountConfirmed?: number | null;
  status: string; livreurId: string; createdAt: string; note?: string;
  context?: string;
}

export interface CompanySettlement {
  _id: string; amountReported: number; amountConfirmed?: number | null;
  status: string; partnershipId: string; createdAt: string;
}

export interface StaffMember { user: User; role: string; status: string }
