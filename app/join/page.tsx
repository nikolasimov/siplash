import { Suspense } from "react";
import { JoinClient } from "@/components/player/JoinClient";

export default function JoinPage() {
  return (
    <Suspense fallback={<main className="loading-screen"><div className="brand">SIPLASH</div><p>Opening invite...</p></main>}>
      <JoinClient />
    </Suspense>
  );
}
