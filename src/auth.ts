import * as SecureStore from "expo-secure-store";
import { jwtDecode, JwtPayload } from "jwt-decode";

const TOKEN_KEY = "token";

type AppJwtPayload = JwtPayload & {
  role?: string;
};

let logoutTimer: ReturnType<typeof setTimeout> | null = null;

function clearExpiryTimer(): void {
  if (logoutTimer) {
    clearTimeout(logoutTimer);
    logoutTimer = null;
  }
}

/* ======================
   TOKEN
====================== */

export async function setToken(token: string): Promise<void> {
  if (!token) return;

  try {
    const decoded = jwtDecode<AppJwtPayload>(token);

    if (!decoded.exp || decoded.exp * 1000 <= Date.now()) {
      await logout();
      return;
    }

    await SecureStore.setItemAsync(TOKEN_KEY, token);
    startExpiryTimer(token);
  } catch {
    await logout();
  }
}

export async function getToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

/* ======================
   LOGOUT
====================== */

export async function logout(): Promise<void> {
  clearExpiryTimer();

  try {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch (error) {
    console.error("Failed to remove token:", error);
  }
}

/* ======================
   JWT HELPERS
====================== */

export async function getRoleFromToken(): Promise<string | null> {
  const token = await getToken();

  if (!token) return null;

  try {
    const decoded = jwtDecode<AppJwtPayload>(token);

    if (!decoded.exp || decoded.exp * 1000 <= Date.now()) {
      await logout();
      return null;
    }

    return decoded.role ?? null;
  } catch {
    await logout();
    return null;
  }
}

/* ======================
   EXPIRY HANDLING
====================== */

function startExpiryTimer(token: string): void {
  clearExpiryTimer();

  try {
    const decoded = jwtDecode<AppJwtPayload>(token);

    if (!decoded.exp) {
      void logout();
      return;
    }

    const remainingMs = decoded.exp * 1000 - Date.now();

    if (remainingMs <= 0) {
      void logout();
      return;
    }

    logoutTimer = setTimeout(() => {
      void logout();
    }, remainingMs);
  } catch {
    void logout();
  }
}

/* ======================
   INIT ON APP LOAD
====================== */

export async function initAuthFromStorage(): Promise<void> {
  const token = await getToken();

  if (!token) {
    clearExpiryTimer();
    return;
  }

  try {
    const decoded = jwtDecode<AppJwtPayload>(token);

    if (!decoded.exp || Date.now() >= decoded.exp * 1000) {
      await logout();
      return;
    }

    startExpiryTimer(token);
  } catch {
    await logout();
  }
}

// import * as SecureStore from "expo-secure-store";
// import { jwtDecode, JwtPayload } from "jwt-decode";

// const TOKEN_KEY = "token";

// let logoutTimer: ReturnType<typeof setTimeout> | null = null;

// type AuthTokenPayload = JwtPayload & {
//   role?: string;
// };

// type LogoutListener = () => void;

// const logoutListeners = new Set<LogoutListener>();

// /* ======================
//    LOGOUT LISTENER
//    Used by Expo Router
// ====================== */

// export function subscribeToLogout(listener: LogoutListener) {
//   logoutListeners.add(listener);

//   return () => {
//     logoutListeners.delete(listener);
//   };
// }

// function notifyLogout() {
//   logoutListeners.forEach((listener) => listener());
// }

// /* ======================
//    TOKEN
// ====================== */

// export async function setToken(token: string): Promise<void> {
//   if (!token) return;

//   try {
//     const decoded = jwtDecode<AuthTokenPayload>(token);

//     if (!decoded.exp) {
//       await logout();
//       return;
//     }

//     if (Date.now() >= decoded.exp * 1000) {
//       await logout();
//       return;
//     }

//     await SecureStore.setItemAsync(TOKEN_KEY, token);

//     startExpiryTimer(token);
//   } catch (error) {
//     console.error("Token storage error:", error);
//     await logout();
//   }
// }

// export async function getToken(): Promise<string | null> {
//   try {
//     return await SecureStore.getItemAsync(TOKEN_KEY);
//   } catch (error) {
//     console.error("Token retrieval error:", error);
//     return null;
//   }
// }

// /* ======================
//    LOGOUT
// ====================== */

// export async function logout(): Promise<void> {
//   if (logoutTimer) {
//     clearTimeout(logoutTimer);
//     logoutTimer = null;
//   }

//   try {
//     await SecureStore.deleteItemAsync(TOKEN_KEY);
//   } catch (error) {
//     console.error("Token deletion error:", error);
//   }

//   notifyLogout();
// }

// /* ======================
//    JWT HELPERS
// ====================== */

// export async function getRoleFromToken(): Promise<string | null> {
//   const token = await getToken();

//   if (!token) return null;

//   try {
//     const decoded = jwtDecode<AuthTokenPayload>(token);

//     return decoded.role || null;
//   } catch (error) {
//     console.error("JWT decoding error:", error);
//     return null;
//   }
// }

// /* ======================
//    EXPIRY HANDLING
// ====================== */

// function startExpiryTimer(token: string): void {
//   if (logoutTimer) {
//     clearTimeout(logoutTimer);
//     logoutTimer = null;
//   }

//   let decoded: AuthTokenPayload;

//   try {
//     decoded = jwtDecode<AuthTokenPayload>(token);
//   } catch {
//     void logout();
//     return;
//   }

//   if (!decoded.exp) {
//     void logout();
//     return;
//   }

//   const expiresAt = decoded.exp * 1000;
//   const remainingMs = expiresAt - Date.now();

//   if (remainingMs <= 0) {
//     void logout();
//     return;
//   }

//   // Automatically logout when JWT expires.
//   logoutTimer = setTimeout(() => {
//     void logout();
//   }, remainingMs);
// }

// /* ======================
//    INIT ON APP LOAD
// ====================== */

// export async function initAuthFromStorage(): Promise<void> {
//   const token = await getToken();

//   if (!token) return;

//   try {
//     const decoded = jwtDecode<AuthTokenPayload>(token);

//     if (!decoded.exp || Date.now() >= decoded.exp * 1000) {
//       await logout();
//       return;
//     }

//     startExpiryTimer(token);
//   } catch (error) {
//     console.error("Invalid stored token:", error);
//     await logout();
//   }
// }
