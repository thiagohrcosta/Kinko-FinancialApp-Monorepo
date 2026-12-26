import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import BalanceCard from '@/components/balance-card';
import InsightChart from '@/components/dashboards/insight-chart';
import Header from '@/components/header';
import { LoadState, Message } from '@/components/ui/form';
import { useAuth } from '@/context/auth-context';
import { useFocusedData } from '@/hooks/use-focused-data';
import { useLiveUpdates } from '@/hooks/use-live-updates';
import { getUserBalance } from '@/services/get-user-balance';
import { money } from '@/utils/money';

export default function HomeScreen() {
  const router = useRouter();
  const { token, user } = useAuth();
  const { data: balance, error, reload } = useFocusedData(getUserBalance);
  useLiveUpdates(token, reload);

  return (
    <View style={{ flex: 1 }}>
      <Header />
      <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.welcomeContainer}>
          <Text style={styles.welcomeText}>Welcome back{user ? `, ${user.full_name}` : ''}</Text>
        </View>
        {balance === null ? (
          <View style={styles.state}>
            <LoadState error={error} onRetry={reload} />
          </View>
        ) : (
          <>
            {error !== null ? (
              <View style={styles.state}>
                <Message kind="error">{error}</Message>
              </View>
            ) : null}
            <View style={styles.availableCard}>
              <Text style={styles.availableLabel}>Balance</Text>
              <Text style={styles.availableValue}>{money(balance.balance_cents)}</Text>
            </View>
            <View style={styles.balanceContainer}>
              <BalanceCard kind="Income" amount={balance.income} />
              <BalanceCard kind="Expenses" amount={balance.expenses} />
            </View>
            <Text style={styles.periodText}>Income and expenses: last 30 days</Text>
          </>
        )}
        <InsightChart />

        <TouchableOpacity accessibilityRole="button" style={styles.statementButton} onPress={() => router.push('/(tabs)/transactions')}>
          <MaterialIcons name="receipt-long" size={20} color="#fff" />
          <Text style={styles.statementButtonText}>View Financial Statement</Text>
          <MaterialIcons name="chevron-right" size={20} color="#fff" />
        </TouchableOpacity>

        <View style={styles.bottomPadding} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 20,
    flex: 1,
    paddingBottom: 20,
  },
  state: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  welcomeContainer: {
    alignItems: 'flex-start',
    paddingHorizontal: 20,
  },
  welcomeText: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  availableCard: {
    marginTop: 20,
    marginHorizontal: 20,
    borderRadius: 12,
    backgroundColor: '#fff',
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  availableLabel: {
    fontSize: 14,
    color: '#6b7280',
  },
  availableValue: {
    marginTop: 4,
    fontSize: 28,
    fontWeight: 'bold',
  },
  periodText: {
    marginTop: -8,
    marginBottom: 12,
    paddingHorizontal: 20,
    fontSize: 12,
    color: '#6b7280',
  },
  balanceContainer: {
    marginTop: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  statementButton: {
    marginHorizontal: 20,
    marginTop: 24,
    flexDirection: 'row',
    backgroundColor: '#d01c1c',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  statementButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
    textAlign: 'center',
  },
  bottomPadding: {
    height: 20,
  },
});
