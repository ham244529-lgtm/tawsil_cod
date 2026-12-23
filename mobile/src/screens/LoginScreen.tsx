import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useApp } from '../context';
import { BigButton, Card, ErrorText, Field, styles } from '../components/ui';

export default function LoginScreen() {
  const { login, serverUrl, setServerUrl } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [server, setServer] = useState(serverUrl);
  const [showServer, setShowServer] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true); setError('');
    try {
      if (server.trim() && server.trim() !== serverUrl) await setServerUrl(server);
      await login(email, password);
    } catch (e: any) {
      setError(e.message || 'Connexion impossible.');
    } finally { setBusy(false); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: 48 }]}>
      <Text style={[styles.title, { fontSize: 34 }]}>Wassel COD</Text>
      <Text style={styles.subtitle}>Paiement à la livraison — Maroc</Text>
      <Card>
        <Field label="Email" value={email} onChangeText={setEmail}
          placeholder="livreur@wassel.ma" keyboardType="email-address" />
        <Field label="Mot de passe" value={password} onChangeText={setPassword}
          placeholder="••••••••" secureTextEntry />
        <ErrorText text={error} />
        <BigButton title={busy ? 'Connexion…' : 'Se connecter'} onPress={submit} disabled={busy} />
      </Card>
      <BigButton title={showServer ? 'Masquer le serveur' : 'Adresse du serveur (test local)'}
        outline onPress={() => setShowServer(!showServer)} />
      {showServer && (
        <Card>
          <Field label="Serveur Wassel" value={server} onChangeText={setServer}
            placeholder="http://192.168.1.20:4000" keyboardType="url" />
          <Text style={styles.muted}>
            Test local : l'IP de ton ordinateur sur le même Wi-Fi que le téléphone,
            port 4000. Émulateur Android : http://10.0.2.2:4000
          </Text>
        </Card>
      )}
      <View style={{ height: 12 }} />
      <Text style={styles.muted}>
        Comptes démo (après seed) : demo@wassel.ma, livreur@wassel.ma,
        societe@wassel.ma, livreur-societe@wassel.ma
      </Text>
    </ScrollView>
  );
}
