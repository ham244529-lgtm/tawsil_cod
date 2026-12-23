import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Nav, useApp } from '../context';
import { Badge, BigButton, Card, ErrorText, Field, Stat, styles, COLORS } from '../components/ui';
import { formatMAD, parseMAD } from '../money';
import { cacheGet, cacheSet } from '../storage';
import { newKey } from '../queue';
import { CompanySettlement, Handover } from '../types';

export default function CashScreen({ nav }: { nav: Nav }) {
  const app = useApp();
  const [data, setData] = useState<any>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const d: any = {};
      if (app.isSellerLivreur || app.isSeller) {
        d.cash = await app.api.get('/cash/today');
        d.balances = (await app.api.get('/finance/balances')).balances;
        d.handovers = (await app.api.get('/finance/handovers')).handovers || [];
      }
      if (app.isSeller) {
        d.settlements = (await app.api.get('/finance/company-settlements'))
          .settlements || [];
      }
      if (app.isCompanyStaff) {
        d.companyBalances = (await app.api.get('/company/finance/balances')).balances;
        d.companyHandovers = (await app.api.get('/company/finance/handovers'))
          .handovers || [];
      }
      if (app.isCompanyCourier && !app.isCompanyStaff) {
        d.companyHandovers = (await app.api.get('/company/finance/handovers'))
          .handovers || [];
      }
      setData(d);
      cacheSet('cash', d);
    } catch {
      const cached = await cacheGet('cash');
      if (cached) setData(cached.value);
    } finally { setRefreshing(false); }
  }, [app]);

  useEffect(() => { load(); }, [load]);

  async function declareHandover(kind: 'seller' | 'company') {
    const value = parseMAD(amount);
    if (Number.isNaN(value) || value <= 0) { setError('Montant invalide.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const key = newKey(`handover-${kind}`);
      const r = await app.perform({
        key, kind: `handover-${kind}`,
        label: `Remise cash ${formatMAD(value)} (${kind === 'seller' ? 'boutique' : 'société'})`,
        path: kind === 'seller' ? '/finance/handovers' : '/company/finance/handovers',
        // Seller handover idempotency is body-based in the backend;
        // company handover uses the Idempotency-Key header. Send both.
        body: { amount: value, idempotencyKey: key },
      });
      setNotice(r.queuedOffline
        ? 'Hors ligne : remise mise en attente, elle partira à la reconnexion.'
        : '✅ Remise déclarée. Elle doit être confirmée par l\'autre côté.');
      setAmount('');
      load();
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  }

  function confirmSettlement(s: CompanySettlement) {
    Alert.alert('Confirmer le règlement',
      `La société déclare t'avoir remis ${formatMAD(s.amountReported)}.\nConfirmer seulement si tu as reçu l'argent.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Oui, reçu',
          onPress: async () => {
            setBusy(true);
            try {
              await app.api.post(`/finance/company-settlements/${s._id}/confirm`,
                { amount: s.amountReported });
              setNotice('✅ Règlement confirmé.');
              load();
            } catch (e: any) { setError(e.message); }
            finally { setBusy(false); }
          },
        },
      ]);
  }

  function confirmCompanyHandover(h: Handover) {
    Alert.alert('Confirmer la remise livreur',
      `Le livreur déclare ${formatMAD(h.amountReported)}.\nConfirmer seulement après comptage.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Oui, compté',
          onPress: async () => {
            setBusy(true);
            try {
              await app.api.post(`/company/finance/handovers/${h._id}/confirm`,
                { amount: h.amountReported });
              setNotice('✅ Remise confirmée.');
              load();
            } catch (e: any) { setError(e.message); }
            finally { setBusy(false); }
          },
        },
      ]);
  }

  const isLivreur = app.isSellerLivreur || app.isCompanyCourier;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
      <Text style={styles.title}>Cash</Text>
      <Text style={styles.subtitle}>
        Wassel enregistre et réconcilie — il ne détient aucun fonds.
      </Text>
      <ErrorText text={error} />
      {!!notice && <Text style={{ color: COLORS.green, fontWeight: '700', marginBottom: 10 }}>{notice}</Text>}

      {data?.cash && (
        <Card>
          <Text style={styles.big}>Aujourd'hui (boutique)</Text>
          <View style={styles.row}>
            <Stat label="Collecté" value={formatMAD(data.cash.collected)} />
            <Stat label="Commission" value={formatMAD(data.cash.commission)} />
            <Stat label="À remettre" value={formatMAD(data.cash.toReturn)} color={COLORS.orange} />
          </View>
          {data.balances && (
            <Text style={[styles.muted, { textAlign: 'center' }]}>
              Encore à réconcilier : {formatMAD(data.balances.outstanding)}
              {app.isSeller ? ` · Dû au vendeur : ${formatMAD(data.balances.sellerDue)}` : ''}
            </Text>
          )}
        </Card>
      )}

      {data?.companyBalances && (
        <Card>
          <Text style={styles.big}>Société</Text>
          <View style={styles.row}>
            <Stat label="Collecté" value={formatMAD(data.companyBalances.totals.collected)} />
            <Stat label="Frais" value={formatMAD(data.companyBalances.totals.companyFees)} />
            <Stat label="Dû vendeurs" value={formatMAD(data.companyBalances.totals.sellerDue)} color={COLORS.orange} />
          </View>
        </Card>
      )}

      {isLivreur && (
        <Card>
          <Text style={styles.big}>Déclarer une remise de cash</Text>
          <Text style={[styles.muted, { marginBottom: 10 }]}>
            Compte l'argent, déclare le montant, remets-le en main propre.
            L'autre côté confirme après comptage.
          </Text>
          <Field label="Montant remis (MAD)" value={amount} onChangeText={setAmount}
            keyboardType="decimal-pad" placeholder="478" />
          {app.isSellerLivreur && (
            <BigButton title="💵 Remise à la boutique" disabled={busy}
              onPress={() => declareHandover('seller')} />
          )}
          {app.isCompanyCourier && (
            <BigButton title="💵 Remise à la société" color={COLORS.orange} disabled={busy}
              onPress={() => declareHandover('company')} />
          )}
        </Card>
      )}

      {app.isSeller && (data?.settlements || [])
        .filter((s: CompanySettlement) => s.status === 'reported')
        .map((s: CompanySettlement) => (
          <Card key={s._id}>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <Text style={styles.big}>Règlement société</Text>
              <Badge text="À confirmer" color={COLORS.orange} />
            </View>
            <Text style={{ fontSize: 20, fontWeight: '800', marginVertical: 6 }}>
              {formatMAD(s.amountReported)}
            </Text>
            <BigButton title="✅ J'ai reçu cet argent" disabled={busy}
              onPress={() => confirmSettlement(s)} />
          </Card>
        ))}

      {app.isCompanyStaff && (data?.companyHandovers || [])
        .filter((h: Handover) => h.status === 'reported')
        .map((h: Handover) => (
          <Card key={h._id}>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <Text style={styles.big}>Remise livreur</Text>
              <Badge text="À confirmer" color={COLORS.orange} />
            </View>
            <Text style={{ fontSize: 20, fontWeight: '800', marginVertical: 6 }}>
              {formatMAD(h.amountReported)}
            </Text>
            <BigButton title="✅ Compté et reçu" disabled={busy}
              onPress={() => confirmCompanyHandover(h)} />
          </Card>
        ))}

      {(data?.handovers?.length > 0 || data?.companyHandovers?.length > 0) && (
        <Card>
          <Text style={styles.big}>Dernières remises</Text>
          {[...(data.handovers || []), ...(data.companyHandovers || [])]
            .slice(0, 8).map((h: Handover) => (
              <View key={h._id} style={[styles.row, { justifyContent: 'space-between', paddingVertical: 6 }]}>
                <Text>{formatMAD(h.amountReported)}</Text>
                <Badge text={h.status === 'confirmed' ? 'Confirmée'
                  : h.status === 'discrepancy' ? 'Écart' : 'Déclarée'}
                  color={h.status === 'confirmed' ? COLORS.green
                    : h.status === 'discrepancy' ? COLORS.red : COLORS.amber} />
              </View>
            ))}
        </Card>
      )}
    </ScrollView>
  );
}
