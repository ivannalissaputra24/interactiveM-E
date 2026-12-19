import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./index.css";
import { AuthProvider } from "./auth";
import Login from "./pages/Login";
import AppLayout, { RequireAuth } from "./pages/AppLayout";
import Dashboard from "./pages/Dashboard";
import { FacilitationActivities, AssessmentActivities, GameActivities } from "./pages/Activities";
import ActivityPage from "./pages/ActivityPage";
import ApiKeys from "./pages/ApiKeys";
import Compare from "./pages/Compare";
import Report from "./pages/Report";
import Results from "./pages/Results";
import Users from "./pages/Users";
import Help from "./pages/Help";
import Facilitation from "./pages/Facilitation";
import Host from "./pages/Host";
import Play, { EnterCode } from "./pages/Play";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Navigate to="/app" replace />} />
          <Route path="/masuk" element={<Login />} />
          <Route path="/gabung" element={<EnterCode />} />
          <Route path="/gabung/:code" element={<Play />} />
          <Route path="/app" element={<AppLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="aktivitas" element={<Navigate to="/app/fasilitasi" replace />} />
            <Route path="fasilitasi" element={<FacilitationActivities />} />
            <Route path="pre-post" element={<AssessmentActivities />} />
            <Route path="games" element={<GameActivities />} />
            <Route path="aktivitas/:id" element={<ActivityPage />} />
            <Route path="aktivitas/:id/hasil" element={<Results />} />
            <Route path="perbandingan" element={<Compare />} />
            <Route path="kunci-api" element={<ApiKeys />} />
            <Route path="pengguna" element={<Users />} />
            <Route path="panduan" element={<Help />} />
            <Route path="ruang-fasilitasi" element={<Facilitation />} />
          </Route>
          <Route path="/app/aktivitas/:id/laporan" element={<RequireAuth><Report /></RequireAuth>} />
          <Route path="/app/sesi/:id" element={<RequireAuth><Host /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
