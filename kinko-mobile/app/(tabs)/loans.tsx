import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import Header from '@/components/header';
import { Button, KINKO_RED, LoadState, Message } from '@/components/ui/form';
import { useAction } from '@/hooks/use-action';
import { useFocusedData } from '@/hooks/use-focused-data';
import { getLoans, LOAN_KINDS, LOAN_STATUSES, requestLoan, type Loan, type LoanTerms } from '@/services/loans';
import { money, parseAmountToCents, percent } from '@/utils/money';

function LoanCard({ loan, onPress }: { loan: Loan; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${loan.purpose}, ${LOAN_STATUSES[loan.status]}`} style={styles.card} onPress={onPress}>
      <View style={styles.cardTop}>
        <Text style={styles.purpose}>{loan.purpose}</Text>
        <Text style={[styles.status, loan.status === 'offered' && styles.statusWaiting]}>{LOAN_STATUSES[loan.status]}</Text>
      </View>
      <Text style={styles.amount}>{money(loan.principal_cents)}</Text>
      <Text style={styles.muted}>
        {LOAN_KINDS[loan.kind]} · {loan.months} x {money(loan.installment_cents)}
      </Text>
      {loan.reason ? <Text style={styles.muted}>“{loan.reason}”</Text> : null}
    </TouchableOpacity>
  );
}

function Request({ terms, onAnswer }: { terms: LoanTerms; onAnswer: () => void }) {
  const [kind, setKind] = useState(terms.products[0].kind);
  const [amount, setAmount] = useState('');
  const [months, setMonths] = useState('');
  const [purpose, setPurpose] = useState('');
  const { busy, result, run } = useAction();
  const product = terms.products.find((p) => p.kind === kind) ?? terms.products[0];

  // Rails checks every limit again; this only saves a trip.
  async function send() {
    await run(async () => {
      const cents = parseAmountToCents(amount);
      if (!cents || cents < product.min_cents || cents > product.max_cents) throw new Error(`Enter an amount from ${money(product.min_cents)} to ${money(product.max_cents)}.`);
      const count = /^\d+$/.test(months.trim()) ? Number(months) : 0;
      if (count < product.min_months || count > product.max_months) throw new Error(`Choose from ${product.min_months} to ${product.max_months} months.`);
      if (!purpose.trim()) throw new Error('Tell us what the loan pays for.');
      await requestLoan({ kind: product.kind, amount_cents: cents, months: count, purpose: purpose.trim() });
      return "Request sent. We'll answer here.";
    });
    onAnswer(); // after a failure too: the request may have arrived and only its answer got lost
  }

  return (
    <View style={styles.card}>
      <Text style={styles.purpose}>Ask for a loan</Text>
      <View style={styles.kinds}>
        {terms.products.map((p) => (
          <TouchableOpacity key={p.kind} accessibilityRole="radio" accessibilityState={{ checked: p.kind === kind }} onPress={() => setKind(p.kind)} style={[styles.kind, p.kind === kind && styles.kindActive]}>
            <Text style={[styles.kindText, p.kind === kind && styles.kindTextActive]}>{LOAN_KINDS[p.kind]}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.muted}>
        {percent(product.monthly_rate_bps)} a month. You see every cost before you accept.
      </Text>
      <Text style={styles.label}>
        Amount ({money(product.min_cents)} to {money(product.max_cents)})
      </Text>
      <TextInput accessibilityLabel="Amount" style={styles.input} inputMode="decimal" value={amount} onChangeText={setAmount} placeholder="2,500.00" placeholderTextColor="#9ca3af" />
      <Text style={styles.label}>
        Months ({product.min_months} to {product.max_months})
      </Text>
      <TextInput accessibilityLabel="Months" style={styles.input} inputMode="numeric" value={months} onChangeText={setMonths} placeholder="12" placeholderTextColor="#9ca3af" />
      <Text style={styles.label}>What it pays for</Text>
      <TextInput accessibilityLabel="What it pays for" style={styles.input} value={purpose} onChangeText={setPurpose} maxLength={120} />
      {result ? <Message kind={result.kind}>{result.message}</Message> : null}
      <Button label="Ask for this loan" busy={busy} onPress={send} />
    </View>
  );
}

export default function LoansScreen() {
  const router = useRouter();
  const { data, error, reload } = useFocusedData(getLoans);
  const waiting = data?.data.some((l) => l.status === 'requested' || l.status === 'pending_approval' || l.status === 'offered');

  return (
    <View style={{ flex: 1 }}>
      <Header />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.heading}>
            Loans
          </Text>
          {data === null ? (
            <LoadState error={error} onRetry={reload} />
          ) : (
            <>
              {error !== null ? <Message kind="error">{error}</Message> : null}
              {data.data.length === 0 ? <Text style={styles.muted}>You have no loans.</Text> : null}
              {data.data.map((loan) => (
                <LoanCard key={loan.id} loan={loan} onPress={() => router.push({ pathname: '/loans/[id]', params: { id: loan.id } })} />
              ))}
              {waiting ? <Text style={styles.muted}>You can ask for another loan after this one is answered.</Text> : <Request terms={data.terms} onAnswer={reload} />}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 40, gap: 14 },
  heading: { fontSize: 20, fontWeight: 'bold' },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 18, gap: 8, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, elevation: 2 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  purpose: { flexShrink: 1, fontSize: 16, fontWeight: '700' },
  status: { color: '#6b7280', fontSize: 13, fontWeight: '600' },
  statusWaiting: { color: KINKO_RED },
  amount: { fontSize: 22, fontWeight: 'bold' },
  muted: { color: '#6b7280', fontSize: 14 },
  label: { marginTop: 4, fontSize: 13, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, color: '#111827' },
  kinds: { flexDirection: 'row', gap: 8 },
  kind: { flex: 1, alignItems: 'center', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 12, paddingVertical: 10 },
  kindActive: { borderColor: KINKO_RED, backgroundColor: '#FFF5F5' },
  kindText: { fontSize: 14, fontWeight: '600', color: '#4b5563' },
  kindTextActive: { color: KINKO_RED },
});
