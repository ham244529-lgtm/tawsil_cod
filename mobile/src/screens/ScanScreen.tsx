import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Nav, useApp } from '../context';
import { BigButton, Card, ErrorText, Field, styles, COLORS } from '../components/ui';
import { formatMAD } from '../money';
import { orderToParcel, shipmentToParcel } from '../parcels';
import { Product } from '../types';

export default function ScanScreen({ nav }: { nav: Nav }) {
  const app = useApp();
  const [permission, requestPermission] = useCameraPermissions();
  const [manual, setManual] = useState('');
  const [error, setError] = useState('');
  const [product, setProduct] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(0);

  async function resolve(raw: string) {
    const code = String(raw || '').trim().toUpperCase();
    if (!code || busy) return;
    // Same code re-scanned within 2.5s = ignore (camera fires repeatedly).
    const now = Date.now();
    if (now - lockRef.current < 2500) return;
    lockRef.current = now;
    setBusy(true); setError(''); setProduct(null);
    try {
      if (code.startsWith('PRD-')) {
        const d = await app.api.get(`/scan/${encodeURIComponent(code)}`);
        setProduct(d.product);
        return;
      }
      // WSL parcel: company shipment first (courier/staff), else seller order.
      if (app.isCompanyStaff || app.isCompanyCourier) {
        try {
          const d = await app.api.get(`/shipments/scan/${encodeURIComponent(code)}`);
          nav.go('parcel', { parcel: shipmentToParcel(d.shipment) });
          return;
        } catch (e: any) {
          if (e.status !== 404) throw e;
        }
      }
      const d = await app.api.get(`/scan/${encodeURIComponent(code)}`);
      if (d.type === 'order') nav.go('parcel', { parcel: orderToParcel(d.order) });
      else if (d.type === 'product') setProduct(d.product);
    } catch (e: any) {
      setError(e.isNetwork
        ? 'Hors ligne : impossible de vérifier ce code maintenant. Ouvre le colis depuis la liste (cache) pour agir hors ligne.'
        : e.message || 'Code introuvable.');
    } finally { setBusy(false); }
  }

  return (
    <View style={styles.screen}>
      <View style={styles.cameraBox}>
        {permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: ['code128', 'code39', 'ean13', 'ean8', 'qr'],
            }}
            onBarcodeScanned={({ data }) => resolve(data)}
          />
        ) : (
          <View style={[styles.center, { backgroundColor: '#0E2A1F' }]}>
            <Text style={{ color: '#fff', fontSize: 17, textAlign: 'center', marginBottom: 14 }}>
              La caméra sert à scanner les codes-barres des colis (WSL-…) et produits (PRD-…).
            </Text>
            <BigButton title="Autoriser la caméra" onPress={requestPermission} />
          </View>
        )}
        <View style={styles.frame} pointerEvents="none" />
      </View>
      <View style={styles.content}>
        <Text style={[styles.muted, { marginBottom: 10 }]}>
          Vise le code-barres du ticket. Pas de caméra ? Tape le code :
        </Text>
        <Field label="Code manuel" value={manual} onChangeText={setManual}
          placeholder="WSL-2026-000001" autoCapitalize="characters" />
        <BigButton title={busy ? 'Recherche…' : 'Chercher ce code'} disabled={busy}
          onPress={() => resolve(manual)} />
        <ErrorText text={error} />
        {product && (
          <Card>
            <Text style={[styles.big, styles.mono]}>{product.barcode}</Text>
            <Text style={{ fontSize: 17, marginTop: 4 }}>
              {product.name}{product.variant ? ` — ${product.variant}` : ''}
            </Text>
            <Text style={styles.muted}>
              Prix {formatMAD(product.price)} · Stock {product.stock}
              {' '}· Disponible {product.available ?? Math.max(0, product.stock - product.reserved)}
            </Text>
          </Card>
        )}
        <Text style={[styles.muted, { marginTop: 8, color: COLORS.muted }]}>
          Le code-barres contient uniquement le numéro — jamais le nom,
          le téléphone ou l'adresse du client.
        </Text>
      </View>
    </View>
  );
}

const stylesLocal = StyleSheet.create({});
void stylesLocal;
