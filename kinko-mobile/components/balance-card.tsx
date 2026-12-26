import { money } from "@/utils/money"
import MaterialIcons from "@expo/vector-icons/MaterialIcons"
import { StyleSheet, Text, View } from "react-native"

type BalanceCardProps = {
  kind: "Income" | "Expenses"
  /** In dollars, as the API sends these totals. */
  amount: number
}

export default function BalanceCard({ kind, amount }: BalanceCardProps) {
  const isIncome = kind === "Income"

  return (
    <View style={styles.container}>
      <View style={styles.iconContainer}>
        <MaterialIcons
          name={isIncome ? "arrow-downward" : "arrow-upward"}
          size={24}
          color={isIncome ? "#16a34a" : "#dc2626"}
        />
        <Text style={styles.kindText}>{kind}</Text>
      </View>

      <Text style={styles.balanceText} numberOfLines={1} adjustsFontSizeToFit>
        {money(Math.round(amount * 100))}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    width: "48%",
    borderRadius: 12,
    backgroundColor: "#fff",
    padding: 20,
    marginBottom: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  iconContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  kindText: {
    fontSize: 14,
    fontWeight: "600",
  },
  balanceText: {
    marginTop: 12,
    fontSize: 22,
    fontWeight: "bold",
  },
})