import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { SidebarProvider } from "./context/SidebarContext";
import { SnackbarProvider } from "./modules/user-management/context/SnackbarContext";
import App from "./app/App.tsx";
import { GlobalApiLoader } from "./app/components/GlobalApiLoader";
import "./styles/index.css";
import faviconUrl from "./public/images/favicon.svg";

const faviconLink =
  document.querySelector<HTMLLinkElement>('link[rel="icon"]') ||
  document.head.appendChild(document.createElement("link"));
faviconLink.rel = "icon";
faviconLink.type = "image/svg+xml";
faviconLink.href = faviconUrl;

createRoot(document.getElementById("root")!).render(
  <BrowserRouter basename="/osprey-dev">  {/* ← ADD basename HERE */}
    <AuthProvider>
      <SidebarProvider>
        <SnackbarProvider>
          <App />
          <GlobalApiLoader />
        </SnackbarProvider>
      </SidebarProvider>
    </AuthProvider>
  </BrowserRouter>
);