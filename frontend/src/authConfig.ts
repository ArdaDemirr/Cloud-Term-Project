import { Configuration, PublicClientApplication } from "@azure/msal-browser";

export const ENTRA_CLIENT_ID =
  import.meta.env.VITE_ENTRA_CLIENT_ID || "40d2a777-1f91-4ec9-b4df-432468496662";

export const ENTRA_AUTHORITY =
  import.meta.env.VITE_ENTRA_AUTHORITY || "https://login.microsoftonline.com/common";

export const ENTRA_API_SCOPE =
  import.meta.env.VITE_ENTRA_SCOPE ||
  `api://${ENTRA_CLIENT_ID}/access_as_user`;

const msalConfig: Configuration = {
  auth: {
    clientId: ENTRA_CLIENT_ID,
    authority: ENTRA_AUTHORITY,
    redirectUri: window.location.origin,
  },
  cache: {
    cacheLocation: "sessionStorage",
    storeAuthStateInCookie: false,
  },
};

export const msalInstance = new PublicClientApplication(msalConfig);

export const loginRequest = {
  scopes: ["openid", "profile", "email", ENTRA_API_SCOPE],
};
