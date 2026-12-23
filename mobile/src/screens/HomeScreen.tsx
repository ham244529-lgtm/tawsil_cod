import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { Nav, useApp } from '../context';
import { BigButton, Card, Stat, styles, COLORS } from '../components/ui';
import { formatMAD } from '../money';
import { cacheGet, cacheSet } from '../storage';
import { t } from '../labels';

export default function HomeScreen({ nav }: { nav: Nav }) {
  const app = useApp();
  const { session, api, lang } = app;
  const [data, setData] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [offlineNote, setOfflineNote] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      let d: any = {};
      if (app.isCompanyStaff) {
        d.company = (await api.get('/company/dashboard')).dashboard;
        const sh = await api.get('/shipments');
        d.inbox = (sh.shipments || []).filter((s: any) => s.status === 'dispatched').length;
      } else if (app.isSeller) {
        d.stats = await api.get('/stats/summary');
        d.cash = await api.get('/cash/today');
        const q = await api.get('/orders/confirmation-queue');
        d.toConfirm = (q.queue || []).length;
      } else {
        // Livreur (seller and/or company courier)
        if (app.isSellerLivreur) {
          d.cash = await api.get('/cash/today');
          d.balances = (await api.get('/finance/balances')).balances;
          const orders = await api.get('/orders');
          d.myOrders = (orders.orders || []).filter(
            (o: any) => ['preparee', 'en_livraison'].includes(o.status)).length;
        }
        if (app.isCompanyCourier) {
          const sh = await api.get('/shipments');
          const mine = sh.shipments || [];
          d.myShipments = mine.filter(
            (s: any) => ['assigned', 'out_for_delivery'].includes(s.status)).length;
          const today = new Date().toDateString();
          d.companyCollectedToday = mine
            .filter((s: any) => s.status === 'delivered' && s.deliveredAt
              && new Date(s.deliveredAt).toDateString() === today)
            .reduce((sum: number, s: any) => sum + (Number(s.cashCollected) || 0), 0);
        }
      }
      setData(d); setOfflineNote(false);
      cacheSet('home', d);
    } catch {
      const cached = await cacheGet('home');
      if (cached) { setData(cached.value); setOfflineNote(true); }
    } finally { setRefreshing(false); }
  }, [api, app.isCompanyStaff, app.isSeller, app.isSellerLivreur, app.isCompanyCourier]);

  useEffect(() => { load(); }, [load]);

  const roleLabel = app.isCompanyStaff ? 'Société de livraison'
    : app.isSeller ? 'Vendeur'
    : app.isCompanyCourier && !app.isSellerLivreur ? 'Livreur société' : 'Livreur';

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
      <Text style={styles.title}>Salam, {session?.user.name}</Text>
      <Text style={styles.subtitle}>{roleLabel}{offlineNote ? ' · données hors ligne' : ''}</Text>

      {data?.cash && (
        <Card>
          <View style={styles.row}>
            <Stat label={t(lang, 'collectedToday')} value={formatMAD(data.cash.collected)} />
            <Stat label="Commission" value={formatMAD(data.cash.commission)} />
            <Stat label={t(lang, 'toReturn')} value={formatMAD(data.cash.toReturn)} color={COLORS.orange} />
          </View>
          <Text style={[styles.muted, { textAlign: 'center' }]}>
            {data.cash.deliveredCount} livrée(s) · {data.cash.refusedCount} refusée(s) aujourd'hui
          </Text>
        </Card>
      )}

      {(data?.myOrders !== undefined || data?.myShipments !== undefined) && (
        <Card>
          <View style={styles.row}>
            {data.myOrders !== undefined && <Stat label="Colis boutique à livrer" value={String(data.myOrders)} />}
            {data.myShipments !== undefined && <Stat label="Colis société à livrer" value={String(data.myShipments)} />}
            {data.companyCollectedToday !== undefined && (
              <Stat label="Cash société aujourd'hui" value={formatMAD(data.companyCollectedToday)} />
            )}
          </View>
          {data.balances && (
            <Text style={[styles.muted, { textAlign: 'center' }]}>
              Cash encore chez toi (boutique) : {formatMAD(data.balances.outstanding)}
            </Text>
          )}
        </Card>
      )}

      {data?.stats && (
        <Card>
          <View style={styles.row}>
            <Stat label="Commandes" value={String(data.stats.dashboard.totalOrders)} />
            <Stat label="En cours" value={String(data.stats.dashboard.pendingOrders)} />
            <Stat label="Livrées" value={String(data.stats.dashboard.deliveredOrders)} />
          </View>
          <View style={styles.row}>
            <Stat label="Cash collecté" value={formatMAD(data.stats.dashboard.cashCollected)} />
            <Stat label="Dû au vendeur" value={formatMAD(data.stats.dashboard.sellerDue)} color={COLORS.green} />
            <Stat label="À confirmer" value={String(data.toConfirm ?? 0)} color={COLORS.orange} />
          </View>
        </Card>
      )}

      {data?.company && (
        <Card>
          <View style={styles.row}>
            <Stat label="Expéditions du jour" value={String(data.company.shipmentsToday)} />
            <Stat label="En transit" value={String(data.company.inTransit)} />
            <Stat label="À accepter" value={String(data.inbox ?? 0)} color={COLORS.orange} />
          </View>
          <View style={styles.row}>
            <Stat label="Collecté" value={formatMAD(data.company.collected)} />
            <Stat label="Frais société" value={formatMAD(data.company.companyFees)} />
            <Stat label="Dû aux vendeurs" value={formatMAD(data.company.outstandingToSellers)} color={COLORS.orange} />
          </View>
        </Card>
      )}

      <BigButton title={`📷  ${t(lang, 'scan')}`} onPress={() => nav.go('scan')} />
      <BigButton title={`📦  ${t(lang, 'parcels')}`} outline onPress={() => nav.go('parcels')} />
      {app.isSeller && (
        <BigButton title={`☎️  ${t(lang, 'confirmQueue')}${data?.toConfirm ? ` (${data.toConfirm})` : ''}`}
          outline color={COLORS.orange} onPress={() => nav.go('confirm')} />
      )}
      <BigButton title={`💵  ${t(lang, 'cash')}`} outline onPress={() => nav.go('cash')} />
    </ScrollView>
  );
}
