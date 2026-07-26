import { Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { Landing } from "./pages/Landing";
import { Explore } from "./pages/Explore";
import { RoomDetail } from "./pages/RoomDetail";
import { CreateRoom } from "./pages/CreateRoom";
import { Dashboard } from "./pages/Dashboard";

export default function App() {
  return (
    <Shell>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/rooms" element={<Explore />} />
        <Route path="/rooms/:id" element={<RoomDetail />} />
        <Route path="/create" element={<CreateRoom />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    </Shell>
  );
}
