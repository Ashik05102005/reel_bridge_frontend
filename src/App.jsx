import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ReelBridgeProvider } from "./context/ReelBridgeContext";
import DashboardLayout from "./layouts/DashboardLayout";
import ConnectAccounts from "./pages/ConnectAccounts";
import Dashboard from "./pages/Dashboard";
import InstagramMedia from "./pages/InstagramMedia";
import MigrationHistory from "./pages/MigrationHistory";
import Settings from "./pages/Settings";
import StartMigration from "./pages/StartMigration";

function App() {
  return (
    <ReelBridgeProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<DashboardLayout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/connect-accounts" element={<ConnectAccounts />} />
            <Route path="/instagram-media" element={<InstagramMedia />} />
            <Route path="/automation-setup" element={<StartMigration />} />
            <Route path="/start-migration" element={<StartMigration />} />
            <Route path="/migration-history" element={<MigrationHistory />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ReelBridgeProvider>
  );
}

export default App;
