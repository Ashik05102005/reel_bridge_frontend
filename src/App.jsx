
import { BrowserRouter, Routes, Route } from "react-router-dom";

import DashboardLayout from "./layouts/DashboardLayout";

import Dashboard from "./pages/Dashboard";
import ConnectAccounts from "./pages/ConnectAccounts";
import InstagramMedia from "./pages/InstagramMedia";
import StartMigration from "./pages/StartMigration";
import MigrationHistory from "./pages/MigrationHistory";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<DashboardLayout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/connect-accounts" element={<ConnectAccounts />} />
          <Route path="/instagram-media" element={<InstagramMedia />} />
          <Route path="/start-migration" element={<StartMigration />} />
          <Route path="/migration-history" element={<MigrationHistory />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
