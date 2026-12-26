import { useAuth } from "@/context/auth-context";
import { useAction } from "@/hooks/use-action";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { ActivityIndicator, ImageBackground, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

export default function LoginScreen() {
  const { login, notice } = useAuth();
  const { busy, result, run } = useAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const message = result?.kind === "error" ? result.message : notice;

  // The root layout opens the app as soon as there is a session.
  const submit = () =>
    run(async () => {
      if (!email.trim() || !password) throw new Error("Please enter both email and password.");
      await login(email, password);
      return "";
    });

  return (
    <ImageBackground
      source={require("@/assets/images/bglogin.png")}
      style={styles.container}
      imageStyle={styles.backgroundImage}
      resizeMode="cover"
    >
      <KeyboardAvoidingView behavior="padding" style={styles.keyboard}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.welcomeText}>Welcome to</Text>
            <Text style={styles.kinkoText}>Kinko!</Text>
          </View>

          <View style={styles.card}>
            <View style={styles.inputRow}>
              <View style={styles.inputIcon}>
                <View style={styles.iconDot} />
              </View>
              <TextInput
                accessibilityLabel="Email"
                placeholder="Email"
                placeholderTextColor="#7a7a7a"
                style={styles.input}
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.inputRow}>
              <View style={styles.inputIcon}>
                <View style={styles.iconLockBody}>
                  <View style={styles.iconLockShackle} />
                </View>
              </View>
              <TextInput
                accessibilityLabel="Password"
                placeholder="Password"
                placeholderTextColor="#7a7a7a"
                style={styles.input}
                secureTextEntry
                autoComplete="current-password"
                returnKeyType="go"
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={submit}
              />
            </View>

            {message ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {message}
              </Text>
            ) : null}

            <Pressable accessibilityRole="button" accessibilityLabel="Log In" onPress={submit} disabled={busy}>
              <LinearGradient colors={["#ff3b3b", "#b30000"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.loginButton}>
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.loginButtonText}>Log In</Text>}
              </LinearGradient>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  keyboard: {
    flex: 1,
  },
  // Grows with the screen and scrolls on a small one, or with the keyboard open.
  content: {
    flexGrow: 1,
    justifyContent: "space-between",
    alignItems: "center",
    gap: 40,
    paddingHorizontal: 20,
    paddingTop: 64,
    paddingBottom: 80,
  },
  backgroundImage: {
    opacity: 0.9,
    // On the web (react-native-web) the image keeps its natural 1024px width
    // unless it is told to fill the container; native already does this.
    width: "100%",
    height: "100%",
    resizeMode: "cover",
  },
  header: {
    width: "100%",
    paddingHorizontal: 6,
  },
  welcomeText: {
    fontSize: 42,
    color: "#2c2c2c",
    fontFamily: "Roboto_400Regular",
    letterSpacing: 0.5,
  },
  kinkoText: {
    fontSize: 48,
    fontFamily: "Roboto_700Bold",
    color: "#d01c1c",
    marginTop: -4,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    padding: 20,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.75)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  input: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    backgroundColor: "transparent",
    paddingHorizontal: 6,
    color: "#1e1e1e",
    fontFamily: "Roboto_400Regular",
  },
  inputIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(205, 196, 196, 0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  iconDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#8c8c8c",
  },
  iconLockBody: {
    width: 12,
    height: 10,
    borderRadius: 3,
    backgroundColor: "#8c8c8c",
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: 1,
  },
  iconLockShackle: {
    width: 10,
    height: 6,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: "#8c8c8c",
    borderBottomWidth: 0,
    marginTop: -6,
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(180, 170, 170, 0.55)",
    marginVertical: 6,
    marginHorizontal: 6,
  },
  loginButton: {
    marginTop: 16,
    height: 50,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  loginButtonText: {
    color: "#fff",
    fontSize: 16,
    fontFamily: "Roboto_700Bold",
  },
  error: {
    marginTop: 14,
    padding: 10,
    borderRadius: 10,
    backgroundColor: "#FFF5F5",
    color: "#b30000",
    fontSize: 14,
  },
});
