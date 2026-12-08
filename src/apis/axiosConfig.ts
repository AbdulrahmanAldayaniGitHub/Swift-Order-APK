import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";

import { getToken, logout } from "../auth";

/* ======================
   API CONFIGURATION
====================== */

const api = axios.create({
  // baseURL: "http://192.168.0.104:8080/",
  baseURL: "https://swiftorders.cloud/",
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

/* ======================
   REQUEST INTERCEPTOR
   Attach JWT Token
====================== */

api.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const token = await getToken();

    if (token) {
      config.headers.set("Authorization", `Bearer ${token}`);
    }

    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  },
);

/* ======================
   RESPONSE INTERCEPTOR
   Backend Unauthorized
====================== */

api.interceptors.response.use(
  (response) => response,

  async (error: AxiosError) => {
    if (error.response?.status === 401) {
      await logout();
    }

    return Promise.reject(error);
  },
);

export default api;
