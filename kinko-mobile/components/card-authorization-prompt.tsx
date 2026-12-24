import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import formatCurrency from '@/app/utils/currency-formatter';
import { decideAuthorization, getPendingAuthorization, type CardAuthorization } from '@/services/card-authorizations';

const KINKO_RED = '#d01c1c';
const POLL_MS = 3000;

const money = (cents: number) => formatCurrency(cents / 100);

function installmentsText({ plan }: CardAuthorization) {
  const { installments, first_installment_cents: first, installment_cents: other } = plan;
  if (installments === 1 || first === other) return `${installments} x ${money(first)}`;
  return `1 x ${money(first)} + ${installments - 1} x ${money(other)}`;
}

/**
 * Asks the card's owner about a purchase, on any screen: first shows the
 * single-use code to type on Kinko's payment page, then asks yes or no.
 */
export function CardAuthorizationPrompt() {
  const [authorization, setAuthorization] = useState<CardAuthorization | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (AppState.currentState !== 'background') {
        try {
          const pending = await getPendingAuthorization();
          if (stopped || !pending.hasCard) return;
          setAuthorization(pending.authorization);
        } catch {
          // Offline for a moment: the next round tries again.
        }
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    }
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  const decide = useCallback(async (id: string, decision: 'approve' | 'deny') => {
    setBusy(true);
    try {
      await decideAuthorization(id, decision);
      setResult(decision === 'approve' ? 'Purchase authorized. The store has been told.' : 'Purchase refused. Nothing was charged.');
    } catch (error) {
      setResult((error as Error).message);
    } finally {
      setBusy(false);
      setAuthorization(null);
    }
  }, []);

  if (!authorization && !result) return null;

  return (
    <Modal transparent animationType="fade" visible>
      <View style={styles.backdrop}>
        <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
          {result ? (
            <>
              <Text accessibilityRole="alert" style={styles.title}>
                {result}
              </Text>
              <Button label="Close" onPress={() => setResult(null)} />
            </>
          ) : (
            authorization && <Request authorization={authorization} busy={busy} onDecide={decide} />
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

type RequestProps = {
  authorization: CardAuthorization;
  busy: boolean;
  onDecide: (id: string, decision: 'approve' | 'deny') => void;
};

function Request({ authorization: a, busy, onDecide }: RequestProps) {
  if (a.code) {
    return (
      <>
        <Text style={styles.title}>Your purchase code</Text>
        <Text style={styles.muted}>
          {a.merchant_name} · {money(a.amount_cents)}
        </Text>
        <Text testID="purchase-code" selectable style={styles.code}>
          {a.code.slice(0, 3)} {a.code.slice(3)}
        </Text>
        <Text>Type it on Kinko&apos;s secure payment page. It works once, for 1 minute.</Text>
        <Text style={styles.small}>Don&apos;t send this code to anyone. Kinko never asks for it by phone, email or message.</Text>
        <Button label="It's not me, cancel" secondary disabled={busy} onPress={() => onDecide(a.id, 'deny')} />
      </>
    );
  }

  const { plan, terms } = a;
  return (
    <>
      <Text style={styles.title}>Payment requested by {a.merchant_name}</Text>
      <Row label="Order" value={a.description} />
      <Row label="Order amount" value={money(a.amount_cents)} />
      <Row label="Payment method" value={`Credit card, ${plan.installments}x`} />
      <Row label="Installments" value={`${installmentsText(a)}\n${plan.interest_cents > 0 ? 'with interest' : 'without interest'}`} />
      {plan.interest_cents > 0 && <Row label="Interest" value={money(plan.interest_cents)} />}
      <Row label="Total you pay" value={money(plan.total_cents)} />
      <Row label="Available card limit" value={money(a.available_cents)} />
      <Text style={styles.small}>
        If an invoice is not paid by its due date, it gets a {terms.late_fee_bps / 100}% late fee plus {terms.monthly_rate_bps / 100}% interest a
        month, charged by the day, and the card is blocked until you pay. After {terms.block_after_days} days your account is blocked too.
      </Text>
      {!a.within_limit && <Text style={styles.error}>This purchase is larger than your available card limit.</Text>}
      <Text style={styles.question}>Authorize this purchase on your credit card?</Text>
      {busy ? (
        <ActivityIndicator color={KINKO_RED} />
      ) : (
        <>
          <Button label="Yes, authorize" disabled={!a.within_limit} onPress={() => onDecide(a.id, 'approve')} />
          <Button label="No" secondary onPress={() => onDecide(a.id, 'deny')} />
        </>
      )}
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

type ButtonProps = { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean };

function Button({ label, onPress, secondary = false, disabled = false }: ButtonProps) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[secondary ? styles.secondary : styles.primary, disabled && styles.disabled]}>
      <Text style={secondary ? styles.secondaryText : styles.primaryText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { flexGrow: 0, borderRadius: 16, backgroundColor: '#fff' },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  question: { fontSize: 15, fontWeight: '700' },
  muted: { color: '#6b7280', fontSize: 14 },
  small: { color: '#6b7280', fontSize: 12 },
  code: { fontSize: 36, fontWeight: 'bold', textAlign: 'center', letterSpacing: 4, paddingVertical: 12, backgroundColor: '#f3f4f6' },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  value: { flex: 1, textAlign: 'right', fontWeight: '600' },
  error: { backgroundColor: '#FFF5F5', color: KINKO_RED, padding: 10, borderRadius: 10 },
  primary: { backgroundColor: KINKO_RED, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: { borderWidth: 1, borderColor: KINKO_RED, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  secondaryText: { color: KINKO_RED, fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
