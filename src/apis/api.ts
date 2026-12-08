import { Buffer } from "buffer";
import api from "./axiosConfig";

/* ======================================================
   COMMON TYPES
====================================================== */

export type ID = string | number;

export type NativeImageFile = {
  uri: string;
  name?: string | null;
  fileName?: string | null;
  type?: string | null;
  mimeType?: string | null;
};

type Payload = Record<string, any>;

/* ======================================================
   NATIVE FILE UPLOAD HELPER
====================================================== */

function appendNativeFile(
  formData: FormData,
  fieldName: string,
  file?: NativeImageFile | null,
) {
  if (!file) return;

  if (!file.uri) {
    throw new Error("Selected image does not contain a URI");
  }

  const fileObject = {
    uri: file.uri,
    name: file.name || file.fileName || "upload.jpg",
    type: file.type || file.mimeType || "image/jpeg",
  };

  formData.append(fieldName, fileObject as any);
}

/* ======================================================
   AUTH
====================================================== */

export const registerAdmin = (payload: Payload) =>
  api.post("/api/auth/register/admin", payload).then((r) => r.data);

export const registerUser = (payload: Payload) =>
  api.post("/api/auth/register/user", payload).then((r) => r.data);

export const registerChef = (payload: Payload) =>
  api.post("/api/auth/register/chef", payload).then((r) => r.data);

export const login = (payload: Payload) =>
  api.post("/api/auth/login", payload).then((r) => r.data);

export const googleLogin = (idToken: string) =>
  api.post("/api/auth/google", { idToken }).then((r) => r.data);

/* ======================================================
   CATEGORIES
====================================================== */

export const getCategories = () =>
  api.get("/api/categories").then((r) => r.data);

export const createCategory = (data: Payload) =>
  api.post("/api/categories", data).then((r) => r.data);

export const updateCategory = (id: ID, data: Payload) =>
  api.put(`/api/categories/${id}`, data).then((r) => r.data);

export const deleteCategory = (id: ID) =>
  api.delete(`/api/categories/${id}`).then((r) => r.data);

/* ======================================================
   MENU ITEMS
====================================================== */

export const getMenuItems = () =>
  api.get("/api/menu-items").then((r) => r.data);

export const getAvailableMenuItems = () =>
  api.get("/api/menu-items/available").then((r) => r.data);

export const deleteMenuItem = (id: ID) =>
  api.delete(`/api/menu-items/${id}`).then((r) => r.data);

/* Create menu item with native image */

export const createMenuItem = (
  item: Payload,
  imageFile?: NativeImageFile | null,
) => {
  const formData = new FormData();

  formData.append("data", JSON.stringify(item));

  appendNativeFile(formData, "image", imageFile);

  return api
    .post("/api/menu-items", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    })
    .then((r) => r.data);
};

/* Update menu item with native image */
export const getMenuItemImage = async (id: ID): Promise<string> => {
  const response = await api.get(`/api/menu-items/${id}/image`, {
    responseType: "arraybuffer",
  });

  const contentType = response.headers?.["content-type"] || "image/jpeg";

  const base64 = Buffer.from(response.data).toString("base64");

  return `data:${contentType};base64,${base64}`;
};

export const updateMenuItem = (
  id: ID,
  item: Payload,
  imageFile?: NativeImageFile | null,
) => {
  const formData = new FormData();

  formData.append("data", JSON.stringify(item));

  appendNativeFile(formData, "image", imageFile);

  return api
    .put(`/api/menu-items/${id}`, formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    })
    .then((r) => r.data);
};

/* ======================================================
   ORDERS
====================================================== */

export const getOrders = () => api.get("/api/orders").then((r) => r.data);

/* Normal POS order */

export const createOrder = async (payload: Payload) => {
  const response = await api.post("/api/orders", payload);

  return response.data;
};

/* Direct POS order
   GST calculations remain in the backend OrderService.
*/

export const createDirectOrder = (payload: Payload) =>
  api.post("/api/orders/direct", payload).then((r) => r.data);

/* Delete order */

export const deleteOrder = (id: ID) =>
  api.delete(`/api/orders/${id}`).then((r) => r.data);

/* Update order status */

export const updateOrderStatus = async (id: ID, status: string) => {
  const response = await api.put(`/api/orders/${id}/status`, { status });

  return response.data;
};

/* Pending orders */

export const getPendingOrders = () =>
  api.get("/api/orders/pending").then((r) => r.data);

/* Kitchen orders */

export const getKitchenOrders = () =>
  api.get("/api/orders/kitchen").then((r) => r.data);

export const updateKitchenStatus = (orderId: ID, status: string) =>
  api.put(`/api/orders/${orderId}/status`, { status }).then((r) => r.data);

/* ======================================================
   SINGLE ORDER
====================================================== */

export const getOrder = (id: ID) =>
  api.get(`/api/orders/${id}`).then((r) => r.data);

/* ======================================================
   ORDER TYPE
====================================================== */

export const updateOrderType = (orderId: ID, orderType: string) =>
  api.put(`/api/orders/${orderId}/type`, { orderType }).then((r) => r.data);

/* ======================================================
   ORDER NOTES
====================================================== */

export const updateOrderNotes = (orderId: ID, specialInstructions: string) =>
  api
    .put(`/api/orders/${orderId}/notes`, { specialInstructions })
    .then((r) => r.data);

/* ======================================================
   ORDER ITEMS
====================================================== */

export const getOrderItems = (orderId: ID) =>
  api.get(`/api/orders/${orderId}/items`).then((r) => r.data);

export const addOrderItem = (orderId: ID, menuItemId: ID) =>
  api
    .post(`/api/orders/${orderId}/items`, null, {
      params: { menuItemId },
    })
    .then((r) => r.data);

export const updateOrderItem = (orderItemId: ID, quantity: number) =>
  api.put(`/api/order-items/${orderItemId}`, { quantity }).then((r) => r.data);

export const deleteOrderItem = (orderItemId: ID) =>
  api.delete(`/api/order-items/${orderItemId}`).then((r) => r.data);

/* ======================================================
   RESTAURANT TABLES
====================================================== */

export const getTables = () => api.get("/api/tables").then((r) => r.data);

export const getTable = (id: ID) =>
  api.get(`/api/tables/${id}`).then((r) => r.data);

export const createTable = (table: Payload) =>
  api.post("/api/tables", table).then((r) => r.data);

export const updateTable = (id: ID, table: Payload) =>
  api.put(`/api/tables/${id}`, table).then((r) => r.data);

export const deleteTable = (id: ID) =>
  api.delete(`/api/tables/${id}`).then((r) => r.data);

export const updateTableStatus = (id: ID, status: string) =>
  api
    .put(`/api/tables/${id}/status`, null, {
      params: { status },
    })
    .then((r) => r.data);

/* ======================================================
   TABLE ORDER
====================================================== */

export const getOrCreateTableOrder = (tableId: ID) =>
  api.post(`/api/tables/${tableId}/order`).then((r) => r.data);

/* ======================================================
   BUSINESS PROFILE
====================================================== */

export const getBusinessProfile = () =>
  api.get("/api/business-profile").then((r) => r.data);

/* Save business profile and logo */

export const saveBusinessProfile = (
  form: Payload,
  logoFile?: NativeImageFile | null,
) => {
  const fd = new FormData();

  const profileData = {
    businessName: form.businessName || "",
    addressLine1: form.addressLine1 || "",
    addressLine2: form.addressLine2 || "",
    city: form.city || "",
    state: form.state || "",
    pincode: form.pincode || "",
    phone: form.phone || "",
    email: form.email || "",

    gstEnabled: Boolean(form.gstEnabled),
    gstin: form.gstin || "",

    defaultTaxRate:
      form.defaultTaxRate === "" ? null : Number(form.defaultTaxRate),

    taxInclusive: Boolean(form.taxInclusive),
  };

  fd.append("data", JSON.stringify(profileData));

  appendNativeFile(fd, "logo", logoFile);

  return api
    .post("/api/business-profile", fd, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    })
    .then((r) => r.data);
};

/* Get business logo binary data */

export const getBusinessLogoBlob = () =>
  api.get("/api/business-profile/logo", {
    responseType: "arraybuffer",
  });

/* ======================================================
   USERS / ADMIN
====================================================== */

export const getAdminUsers = () =>
  api.get("/api/auth/users").then((r) => r.data);

export const deleteAdminUser = (id: ID) =>
  api.delete(`/api/auth/users/${id}`).then((r) => r.data);

export const updateUserPassword = (id: ID, newPassword: string) =>
  api
    .put(`/api/auth/users/${id}/password`, { newPassword })
    .then((r) => r.data);

export const getAdminUserLimits = async () => {
  const response = await api.get("/api/auth/users/limits");

  return response.data;
};

/* ======================================================
   DASHBOARD
====================================================== */

export const getDashboardData = () =>
  api.get("/api/dashboard").then((r) => r.data);

export const getMonthlySales = () =>
  api.get("/api/dashboard/monthly-sales").then((r) => r.data);

/* ======================================================
   PARTIES
====================================================== */

export const getParties = () => api.get("/api/parties").then((r) => r.data);

export const createParty = (payload: Payload) =>
  api.post("/api/parties", payload).then((r) => r.data);

export const updateParty = (id: ID, payload: Payload) =>
  api.put(`/api/parties/${id}`, payload).then((r) => r.data);

export const deleteParty = (id: ID) =>
  api.delete(`/api/parties/${id}`).then((r) => r.data);

/* ======================================================
   EXPENSES
====================================================== */

export const getExpenses = () => api.get("/api/expenses").then((r) => r.data);

export const createExpense = (payload: Payload) =>
  api.post("/api/expenses", payload).then((r) => r.data);

export const updateExpense = (id: ID, payload: Payload) =>
  api.put(`/api/expenses/${id}`, payload).then((r) => r.data);

export const deleteExpense = (id: ID) =>
  api.delete(`/api/expenses/${id}`).then((r) => r.data);

/* ======================================================
   REPORTS
====================================================== */

export const getReportSummary = (start: string, end: string) =>
  api
    .get("/api/reports/summary", {
      params: { start, end },
    })
    .then((r) => r.data);

/* ======================================================
   SUBSCRIPTION
====================================================== */

export const getSubscription = () =>
  api.get("/api/subscription").then((r) => r.data);

export const createSubscription = () =>
  api.post("/api/subscription/create").then((r) => r.data);

export const verifySubscription = (data: Payload) =>
  api.post("/api/subscription/verify", data).then((r) => r.data);

/* ======================================================
   ACCOUNT RECOVERY
====================================================== */

export const requestRecoveryEmailOtp = async (email: string) => {
  const { data } = await api.post("/api/auth/recovery/email/request", {
    email,
  });

  return data;
};

export const verifyRecoveryEmailOtp = async (email: string, code: string) => {
  const { data } = await api.post("/api/auth/recovery/email/verify", {
    email,
    code,
  });

  return data;
};

export const resetRecoveredPassword = async (
  resetToken: string,
  newPassword: string,
) => {
  const { data } = await api.post("/api/auth/recovery/reset", {
    resetToken,
    newPassword,
  });

  return data;
};

/* ======================================================
   CHECKOUT
====================================================== */

export const checkoutOrder = async (orderId: ID, payload: Payload) => {
  const response = await api.put(`/api/orders/${orderId}/checkout`, payload);

  return response.data;
};
