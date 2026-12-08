import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "KITCHEN_PENDING_COUNT";

export async function setKitchenCount(count: number): Promise<void> {
  await AsyncStorage.setItem(KEY, String(count));
}

export async function getKitchenCount(): Promise<number> {
  const value = await AsyncStorage.getItem(KEY);

  if (!value) {
    return 0;
  }

  const parsed = parseInt(value, 10);

  return Number.isNaN(parsed) ? 0 : parsed;
}

export async function clearKitchenCount(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
