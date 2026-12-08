import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

export default function ExploreScreen() {
  const openDocumentation = async () => {
    await Linking.openURL("https://docs.expo.dev/");
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>Explore</Text>
        <Text style={styles.subtitle}>Welcome to SwiftOrder POS.</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>SwiftOrder</Text>
        <Text style={styles.description}>
          Manage restaurant orders, billing, menu items, tables, inventory and
          business reports from your mobile device.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Mobile Application</Text>
        <Text style={styles.description}>
          SwiftOrder is built with React Native and Expo.
        </Text>
      </View>

      <Pressable
        style={({ pressed }) => [
          styles.button,
          pressed && styles.buttonPressed,
        ]}
        onPress={openDocumentation}
      >
        <Text style={styles.buttonText}>Expo Documentation</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F5F6FA",
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    color: "#172033",
  },
  subtitle: {
    fontSize: 15,
    color: "#687386",
    marginTop: 6,
  },
  card: {
    backgroundColor: "#FFFFFF",
    padding: 20,
    borderRadius: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#E8EAF0",
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#172033",
    marginBottom: 8,
  },
  description: {
    fontSize: 14,
    lineHeight: 22,
    color: "#687386",
  },
  button: {
    backgroundColor: "#1769D2",
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 8,
  },
  buttonPressed: {
    opacity: 0.75,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "600",
  },
});
