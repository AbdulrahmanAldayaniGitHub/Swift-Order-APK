import { useRouter } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { getToken, initAuthFromStorage } from "../auth";

export default function Index() {
  const router = useRouter();

  useEffect(() => {
    let active = true;

    const checkAuthentication = async () => {
      try {
        await initAuthFromStorage();

        const token = await getToken();

        if (!active) return;

        router.replace(token ? "/tabs" : "/auth/login");
      } catch (error) {
        console.error("Authentication check failed:", error);

        if (active) {
          router.replace("/auth/login");
        }
      }
    };

    void checkAuthentication();

    return () => {
      active = false;
    };
  }, [router]);

  return (
    <View
      style={{
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: "#ffffff",
      }}
    >
      <ActivityIndicator size="large" color="#e4572e" />
    </View>
  );
}
