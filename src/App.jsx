import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ReelBridgeProvider } from "./context/ReelBridgeContext";
import { useReelBridge } from "./hooks/useReelBridge";
import DashboardLayout from "./layouts/DashboardLayout";
import ConnectAccounts from "./pages/ConnectAccounts";
import Dashboard from "./pages/Dashboard";
import InstagramMedia from "./pages/InstagramMedia";
import Login from "./pages/Login";
import MigrationHistory from "./pages/MigrationHistory";
import Settings from "./pages/Settings";
import StartMigration from "./pages/StartMigration";

function AppRoutes() {
  const { demoMode, isAuthenticated } = useReelBridge();

  if (!demoMode && !isAuthenticated) {
    return <Login />;
  }

  return (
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
  );
}

function App() {
  return (
    <ReelBridgeProvider>
      <AppRoutes />
    </ReelBridgeProvider>
  );
}

export default App;
