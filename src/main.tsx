import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { C4Db, getDeviceId } from "./core/db";
import { Store } from "./core/store";
import { SyncEngine } from "./sync/engine";
import { createSupabase } from "./sync/supabase";
import { I18nProvider } from "./i18n";
import { App } from "./ui/App";
import { AppProvider } from "./ui/app-context";
import "./ui/styles.css";

async function boot() {
  const db = new C4Db();
  const store = new Store(db, await getDeviceId(db));
  const engine = new SyncEngine(store, null);
  const supabase = createSupabase();

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <AppProvider services={{ db, store, engine, supabase }}>
        <I18nProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </I18nProvider>
      </AppProvider>
    </StrictMode>,
  );
}

void boot();
